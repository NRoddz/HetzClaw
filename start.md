# HetzClaw Operator Quickstart

## Core Paths

- App source: `/srv/hetzclaw/app`
- Control-plane data: `/srv/hetzclaw/data/control-plane`
- Managed instances: `/srv/hetzclaw/instances`
- Qdrant data: `/srv/hetzclaw/memory/qdrant`

## Core Commands

Start or update HetzClaw:

```bash
cd /srv/hetzclaw/app/deploy
docker compose --env-file .env -f docker-compose.vps.yml up -d --build
```

Tail HetzClaw logs:

```bash
docker logs -f hetzclaw
```

Check managed instances:

```bash
docker ps
```

Rebuild local skills images:

```bash
/srv/hetzclaw/app/scripts/rebuild-skill-images.sh
```

Verify local skills images:

```bash
/srv/hetzclaw/app/scripts/verify-skill-images.sh
```

## Notes

- Managed OpenClaw instances run in Docker.
- TLS should be handled by Traefik.
- Cron belongs on the host, not inside a managed container.
