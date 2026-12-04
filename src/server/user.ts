import "server-only";
import { cache } from "react";
import { eq } from "drizzle-orm";
import { defaultAvailability } from "@/lib/constants";
import { nowIn, startOfWeek } from "@/lib/time";
import { db, ensureSchema, schema } from "./db";

const DEFAULT_TIMEZONE = "Europe/Paris";

/**
 * Utilisateur courant.
 *
 * MVP mono-utilisateur : un profil local unique, créé au premier lancement.
 * Pour brancher une authentification (Auth.js, Better Auth…), seule cette fonction change :
 * elle lira l'identifiant depuis la session au lieu de prendre le premier profil.
 */
export const getCurrentUser = cache(async () => {
  await ensureSchema();
  const existing = await db.query.users.findFirst();
  if (existing) return existing;

  const [user] = await db.insert(schema.users).values({ name: "" }).returning();
  await db.insert(schema.preferences).values({
    userId: user.id,
    availability: defaultAvailability(),
    restDays: [],
    weekAReference: startOfWeek(nowIn(DEFAULT_TIMEZONE).date),
    timezone: DEFAULT_TIMEZONE,
  });
  return user;
});

export const getPreferences = cache(async (userId: string) => {
  const prefs = await db.query.preferences.findFirst({ where: eq(schema.preferences.userId, userId) });
  if (!prefs) throw new Error("Préférences introuvables");
  return prefs;
});

export async function requireUser() {
  const user = await getCurrentUser();
  const prefs = await getPreferences(user.id);
  return { user, prefs, now: nowIn(prefs.timezone) };
}
