import fs from "node:fs";
import { appConfig } from "@/lib/config";

function applyToPath(targetPath: string, mode: number) {
  fs.chownSync(targetPath, appConfig.instanceOwnerUid, appConfig.instanceOwnerGid);
  fs.chmodSync(targetPath, mode);
}

export function ensureDirectoryOwnership(targetPath: string) {
  applyToPath(targetPath, appConfig.instanceDirectoryMode);
}

export function ensureFileOwnership(targetPath: string) {
  applyToPath(targetPath, appConfig.instanceFileMode);
}
