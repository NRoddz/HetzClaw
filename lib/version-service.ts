import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { appConfig } from "@/lib/config";
import type { ReconciledInstance, VersionCheckResult } from "@/lib/types";

const execFileAsync = promisify(execFile);

type VersionCacheRecord = VersionCheckResult & {
  image: string;
};

function normalizeVersion(output: string) {
  const line = output
    .split("\n")
    .map((entry) => entry.trim())
    .find(Boolean);
  return line ?? null;
}

function extractVersionParts(value: string | null) {
  if (!value) return null;
  const match = value.match(/(\d+)\.(\d+)\.(\d+)/);
  if (!match) return null;
  return match.slice(1).map((part) => Number(part));
}

function compareVersions(left: string | null, right: string | null) {
  const leftParts = extractVersionParts(left);
  const rightParts = extractVersionParts(right);
  if (!leftParts || !rightParts) return null;

  for (let index = 0; index < Math.max(leftParts.length, rightParts.length); index += 1) {
    const delta = (leftParts[index] ?? 0) - (rightParts[index] ?? 0);
    if (delta !== 0) return delta;
  }

  return 0;
}

function readCache(): VersionCacheRecord | null {
  try {
    const raw = fs.readFileSync(appConfig.versionCachePath, "utf8");
    const parsed = JSON.parse(raw) as VersionCacheRecord;
    if (parsed.image !== appConfig.upstreamGatewayImage) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeCache(record: VersionCacheRecord) {
  fs.mkdirSync(path.dirname(appConfig.versionCachePath), { recursive: true });
  fs.writeFileSync(appConfig.versionCachePath, JSON.stringify(record, null, 2));
}

async function fetchLatestVersion(): Promise<VersionCheckResult> {
  const checkedAt = new Date().toISOString();

  try {
    await execFileAsync(appConfig.dockerBin, ["pull", appConfig.upstreamGatewayImage], {
      timeout: appConfig.versionPullTimeoutMs
    });

    const result = await execFileAsync(
      appConfig.dockerBin,
      ["run", "--rm", "--entrypoint", "openclaw", appConfig.upstreamGatewayImage, "--version"],
      { timeout: appConfig.versionInspectTimeoutMs }
    );

    return {
      latestVersion: normalizeVersion(result.stdout),
      checkedAt,
      error: null
    };
  } catch (error) {
    return {
      latestVersion: null,
      checkedAt,
      error: error instanceof Error ? error.message : "Unable to check latest OpenClaw version."
    };
  }
}

export const versionService = {
  compareVersions,

  async getLatestVersion(forceRefresh = false): Promise<VersionCheckResult> {
    const cached = readCache();
    if (!forceRefresh && cached?.checkedAt) {
      const ageMs = Date.now() - Date.parse(cached.checkedAt);
      if (Number.isFinite(ageMs) && ageMs < appConfig.versionCheckTtlMs) {
        return {
          latestVersion: cached.latestVersion,
          checkedAt: cached.checkedAt,
          error: cached.error
        };
      }
    }

    const fresh = await fetchLatestVersion();
    writeCache({
      ...fresh,
      image: appConfig.upstreamGatewayImage
    });
    return fresh;
  },

  getOutdatedInstances(instances: ReconciledInstance[], latestVersion: string | null) {
    if (!latestVersion) return [];
    return instances.filter((instance) => {
      const comparison = compareVersions(instance.openClawVersion, latestVersion);
      return comparison !== null && comparison < 0;
    });
  }
};
