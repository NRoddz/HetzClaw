# Deploy HetzClaw On A VPS

This guide assumes:

- Docker is installed on the host
- Traefik already exists and manages HTTPS
- a shared Docker network named `proxy` already exists

## Recommended Layout

```bash
/srv/hetzclaw/
  app/
  data/
    control-plane/
  instances/
  memory/
    qdrant/
```

## 1. Clone The Repo

```bash
mkdir -p /srv/hetzclaw
git clone https://github.com/<your-org>/HetzClaw.git /srv/hetzclaw/app
cd /srv/hetzclaw/app
```

## 2. Create Required Directories

```bash
mkdir -p /srv/hetzclaw/data/control-plane
mkdir -p /srv/hetzclaw/instances
mkdir -p /srv/hetzclaw/memory/qdrant
```

## 3. Configure Environment

```bash
cd /srv/hetzclaw/app
cp deploy/.env.example deploy/.env
export OPENCLAW_DOCKER_GID=$(stat -c %g /var/run/docker.sock)
```

Edit `deploy/.env` and set:

- `OPENCLAW_ADMIN_HOST`
- `OPENCLAW_ADMIN_DATA_DIR`
- `OPENCLAW_INSTANCES_ROOT`
- `OPENCLAW_DOCKER_GID`
- `GOOGLE_API_KEY` if you want native memory and Mem0 embeddings enabled

## 4. First Deploy

```bash
cd /srv/hetzclaw/app/deploy
docker compose --env-file .env -f docker-compose.vps.yml up -d --build
```

## 5. Update After Code Changes

```bash
cd /srv/hetzclaw/app/deploy
docker compose --env-file .env -f docker-compose.vps.yml up -d --build
```

## 6. Rebuild Local Skills Images

```bash
/srv/hetzclaw/app/scripts/rebuild-skill-images.sh
```

## 7. Verify Local Skills Images

```bash
/srv/hetzclaw/app/scripts/verify-skill-images.sh
```

## Logs

```bash
cd /srv/hetzclaw/app/deploy
docker compose --env-file .env -f docker-compose.vps.yml logs -f hetzclaw
```

## Important Mounts

- `/srv/hetzclaw:/srv/hetzclaw`
- `/var/run/docker.sock:/var/run/docker.sock`
- `${OPENCLAW_ADMIN_DATA_DIR}:/app/data`

## Important Env Values

- `OPENCLAW_IMAGE=openclaw-gateway-skills:latest`
- `OPENCLAW_UPSTREAM_GATEWAY_IMAGE=ghcr.io/openclaw/openclaw:latest`
- `OPENCLAW_SANDBOX_COMMON_IMAGE=openclaw-sandbox-common-skills:latest`
- `OPENCLAW_SANDBOX_BROWSER_IMAGE=openclaw-sandbox-browser-skills:latest`
- `OPENCLAW_DOCKER_GID=$(stat -c %g /var/run/docker.sock)`

## Security Notes

- This container manages host Docker workloads via the Docker socket.
- Keep HetzClaw behind your existing auth layer.
- Do not expose the control plane without authentication.
- Use Traefik for TLS termination; do not terminate TLS inside the app container.
