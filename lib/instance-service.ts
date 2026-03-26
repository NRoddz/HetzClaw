import fs from "node:fs/promises";
import { actionService } from "@/lib/action-service";
import { configService } from "@/lib/config-service";
import { memoryService } from "@/lib/memory-service";
import { createInstanceSchema } from "@/lib/validation";
import { auditEventRepository, instanceRepository } from "@/lib/repository";
import { runPreflight } from "@/lib/preflight-service";
import { reconcileService } from "@/lib/reconcile-service";
import { writeInstanceArtifacts } from "@/lib/template-service";
import { runtimeService } from "@/lib/runtime-service";
import type {
  CreateInstanceInput,
  MemoryForgetInput,
  MemorySettingsInput,
  OnboardingUpdateInput,
  RuntimeCommandLog,
  RuntimeOperationResult
} from "@/lib/types";

function buildFilesystemCommand(instancePath: string): RuntimeCommandLog {
  return {
    command: ["fs", "rm", "-rf", instancePath],
    ok: true,
    stdout: `Removed ${instancePath}`,
    stderr: "",
    exitCode: 0
  };
}

async function removeInstanceDirectory(instancePath: string): Promise<RuntimeCommandLog> {
  try {
    await fs.rm(instancePath, { recursive: true, force: true });
    return buildFilesystemCommand(instancePath);
  } catch (error) {
    return {
      command: ["fs", "rm", "-rf", instancePath],
      ok: false,
      stdout: "",
      stderr: error instanceof Error ? error.message : "Filesystem removal failed.",
      exitCode: null
    };
  }
}

async function deletePermanently(instanceId: string): Promise<{ deleted: true }> {
  const instance = instanceRepository.findById(instanceId);
  if (!instance) {
    throw new Error("Instance not found.");
  }

  instanceRepository.updateLifecycleState(instance.id, { status: "deleting", desiredStatus: "stopped", lastError: null });

  const { result } = await actionService.runTrackedAction(instance, "delete_permanently", async (): Promise<RuntimeOperationResult> => {
    const runtimeResult = await runtimeService.remove(instance);
    const filesystemResult = await removeInstanceDirectory(instance.instancePath);
    const commands = [...runtimeResult.commands, filesystemResult];
    const ok = runtimeResult.ok && filesystemResult.ok;

    return {
      ok,
      message: ok ? "Runtime and instance files removed permanently." : filesystemResult.ok ? runtimeResult.message : filesystemResult.stderr,
      commands
    };
  });

  if (!result.ok) {
    instanceRepository.updateLifecycleState(instance.id, {
      status: "failed",
      desiredStatus: "stopped",
      lastError: result.message
    });
    return { deleted: true };
  }

  auditEventRepository.create({
    eventType: "delete_permanently_completed",
    actor: "system",
    result: "success",
    detailsJson: JSON.stringify({ instanceId: instance.id, instanceName: instance.name, instancePath: instance.instancePath })
  });

  instanceRepository.archiveAndDelete(instance);
  return { deleted: true };
}

async function syncMemoryAfterRuntimeChange(instanceId: string) {
  const instance = instanceRepository.findById(instanceId);
  if (!instance) return null;

  try {
    return await memoryService.ensureProvisioned(instance);
  } catch (error) {
    instanceRepository.updateMemoryState(instance.id, {
      memoryStatus: "degraded",
      memoryLastError: error instanceof Error ? error.message : "Memory provisioning failed."
    });
    return null;
  }
}

export async function createInstance(input: CreateInstanceInput) {
  const parsed = createInstanceSchema.parse(input);
  const preflight = await runPreflight(parsed);

  if (!preflight.ok) {
    auditEventRepository.create({
      eventType: "preflight_create",
      actor: "system",
      result: "failed",
      detailsJson: JSON.stringify(preflight)
    });
    throw new Error(preflight.checks.filter((check) => !check.ok).map((check) => check.message).join(" "));
  }

  if (instanceRepository.findByName(parsed.name)) {
    throw new Error("Instance name already exists.");
  }

  if (instanceRepository.findBySubdomain(parsed.subdomain)) {
    throw new Error("Subdomain already exists.");
  }

  const instance = instanceRepository.create(parsed);
  writeInstanceArtifacts(instance);

  const { result } = await actionService.runTrackedAction(instance, "create", () => runtimeService.create(instance));

  if (!result.ok) {
    instanceRepository.updateLifecycleState(instance.id, {
      status: "failed",
      desiredStatus: "running",
      lastError: result.message
    });
  } else {
    await syncMemoryAfterRuntimeChange(instance.id);
  }

  return (await reconcileService.reconcileById(instance.id)) ?? instanceRepository.findById(instance.id)!;
}

export async function applyLifecycleAction(
  id: string,
  action: "update" | "start" | "stop" | "restart" | "redeploy" | "delete_runtime" | "delete_permanently" | "reconcile",
  options?: { confirmName?: string }
) {
  if (action === "delete_permanently") {
    const instance = instanceRepository.findById(id);
    if (!instance) {
      throw new Error("Instance not found.");
    }
    if ((options?.confirmName ?? "") !== instance.name) {
      throw new Error("Permanent delete confirmation must match the instance name.");
    }
    return deletePermanently(id);
  }

  const instance = instanceRepository.findById(id);
  if (!instance) {
    throw new Error("Instance not found.");
  }

  if (action === "reconcile") {
    await actionService.runTrackedAction(instance, "reconcile", async () => ({
      ok: true,
      message: "Reconciliation requested.",
      commands: []
    }));
    return reconcileService.reconcileById(id);
  }

  if (action === "start") {
    const { result } = await actionService.runTrackedAction(instance, "start", () => runtimeService.start(instance));
    instanceRepository.updateLifecycleState(id, {
      desiredStatus: "running",
      status: result.ok ? "running" : "failed",
      lastError: result.ok ? null : result.message
    });
    if (result.ok) {
      await memoryService.read(instance);
    }
  }

  if (action === "update") {
    const { result } = await actionService.runTrackedAction(instance, "update", () => runtimeService.update(instance));
    instanceRepository.updateLifecycleState(id, {
      desiredStatus: "running",
      status: result.ok ? "running" : "failed",
      lastError: result.ok ? null : result.message
    });
    if (result.ok) {
      await syncMemoryAfterRuntimeChange(id);
    }
  }

  if (action === "stop") {
    const { result } = await actionService.runTrackedAction(instance, "stop", () => runtimeService.stop(instance));
    instanceRepository.updateLifecycleState(id, {
      desiredStatus: "stopped",
      status: result.ok ? "stopped" : "failed",
      lastError: result.ok ? null : result.message
    });
  }

  if (action === "restart") {
    const { result } = await actionService.runTrackedAction(instance, "restart", () => runtimeService.restart(instance));
    instanceRepository.updateLifecycleState(id, {
      desiredStatus: "running",
      status: result.ok ? "running" : "failed",
      lastError: result.ok ? null : result.message
    });
    if (result.ok) {
      await memoryService.read(instance);
    }
  }

  if (action === "redeploy") {
    const { result } = await actionService.runTrackedAction(instance, "redeploy", () => runtimeService.redeploy(instance));
    instanceRepository.updateLifecycleState(id, {
      desiredStatus: "running",
      status: result.ok ? "running" : "failed",
      lastError: result.ok ? null : result.message
    });
    if (result.ok) {
      await syncMemoryAfterRuntimeChange(id);
    }
  }

  if (action === "delete_runtime") {
    instanceRepository.updateLifecycleState(id, { status: "deleting", desiredStatus: "stopped", lastError: null });
    const { result } = await actionService.runTrackedAction(instance, "delete_runtime", () => runtimeService.remove(instance));
    instanceRepository.updateLifecycleState(id, {
      status: result.ok ? "stopped" : "failed",
      desiredStatus: "stopped",
      lastError: result.ok ? "Runtime removed. Data preserved on disk." : result.message
    });
  }

  return reconcileService.reconcileById(id);
}

export async function saveInstanceConfig(id: string, input: { content: string; summary: string; redeploy?: boolean }) {
  const instance = instanceRepository.findById(id);
  if (!instance) {
    throw new Error("Instance not found.");
  }

  const document = configService.save(instance, input.content, input.summary);

  if (input.redeploy) {
    await applyLifecycleAction(id, "redeploy");
  }

  return document;
}

export async function restoreInstanceConfig(id: string, input: { revisionId: string; redeploy?: boolean }) {
  const instance = instanceRepository.findById(id);
  if (!instance) {
    throw new Error("Instance not found.");
  }

  const document = configService.restore(instance, input.revisionId);

  if (input.redeploy) {
    await applyLifecycleAction(id, "redeploy");
  }

  return document;
}

export async function updateOnboarding(id: string, input: OnboardingUpdateInput) {
  const instance = instanceRepository.findById(id);
  if (!instance) {
    throw new Error("Instance not found.");
  }

  const now = new Date().toISOString();
  const note = input.note.trim();
  instanceRepository.updateLifecycleState(id, {
    onboardingStatus: input.status,
    onboardingNote: note || null,
    onboardingUpdatedAt: now
  });

  auditEventRepository.create({
    eventType: "onboarding_update",
    instanceId: id,
    actor: "system",
    result: "success",
    detailsJson: JSON.stringify({ status: input.status, note })
  });

  return reconcileService.reconcileById(id);
}

export async function saveInstanceMemory(id: string, input: MemorySettingsInput) {
  const instance = instanceRepository.findById(id);
  if (!instance) {
    throw new Error("Instance not found.");
  }

  const result = await memoryService.save(instance, input);
  if (input.redeploy) {
    await applyLifecycleAction(id, "redeploy");
  }

  return result;
}

export async function repairInstanceMemory(id: string) {
  const instance = instanceRepository.findById(id);
  if (!instance) {
    throw new Error("Instance not found.");
  }

  const { result } = await actionService.runTrackedAction(instance, "memory_repair", () => memoryService.ensureProvisioned(instance));
  const { memory: memoryFromResult, ...operation } = result;
  return {
    result: operation,
    memory: memoryFromResult ?? await memoryService.read(instanceRepository.findById(id) ?? instance),
  };
}

export async function reindexInstanceMemory(id: string) {
  const instance = instanceRepository.findById(id);
  if (!instance) {
    throw new Error("Instance not found.");
  }

  const { result } = await actionService.runTrackedAction(instance, "memory_reindex", () => memoryService.reindex(instance));
  return {
    result,
    memory: await memoryService.read(instanceRepository.findById(id) ?? instance),
  };
}

export async function resetInstanceSessionMemory(id: string) {
  const instance = instanceRepository.findById(id);
  if (!instance) {
    throw new Error("Instance not found.");
  }

  const { result } = await actionService.runTrackedAction(instance, "memory_reset_session", () => memoryService.resetSession(instance));
  return {
    result,
    memory: await memoryService.read(instanceRepository.findById(id) ?? instance),
  };
}

export async function resetInstanceLongTermMemory(id: string) {
  const instance = instanceRepository.findById(id);
  if (!instance) {
    throw new Error("Instance not found.");
  }

  const { result } = await actionService.runTrackedAction(instance, "memory_reset_long_term", () => memoryService.resetLongTerm(instance));
  return {
    result,
    memory: await memoryService.read(instanceRepository.findById(id) ?? instance),
  };
}

export async function forgetInstanceMemory(id: string, input: MemoryForgetInput) {
  const instance = instanceRepository.findById(id);
  if (!instance) {
    throw new Error("Instance not found.");
  }

  const { result } = await actionService.runTrackedAction(instance, "memory_forget", async () => {
    const outcome = await memoryService.forget(instance, input);
    return {
      ok: true,
      message: `Removed ${outcome.deleted} memory entr${outcome.deleted === 1 ? "y" : "ies"}.`,
      commands: []
    };
  });

  return {
    result,
    memory: await memoryService.read(instanceRepository.findById(id) ?? instance),
  };
}

export async function exportInstanceMemory(id: string) {
  const instance = instanceRepository.findById(id);
  if (!instance) {
    throw new Error("Instance not found.");
  }

  return memoryService.exportBundle(instance);
}
