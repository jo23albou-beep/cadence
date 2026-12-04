import { mkdirSync } from "node:fs";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { databaseConfig } from "./config";

const config = databaseConfig();
if (!config) {
  console.log("Pas de base configurée : les migrations seront appliquées au démarrage.");
  process.exit(0);
}
if (config.url.startsWith("file:")) mkdirSync("data", { recursive: true });

const client = createClient(config);
await migrate(drizzle(client), { migrationsFolder: "./drizzle" });
console.log("✓ Base de données à jour");
client.close();
