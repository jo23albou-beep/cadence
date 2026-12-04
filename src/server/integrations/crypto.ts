import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

/**
 * Chiffrement AES-256-GCM des identifiants des plateformes scolaires.
 * La clé n'est jamais dans la base ni dans git. Elle vient, dans l'ordre :
 *  - de CADENCE_SECRET ;
 *  - en ligne (Vercel, sans disque permanent), du mot de passe du site APP_PASSWORD ;
 *  - en local, d'un fichier généré une fois (data/.secret).
 */
function key(): Buffer {
  const fromEnv = process.env.CADENCE_SECRET;
  if (fromEnv) return createHash("sha256").update(fromEnv).digest();
  if (process.env.VERCEL) {
    const password = process.env.APP_PASSWORD?.trim();
    if (!password) throw new Error("Définis APP_PASSWORD (ou CADENCE_SECRET) dans les variables d'environnement Vercel.");
    return createHash("sha256").update(`cadence-cle-v1:${password}`).digest();
  }
  const file = path.join(process.cwd(), "data", ".secret");
  if (!existsSync(file)) {
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, randomBytes(32).toString("base64"), { mode: 0o600 });
  }
  return createHash("sha256").update(readFileSync(file, "utf8").trim()).digest();
}

export function encrypt(value: unknown): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const data = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map((b) => b.toString("base64")).join(".");
}

export function decrypt<T>(payload: string): T {
  const [iv, tag, data] = payload.split(".").map((p) => Buffer.from(p, "base64"));
  const decipher = createDecipheriv("aes-256-gcm", key(), iv);
  decipher.setAuthTag(tag);
  return JSON.parse(Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8")) as T;
}
