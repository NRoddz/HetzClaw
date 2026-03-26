import fs from "node:fs";
import path from "node:path";
import { appConfig } from "@/lib/config";
import { auditEventRepository, instanceRepository } from "@/lib/repository";
import { runtimeService } from "@/lib/runtime-service";
import type { ImportCandidate, OnboardingStatus, RuntimeDiscovery } from "@/lib/types";

function getContainerNameFromDirectory(name: string) {
  return `openclaw-${name}`;
}

function extractSubdomainFromCompose(composePath: string): string | null {
  if (!fs.existsSync(composePath)) return null;
  const content = fs.readFileSync(composePath, "utf8");
  const match = content.match(/Host\(`([^`]+)`\)/);
  return match?.[1] ?? null;
}

function readMetadata(metadataPath: string): Partial<{ name: string; subdomain: string; containerName: string; createdAt: string }> {
  if (!fs.existsSync(metadataPath)) return {};

  try {
    const parsed = JSON.parse(fs.readFileSync(metadataPath, "utf8")) as Record<string, unknown>;
    return {
      name: typeof parsed.name === "string" ? parsed.name : undefined,
      subdomain: typeof parsed.subdomain === "string" ? parsed.subdomain : undefined,
      containerName: typeof parsed.containerName === "string" ? parsed.containerName : undefined,
      createdAt: typeof parsed.createdAt === "string" ? parsed.createdAt : undefined
    };
  } catch {
    return {};
  }
}

function classifyCandidate(input: {
  name: string;
  subdomain: string | null;
  containerName: string;
  instancePath: string;
  configPath: string;
  composePath: string;
  metadataPath: string;
  runtimeStatus: ImportCandidate["runtimeStatus"];
}): ImportCandidate {
  const issues: string[] = [];
  const existingByName = instanceRepository.findByName(input.name);
  const existingBySubdomain = input.subdomain ? instanceRepository.findBySubdomain(input.subdomain) : null;
  const existingByContainer = instanceRepository.findByContainerName(input.containerName);

  if (!fs.existsSync(input.instancePath)) issues.push("Instance directory is missing.");
  if (!fs.existsSync(input.composePath)) issues.push("Compose file is missing.");
  if (!fs.existsSync(input.configPath)) issues.push("Config file is missing.");
  if (!input.subdomain) issues.push("Subdomain could not be derived from metadata or compose labels.");

  let status: ImportCandidate["status"] = "ready";
  let reason = "Candidate is ready to import.";

  if (existingByName || existingBySubdomain || existingByContainer) {
    status = "already_registered";
    reason = "This instance already exists in the admin database.";
  } else if (!input.subdomain || !fs.existsSync(input.composePath) || !fs.existsSync(input.configPath)) {
    status = "incomplete";
    reason = "Required instance artifacts are missing or incomplete.";
  }

  return {
    key: input.name,
    name: input.name,
    subdomain: input.subdomain,
    containerName: input.containerName,
    instancePath: input.instancePath,
    configPath: input.configPath,
    composePath: input.composePath,
    metadataPath: input.metadataPath,
    status,
    reason,
    runtimeStatus: input.runtimeStatus,
    issues
  };
}

function buildDirectoryCandidates(discoveries: RuntimeDiscovery[]) {
  const byContainer = new Map(discoveries.map((item) => [item.containerName, item]));
  const directories = fs.existsSync(appConfig.instancesRoot)
    ? fs.readdirSync(appConfig.instancesRoot, { withFileTypes: true }).filter((entry) => entry.isDirectory())
    : [];

  return directories.map((entry) => {
    const instancePath = path.join(appConfig.instancesRoot, entry.name);
    const metadataPath = path.join(instancePath, "metadata.json");
    const composePath = path.join(instancePath, "compose", "docker-compose.yml");
    const configPath = path.join(instancePath, "data", "openclaw.json");
    const metadata = readMetadata(metadataPath);
    const containerName = metadata.containerName ?? getContainerNameFromDirectory(entry.name);
    const discovery = byContainer.get(containerName);
    const subdomain = metadata.subdomain ?? extractSubdomainFromCompose(composePath);

    return classifyCandidate({
      name: metadata.name ?? entry.name,
      subdomain,
      containerName,
      instancePath,
      configPath,
      composePath,
      metadataPath,
      runtimeStatus: discovery?.status ?? "missing"
    });
  });
}

function buildRuntimeOnlyCandidates(discoveries: RuntimeDiscovery[], knownNames: Set<string>) {
  return discoveries
    .filter((item) => !knownNames.has(item.containerName.replace(/^openclaw-/, "")))
    .map((item) => {
      const name = item.containerName.replace(/^openclaw-/, "");
      const instancePath = path.join(appConfig.instancesRoot, name);
      const metadataPath = path.join(instancePath, "metadata.json");
      const composePath = path.join(instancePath, "compose", "docker-compose.yml");
      const configPath = path.join(instancePath, "data", "openclaw.json");
      const metadata = readMetadata(metadataPath);
      const subdomain = metadata.subdomain ?? item.labels[`traefik.http.routers.${name}.rule`]?.match(/Host\(`([^`]+)`\)/)?.[1] ?? null;

      return classifyCandidate({
        name,
        subdomain,
        containerName: item.containerName,
        instancePath,
        configPath,
        composePath,
        metadataPath,
        runtimeStatus: item.status
      });
    });
}

export const importService = {
  async discover(): Promise<ImportCandidate[]> {
    const discoveries = await runtimeService.discoverManagedContainers();
    const directoryCandidates = buildDirectoryCandidates(discoveries);
    const runtimeOnlyCandidates = buildRuntimeOnlyCandidates(discoveries, new Set(directoryCandidates.map((item) => item.name)));

    return [...directoryCandidates, ...runtimeOnlyCandidates].sort((left, right) => left.name.localeCompare(right.name));
  },

  async importCandidate(key: string) {
    const candidates = await this.discover();
    const candidate = candidates.find((item) => item.key === key);

    if (!candidate) {
      throw new Error("Import candidate not found.");
    }

    if (candidate.status !== "ready") {
      throw new Error(candidate.reason);
    }

    const metadata = readMetadata(candidate.metadataPath);
    const instance = instanceRepository.importExisting({
      name: candidate.name,
      subdomain: candidate.subdomain!,
      containerName: candidate.containerName,
      instancePath: candidate.instancePath,
      configPath: candidate.configPath,
      notes: "Imported from admin UI.",
      createdAt: metadata.createdAt,
      onboardingStatus: "needs_manual_onboarding" as OnboardingStatus
    });

    auditEventRepository.create({
      eventType: "import_instance",
      instanceId: instance.id,
      actor: "system",
      result: "success",
      detailsJson: JSON.stringify({ candidateKey: key, containerName: candidate.containerName })
    });

    return instance;
  }
};
