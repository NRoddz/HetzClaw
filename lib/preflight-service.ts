import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { ZodError } from "zod";
import { appConfig } from "@/lib/config";
import { instanceRepository } from "@/lib/repository";
import { renderComposeTemplate } from "@/lib/template-service";
import { createInstanceSchema } from "@/lib/validation";
import type { CreateInstanceInput, InstanceRecord, PreflightCheck, PreflightResult } from "@/lib/types";

const execFileAsync = promisify(execFile);

function candidateFromInput(input: CreateInstanceInput): InstanceRecord {
  const instancePath = path.join(appConfig.instancesRoot, input.name);
  return {
    id: "preflight",
    name: input.name,
    subdomain: input.subdomain,
    status: "creating",
    desiredStatus: "running",
    runtimeStatus: "unknown",
    healthStatus: "unknown",
    driftStatus: "unknown",
    containerName: `openclaw-${input.name}`,
    instancePath,
    configPath: path.join(instancePath, "data", "openclaw.json"),
    createdAt: new Date(0).toISOString(),
    updatedAt: new Date(0).toISOString(),
    lastReconciledAt: null,
    lastActionId: null,
    notes: input.notes?.trim() || null,
    lastError: null,
    onboardingStatus: "not_started",
    onboardingNote: null,
    onboardingUpdatedAt: null,
    templateVersion: appConfig.templateVersion,
    configRevision: 1,
    memoryMode: "hybrid",
    memoryStatus: "not_configured",
    memoryBackend: "memory-core+mem0",
    memoryCollectionName: `openclaw-${input.name}-mem0`,
    memoryLastSyncedAt: null,
    memoryLastError: null
  };
}

async function checkDockerAvailable(): Promise<PreflightCheck> {
  try {
    await execFileAsync(appConfig.dockerBin, ["version", "--format", "{{.Server.Version}}"], { timeout: 15_000 });
    return { name: "docker_available", ok: true, message: "Docker is reachable." };
  } catch (error) {
    return {
      name: "docker_available",
      ok: false,
      message: error instanceof Error ? error.message : "Docker is not reachable."
    };
  }
}

async function checkDockerNetwork(): Promise<PreflightCheck> {
  try {
    await execFileAsync(appConfig.dockerBin, ["network", "inspect", appConfig.proxyNetwork], { timeout: 15_000 });
    return { name: "docker_network", ok: true, message: `Docker network '${appConfig.proxyNetwork}' exists.` };
  } catch {
    return {
      name: "docker_network",
      ok: false,
      message: `Docker network '${appConfig.proxyNetwork}' is missing.`
    };
  }
}

export async function runPreflight(input: CreateInstanceInput): Promise<PreflightResult> {
  const checks: PreflightCheck[] = [];

  let parsed: CreateInstanceInput;
  try {
    parsed = createInstanceSchema.parse(input);
    checks.push({ name: "input_valid", ok: true, message: "Input format is valid." });
  } catch (error) {
    const message =
      error instanceof ZodError
        ? error.issues.map((issue) => issue.message).join(" ")
        : error instanceof Error
          ? error.message
          : "Invalid input.";

    checks.push({ name: "input_valid", ok: false, message });
    return { ok: false, checks };
  }

  checks.push({
    name: "name_available",
    ok: !instanceRepository.findByName(parsed.name),
    message: instanceRepository.findByName(parsed.name) ? "Instance name already exists." : "Instance name is available."
  });

  checks.push({
    name: "subdomain_available",
    ok: !instanceRepository.findBySubdomain(parsed.subdomain),
    message: instanceRepository.findBySubdomain(parsed.subdomain) ? "Subdomain already exists." : "Subdomain is available."
  });

  const instancePath = path.join(appConfig.instancesRoot, parsed.name);
  checks.push({
    name: "path_available",
    ok: !fs.existsSync(instancePath),
    message: fs.existsSync(instancePath) ? `Instance path already exists: ${instancePath}` : `Instance path is free: ${instancePath}`
  });

  try {
    const writableTarget = fs.existsSync(appConfig.instancesRoot)
      ? appConfig.instancesRoot
      : path.dirname(appConfig.instancesRoot);
    fs.accessSync(writableTarget, fs.constants.W_OK);
    checks.push({
      name: "instances_root_writable",
      ok: true,
      message: `Instances root is writable: ${writableTarget}`
    });
  } catch {
    checks.push({
      name: "instances_root_writable",
      ok: false,
      message: `Instances root is not writable: ${appConfig.instancesRoot}`
    });
  }

  const candidate = candidateFromInput(parsed);
  try {
    const rendered = renderComposeTemplate(candidate);
    const ok = rendered.includes(candidate.subdomain) && rendered.includes(candidate.containerName);
    checks.push({
      name: "template_render",
      ok,
      message: ok ? "Template renders expected instance values." : "Rendered template is missing expected values."
    });
  } catch (error) {
    checks.push({
      name: "template_render",
      ok: false,
      message: error instanceof Error ? error.message : "Template rendering failed."
    });
  }

  checks.push(await checkDockerAvailable());
  checks.push(await checkDockerNetwork());

  return {
    ok: checks.every((check) => check.ok),
    checks
  };
}
