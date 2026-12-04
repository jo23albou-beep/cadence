import "server-only";
import { sitePassword } from "@/lib/site-auth";
import { isDatabaseConfigured } from "./db";

/** En ligne, le site ne s'ouvre jamais sans base ni sans mot de passe. */
export function setupStatus() {
  const online = Boolean(process.env.VERCEL);
  const database = isDatabaseConfigured;
  const password = !online || sitePassword() !== null;
  return { ready: database && password, database, password };
}
