# HetzClaw V2 Spec

## Goal
Build a reliable control plane for running multiple OpenClaw instances on one VPS with predictable creation, clear operational feedback, safe deletion, and accurate reconciliation between the UI, Docker, filesystem state, and OpenClaw runtime state.

V2 is not a redesign of the MVP. It is the first version that should be operationally trustworthy for daily use.

## Primary Outcome
A single internal operator can:
- create a new OpenClaw instance safely
- see real runtime state, not stale DB guesses
- understand why an instance failed to start
- complete or track onboarding work without dropping to ad hoc server inspection
- edit and validate config safely
- choose between removing runtime only or deleting an instance permanently
- recover from drift between database, Docker, filesystem, and generated artifacts

## Product Positioning
This product is an internal operations panel.

It is:
- an orchestration layer for a fixed OpenClaw deployment model
- a guardrail around Docker, filesystem operations, and instance metadata
- a source of operational visibility and repeatability

It is not:
- a general-purpose PaaS
- a Docker replacement
- a multi-tenant SaaS control plane
- a freeform shell execution interface

## Users
Primary user:
- one trusted internal operator

Secondary future user, not required for V2:
- another internal operator with limited permissions

## Problems Observed In MVP
These issues justify V2 scope:
- DB state can diverge from real Docker state
- instance creation can fail due to filesystem ownership or permissions
- generated artifacts can be syntactically valid but semantically invalid for OpenClaw
- lifecycle actions do not provide enough structured feedback
- delete behavior is ambiguous between runtime removal and full removal
- onboarding is operationally important but barely represented in the UI
- logs and health are too thin for debugging
- manual cleanup is sometimes required after failed test or deploy flows

## V2 Objectives
1. Make runtime state trustworthy.
2. Make failure diagnosis obvious from the UI.
3. Make instance creation deterministic and preflighted.
4. Separate safe runtime deletion from destructive permanent deletion.
5. Track onboarding as a first-class workflow.
6. Add enough config visibility and validation to reduce SSH-only operations.
7. Maintain a narrow, auditable runtime abstraction.

## Non-Goals
V2 will not include:
- billing or quotas
- customer self-service signup
- arbitrary compose editing in-browser
- arbitrary Docker command execution
- in-browser terminal
- multi-VPS orchestration
- cluster scheduling
- automated backup restoration UI
- visual reverse-proxy editor
- tenant-level isolation beyond per-instance containers and paths

## Core Principles
- Docker is the runtime boundary, not the UI.
- Filesystem layout must stay deterministic and inspectable.
- The UI must reconcile against real state instead of trusting cached metadata.
- Every lifecycle action must return structured results.
- Dangerous operations must be explicit, typed, and confirmable.
- Validation happens before writes whenever possible.
- The operator should only need SSH for exceptional cases.

## Required V2 Features

### 1. State Reconciliation
The system must reconcile four sources of truth:
- metadata DB
- Docker runtime
- filesystem layout
- generated instance artifacts

The UI must be able to detect and display drift such as:
- DB row exists but container does not exist
- container exists but no DB row exists
- instance directory exists but required files are missing
- config path points to missing file
- status says `running` but container is restarting or unhealthy

Required capabilities:
- automatic status refresh on page load and list views
- manual `Reconcile` action per instance
- global `Reconcile all` action
- drift classification stored as machine-readable fields

Suggested drift states:
- `in_sync`
- `runtime_missing`
- `metadata_missing`
- `filesystem_missing`
- `artifact_invalid`
- `unknown`

### 2. Preflight Validation Before Create
Before an instance is created, the backend must run preflight checks.

Required checks:
- instance name format and uniqueness
- subdomain format and uniqueness
- container name safety
- instance path availability
- parent directory writable by configured owner
- generated artifact validation
- Docker availability
- Docker network existence
- image availability or pullability
- required reverse proxy assumptions

Preflight result must be structured.

Example shape:
```json
{
  "ok": false,
  "checks": [
    { "name": "path_writable", "ok": true },
    { "name": "docker_network", "ok": false, "message": "proxy network missing" }
  ]
}
```

The UI must show preflight failures before any instance row or files are created whenever possible.

### 3. Structured Lifecycle Feedback
Every lifecycle action must produce a structured result.

Actions:
- create
- start
- stop
- restart
- redeploy
- reconcile
- delete runtime
- delete permanently
- validate config

Each action result must include:
- action type
- target instance
- start time
- end time
- result status
- summary message
- raw command list executed
- captured stderr/stdout snippets
- next recommended operator step

The UI must display the latest action result prominently on the instance detail page.

### 4. Dual Delete Modes
Delete behavior must be split explicitly.

#### Delete Runtime
Effects:
- stop container
- remove container/service
- preserve data directory
- preserve metadata row
- preserve logs and generated artifacts
- mark instance `stopped`

Use case:
- temporary shutdown or rollback preparation

#### Delete Permanently
Effects:
- stop and remove runtime
- remove instance directory
- remove generated artifacts
- remove metadata row
- record audit trail entry

Safety requirements:
- typed confirmation using instance name
- clear warning listing affected paths
- optional dry-run preview before execution

### 5. Onboarding Workflow
Onboarding must become a first-class tracked workflow.

Required states:
- `not_started`
- `ready_for_onboarding`
- `in_progress`
- `blocked`
- `completed`
- `failed`

Required UI data:
- current onboarding state
- last onboarding note
- last operator action
- recommended next CLI command
- config path used by onboarding
- terminal command helper for containerized CLI

Example helper commands shown in UI:
```bash
docker exec -it openclaw-client-a openclaw onboard
docker exec -it openclaw-client-a openclaw config
```

V2 does not need to implement onboarding inside the browser.
It does need to support and track the operator workflow cleanly.

### 6. Config Visibility, Editing, and Validation
The operator must be able to inspect and safely update instance config from the UI.

Required capabilities:
- view current config file content
- edit config in a controlled text editor
- validate config before save when possible
- show parse or schema errors clearly
- redeploy or restart after successful config save
- keep previous config revision for rollback

Minimum V2 storage rule:
- retain at least the previous config revision on every save

Suggested implementation:
- save timestamped revision files under instance path
- keep latest + previous revisions at minimum

### 7. Logs, Health, and Runtime Visibility
Per-instance detail pages must include enough runtime information to debug common failures.

Required fields:
- Docker container state
- health state
- restart count
- container created time
- last status refresh time
- recent logs
- last known error
- mounted data path
- config path

Required log capabilities:
- last N lines
- refresh
- filter between stdout/stderr only if easy, otherwise combined output is acceptable

Required health capabilities:
- display whether container is `running`, `restarting`, `exited`, `missing`, `unhealthy`, or `starting`
- if health endpoint is configured, show last probe result

### 8. Audit Trail
All write operations must be captured in an audit trail.

Required events:
- instance created
- config updated
- lifecycle action executed
- runtime deleted
- permanent delete executed
- reconcile run
- import run

Minimum event fields:
- event id
- timestamp
- actor
- instance id or name
- action type
- result
- summary
- optional details JSON

For V2, a single internal actor model is acceptable.
The schema should still leave room for multiple users later.

### 9. Import Existing Instances
The UI must support importing or reconciling instances that already exist on disk or in Docker.

Required import sources:
- Docker containers matching naming convention
- instance directories under instances root
- compose files in known instance paths

Import flow must:
- detect candidate instances
- show proposed matches
- classify conflicts
- allow operator confirmation before inserting metadata rows

Conflict examples:
- Docker container exists but directory missing
- directory exists but metadata missing
- domain collides with existing row

### 10. Safer Runtime Abstraction
All Docker and filesystem operations must continue to flow through one service layer.

Requirements:
- no raw shell from request input
- fixed command templates only
- timeout on every external command
- structured command results
- idempotent behavior where possible
- explicit mapping from domain action to runtime steps

## Strongly Recommended V2 Features

### 1. Template Versioning
Each instance should record which template version created it.

Use cases:
- upgrade planning
- debugging template regressions
- safe rollout of future changes

### 2. Revisioned Metadata Export
Provide support export for one instance containing:
- metadata
- recent action history
- current config
- last error
- recent logs
- instance paths

### 3. Role Model Preparation
Even if one operator is the only user, V2 should prepare for:
- `admin`
- `operator`
- `read_only`

This can start as schema and route guard scaffolding rather than full auth implementation.

## User Flows

### Flow A: Create Instance
1. Operator opens create form.
2. Operator enters name, subdomain, notes.
3. Backend runs preflight validation.
4. UI shows pass/fail results.
5. If operator confirms, backend creates metadata, directories, and artifacts.
6. Backend starts runtime.
7. UI displays final state, logs snippet, config path, and onboarding next step.

Success criteria:
- instance is visible in list
- Docker container exists
- filesystem ownership is correct
- onboarding state becomes `ready_for_onboarding` or `not_started`

### Flow B: Diagnose Failed Instance
1. Operator opens instance detail page.
2. Page refreshes runtime and health state.
3. UI shows failed action result, last error, health state, and recent logs.
4. Operator can reconcile, inspect config, edit config, and redeploy.

Success criteria:
- operator can identify root cause without SSH in common failure cases

### Flow C: Delete Runtime Only
1. Operator chooses `Delete runtime`.
2. UI confirms that data will be preserved.
3. Backend removes container only.
4. UI updates status to `stopped`.

Success criteria:
- container is removed
- data directory remains
- DB row remains

### Flow D: Delete Permanently
1. Operator chooses `Delete permanently`.
2. UI displays affected files and paths.
3. Operator types instance name to confirm.
4. Backend removes runtime, files, and metadata.
5. Audit event is written.

Success criteria:
- container is gone
- instance directory is gone
- DB row is gone
- audit event remains

### Flow E: Import Existing Instance
1. Operator runs `Import existing instances`.
2. Backend scans Docker and filesystem.
3. UI lists candidates and conflicts.
4. Operator selects desired imports.
5. Backend inserts metadata rows and runs reconcile.

Success criteria:
- imported instances appear in dashboard with correct real state

## UX Requirements
- Dashboard must show real state, not only saved metadata state.
- Error messages must be human-readable first and raw details second.
- Dangerous actions must be visually distinct.
- Instance detail page must surface the latest failed action without extra clicks.
- File paths and CLI helpers must be copyable.
- Reconcile status must be visible from both list and detail views.

## Data Model Changes

### `instances`
Required fields beyond MVP:
- `template_version`
- `desired_status`
- `runtime_status`
- `health_status`
- `drift_status`
- `last_reconciled_at`
- `last_action_id`
- `config_revision`
- `deleted_at` nullable if soft delete is desired

### `instance_actions`
Fields:
- `id`
- `instance_id`
- `action_type`
- `status`
- `summary`
- `command_log_json`
- `output_excerpt`
- `started_at`
- `finished_at`
- `actor`

### `config_revisions`
Fields:
- `id`
- `instance_id`
- `revision_number`
- `file_path`
- `created_at`
- `created_by`
- `summary`

### `audit_events`
Fields:
- `id`
- `event_type`
- `instance_id`
- `actor`
- `result`
- `details_json`
- `created_at`

## API Changes

### Read APIs
- `GET /api/instances`
  - returns metadata plus reconciled runtime summary
- `GET /api/instances/:id`
  - returns full detail with last action, health, drift, and onboarding info
- `GET /api/instances/:id/logs?tail=200`
- `GET /api/instances/:id/config`
- `GET /api/instances/:id/actions`
- `GET /api/reconcile`
  - optional global summary endpoint

### Write APIs
- `POST /api/instances/preflight`
- `POST /api/instances`
- `POST /api/instances/:id/actions`
  - action values: `start`, `stop`, `restart`, `redeploy`, `reconcile`, `delete_runtime`, `delete_permanently`
- `POST /api/instances/:id/config/validate`
- `POST /api/instances/:id/config`
- `POST /api/import`

## Backend Rules
- every external command must have a timeout
- every command result must be captured in structured form
- runtime status writes must happen after runtime inspection, not before
- create must fail fast on preflight errors
- create must ensure directory ownership and file ownership explicitly
- delete permanently must remove DB state only after runtime and filesystem deletion succeed or after failure state is recorded clearly
- import must never overwrite an existing instance silently

## Observability Requirements
Minimum V2 telemetry in app logs:
- action start and finish
- command timeout events
- reconcile drift findings
- config validation failures
- import conflicts

This does not require external monitoring in V2.
It does require locally inspectable structured logs.

## Security Requirements
- keep reverse-proxy auth in front of the app
- do not accept arbitrary shell snippets from the UI
- do not expose raw secrets in list views
- config editor must redact known sensitive fields in summary views where practical
- destructive actions require explicit confirmation

## Deployment Requirements
- V2 must remain deployable as one admin UI container
- it must continue to run behind the current reverse proxy pattern
- it must support the existing single-VPS filesystem model
- migration from MVP SQLite schema must be explicit and reversible

## Migration Requirements
V2 must provide a migration path from MVP data.

Required migration behavior:
- preserve existing `instances` rows
- backfill new status fields where possible
- allow first reconcile pass to populate runtime and drift state
- preserve old notes and onboarding state

## Acceptance Criteria

### Creation
- creating a valid instance succeeds without manual permission fixes
- failed preflight blocks creation before files or DB rows are created when possible
- generated runtime and metadata are consistent

### Runtime visibility
- dashboard status matches actual Docker state after refresh
- restarting or missing containers are not shown as healthy running instances

### Deletion
- `delete runtime` preserves data and metadata
- `delete permanently` removes runtime, data, and metadata
- both actions create audit entries

### Onboarding
- instance detail page shows onboarding state and next CLI helper command
- operator can identify config path and container command without SSH exploration

### Config management
- config edits are validated before save
- previous config revision is retained
- config validation errors are visible in the UI

### Reconciliation
- stale rows can be corrected from real runtime state
- imported existing instances can be adopted without manual DB edits

### Debuggability
- common failures such as invalid config, missing Docker network, or bad permissions are visible from the UI with actionable messages

## Future V3 Candidates
Not required for V2, but likely next:
- multi-user auth and RBAC
- per-instance secret store integration
- scheduled backups and restore workflows
- guided upgrade/rollback flows
- multi-host support
- browser-based onboarding assistant
