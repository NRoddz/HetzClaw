import fs from "node:fs";
import path from "node:path";
import { ensureDirectoryOwnership, ensureFileOwnership } from "@/lib/fs-ownership";
import { auditEventRepository, configRevisionRepository, instanceRepository } from "@/lib/repository";
import type { ConfigDocument, ConfigValidationMessage, ConfigValidationResult, InstanceRecord } from "@/lib/types";

function buildMessage(severity: ConfigValidationMessage["severity"], pathLabel: string, message: string): ConfigValidationMessage {
  return { severity, path: pathLabel, message };
}

function validateParsedConfig(instance: InstanceRecord, parsed: unknown): ConfigValidationMessage[] {
  const messages: ConfigValidationMessage[] = [];

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return [buildMessage("error", "$", "Root config must be a JSON object.")];
  }

  const config = parsed as {
    gateway?: {
      controlUi?: {
        allowedOrigins?: unknown;
        enabled?: unknown;
      };
    };
  };

  const allowedOrigins = config.gateway?.controlUi?.allowedOrigins;
  const expectedOrigin = `https://${instance.subdomain}`;

  if (!Array.isArray(allowedOrigins)) {
    messages.push(buildMessage("warning", "gateway.controlUi.allowedOrigins", "allowedOrigins is missing or not an array."));
  } else if (!allowedOrigins.includes(expectedOrigin)) {
    messages.push(buildMessage("warning", "gateway.controlUi.allowedOrigins", `Expected ${expectedOrigin} to be present for the control UI.`));
  } else {
    messages.push(buildMessage("info", "gateway.controlUi.allowedOrigins", "Expected control UI origin is present."));
  }

  if (typeof config.gateway?.controlUi?.enabled !== "boolean") {
    messages.push(buildMessage("info", "gateway.controlUi.enabled", "controlUi.enabled is not explicitly set as a boolean."));
  }

  return messages;
}

export function validateConfigContent(instance: InstanceRecord, content: string): ConfigValidationResult {
  try {
    const parsed = JSON.parse(content);
    const messages = validateParsedConfig(instance, parsed);
    const hasError = messages.some((message) => message.severity === "error");

    return {
      ok: !hasError,
      messages,
      formatted: JSON.stringify(parsed, null, 2)
    };
  } catch (error) {
    return {
      ok: false,
      messages: [buildMessage("error", "$", error instanceof Error ? error.message : "Config is not valid JSON.")],
      formatted: null
    };
  }
}

function getRevisionDirectory(instance: InstanceRecord) {
  return path.join(instance.instancePath, "revisions");
}

function getRevisionPath(instance: InstanceRecord, revisionNumber: number) {
  return path.join(getRevisionDirectory(instance), `openclaw.r${String(revisionNumber).padStart(3, "0")}.json`);
}

function ensureRevisionDirectory(instance: InstanceRecord) {
  const revisionDir = getRevisionDirectory(instance);
  fs.mkdirSync(revisionDir, { recursive: true });
  ensureDirectoryOwnership(revisionDir);
  return revisionDir;
}

export const configService = {
  read(instance: InstanceRecord): ConfigDocument {
    const content = fs.existsSync(instance.configPath) ? fs.readFileSync(instance.configPath, "utf8") : "";
    const validation = content
      ? validateConfigContent(instance, content)
      : {
          ok: false,
          messages: [buildMessage("error", "$", "Config file does not exist on disk.")],
          formatted: null
        };

    return {
      instanceId: instance.id,
      content,
      validation,
      revisions: configRevisionRepository.listByInstanceId(instance.id)
    };
  },

  validate(instance: InstanceRecord, content: string) {
    return validateConfigContent(instance, content);
  },

  save(instance: InstanceRecord, content: string, summary: string, actor = "system") {
    const validation = validateConfigContent(instance, content);
    if (!validation.ok || !validation.formatted) {
      throw new Error(validation.messages.map((message) => message.message).join(" "));
    }

    ensureRevisionDirectory(instance);

    const previousContent = fs.existsSync(instance.configPath) ? fs.readFileSync(instance.configPath, "utf8") : null;
    const archivedRevisionNumber = instance.configRevision;
    const now = new Date().toISOString();

    if (previousContent !== null) {
      const revisionPath = getRevisionPath(instance, archivedRevisionNumber);
      fs.writeFileSync(revisionPath, previousContent);
      ensureFileOwnership(revisionPath);
      configRevisionRepository.create({
        instanceId: instance.id,
        revisionNumber: archivedRevisionNumber,
        filePath: revisionPath,
        createdAt: now,
        createdBy: actor,
        summary: summary.trim() || "Saved from admin UI."
      });
    }

    fs.writeFileSync(instance.configPath, `${validation.formatted}\n`);
    ensureFileOwnership(instance.configPath);

    instanceRepository.updateLifecycleState(instance.id, {
      configRevision: previousContent !== null ? instance.configRevision + 1 : instance.configRevision,
      lastError: null
    });

    auditEventRepository.create({
      eventType: "config_save",
      instanceId: instance.id,
      actor,
      result: "success",
      detailsJson: JSON.stringify({ summary: summary.trim() || "Saved from admin UI." })
    });

    return this.read(instanceRepository.findById(instance.id) ?? instance);
  },

  restore(instance: InstanceRecord, revisionId: string, actor = "system") {
    const revision = configRevisionRepository.findByInstanceAndId(instance.id, revisionId);
    if (!revision) {
      throw new Error("Config revision not found.");
    }

    if (!fs.existsSync(revision.filePath)) {
      throw new Error("Revision snapshot file is missing on disk.");
    }

    const snapshotContent = fs.readFileSync(revision.filePath, "utf8");
    return this.save(instance, snapshotContent, `Restored from r${revision.revisionNumber}.`, actor);
  }
};
