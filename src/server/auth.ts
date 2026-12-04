import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, lt } from "drizzle-orm";
import { cookies } from "next/headers";
import { SESSION_COOKIE } from "@/lib/site-auth";
import { db, schema } from "./db";

/**
 * Sessions de connexion à Cadence.
 * Le cookie porte un jeton aléatoire de 32 octets ; la base n'en garde que l'empreinte SHA-256 :
 * une fuite de la base ne permet pas d'ouvrir une session.
 */
const SESSION_DAYS = 180;

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export async function createSession(userId: string) {
  const token = randomBytes(32).toString("base64url");
  const expires = new Date(Date.now() + SESSION_DAYS * 24 * 3600 * 1000);
  await db.delete(schema.authSessions).where(lt(schema.authSessions.expiresAt, new Date().toISOString()));
  await db.insert(schema.authSessions).values({ userId, tokenHash: hashToken(token), expiresAt: expires.toISOString() });
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires,
  });
}

/** Profil connecté, ou null (pas de cookie, jeton inconnu ou expiré). */
export async function sessionUserId(): Promise<string | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const row = await db.query.authSessions.findFirst({
    where: and(eq(schema.authSessions.tokenHash, hashToken(token)), gt(schema.authSessions.expiresAt, new Date().toISOString())),
  });
  return row?.userId ?? null;
}

export async function destroySession() {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) await db.delete(schema.authSessions).where(eq(schema.authSessions.tokenHash, hashToken(token)));
  store.delete(SESSION_COOKIE);
}
