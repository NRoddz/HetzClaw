import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { appConfig } from "@/lib/config";

let connection: Database.Database | null = null;

type ColumnSpec = {
  name: string;
  definition: string;
};

function ensureColumns(db: Database.Database, tableName: string, columns: ColumnSpec[]) {
  const existing = new Set(
    (db.prepare(`PRAGMA table_info(${tableName})`).all() as Array<{ name: string }>).map((column) => column.name)
  );

  for (const column of columns) {
    if (existing.has(column.name)) continue;
    db.exec(`ALTER TABLE ${tableName} ADD COLUMN ${column.name} ${column.definition}`);
  }
}

function ensureSchema(db: Database.Database) {
  const schemaPath = path.join(process.cwd(), "db", "schema.sql");
  if (fs.existsSync(schemaPath)) {
    db.exec(fs.readFileSync(schemaPath, "utf8"));
  }

  ensureColumns(db, "instances", [
    { name: "desired_status", definition: "TEXT NOT NULL DEFAULT 'running'" },
    { name: "runtime_status", definition: "TEXT NOT NULL DEFAULT 'unknown'" },
    { name: "health_status", definition: "TEXT NOT NULL DEFAULT 'unknown'" },
    { name: "drift_status", definition: "TEXT NOT NULL DEFAULT 'unknown'" },
    { name: "last_reconciled_at", definition: "TEXT" },
    { name: "last_action_id", definition: "TEXT" },
    { name: "onboarding_note", definition: "TEXT" },
    { name: "onboarding_updated_at", definition: "TEXT" },
    { name: "template_version", definition: "TEXT NOT NULL DEFAULT 'v1'" },
    { name: "config_revision", definition: "INTEGER NOT NULL DEFAULT 1" },
    { name: "memory_mode", definition: "TEXT NOT NULL DEFAULT 'hybrid'" },
    { name: "memory_status", definition: "TEXT NOT NULL DEFAULT 'not_configured'" },
    { name: "memory_backend", definition: "TEXT NOT NULL DEFAULT 'memory-core+mem0'" },
    { name: "memory_collection_name", definition: "TEXT" },
    { name: "memory_last_synced_at", definition: "TEXT" },
    { name: "memory_last_error", definition: "TEXT" }
  ]);
}

export function getDb() {
  if (connection) return connection;

  fs.mkdirSync(path.dirname(appConfig.dbPath), { recursive: true });
  connection = new Database(appConfig.dbPath);
  connection.pragma("journal_mode = WAL");
  connection.pragma("foreign_keys = ON");
  ensureSchema(connection);
  return connection;
}
