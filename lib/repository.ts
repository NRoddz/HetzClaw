import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { getDb } from "@/lib/db";
import { appConfig } from "@/lib/config";
import { ensureDirectoryOwnership } from "@/lib/fs-ownership";
import type {
  ActionStatus,
  AuditEventRecord,
  ConfigRevisionRecord,
  CreateInstanceInput,
  DesiredStatus,
  DriftStatus,
  HealthStatus,
  InstanceActionRecord,
  InstanceActionType,
  MemoryBackend,
  MemoryMode,
  MemoryStatus,
  InstanceRecord,
  InstanceStatus,
  OnboardingStatus,
  RuntimeCommandLog,
  RuntimeStatus
} from "@/lib/types";

function mapRow(row: Record<string, unknown>): InstanceRecord {
  return {
    id: String(row.id),
    name: String(row.name),
    subdomain: String(row.subdomain),
    status: row.status as InstanceStatus,
    desiredStatus: (row.desired_status as DesiredStatus | null) ?? "running",
    runtimeStatus: (row.runtime_status as RuntimeStatus | null) ?? "unknown",
    healthStatus: (row.health_status as HealthStatus | null) ?? "unknown",
    driftStatus: (row.drift_status as DriftStatus | null) ?? "unknown",
    containerName: String(row.container_name),
    instancePath: String(row.instance_path),
    configPath: String(row.config_path),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    lastReconciledAt: row.last_reconciled_at ? String(row.last_reconciled_at) : null,
    lastActionId: row.last_action_id ? String(row.last_action_id) : null,
    notes: row.notes ? String(row.notes) : null,
    lastError: row.last_error ? String(row.last_error) : null,
    onboardingStatus: row.onboarding_status as OnboardingStatus,
    onboardingNote: row.onboarding_note ? String(row.onboarding_note) : null,
    onboardingUpdatedAt: row.onboarding_updated_at ? String(row.onboarding_updated_at) : null,
    templateVersion: row.template_version ? String(row.template_version) : "v1",
    configRevision: row.config_revision ? Number(row.config_revision) : 1,
    memoryMode: (row.memory_mode as MemoryMode | null) ?? "hybrid",
    memoryStatus: (row.memory_status as MemoryStatus | null) ?? "not_configured",
    memoryBackend: (row.memory_backend as MemoryBackend | null) ?? "memory-core+mem0",
    memoryCollectionName: row.memory_collection_name ? String(row.memory_collection_name) : null,
    memoryLastSyncedAt: row.memory_last_synced_at ? String(row.memory_last_synced_at) : null,
    memoryLastError: row.memory_last_error ? String(row.memory_last_error) : null
  };
}

function mapActionRow(row: Record<string, unknown>): InstanceActionRecord {
  return {
    id: String(row.id),
    instanceId: String(row.instance_id),
    actionType: row.action_type as InstanceActionType,
    status: row.status as ActionStatus,
    summary: String(row.summary),
    outputExcerpt: row.output_excerpt ? String(row.output_excerpt) : null,
    commandLog: row.command_log_json ? (JSON.parse(String(row.command_log_json)) as RuntimeCommandLog[]) : [],
    startedAt: String(row.started_at),
    finishedAt: String(row.finished_at),
    actor: String(row.actor)
  };
}

function mapAuditRow(row: Record<string, unknown>): AuditEventRecord {
  return {
    id: String(row.id),
    eventType: String(row.event_type),
    instanceId: row.instance_id ? String(row.instance_id) : null,
    actor: String(row.actor),
    result: String(row.result),
    detailsJson: row.details_json ? String(row.details_json) : null,
    createdAt: String(row.created_at)
  };
}

function mapConfigRevisionRow(row: Record<string, unknown>): ConfigRevisionRecord {
  return {
    id: String(row.id),
    instanceId: String(row.instance_id),
    revisionNumber: Number(row.revision_number),
    filePath: String(row.file_path),
    createdAt: String(row.created_at),
    createdBy: String(row.created_by),
    summary: row.summary ? String(row.summary) : null
  };
}

export const instanceRepository = {
  list(): InstanceRecord[] {
    const rows = getDb().prepare("SELECT * FROM instances ORDER BY created_at DESC").all() as Record<string, unknown>[];
    return rows.map(mapRow);
  },

  findById(id: string): InstanceRecord | null {
    const row = getDb().prepare("SELECT * FROM instances WHERE id = ?").get(id) as Record<string, unknown> | undefined;
    return row ? mapRow(row) : null;
  },

  findByName(name: string): InstanceRecord | null {
    const row = getDb().prepare("SELECT * FROM instances WHERE name = ?").get(name) as Record<string, unknown> | undefined;
    return row ? mapRow(row) : null;
  },

  findBySubdomain(subdomain: string): InstanceRecord | null {
    const row = getDb().prepare("SELECT * FROM instances WHERE subdomain = ?").get(subdomain) as Record<string, unknown> | undefined;
    return row ? mapRow(row) : null;
  },

  findByContainerName(containerName: string): InstanceRecord | null {
    const row = getDb().prepare("SELECT * FROM instances WHERE container_name = ?").get(containerName) as Record<string, unknown> | undefined;
    return row ? mapRow(row) : null;
  },

  create(input: CreateInstanceInput): InstanceRecord {
    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    const instancePath = path.join(appConfig.instancesRoot, input.name);
    const configPath = path.join(instancePath, "data", "openclaw.json");
    const containerName = `openclaw-${input.name}`;

    fs.mkdirSync(path.join(instancePath, "data"), { recursive: true });
    fs.mkdirSync(path.join(instancePath, "env"), { recursive: true });
    fs.mkdirSync(path.join(instancePath, "logs"), { recursive: true });
    fs.mkdirSync(path.join(instancePath, "compose"), { recursive: true });
    ensureDirectoryOwnership(instancePath);
    ensureDirectoryOwnership(path.join(instancePath, "data"));
    ensureDirectoryOwnership(path.join(instancePath, "env"));
    ensureDirectoryOwnership(path.join(instancePath, "logs"));
    ensureDirectoryOwnership(path.join(instancePath, "compose"));

    getDb()
      .prepare(
        `INSERT INTO instances (
          id, name, subdomain, status, desired_status, runtime_status, health_status, drift_status,
          container_name, instance_path, config_path, created_at, updated_at, last_reconciled_at,
          last_action_id, notes, last_error, onboarding_status, onboarding_note, onboarding_updated_at, template_version, config_revision,
          memory_mode, memory_status, memory_backend, memory_collection_name, memory_last_synced_at, memory_last_error
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.name,
        input.subdomain,
        "creating",
        "running",
        "unknown",
        "unknown",
        "unknown",
        containerName,
        instancePath,
        configPath,
        now,
        now,
        null,
        null,
        input.notes?.trim() || null,
        null,
        "not_started",
        null,
        null,
        appConfig.templateVersion,
        1,
        "hybrid",
        "not_configured",
        "memory-core+mem0",
        `openclaw-${input.name}-mem0`,
        null,
        null
      );

    return this.findById(id)!;
  },

  importExisting(input: {
    name: string;
    subdomain: string;
    containerName: string;
    instancePath: string;
    configPath: string;
    notes?: string | null;
    createdAt?: string | null;
    onboardingStatus?: OnboardingStatus;
    templateVersion?: string;
  }) {
    const now = new Date().toISOString();
    const id = crypto.randomUUID();

    getDb()
      .prepare(
        `INSERT INTO instances (
          id, name, subdomain, status, desired_status, runtime_status, health_status, drift_status,
          container_name, instance_path, config_path, created_at, updated_at, last_reconciled_at,
          last_action_id, notes, last_error, onboarding_status, onboarding_note, onboarding_updated_at, template_version, config_revision,
          memory_mode, memory_status, memory_backend, memory_collection_name, memory_last_synced_at, memory_last_error
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.name,
        input.subdomain,
        "stopped",
        "running",
        "unknown",
        "unknown",
        "unknown",
        input.containerName,
        input.instancePath,
        input.configPath,
        input.createdAt ?? now,
        now,
        null,
        null,
        input.notes?.trim() || "Imported from existing server state.",
        null,
        input.onboardingStatus ?? "needs_manual_onboarding",
        null,
        null,
        input.templateVersion ?? appConfig.templateVersion,
        1,
        "hybrid",
        "not_configured",
        "memory-core+mem0",
        `openclaw-${input.name}-mem0`,
        null,
        null
      );

    return this.findById(id)!;
  },

  setLastActionId(id: string, actionId: string) {
    getDb().prepare("UPDATE instances SET last_action_id = ?, updated_at = ? WHERE id = ?").run(actionId, new Date().toISOString(), id);
  },

  updateLifecycleState(
    id: string,
    state: {
      status?: InstanceStatus;
      desiredStatus?: DesiredStatus;
      lastError?: string | null;
      onboardingStatus?: OnboardingStatus;
      onboardingNote?: string | null;
      onboardingUpdatedAt?: string | null;
      configRevision?: number;
    }
  ) {
    const current = this.findById(id);
    if (!current) return;

    getDb()
      .prepare(
        `UPDATE instances
         SET status = ?, desired_status = ?, last_error = ?, onboarding_status = ?, onboarding_note = ?, onboarding_updated_at = ?, config_revision = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(
        state.status ?? current.status,
        state.desiredStatus ?? current.desiredStatus,
        state.lastError === undefined ? current.lastError : state.lastError,
        state.onboardingStatus ?? current.onboardingStatus,
        state.onboardingNote === undefined ? current.onboardingNote : state.onboardingNote,
        state.onboardingUpdatedAt === undefined ? current.onboardingUpdatedAt : state.onboardingUpdatedAt,
        state.configRevision ?? current.configRevision,
        new Date().toISOString(),
        id
      );
  },

  updateReconciledState(
    id: string,
    state: {
      status: InstanceStatus;
      runtimeStatus: RuntimeStatus;
      healthStatus: HealthStatus;
      driftStatus: DriftStatus;
      lastReconciledAt: string;
      lastError?: string | null;
    }
  ) {
    getDb()
      .prepare(
        `UPDATE instances
         SET status = ?, runtime_status = ?, health_status = ?, drift_status = ?, last_reconciled_at = ?, last_error = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(
        state.status,
        state.runtimeStatus,
        state.healthStatus,
        state.driftStatus,
        state.lastReconciledAt,
        state.lastError ?? null,
        new Date().toISOString(),
        id
      );
  },

  updateMemoryState(
    id: string,
    state: {
      memoryMode?: MemoryMode;
      memoryStatus?: MemoryStatus;
      memoryBackend?: MemoryBackend;
      memoryCollectionName?: string | null;
      memoryLastSyncedAt?: string | null;
      memoryLastError?: string | null;
    }
  ) {
    const current = this.findById(id);
    if (!current) return;

    getDb()
      .prepare(
        `UPDATE instances
         SET memory_mode = ?, memory_status = ?, memory_backend = ?, memory_collection_name = ?, memory_last_synced_at = ?, memory_last_error = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(
        state.memoryMode ?? current.memoryMode,
        state.memoryStatus ?? current.memoryStatus,
        state.memoryBackend ?? current.memoryBackend,
        state.memoryCollectionName === undefined ? current.memoryCollectionName : state.memoryCollectionName,
        state.memoryLastSyncedAt === undefined ? current.memoryLastSyncedAt : state.memoryLastSyncedAt,
        state.memoryLastError === undefined ? current.memoryLastError : state.memoryLastError,
        new Date().toISOString(),
        id
      );
  },

  archiveAndDelete(instance: InstanceRecord) {
    const db = getDb();
    const archivedAt = new Date().toISOString();

    const transaction = db.transaction(() => {
      db.prepare(
        `INSERT INTO archived_instance_actions (
          id, original_instance_id, original_instance_name, action_type, status, summary, output_excerpt,
          command_log_json, started_at, finished_at, actor, archived_at
        )
        SELECT id, instance_id, ?, action_type, status, summary, output_excerpt,
               command_log_json, started_at, finished_at, actor, ?
        FROM instance_actions WHERE instance_id = ?`
      ).run(instance.name, archivedAt, instance.id);

      db.prepare(
        `INSERT INTO archived_config_revisions (
          id, original_instance_id, original_instance_name, revision_number, file_path, created_at,
          created_by, summary, archived_at
        )
        SELECT id, instance_id, ?, revision_number, file_path, created_at,
               created_by, summary, ?
        FROM config_revisions WHERE instance_id = ?`
      ).run(instance.name, archivedAt, instance.id);

      db.prepare(
        `INSERT INTO archived_audit_events (
          id, original_instance_id, original_instance_name, event_type, actor, result, details_json, created_at, archived_at
        )
        SELECT id, instance_id, ?, event_type, actor, result, details_json, created_at, ?
        FROM audit_events WHERE instance_id = ?`
      ).run(instance.name, archivedAt, instance.id);

      db.prepare("DELETE FROM instance_actions WHERE instance_id = ?").run(instance.id);
      db.prepare("DELETE FROM config_revisions WHERE instance_id = ?").run(instance.id);
      db.prepare("DELETE FROM audit_events WHERE instance_id = ?").run(instance.id);
      db.prepare("DELETE FROM instances WHERE id = ?").run(instance.id);
    });

    transaction();
  }
};

export const instanceActionRepository = {
  create(input: {
    instanceId: string;
    actionType: InstanceActionType;
    status: ActionStatus;
    summary: string;
    outputExcerpt?: string | null;
    commandLog?: RuntimeCommandLog[];
    startedAt: string;
    finishedAt: string;
    actor: string;
  }) {
    const id = crypto.randomUUID();
    getDb()
      .prepare(
        `INSERT INTO instance_actions (
          id, instance_id, action_type, status, summary, output_excerpt, command_log_json, started_at, finished_at, actor
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.instanceId,
        input.actionType,
        input.status,
        input.summary,
        input.outputExcerpt ?? null,
        JSON.stringify(input.commandLog ?? []),
        input.startedAt,
        input.finishedAt,
        input.actor
      );

    instanceRepository.setLastActionId(input.instanceId, id);
    return this.findById(id)!;
  },

  findById(id: string): InstanceActionRecord | null {
    const row = getDb().prepare("SELECT * FROM instance_actions WHERE id = ?").get(id) as Record<string, unknown> | undefined;
    return row ? mapActionRow(row) : null;
  },

  update(
    id: string,
    input: {
      status: ActionStatus;
      summary: string;
      outputExcerpt?: string | null;
      commandLog?: RuntimeCommandLog[];
      finishedAt: string;
    }
  ) {
    getDb()
      .prepare(
        `UPDATE instance_actions
         SET status = ?, summary = ?, output_excerpt = ?, command_log_json = ?, finished_at = ?
         WHERE id = ?`
      )
      .run(
        input.status,
        input.summary,
        input.outputExcerpt ?? null,
        JSON.stringify(input.commandLog ?? []),
        input.finishedAt,
        id
      );

    return this.findById(id)!;
  },

  findLatestByInstanceId(instanceId: string): InstanceActionRecord | null {
    const row = getDb()
      .prepare("SELECT * FROM instance_actions WHERE instance_id = ? ORDER BY started_at DESC LIMIT 1")
      .get(instanceId) as Record<string, unknown> | undefined;
    return row ? mapActionRow(row) : null;
  },

  listByInstanceId(instanceId: string, limit = 50) {
    const rows = getDb()
      .prepare("SELECT * FROM instance_actions WHERE instance_id = ? ORDER BY started_at DESC LIMIT ?")
      .all(instanceId, limit) as Record<string, unknown>[];
    return rows.map(mapActionRow);
  }
};

export const auditEventRepository = {
  create(input: {
    eventType: string;
    instanceId?: string | null;
    actor: string;
    result: string;
    detailsJson?: string | null;
  }) {
    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    getDb()
      .prepare(
        `INSERT INTO audit_events (id, event_type, instance_id, actor, result, details_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(id, input.eventType, input.instanceId ?? null, input.actor, input.result, input.detailsJson ?? null, createdAt);

    return this.findById(id)!;
  },

  findById(id: string): AuditEventRecord | null {
    const row = getDb().prepare("SELECT * FROM audit_events WHERE id = ?").get(id) as Record<string, unknown> | undefined;
    return row ? mapAuditRow(row) : null;
  },

  listByInstanceId(instanceId: string, limit = 20) {
    const rows = getDb()
      .prepare("SELECT * FROM audit_events WHERE instance_id = ? ORDER BY created_at DESC LIMIT ?")
      .all(instanceId, limit) as Record<string, unknown>[];
    return rows.map(mapAuditRow);
  }
};

export const configRevisionRepository = {
  create(input: {
    instanceId: string;
    revisionNumber: number;
    filePath: string;
    createdAt: string;
    createdBy: string;
    summary?: string | null;
  }) {
    const id = crypto.randomUUID();
    getDb()
      .prepare(
        `INSERT INTO config_revisions (
          id, instance_id, revision_number, file_path, created_at, created_by, summary
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(id, input.instanceId, input.revisionNumber, input.filePath, input.createdAt, input.createdBy, input.summary ?? null);

    return this.findById(id)!;
  },

  findById(id: string): ConfigRevisionRecord | null {
    const row = getDb().prepare("SELECT * FROM config_revisions WHERE id = ?").get(id) as Record<string, unknown> | undefined;
    return row ? mapConfigRevisionRow(row) : null;
  },

  findLatestByInstanceId(instanceId: string): ConfigRevisionRecord | null {
    const row = getDb()
      .prepare("SELECT * FROM config_revisions WHERE instance_id = ? ORDER BY revision_number DESC LIMIT 1")
      .get(instanceId) as Record<string, unknown> | undefined;
    return row ? mapConfigRevisionRow(row) : null;
  },

  listByInstanceId(instanceId: string, limit = 20) {
    const rows = getDb()
      .prepare("SELECT * FROM config_revisions WHERE instance_id = ? ORDER BY revision_number DESC LIMIT ?")
      .all(instanceId, limit) as Record<string, unknown>[];
    return rows.map(mapConfigRevisionRow);
  },

  findByInstanceAndId(instanceId: string, id: string): ConfigRevisionRecord | null {
    const row = getDb()
      .prepare("SELECT * FROM config_revisions WHERE instance_id = ? AND id = ?")
      .get(instanceId, id) as Record<string, unknown> | undefined;
    return row ? mapConfigRevisionRow(row) : null;
  }
};
