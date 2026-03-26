# Tools And Runbooks

This file is the practical runbook for operators and agents working on a HetzClaw deployment.

## Recommended Host Layout

- Base path: `/srv/hetzclaw`
- App source: `/srv/hetzclaw/app`
- Control-plane data: `/srv/hetzclaw/data/control-plane`
- Managed instances: `/srv/hetzclaw/instances`
- Qdrant storage: `/srv/hetzclaw/memory/qdrant`

## Standard Command Patterns

Run OpenClaw commands inside a managed instance container:

```bash
docker exec -i <instance-container> openclaw <args>
docker exec -i <instance-container> sh -c '<shell-command>'
```

Examples:

```bash
docker exec -it openclaw-main openclaw --version
docker exec -it openclaw-main openclaw gateway health
docker exec -it openclaw-main openclaw onboard --no-install-daemon
docker exec -it openclaw-main sh -c 'echo $PATH && npm config get prefix && go version'
```

## Docker Operations

Check running containers:

```bash
docker ps
```

Tail a managed instance:

```bash
docker logs -f openclaw-main
```

Tail HetzClaw:

```bash
docker logs -f hetzclaw
```

Restart a managed instance:

```bash
docker compose -f /srv/hetzclaw/instances/main/compose/docker-compose.yml restart
```

Recreate a managed instance:

```bash
docker compose -f /srv/hetzclaw/instances/main/compose/docker-compose.yml up -d --force-recreate --remove-orphans
```

Rebuild local skills images:

```bash
/srv/hetzclaw/app/scripts/rebuild-skill-images.sh
```

Verify local skills images:

```bash
/srv/hetzclaw/app/scripts/verify-skill-images.sh
```

## Scheduling And Cron

Cron belongs on the VPS host, not inside a managed container.

Host cron pattern:

```cron
*/30 * * * * docker exec -i openclaw-main sh -c 'your-command-here'
```

If an agent cannot install host cron directly from the current execution context, it should provide the exact host cron line rather than claiming cron is unsupported.

## Production Deploy With SSL

In this stack, "deploy with SSL" means:

1. Run the service in Docker
2. Attach it to the shared `proxy` network
3. Add Traefik labels
4. Let Traefik obtain and serve the certificate

Do not:

- run Certbot inside the app container
- terminate TLS inside the app
- expose random public ports directly

### Compose Example

```yaml
services:
  myapp:
    image: myapp:latest
    container_name: myapp
    restart: unless-stopped
    networks:
      - proxy
    labels:
      - traefik.enable=true
      - traefik.docker.network=proxy
      - traefik.http.routers.myapp.rule=Host(`app.example.com`)
      - traefik.http.routers.myapp.entrypoints=websecure
      - traefik.http.routers.myapp.tls.certresolver=letsencrypt
      - traefik.http.services.myapp.loadbalancer.server.port=3000

networks:
  proxy:
    external: true
```

Protected variant:

```yaml
      - traefik.http.routers.myapp.middlewares=legacy-auth@file
```

## OpenClaw-Specific Notes

- `oc update` is not the correct update path in this Docker deployment.
- OpenClaw updates should be done by rebuilding the local skills images and recreating the instance container.
- HetzClaw already wraps that flow for managed instances.
