# Agent Runtime Rules

This repository manages a HetzClaw control plane deployed on a VPS with Docker.

## Runtime Model

- The production server is a VPS, not a single sandbox container.
- Managed OpenClaw runtimes run in Docker.
- Public ingress and TLS are handled by Traefik.

## Command Model

- Run OpenClaw CLI commands inside a managed instance container:
  - `docker exec -i <instance-container> openclaw ...`
  - `docker exec -i <instance-container> sh -c '...'`
- Use Docker or the HetzClaw UI for lifecycle operations:
  - start
  - stop
  - restart
  - redeploy
  - update
- Do not use `openclaw gateway install`, `openclaw gateway start`, or `openclaw gateway restart` in this deployment model.
- For onboarding inside a container, use:
  - `openclaw onboard --no-install-daemon`

## Scheduling Rules

- Do not assume cron or systemd jobs should be created inside a managed container.
- Recurring automation belongs on the VPS host.
- Host cron jobs should call into containers with `docker exec`.
- If the current execution context cannot install host cron directly, provide the exact host cron entry or use an application-level fallback.

## Production Deploy Rules

- Public services must be deployed behind Traefik on the shared `proxy` Docker network.
- TLS must be terminated by Traefik with Let's Encrypt.
- Do not install Certbot or manage certificates inside app containers.
- App containers should expose only their internal service port.

## Safety Rules

- Treat Docker access as production-level access.
- Prefer the existing compose files, scripts, and documented runbooks over inventing new deployment patterns.
- If host maintenance is needed, use explicit host commands or scripts; do not assume container-local tooling controls the host OS.

## Operator Docs

- Use `TOOLS.md` in this repo for command patterns, paths, cron examples, and Traefik deployment guidance.
