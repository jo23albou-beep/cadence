import "server-only";
import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { cache } from "react";
import { LOGIN_PATH } from "@/lib/site-auth";
import { nowIn } from "@/lib/time";
import { sessionUser } from "./auth";
import { db, schema } from "./db";

/** Utilisateur connecté ; sans session valide, renvoie vers la page de connexion. */
export const getCurrentUser = cache(async () => {
  const user = await sessionUser();
  if (!user) redirect(LOGIN_PATH);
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
