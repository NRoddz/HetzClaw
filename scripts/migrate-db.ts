import { getDb } from "../lib/db";
import { appConfig } from "../lib/config";

getDb();
console.log(`Migrated database at ${appConfig.dbPath}`);
