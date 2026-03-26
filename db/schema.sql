CREATE TABLE IF NOT EXISTS instances (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  subdomain TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL,
  desired_status TEXT NOT NULL DEFAULT 'running',
  runtime_status TEXT NOT NULL DEFAULT 'unknown',
  health_status TEXT NOT NULL DEFAULT 'unknown',
  drift_status TEXT NOT NULL DEFAULT 'unknown',
  container_name TEXT NOT NULL UNIQUE,
  instance_path TEXT NOT NULL,
  config_path TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  last_reconciled_at TEXT,
  last_action_id TEXT,
  notes TEXT,
  last_error TEXT,
  onboarding_status TEXT NOT NULL,
  onboarding_note TEXT,
  onboarding_updated_at TEXT,
  template_version TEXT NOT NULL DEFAULT 'v1',
  config_revision INTEGER NOT NULL DEFAULT 1,
  memory_mode TEXT NOT NULL DEFAULT 'hybrid',
  memory_status TEXT NOT NULL DEFAULT 'not_configured',
  memory_backend TEXT NOT NULL DEFAULT 'memory-core+mem0',
  memory_collection_name TEXT,
  memory_last_synced_at TEXT,
  memory_last_error TEXT
);

CREATE TABLE IF NOT EXISTS instance_actions (
  id TEXT PRIMARY KEY,
  instance_id TEXT NOT NULL,
  action_type TEXT NOT NULL,
  status TEXT NOT NULL,
  summary TEXT NOT NULL,
  output_excerpt TEXT,
  command_log_json TEXT,
  started_at TEXT NOT NULL,
  finished_at TEXT NOT NULL,
  actor TEXT NOT NULL,
  FOREIGN KEY (instance_id) REFERENCES instances(id)
);

CREATE TABLE IF NOT EXISTS config_revisions (
  id TEXT PRIMARY KEY,
  instance_id TEXT NOT NULL,
  revision_number INTEGER NOT NULL,
  file_path TEXT NOT NULL,
  created_at TEXT NOT NULL,
  created_by TEXT NOT NULL,
  summary TEXT,
  FOREIGN KEY (instance_id) REFERENCES instances(id)
);

CREATE TABLE IF NOT EXISTS audit_events (
  id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  instance_id TEXT,
  actor TEXT NOT NULL,
  result TEXT NOT NULL,
  details_json TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (instance_id) REFERENCES instances(id)
);

CREATE TABLE IF NOT EXISTS archived_instance_actions (
  id TEXT PRIMARY KEY,
  original_instance_id TEXT NOT NULL,
  original_instance_name TEXT NOT NULL,
  action_type TEXT NOT NULL,
  status TEXT NOT NULL,
  summary TEXT NOT NULL,
  output_excerpt TEXT,
  command_log_json TEXT,
  started_at TEXT NOT NULL,
  finished_at TEXT NOT NULL,
  actor TEXT NOT NULL,
  archived_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS archived_config_revisions (
  id TEXT PRIMARY KEY,
  original_instance_id TEXT NOT NULL,
  original_instance_name TEXT NOT NULL,
  revision_number INTEGER NOT NULL,
  file_path TEXT NOT NULL,
  created_at TEXT NOT NULL,
  created_by TEXT NOT NULL,
  summary TEXT,
  archived_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS archived_audit_events (
  id TEXT PRIMARY KEY,
  original_instance_id TEXT,
  original_instance_name TEXT,
  event_type TEXT NOT NULL,
  actor TEXT NOT NULL,
  result TEXT NOT NULL,
  details_json TEXT,
  created_at TEXT NOT NULL,
  archived_at TEXT NOT NULL
);
