import fs from "node:fs";
import path from "node:path";
import { memoryService } from "@/lib/memory-service";
import { configRevisionRepository, instanceActionRepository, instanceRepository } from "@/lib/repository";
import { runtimeService } from "@/lib/runtime-service";
import { getComposePath } from "@/lib/template-service";
import type { DriftStatus, FilesystemInspection, InstanceRecord, InstanceStatus, ReconciledInstance } from "@/lib/types";

function inspectFilesystem(instance: InstanceRecord): FilesystemInspection {
  const composePath = getComposePath(instance);
  const metadataPath = path.join(instance.instancePath, "metadata.json");

  return {
    instancePathExists: fs.existsSync(instance.instancePath),
    configPathExists: fs.existsSync(instance.configPath),
    composePathExists: fs.existsSync(composePath),
    metadataPathExists: fs.existsSync(metadataPath)
  };
}

function deriveDriftStatus(instance: InstanceRecord, filesystem: FilesystemInspection): DriftStatus {
  if (!filesystem.instancePathExists) return "filesystem_missing";
  if (!filesystem.composePathExists || !filesystem.metadataPathExists) return "artifact_invalid";
  if (!filesystem.configPathExists) return "config_missing";
  if (instance.desiredStatus === "running" && instance.runtimeStatus === "missing") return "runtime_missing";
  if (instance.runtimeStatus === "unknown") return "unknown";
  return "in_sync";
}

function deriveDisplayStatus(instance: InstanceRecord, driftStatus: DriftStatus): InstanceStatus {
  if (instance.runtimeStatus === "running") return "running";
  if (instance.runtimeStatus === "created") return "creating";
  if (instance.runtimeStatus === "restarting" || instance.runtimeStatus === "exited" || instance.runtimeStatus === "dead") {
    return "failed";
  }
  if (instance.runtimeStatus === "paused") return "stopped";
  if (instance.runtimeStatus === "missing") {
    return instance.desiredStatus === "running" && driftStatus === "runtime_missing" ? "failed" : "stopped";
  }
  return instance.status;
}

function deriveLastError(instance: InstanceRecord, driftStatus: DriftStatus) {
  if (driftStatus === "runtime_missing" && instance.desiredStatus === "running") {
    return "Runtime is missing while the instance is expected to be running.";
  }
  if (driftStatus === "filesystem_missing") {
    return "Instance directory is missing on disk.";
  }
  if (driftStatus === "artifact_invalid") {
    return "Generated instance artifacts are incomplete or missing.";
  }
  if (driftStatus === "config_missing") {
    return "Config file is missing on disk.";
  }
  return instance.lastError;
}

async function reconcileInstanceRecord(instance: InstanceRecord): Promise<ReconciledInstance> {
  const runtime = await runtimeService.inspect(instance);
  const nextInstance: InstanceRecord = {
    ...instance,
    runtimeStatus: runtime.status,
    healthStatus: runtime.healthStatus
  };
  const filesystem = inspectFilesystem(nextInstance);
  const driftStatus = deriveDriftStatus(nextInstance, filesystem);
  const status = deriveDisplayStatus(nextInstance, driftStatus);
  const lastReconciledAt = new Date().toISOString();
  const lastError = deriveLastError(nextInstance, driftStatus);

  instanceRepository.updateReconciledState(instance.id, {
    status,
    runtimeStatus: runtime.status,
    healthStatus: runtime.healthStatus,
    driftStatus,
    lastReconciledAt,
    lastError
  });

  const refreshed = instanceRepository.findById(instance.id) ?? {
    ...nextInstance,
    status,
    driftStatus,
    lastReconciledAt,
    lastError: lastError ?? null
  };
  const memory = await memoryService.read(refreshed);

  return {
    ...refreshed,
    filesystem,
    restartCount: runtime.restartCount,
    containerCreatedAt: runtime.createdAt,
    openClawVersion: runtime.openClawVersion,
    composePath: getComposePath(refreshed),
    metadataPath: path.join(refreshed.instancePath, "metadata.json"),
    latestAction: instanceActionRepository.findLatestByInstanceId(refreshed.id),
    latestConfigRevision: configRevisionRepository.findLatestByInstanceId(refreshed.id),
    memoryHealth: memory.health,
    memoryStats: memory.stats,
  };
}

export const reconcileService = {
  async reconcileById(id: string) {
    const instance = instanceRepository.findById(id);
    if (!instance) return null;
    return reconcileInstanceRecord(instance);
  },

  async reconcileAll() {
    const instances = instanceRepository.list();
    const reconciled: ReconciledInstance[] = [];

    for (const instance of instances) {
      reconciled.push(await reconcileInstanceRecord(instance));
    }

    return reconciled;
  }
};
