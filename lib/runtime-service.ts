import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { appConfig } from "@/lib/config";
import { getComposePath } from "@/lib/template-service";
import type {
  HealthStatus,
  InstanceRecord,
  ReadinessCheck,
  RuntimeDiscovery,
  RuntimeCommandLog,
  RuntimeInspection,
  RuntimeOperationResult,
  RuntimeStatus
} from "@/lib/types";

const execFileAsync = promisify(execFile);

function toMessage(error: unknown) {
  if (!(error instanceof Error)) return "Unknown runtime error.";
  return "stderr" in error && typeof error.stderr === "string" && error.stderr.trim()
    ? error.stderr.trim()
    : error.message;
}

async function runCommand(file: string, args: string[], timeoutMs = 30_000): Promise<RuntimeCommandLog> {
  try {
    const result = await execFileAsync(file, args, {
      timeout: timeoutMs,
      maxBuffer: appConfig.commandMaxBufferBytes,
    });
    return {
      command: [file, ...args],
      ok: true,
      stdout: result.stdout,
      stderr: result.stderr,
      exitCode: 0
    };
  } catch (error) {
    return {
      command: [file, ...args],
      ok: false,
      stdout: error && typeof error === "object" && "stdout" in error && typeof error.stdout === "string" ? error.stdout : "",
      stderr:
        error && typeof error === "object" && "stderr" in error && typeof error.stderr === "string"
          ? error.stderr
          : toMessage(error),
      exitCode: error && typeof error === "object" && "code" in error && typeof error.code === "number" ? error.code : null
    };
  }
}

function summarizeFailure(result: RuntimeCommandLog, fallback: string) {
  const lines = [result.stderr, result.stdout]
    .filter(Boolean)
    .flatMap((value) => value.split("\n"))
    .map((line) => line.trim())
    .filter(Boolean);

  if (!lines.length) {
    return fallback;
  }

  const preferredLine =
    [...lines].reverse().find((line) => {
      const lower = line.toLowerCase();
      return !lower.startsWith("#") && !lower.startsWith("warning:") && !lower.startsWith("==>");
    }) ?? lines[lines.length - 1];

  return preferredLine.slice(0, 600);
}

function shouldUseLocalSkillsUpdateFlow() {
  return appConfig.useLocalSkillsImages;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function shellEscape(value: string) {
  return `'${value.replace(/'/g, `'\"'\"'`)}'`;
}

async function runComposeCommand(instance: InstanceRecord, args: string[], timeoutMs?: number) {
  const composePath = getComposePath(instance);
  return runCommand(appConfig.dockerBin, ["compose", "-f", composePath, ...args], timeoutMs);
}

async function runOpenClawCommand(instance: InstanceRecord, args: string[], timeoutMs = appConfig.memoryCommandTimeoutMs) {
  return runCommand(appConfig.dockerBin, ["exec", instance.containerName, "openclaw", ...args], timeoutMs);
}

async function runContainerShell(instance: InstanceRecord, script: string, timeoutMs = appConfig.memoryCommandTimeoutMs) {
  return runCommand(appConfig.dockerBin, ["exec", instance.containerName, "sh", "-c", script], timeoutMs);
}

function normalizeRuntimeStatus(value: string | undefined): RuntimeStatus {
  switch (value) {
    case "running":
    case "created":
    case "restarting":
    case "exited":
    case "dead":
    case "paused":
      return value;
    default:
      return "unknown";
  }
}

function normalizeHealthStatus(value: string | undefined): HealthStatus {
  switch (value) {
    case "healthy":
    case "unhealthy":
    case "starting":
      return value;
    case undefined:
      return "not_configured";
    default:
      return "unknown";
  }
}

function normalizeOpenClawVersion(output: string) {
  const version = output.trim().split("\n").find((line) => line.trim());
  return version ? version.trim() : null;
}

function summarizeCommandResult(result: RuntimeCommandLog, successMessage: string): RuntimeOperationResult {
  return {
    ok: result.ok,
    message: result.ok ? successMessage : result.stderr.trim() || "Runtime command failed.",
    commands: [result]
  };
}

async function probeGatewayInsideContainer(instance: InstanceRecord): Promise<RuntimeCommandLog> {
  return runCommand(appConfig.dockerBin, [
    "exec",
    instance.containerName,
    "curl",
    "-fsS",
    "--max-time",
    "5",
    `http://127.0.0.1:${appConfig.containerPort}/healthz`
  ]);
}

async function inspectOpenClawVersion(instance: InstanceRecord, status: RuntimeStatus) {
  if (status === "missing" || status === "unknown" || status === "dead" || status === "exited") {
    return null;
  }

  const versionResult = await runCommand(appConfig.dockerBin, ["exec", instance.containerName, "openclaw", "--version"]);
  if (!versionResult.ok) {
    return null;
  }

  return normalizeOpenClawVersion(versionResult.stdout);
}

async function probeGatewayFromNetwork(instance: InstanceRecord): Promise<RuntimeCommandLog> {
  const inspectResult = await runCommand(appConfig.dockerBin, [
    "inspect",
    "-f",
    "{{range.NetworkSettings.Networks}}{{.IPAddress}}{{end}}",
    instance.containerName
  ]);

  if (!inspectResult.ok) {
    return inspectResult;
  }

  const containerIp = inspectResult.stdout.trim();
  if (!containerIp) {
    return {
      command: [appConfig.dockerBin, "inspect", instance.containerName],
      ok: false,
      stdout: inspectResult.stdout,
      stderr: "Container IP is not available yet.",
      exitCode: 1
    };
  }

  return runCommand("curl", [
    "-fsS",
    "--max-time",
    "5",
    `http://${containerIp}:${appConfig.containerPort}/healthz`
  ]);
}

async function waitForReadiness(instance: InstanceRecord): Promise<ReadinessCheck> {
  const deadline = Date.now() + appConfig.readinessTimeoutMs;
  const commands: RuntimeCommandLog[] = [];
  let lastMessage = "Gateway readiness probe did not complete.";

  while (Date.now() < deadline) {
    const inspection = await runtimeService.inspect(instance);
    if (inspection.status !== "running") {
      lastMessage = `Container state: ${inspection.status}`;
      await sleep(appConfig.readinessPollMs);
      continue;
    }

    const internalProbe = await probeGatewayInsideContainer(instance);
    commands.push(internalProbe);
    if (!internalProbe.ok) {
      lastMessage = internalProbe.stderr.trim() || "Gateway is not reachable inside the container yet.";
      await sleep(appConfig.readinessPollMs);
      continue;
    }

    const networkProbe = await probeGatewayFromNetwork(instance);
    commands.push(networkProbe);
    if (networkProbe.ok) {
      return {
        ok: true,
        message: "Gateway is reachable.",
        commands
      };
    }

    return {
      ok: true,
      message: "Gateway is reachable inside the container. Docker-network probe failed, but the runtime is up.",
      commands
    };
  }

  return {
    ok: false,
    message: lastMessage,
    commands
  };
}

async function rebuildLocalSkillsImages(): Promise<RuntimeCommandLog> {
  return runCommand("bash", [appConfig.skillsRebuildScriptPath], appConfig.skillsBuildTimeoutMs);
}

export const runtimeService = {
  async openClawCommand(instance: InstanceRecord, args: string[], timeoutMs?: number) {
    return runOpenClawCommand(instance, args, timeoutMs);
  },

  async shell(instance: InstanceRecord, script: string, timeoutMs?: number) {
    return runContainerShell(instance, script, timeoutMs);
  },

  async create(instance: InstanceRecord): Promise<RuntimeOperationResult> {
    const commands: RuntimeCommandLog[] = [];

    const configResult = await runComposeCommand(instance, ["config", "-q"]);
    commands.push(configResult);
    if (!configResult.ok) {
      return {
        ok: false,
        message: configResult.stderr.trim() || "Compose validation failed.",
        commands
      };
    }

    const upResult = await runComposeCommand(instance, ["up", "-d", "--remove-orphans"]);
    commands.push(upResult);
    if (!upResult.ok) {
      return {
        ok: false,
        message: upResult.stderr.trim() || "Container start failed.",
        commands
      };
    }

    const readiness = await waitForReadiness(instance);
    commands.push(...readiness.commands);
    const inspection = await this.inspect(instance);
    return {
      ok: readiness.ok && (inspection.status === "running" || inspection.status === "created"),
      message:
        readiness.ok && (inspection.status === "running" || inspection.status === "created")
          ? "Container is up and the gateway passed readiness checks."
          : readiness.message || `Container state: ${inspection.status}`,
      commands
    };
  },

  async start(instance: InstanceRecord): Promise<RuntimeOperationResult> {
    const command = await runComposeCommand(instance, ["up", "-d"]);
    if (!command.ok) {
      return summarizeCommandResult(command, "Container start requested.");
    }

    const readiness = await waitForReadiness(instance);
    return {
      ok: readiness.ok,
      message: readiness.ok ? "Container start completed and the gateway is reachable." : readiness.message,
      commands: [command, ...readiness.commands]
    };
  },

  async update(instance: InstanceRecord): Promise<RuntimeOperationResult> {
    const commands: RuntimeCommandLog[] = [];

    if (shouldUseLocalSkillsUpdateFlow()) {
      const rebuildResult = await rebuildLocalSkillsImages();
      commands.push(rebuildResult);
      if (!rebuildResult.ok) {
        return {
          ok: false,
          message: summarizeFailure(rebuildResult, "Local skills image rebuild failed."),
          commands
        };
      }
    } else {
      const pullResult = await runComposeCommand(instance, ["pull"], 15 * 60_000);
      commands.push(pullResult);
      if (!pullResult.ok) {
        return {
          ok: false,
          message: summarizeFailure(pullResult, "Image pull failed."),
          commands
        };
      }
    }

    const upResult = await runComposeCommand(instance, ["up", "-d", "--force-recreate", "--remove-orphans"], 10 * 60_000);
    commands.push(upResult);
    if (!upResult.ok) {
      return {
        ok: false,
        message: summarizeFailure(upResult, "Container update failed."),
        commands
      };
    }

    const readiness = await waitForReadiness(instance);
    return {
      ok: readiness.ok,
      message: readiness.ok
        ? shouldUseLocalSkillsUpdateFlow()
          ? "Local skills images rebuilt and the gateway is reachable."
          : "Image updated and the gateway is reachable."
        : readiness.message,
      commands: [...commands, ...readiness.commands]
    };
  },

  async stop(instance: InstanceRecord): Promise<RuntimeOperationResult> {
    return summarizeCommandResult(await runComposeCommand(instance, ["stop"]), "Container stop requested.");
  },

  async restart(instance: InstanceRecord): Promise<RuntimeOperationResult> {
    const command = await runComposeCommand(instance, ["restart"]);
    if (!command.ok) {
      return summarizeCommandResult(command, "Container restart requested.");
    }

    const readiness = await waitForReadiness(instance);
    return {
      ok: readiness.ok,
      message: readiness.ok ? "Container restart completed and the gateway is reachable." : readiness.message,
      commands: [command, ...readiness.commands]
    };
  },

  async redeploy(instance: InstanceRecord): Promise<RuntimeOperationResult> {
    const command = await runComposeCommand(instance, ["up", "-d", "--force-recreate", "--remove-orphans"]);
    if (!command.ok) {
      return summarizeCommandResult(command, "Container redeploy requested.");
    }

    const readiness = await waitForReadiness(instance);
    return {
      ok: readiness.ok,
      message: readiness.ok ? "Container redeploy completed and the gateway is reachable." : readiness.message,
      commands: [command, ...readiness.commands]
    };
  },

  async remove(instance: InstanceRecord): Promise<RuntimeOperationResult> {
    return summarizeCommandResult(await runComposeCommand(instance, ["down", "--remove-orphans"]), "Runtime removed.");
  },

  async logs(instance: InstanceRecord, tail = 200) {
    const result = await runComposeCommand(instance, ["logs", `--tail=${tail}`, "--no-color"]);
    if (!result.ok) {
      throw new Error(result.stderr.trim() || "Unable to fetch logs.");
    }

    return {
      stdout: result.stdout,
      stderr: result.stderr
    };
  },

  async inspect(instance: InstanceRecord): Promise<RuntimeInspection> {
    try {
      const result = await execFileAsync(appConfig.dockerBin, ["inspect", instance.containerName], { timeout: 30_000 });
      const parsed = JSON.parse(result.stdout) as Array<{
        Created?: string;
        RestartCount?: number;
        State?: {
          Status?: string;
          Health?: {
            Status?: string;
          };
        };
      }>;

      const item = parsed[0];
      if (!item) {
        return { status: "missing", healthStatus: "missing", restartCount: null, createdAt: null, openClawVersion: null };
      }

      const status = normalizeRuntimeStatus(item.State?.Status);

      return {
        status,
        healthStatus: normalizeHealthStatus(item.State?.Health?.Status),
        restartCount: typeof item.RestartCount === "number" ? item.RestartCount : null,
        createdAt: item.Created ?? null,
        openClawVersion: await inspectOpenClawVersion(instance, status)
      };
    } catch {
      return {
        status: "missing",
        healthStatus: "missing",
        restartCount: null,
        createdAt: null,
        openClawVersion: null
      };
    }
  },

  async discoverManagedContainers(): Promise<RuntimeDiscovery[]> {
    const listResult = await runCommand(appConfig.dockerBin, ["ps", "-a", "--format", "{{.Names}}"]);
    if (!listResult.ok) {
      throw new Error(listResult.stderr.trim() || "Unable to list Docker containers.");
    }

    const containerNames = listResult.stdout
      .split("\n")
      .map((item) => item.trim())
      .filter((item) => item.startsWith("openclaw-"));

    const discoveries: RuntimeDiscovery[] = [];

    for (const containerName of containerNames) {
      const inspectResult = await runCommand(appConfig.dockerBin, ["inspect", containerName]);
      if (!inspectResult.ok) {
        continue;
      }

      const parsed = JSON.parse(inspectResult.stdout) as Array<{
        Name?: string;
        Config?: { Labels?: Record<string, string> };
        State?: { Status?: string };
      }>;
      const item = parsed[0];
      if (!item) continue;

      discoveries.push({
        containerName,
        status: normalizeRuntimeStatus(item.State?.Status),
        labels: item.Config?.Labels ?? {}
      });
    }

    return discoveries;
  },

  async installPlugin(instance: InstanceRecord, spec: string, pin = true) {
    return runOpenClawCommand(instance, ["plugins", "install", spec, ...(pin ? ["--pin"] : [])]);
  },

  async updatePlugin(instance: InstanceRecord, pluginId: string) {
    return runOpenClawCommand(instance, ["plugins", "update", pluginId]);
  },

  async pathExists(instance: InstanceRecord, targetPath: string) {
    return runContainerShell(instance, `test -e ${shellEscape(targetPath)}`);
  },

  async installExtensionDependency(instance: InstanceRecord, extensionId: string, spec: string) {
    const extensionPath = `/home/node/.openclaw/extensions/${extensionId}`;
    return runContainerShell(
      instance,
      `cd ${shellEscape(extensionPath)} && npm install --no-save ${shellEscape(spec)}`,
      10 * 60_000
    );
  },

  async readExtensionDependencyVersion(instance: InstanceRecord, extensionId: string, packageName: string) {
    const extensionPath = `/home/node/.openclaw/extensions/${extensionId}`;
    return runContainerShell(
      instance,
      `cd ${shellEscape(extensionPath)} && node -p "JSON.parse(require('fs').readFileSync(require('path').join('node_modules', ...${JSON.stringify(packageName.split("/"))}, 'package.json'), 'utf8')).version"`,
    );
  },

  async enableHook(instance: InstanceRecord, hookId: string) {
    return runOpenClawCommand(instance, ["hooks", "enable", hookId]);
  },

  async memoryStatus(instance: InstanceRecord) {
    return runOpenClawCommand(instance, ["memory", "status", "--json"]);
  },

  async memoryReindex(instance: InstanceRecord) {
    return runOpenClawCommand(instance, ["memory", "index", "--force"]);
  },

  async mem0Stats(instance: InstanceRecord) {
    return runOpenClawCommand(instance, ["mem0", "stats"]);
  }
};
