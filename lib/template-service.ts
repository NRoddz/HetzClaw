import fs from "node:fs";
import path from "node:path";
import { appConfig } from "@/lib/config";
import { ensureDirectoryOwnership, ensureFileOwnership } from "@/lib/fs-ownership";
import type { InstanceRecord } from "@/lib/types";

export function getComposePath(instance: InstanceRecord) {
  return path.join(instance.instancePath, "compose", "docker-compose.yml");
}

export function renderComposeTemplate(instance: InstanceRecord) {
  return `name: openclaw-${instance.name}

services:
  app:
    image: ${appConfig.openclawImage}
    container_name: ${instance.containerName}
    env_file:
      - .env
    restart: unless-stopped
    command: ["node", "openclaw.mjs", "gateway", "--allow-unconfigured", "--bind", "lan", "--port", "${appConfig.containerPort}"]
    volumes:
      - ${instance.instancePath}/data:/home/node/.openclaw
      - ${instance.instancePath}/data/ssh:/home/node/.ssh
      - /var/run/docker.sock:/var/run/docker.sock
    group_add:
      - "${appConfig.dockerSocketGid}"
    healthcheck:
      disable: true
    labels:
      - traefik.enable=true
      - traefik.docker.network=${appConfig.proxyNetwork}
      - traefik.http.routers.${instance.name}.rule=Host(\`${instance.subdomain}\`)
      - traefik.http.routers.${instance.name}.entrypoints=${appConfig.traefikEntrypoint}
      - traefik.http.routers.${instance.name}.tls.certresolver=letsencrypt
      - traefik.http.routers.${instance.name}.middlewares=${appConfig.traefikMiddleware}
      - traefik.http.services.${instance.name}.loadbalancer.server.port=${appConfig.containerPort}
    networks:
      - proxy

networks:
  proxy:
    external: true
    name: ${appConfig.proxyNetwork}
`;
}

function buildSecretRef(envId: string) {
  return { source: "env", provider: "default", id: envId };
}

function buildPluginEnvRef(envId: string) {
  return "${" + envId + "}";
}

function renderInitialConfig(instance: InstanceRecord) {
  const memoryEnabled = Boolean(process.env[appConfig.memoryRemoteApiKeyEnv]);

  return JSON.stringify(
    {
      memory: {
        backend: "builtin"
      },
      plugins: {
        allow: memoryEnabled ? [appConfig.mem0PluginId] : [],
        slots: {
          memory: memoryEnabled ? appConfig.mem0PluginId : "none"
        },
        entries: {
          [appConfig.mem0PluginId]: {
            enabled: memoryEnabled,
            config: {
              mode: "open-source",
              userId: instance.name,
              autoRecall: true,
              autoCapture: true,
              topK: appConfig.memoryTopK,
              searchThreshold: appConfig.memorySearchThreshold,
              customPrompt:
                "Extract durable memory only. Keep preferences, decisions, commitments, constraints, and stable project facts. Exclude secrets, transient chatter, and one-off tool output unless the user explicitly promotes it.",
              oss: {
                embedder: {
                  provider: appConfig.memorySearchProvider,
                  config: {
                    apiKey: buildPluginEnvRef(appConfig.memoryRemoteApiKeyEnv),
                    model: appConfig.memorySearchModel
                  }
                },
                vectorStore: {
                  provider: "qdrant",
                  config: {
                    host: appConfig.memoryQdrantHost,
                    port: appConfig.memoryQdrantPort,
                    collectionName: `openclaw-${instance.name}-mem0`
                  }
                },
                llm: {
                  provider: appConfig.mem0LlmProvider,
                  config: {
                    apiKey: buildPluginEnvRef(appConfig.memoryRemoteApiKeyEnv),
                    model: appConfig.mem0LlmModel
                  }
                },
                historyDbPath: "/home/node/.openclaw/mem0/history.db"
              }
            }
          }
        }
      },
      hooks: {
        internal: {
          entries: {
            "session-memory": {
              enabled: memoryEnabled,
              messages: appConfig.memorySessionHookMessages
            }
          }
        }
      },
      agents: {
        defaults: {
          sandbox: {
            docker: {
              image: appConfig.sandboxCommonImage
            },
            browser: {
              image: appConfig.sandboxBrowserImage
            }
          },
          memorySearch: {
            enabled: memoryEnabled,
            provider: appConfig.memorySearchProvider,
            model: appConfig.memorySearchModel,
            fallback: "none",
            sources: ["memory", "sessions"],
            extraPaths: ["notes", "docs"],
            experimental: {
              sessionMemory: true
            },
            remote: {
              apiKey: buildSecretRef(appConfig.memoryRemoteApiKeyEnv)
            },
            store: {
              driver: "sqlite",
              path: "/home/node/.openclaw/memory-store/{agentId}.sqlite",
              vector: {
                enabled: true
              }
            },
            query: {
              maxResults: appConfig.memorySearchMaxResults,
              minScore: appConfig.memorySearchThreshold
            },
            cache: {
              enabled: true,
              maxEntries: 512
            },
            sync: {
              onSessionStart: true,
              onSearch: true,
              watch: true,
              watchDebounceMs: appConfig.memoryWatchDebounceMs,
              intervalMinutes: 0,
              sessions: {
                deltaBytes: appConfig.memorySessionDeltaBytes,
                deltaMessages: appConfig.memorySessionDeltaMessages
              }
            }
          }
        }
      },
      gateway: {
        controlUi: {
          allowedOrigins: [`https://${instance.subdomain}`],
          enabled: false
        }
      }
    },
    null,
    2
  );
}

function renderWorkspaceMemory(instance: InstanceRecord) {
  return `# Memory

Persistent notes for the \`${instance.name}\` workspace.

- Add durable facts here that should survive across sessions.
- Keep it short, specific, and operational.
`;
}

function renderWorkspaceNotes() {
  return `# Notes

Searchable operator notes for this instance.
`;
}

function renderWorkspaceDocs() {
  return `# Docs

Searchable Markdown reference documents for this instance.
`;
}

export function writeInstanceArtifacts(instance: InstanceRecord) {
  const composePath = getComposePath(instance);
  const composeEnvPath = path.join(instance.instancePath, "compose", ".env");
  const metadataPath = path.join(instance.instancePath, "metadata.json");
  const workspacePath = path.join(instance.instancePath, "data", "workspace");
  const memoryPath = path.join(workspacePath, "MEMORY.md");
  const sessionMemoryPath = path.join(workspacePath, "memory");
  const notesPath = path.join(workspacePath, "notes");
  const docsPath = path.join(workspacePath, "docs");
  const notesReadmePath = path.join(notesPath, "README.md");
  const docsReadmePath = path.join(docsPath, "README.md");
  const nativeStorePath = path.join(instance.instancePath, "data", "memory-store");
  const nativeCachePath = path.join(nativeStorePath, "cache");
  const mem0Path = path.join(instance.instancePath, "data", "mem0");
  const sshPath = path.join(instance.instancePath, "data", "ssh");

  fs.writeFileSync(composePath, renderComposeTemplate(instance));
  ensureFileOwnership(composePath);

  const composeEnvLines: string[] = [];
  const remoteApiKey = process.env[appConfig.memoryRemoteApiKeyEnv];
  if (remoteApiKey) {
    composeEnvLines.push(`${appConfig.memoryRemoteApiKeyEnv}=${remoteApiKey}`);
  }
  fs.writeFileSync(composeEnvPath, composeEnvLines.join("\n") + (composeEnvLines.length ? "\n" : ""));
  ensureFileOwnership(composeEnvPath);

  fs.writeFileSync(
    metadataPath,
    JSON.stringify(
      {
        id: instance.id,
        name: instance.name,
        subdomain: instance.subdomain,
        containerName: instance.containerName,
        instancePath: instance.instancePath,
        configPath: instance.configPath,
        createdAt: instance.createdAt
      },
      null,
      2
    )
  );
  ensureFileOwnership(metadataPath);

  if (!fs.existsSync(instance.configPath)) {
    fs.writeFileSync(instance.configPath, renderInitialConfig(instance));
    ensureFileOwnership(instance.configPath);
  }

  fs.mkdirSync(workspacePath, { recursive: true });
  fs.mkdirSync(sessionMemoryPath, { recursive: true });
  fs.mkdirSync(notesPath, { recursive: true });
  fs.mkdirSync(docsPath, { recursive: true });
  fs.mkdirSync(nativeStorePath, { recursive: true });
  fs.mkdirSync(nativeCachePath, { recursive: true });
  fs.mkdirSync(mem0Path, { recursive: true });
  fs.mkdirSync(sshPath, { recursive: true });
  ensureDirectoryOwnership(workspacePath);
  ensureDirectoryOwnership(sessionMemoryPath);
  ensureDirectoryOwnership(notesPath);
  ensureDirectoryOwnership(docsPath);
  ensureDirectoryOwnership(nativeStorePath);
  ensureDirectoryOwnership(nativeCachePath);
  ensureDirectoryOwnership(mem0Path);
  ensureDirectoryOwnership(sshPath);

  if (!fs.existsSync(memoryPath)) {
    fs.writeFileSync(memoryPath, renderWorkspaceMemory(instance));
    ensureFileOwnership(memoryPath);
  }

  if (!fs.existsSync(notesReadmePath)) {
    fs.writeFileSync(notesReadmePath, renderWorkspaceNotes());
    ensureFileOwnership(notesReadmePath);
  }

  if (!fs.existsSync(docsReadmePath)) {
    fs.writeFileSync(docsReadmePath, renderWorkspaceDocs());
    ensureFileOwnership(docsReadmePath);
  }

  return { composePath, metadataPath };
}
