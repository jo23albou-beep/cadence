import path from "node:path";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { databaseConfig } from "./config";
import * as schema from "./schema";

const config = databaseConfig();
export const isDatabaseConfigured = config !== null;

// Une seule connexion, conservée entre les rechargements à chaud du serveur de dev.
const globalForDb = globalThis as unknown as { cadenceDb?: ReturnType<typeof create>; cadenceMigrated?: Promise<void> };

function create() {
  const client = createClient(config ?? { url: "file::memory:" });
  if (config?.url.startsWith("file:")) void client.execute("PRAGMA foreign_keys = ON");
  return drizzle(client, { schema });
}

export const db = globalForDb.cadenceDb ?? create();
if (process.env.NODE_ENV !== "production") globalForDb.cadenceDb = db;

/**
 * Met le schéma à jour au premier accès (utile en ligne, où il n'y a pas d'étape
 * « npm run db:migrate »). Les migrations déjà appliquées sont ignorées.
 */
export function ensureSchema(): Promise<void> {
  globalForDb.cadenceMigrated ??= migrate(db, { migrationsFolder: path.join(process.cwd(), "drizzle") }).catch((error) => {
    globalForDb.cadenceMigrated = undefined;
    throw error;
  });
  return globalForDb.cadenceMigrated;
}

export type Db = typeof db;
export { schema };
