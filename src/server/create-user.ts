import "server-only";
import { defaultAvailability } from "@/lib/constants";
import { nowIn, startOfWeek } from "@/lib/time";
import { db, schema } from "./db";

const DEFAULT_TIMEZONE = "Europe/Paris";

/** Nouveau profil vierge (avec ses préférences par défaut). Sans dépendance à Next : utilisable par les scripts. */
export async function createUser(values: { name?: string; level?: string | null; loginKey?: string | null } = {}) {
  const [user] = await db
    .insert(schema.users)
    .values({ name: values.name ?? "", level: values.level ?? null, loginKey: values.loginKey ?? null })
    .returning();
  await db.insert(schema.preferences).values({
    userId: user.id,
    availability: defaultAvailability(),
    restDays: [],
    weekAReference: startOfWeek(nowIn(DEFAULT_TIMEZONE).date),
    timezone: DEFAULT_TIMEZONE,
  });
  return user;
}
