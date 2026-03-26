import fs from "node:fs";
import path from "node:path";
import { getDb } from "../lib/db";
import { appConfig } from "../lib/config";

const schemaPath = path.join(process.cwd(), "db", "schema.sql");
const sql = fs.readFileSync(schemaPath, "utf8");

fs.mkdirSync(appConfig.dataDir, { recursive: true });
getDb().exec(sql);

console.log(`Initialized database at ${appConfig.dbPath}`);
