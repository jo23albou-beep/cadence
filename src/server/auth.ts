import "server-only";
import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { and, eq, gt, isNull, lt, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { defaultAvailability } from "@/lib/constants";
import { SESSION_COOKIE } from "@/lib/site-auth";
import { nowIn, startOfWeek } from "@/lib/time";
import { db, ensureSchema, schema } from "./db";

const { users, preferences, authSessions } = schema;
const scryptAsync = promisify(scrypt) as (password: string, salt: Buffer, keylen: number) => Promise<Buffer>;

const SESSION_DAYS = 365;
export const DEFAULT_TIMEZONE = "Europe/Paris";

/** Réglages d'un compte neuf (hors semaine A, qui dépend de la date). */
export function defaultPreferences() {
  return {
    availability: defaultAvailability(),
    restDays: [] as number[],
    dailyTargetWeekday: 90,
    dailyTargetWeekend: 120,
    dailyMaxMinutes: 180,
    sessionMinutes: 45,
    minSessionMinutes: 20,
    breakMinutes: 10,
    bufferMinutes: 15,
    preferredPeriod: "early" as const,
    horizonDays: 14,
    autoReplan: true,
    timezone: DEFAULT_TIMEZONE,
    calendarStartHour: 7,
    calendarEndHour: 22,
  };
}

export class AuthError extends Error {}

/** « Léa.M » et « léa.m » désignent le même compte. */
export function normalizeUsername(value: string): string {
  return value.trim().toLowerCase().normalize("NFC");
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scryptAsync(password, salt, 64);
  return `${salt.toString("hex")}:${hash.toString("hex")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [saltHex, hashHex] = stored.split(":");
  if (!saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, "hex");
  const actual = await scryptAsync(password, Buffer.from(saltHex, "hex"), expected.length);
  return timingSafeEqual(actual, expected);
}

const sessionId = (token: string) => createHash("sha256").update(token).digest("hex");

/** Ouvre une session et pose le cookie (Server Action uniquement). */
export async function startSession(userId: string) {
  const token = randomBytes(32).toString("base64url");
  const expires = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  await db.delete(authSessions).where(lt(authSessions.expiresAt, new Date().toISOString()));
  await db.insert(authSessions).values({ id: sessionId(token), userId, expiresAt: expires.toISOString() });
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires,
  });
}

/** Utilisateur de la session en cours, ou null. */
export async function sessionUser() {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  await ensureSchema();
  const [row] = await db
    .select({ user: users })
    .from(authSessions)
    .innerJoin(users, eq(users.id, authSessions.userId))
    .where(and(eq(authSessions.id, sessionId(token)), gt(authSessions.expiresAt, new Date().toISOString())))
    .limit(1);
  return row?.user ?? null;
}

export async function endSession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await db.delete(authSessions).where(eq(authSessions.id, sessionId(token)));
  jar.delete(SESSION_COOKIE);
}

export async function login(usernameInput: string, password: string) {
  await ensureSchema();
  const username = normalizeUsername(usernameInput);
  const user = await db.query.users.findFirst({ where: eq(users.username, username) });
  const ok = user?.passwordHash ? await verifyPassword(password, user.passwordHash) : false;
  if (!user || !ok) throw new AuthError("Identifiant ou mot de passe incorrect.");
  await startSession(user.id);
}

/**
 * Crée un compte. Le profil créé avant l'arrivée des comptes (sans identifiant) revient au
 * premier compte dont l'identifiant est le prénom de ce profil : son propriétaire retrouve
 * ainsi ses données.
 */
export async function register(usernameInput: string, password: string) {
  await ensureSchema();
  const username = normalizeUsername(usernameInput);
  if (await db.query.users.findFirst({ where: eq(users.username, username) })) {
    throw new AuthError("Cet identifiant est déjà pris.");
  }
  const passwordHash = await hashPassword(password);

  const legacy = await db.query.users.findFirst({
    where: and(isNull(users.username), sql`lower(trim(${users.name})) = ${username}`),
  });
  let userId: string;
  if (legacy) {
    await db.update(users).set({ username, passwordHash }).where(eq(users.id, legacy.id));
    userId = legacy.id;
  } else {
    const [user] = await db.insert(users).values({ username, passwordHash }).returning();
    await db.insert(preferences).values({
      userId: user.id,
      ...defaultPreferences(),
      weekAReference: startOfWeek(nowIn(DEFAULT_TIMEZONE).date),
    });
    userId = user.id;
  }
  await startSession(userId);
}
