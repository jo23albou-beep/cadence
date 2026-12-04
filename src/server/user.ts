import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { eq } from "drizzle-orm";
import { LOGIN_PATH } from "@/lib/site-auth";
import { nowIn } from "@/lib/time";
import { sessionUserId } from "./auth";
import { db, ensureSchema, schema } from "./db";

export { createUser } from "./create-user";

/**
 * Utilisateur connecté (session). Sans session valide : redirection vers la page de connexion.
 * Chaque requête ne voit que les données de ce profil (toutes les requêtes filtrent par userId).
 */
export const getCurrentUser = cache(async () => {
  await ensureSchema();
  const userId = await sessionUserId();
  const user = userId ? await db.query.users.findFirst({ where: eq(schema.users.id, userId) }) : undefined;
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
