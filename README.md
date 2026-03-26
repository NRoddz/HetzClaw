<p align="center">
  <img src="./public/hetzclaw-workspace.png" alt="HetzClaw instance workspace" width="1000" />
</p>

<p align="center">
  <img src="./public/hetzclaw-fleet.png" alt="HetzClaw fleet operations" width="1000" />
</p>

# HetzClaw

HetzClaw is a self-hosted control plane for running and operating multiple OpenClaw or Clawbot agents on the same VPS.

It gives you one place to provision instances, inspect drift, edit mounted config, review action history, import existing runtimes, manage persistent memory, and roll forward to newer OpenClaw releases without dropping into raw Docker for every task.

## What It Does

- Multi-instance lifecycle management
  - create, start, stop, restart, redeploy, update, delete
- Fleet visibility
  - runtime status, drift, version tracking, memory health, onboarding status
- Import existing runtimes
  - discover OpenClaw directories and orphaned containers, then adopt them into the control plane
- Config and logs
  - mounted `openclaw.json` editor, validation, restore flows, and log access
- Memory operations
  - native memory status, Mem0 repair, reindex, export, reset session memory, reset long-term memory
- Safer upgrades
  - rebuild local skill-ready images and recreate managed instances through one tracked action
- Docker-first deployment
  - designed for one VPS with Traefik, Docker, and isolated per-instance compose stacks

## Architecture

HetzClaw is a Next.js application backed by SQLite.

- App: Next.js / React / TypeScript
- State store: SQLite via `better-sqlite3`
- Runtime orchestration: host Docker CLI
- Instance model: one generated compose stack per managed instance
- Public ingress: Traefik on a shared `proxy` network
- Optional memory layer: OpenClaw native memory plus Mem0 OSS with Qdrant

The control plane itself does not replace OpenClaw. It wraps a predictable deployment model around it.

## Screenshots

![HetzClaw fleet dashboard](./control-panel-dashboard-current.png)

## Repository Layout

- `app/`: Next.js app routes and API handlers
- `components/`: reusable UI shell and design system pieces
- `lib/`: control-plane services for reconciliation, runtime actions, templates, memory, versions, and validation
- `db/`: SQLite schema
- `scripts/`: database bootstrap and local image build helpers
- `deploy/`: VPS deployment compose file and deployment guide
- `skills-images/`: Dockerfiles for gateway and sandbox images with extra tooling

## Requirements

- Node.js 22+
- npm 10+
- Docker
- A Docker network named `proxy`
- Traefik configured to terminate TLS with Let's Encrypt
- A VPS path layout such as:
  - `/srv/hetzclaw/app`
  - `/srv/hetzclaw/data/control-plane`
  - `/srv/hetzclaw/instances`
  - `/srv/hetzclaw/memory/qdrant`

## Local Development

```bash
npm install
npm run db:init
npm run dev
```

By default, local development stores instance data under `./data/instances`.

Open [http://localhost:3000](http://localhost:3000) after the app starts.

## Quick VPS Install

### 1. Clone the repo

```bash
mkdir -p /srv/hetzclaw
git clone https://github.com/<your-org>/HetzClaw.git /srv/hetzclaw/app
cd /srv/hetzclaw/app
```

### 2. Prepare directories

```bash
mkdir -p /srv/hetzclaw/data/control-plane
mkdir -p /srv/hetzclaw/instances
mkdir -p /srv/hetzclaw/memory/qdrant
```

### 3. Configure environment

```bash
cp deploy/.env.example deploy/.env
export OPENCLAW_DOCKER_GID=$(stat -c %g /var/run/docker.sock)
```

Edit `deploy/.env` and set at least:

- `OPENCLAW_ADMIN_HOST`
- `OPENCLAW_ADMIN_DATA_DIR`
- `OPENCLAW_INSTANCES_ROOT`
- `OPENCLAW_DOCKER_GID`
- `GOOGLE_API_KEY` if you want memory embeddings enabled

### 4. Start HetzClaw

```bash
cd /srv/hetzclaw/app/deploy
docker compose --env-file .env -f docker-compose.vps.yml up -d --build
```

### 5. Open the UI

Visit the host configured in `OPENCLAW_ADMIN_HOST`.

## Recommended Defaults

These are the defaults expected by the repo examples:

```bash
OPENCLAW_ADMIN_DATA_DIR=/srv/hetzclaw/data/control-plane
OPENCLAW_INSTANCES_ROOT=/srv/hetzclaw/instances
OPENCLAW_SKILLS_REBUILD_SCRIPT=/srv/hetzclaw/app/scripts/rebuild-skill-images.sh
OPENCLAW_MEMORY_QDRANT_HOST=hetzclaw-qdrant
```

## Memory Stack

HetzClaw supports a hybrid memory model:

- native OpenClaw memory stays primary
- Mem0 adds long-term capture and recall
- Qdrant stores vector state for Mem0

Current defaults are set up for Gemini embeddings:

- native memory provider: Gemini
- native embedding model: `gemini-embedding-2-preview`
- Mem0 LLM: `gemini-2.0-flash`

If no embedding API key is configured, the control plane keeps memory in a safe degraded or disabled state rather than pretending it is healthy.

## Typical Operator Workflows

### Create a new instance

1. Open the fleet view
2. Fill in instance name and subdomain
3. Run preflight checks
4. Create the instance
5. Complete onboarding in the instance workspace

### Update OpenClaw

Use the built-in `Update OpenClaw` action from the instance panel. HetzClaw will:

1. rebuild local skill-aware images
2. recreate the managed container
3. wait for gateway readiness
4. record the action output in history

### Repair memory

Use the `Memory` panel to:

- repair plugin installation
- reindex native memory
- export memory state
- clear session memory
- reset long-term memory

## Deployment Notes

- Public services should stay behind Traefik on the shared `proxy` network
- TLS should be handled only by Traefik
- Managed OpenClaw instances should remain isolated per compose stack
- Docker socket access is powerful; keep the HetzClaw UI behind auth

Detailed deployment steps live in [deploy/DEPLOY.md](./deploy/DEPLOY.md).

## Development Notes

Useful commands:

```bash
npm run dev
npm run build
npm run db:init
npm run db:migrate
```

## License

MIT. See [LICENSE](./LICENSE).
