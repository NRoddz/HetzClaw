# OpenClaw Multi-Instance Admin UI MVP Spec

## Goal
Build a small internal admin UI that allows an operator to create and manage multiple OpenClaw instances on one VPS using Docker-based templates.

The MVP is for a single trusted operator, not a public multi-tenant SaaS.

## Primary Outcome
The operator can:
- create a new OpenClaw instance from a form
- see existing instances and their status
- start, stop, restart, and delete instances
- access logs and key file paths
- keep instance creation predictable and reproducible

## Non-Goals
The MVP will not include:
- multi-user roles and permissions
- billing
- arbitrary docker controls
- in-browser terminal
- visual compose editing
- backup orchestration
- automatic rollback
- advanced monitoring
- public self-service signup

## Users
Single internal operator.

## Core Principles
- Docker remains the source of runtime isolation.
- Each OpenClaw instance is created from one canonical template.
- The UI does not allow arbitrary shell execution.
- All instance metadata is stored in a small local database.
- The UI acts as an orchestration layer, not a replacement for Docker.

## MVP Features

### 1. Instance List
The dashboard shows all known instances with:
- instance name
- subdomain
- status
- created date
- container name
- main data path
- quick actions

Statuses:
- `creating`
- `running`
- `stopped`
- `failed`
- `deleting`

### 2. Create Instance
The operator can create a new instance from a form.

Inputs:
- instance name
- subdomain
- optional notes

Validation:
- instance name must be unique
- subdomain must be unique
- instance name must be safe for filesystem and Docker naming
- subdomain must match approved DNS/domain rules

On create, the backend will:
- create instance directory structure
- generate per-instance config files from template
- generate compose fragment or service definition
- register metadata in database
- run Docker deployment command
- verify container health
- mark instance status accordingly

### 3. Instance Detail View
Each instance page shows:
- basic metadata
- status
- container name
- created timestamp
- domain URL
- mounted data path
- config path
- last deployment result
- latest logs snippet

### 4. Lifecycle Actions
Per instance actions:
- start
- stop
- restart
- redeploy
- delete

Delete behavior:
- explicit confirmation required
- remove container/service
- optionally preserve files in MVP by default
- mark instance as deleted in metadata or remove record based on implementation choice

Recommended MVP behavior:
- stop and remove runtime
- preserve instance data folder
- require separate manual cleanup for destructive deletion

### 5. Logs View
The UI shows recent logs for one instance.

MVP scope:
- fetch last N lines from Docker logs
- manual refresh button
- no streaming required initially

### 6. File/Path Visibility
The UI shows useful paths, not a full editor.

Display:
- instance root path
- config file path
- data folder path
- compose/service file path if applicable

Optional action:
- copy path

### 7. Onboarding Status Placeholder
Because OpenClaw onboarding may require CLI-driven steps, the UI should show:
- `not started`
- `needs manual onboarding`
- `configured`

The MVP does not need to execute the full onboarding flow in-browser.

## Proposed Architecture

### Frontend
Suggested stack:
- Next.js app router or similar lightweight web app
- simple server-rendered admin screens
- minimal JS-heavy behavior

Reason:
- quick to build
- easy form handling
- easy internal deployment

### Backend
The backend should expose a narrow internal API for:
- listing instances
- creating an instance
- lifecycle actions
- reading logs

The backend should:
- read/write local metadata DB
- generate config from templates
- execute a constrained set of Docker and filesystem operations

### Database
Use SQLite for MVP.

Suggested table: `instances`
- `id`
- `name`
- `subdomain`
- `status`
- `container_name`
- `instance_path`
- `config_path`
- `created_at`
- `updated_at`
- `notes`
- `last_error`
- `onboarding_status`

### Runtime Model
Each instance should map to:
- one dedicated data directory
- one dedicated config file set
- one container or compose service definition
- one routed hostname via Traefik

Recommended naming convention:
- container: `openclaw-<instance-name>`
- folder: `/srv/openclaw-platform/instances/<instance-name>`
- domain: `<instance-name>.yourdomain.com` or configured subdomain

## Filesystem Layout
Suggested server layout:
```text
/srv/openclaw-platform/
  infra/
  instances/
    main/
    client-a/
    client-b/
  templates/
    openclaw-instance/
  admin-ui/
  data/
    admin.db
```

Per-instance structure:
```text
/srv/openclaw-platform/instances/<instance-name>/
  data/
  env/
  logs/
  compose/
  metadata.json
```

## Template Strategy
Use one canonical instance template.

Template contains:
- image name
- mounted paths
- required environment variables
- Traefik labels
- health check expectations

The UI should only substitute approved variables such as:
- instance name
- subdomain
- data path
- container name

Do not allow freeform template editing in the MVP.

## API Draft

### `GET /api/instances`
Returns all instances.

### `POST /api/instances`
Creates a new instance.

Payload:
```json
{
  "name": "client-a",
  "subdomain": "agent-a.example.com",
  "notes": "optional"
}
```

### `GET /api/instances/:id`
Returns instance details.

### `POST /api/instances/:id/start`
Starts the instance.

### `POST /api/instances/:id/stop`
Stops the instance.

### `POST /api/instances/:id/restart`
Restarts the instance.

### `POST /api/instances/:id/redeploy`
Redeploys from known config.

### `DELETE /api/instances/:id`
Deletes the runtime after confirmation.

### `GET /api/instances/:id/logs`
Returns recent logs.

## Backend Command Model
The backend may run only a fixed set of operations:
- create directories
- write generated config files
- run `docker compose up -d`
- run `docker start`
- run `docker stop`
- run `docker restart`
- run `docker logs --tail N`
- run `docker rm` when deleting

No arbitrary shell commands from user input.

## Security Requirements
Even for an internal tool, minimum controls are required.

### Auth
MVP options:
- reuse existing basic auth layer via Traefik
- optionally add one app-level password later

### Input Safety
- sanitize instance names
- sanitize subdomains
- never interpolate raw user input into shell strings
- prefer argument arrays if implemented in Node child process APIs

### Access Scope
- UI is internal/admin only
- not exposed for public signup or public APIs

### Secrets
- do not display sensitive tokens unnecessarily
- if secrets are stored, keep them in server-side files only
- redact secret values in logs and UI where possible

## Failure Handling
The UI must capture and surface:
- validation errors
- Docker deployment failure
- hostname collision
- missing template files
- container unhealthy after creation

On failure during create:
- mark instance as `failed`
- preserve generated files for debugging
- show last error in UI

## Observability
MVP observability is simple.

Track:
- create action result
- last deployment timestamp
- last error
- current container status

Optional later:
- health polling
- audit events
- metrics dashboard

## UX Requirements
The UI should be simple and operationally clear.

Screens:
- login gate or basic auth only
- dashboard list
- create instance form
- instance detail page
- delete confirmation dialog

UI behavior:
- fast page loads
- clear status badges
- dangerous actions visually distinct
- direct links to instance URLs
- direct display of server paths for terminal use

## Deletion Policy
MVP deletion should be conservative.

Default behavior:
- stop container
- remove container/service definition from runtime
- preserve data directory on disk
- mark record as deleted or archive it

Hard delete can be a later feature.

## Assumptions
- Docker and Traefik are already running on the VPS.
- DNS for desired subdomains points to the server.
- OpenClaw can run one instance per isolated container/data path.
- Manual onboarding may still be needed through CLI.

## Risks
- OpenClaw onboarding may not be fully automatable.
- Some instance-specific config may require manual adjustment.
- Domain and certificate provisioning can fail if DNS is missing.
- Docker label generation can become hard to maintain if not templated cleanly.

## MVP Acceptance Criteria
The MVP is complete when:
- an operator can create a new instance from the UI
- the instance gets a dedicated folder and runtime definition
- the instance appears in the list with status
- the operator can start, stop, restart, and delete the runtime
- the operator can view recent logs
- the operator can see the instance domain and key file paths
- failed deployments are visible with an error message

## Recommended Build Plan

### Phase 1
- create project scaffold
- create SQLite schema
- build instance list page
- build create-instance form

### Phase 2
- implement template generation
- implement Docker create/start/stop/restart flows
- implement instance details page

### Phase 3
- implement logs endpoint
- implement delete flow
- add validation and error handling

### Phase 4
- deploy behind existing Traefik/basic auth
- test end-to-end on VPS
- create one test instance and verify manual onboarding flow

## Suggested Future Enhancements
- onboarding wizard
- per-instance secrets management
- backups and restore
- update/upgrade workflow
- multiple operator accounts
- audit log
- health monitoring
- notifications
