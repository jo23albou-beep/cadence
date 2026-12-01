import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import * as schema from "./schema";

const url = process.env.DATABASE_URL ?? "file:./data/cadence.db";

// Une seule connexion, conservée entre les rechargements à chaud du serveur de dev.
const globalForDb = globalThis as unknown as { cadenceDb?: ReturnType<typeof create> };

function create() {
  const client = createClient({ url, authToken: process.env.DATABASE_AUTH_TOKEN });
  if (url.startsWith("file:")) void client.execute("PRAGMA foreign_keys = ON");
  return drizzle(client, { schema });
}

export const db = globalForDb.cadenceDb ?? create();
if (process.env.NODE_ENV !== "production") globalForDb.cadenceDb = db;

export type Db = typeof db;
export { schema };
