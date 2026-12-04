"use server";

import { and, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { nowIn, startOfWeek } from "@/lib/time";
import { db, schema } from "../db";
import { DEFAULT_TIMEZONE, defaultPreferences } from "../auth";
import { seedDemo } from "../demo";
import { replan } from "../planner-service";
import { run, UserError } from "./run";
import {
  type OnboardingInput,
  onboardingSchema,
  type PreferencesInput,
  preferencesSchema,
  type SubjectInput,
  subjectSchema,
} from "./validation";

const { users, preferences, subjects } = schema;

export async function updatePreferences(input: PreferencesInput) {
  return run(
    async ({ user }) => {
      const data = preferencesSchema.parse(input);
      if (Object.keys(data).length) await db.update(preferences).set(data).where(eq(preferences.userId, user.id));
      return undefined;
    },
    { replan: true },
  );
}

export async function updateProfile(input: { name: string; level: string | null }) {
  return run(async ({ user }) => {
    const name = input.name.trim().slice(0, 60);
    const level = input.level?.trim().slice(0, 40) || null;
    await db.update(users).set({ name, level }).where(eq(users.id, user.id));
    return undefined;
  });
}

export async function createSubject(input: SubjectInput) {
  return run(
    async ({ user }) => {
      const data = subjectSchema.parse(input);
      const [row] = await db
        .insert(subjects)
        .values({ ...data, userId: user.id })
        .returning({ id: subjects.id });
      return row.id;
    },
    { replan: true },
  );
}

export async function updateSubject(id: string, input: SubjectInput) {
  return run(
    async ({ user }) => {
      const data = subjectSchema.parse(input);
      const updated = await db
        .update(subjects)
        .set(data)
        .where(and(eq(subjects.id, id), eq(subjects.userId, user.id)))
        .returning({ id: subjects.id });
      if (!updated.length) throw new UserError("Matière introuvable");
      return undefined;
    },
    { replan: true },
  );
}

export async function deleteSubject(id: string) {
  return run(
    async ({ user }) => {
      await db.delete(subjects).where(and(eq(subjects.id, id), eq(subjects.userId, user.id)));
      return undefined;
    },
    { replan: true },
  );
}

export async function completeOnboarding(input: OnboardingInput) {
  let connectSchool = false;
  const result = await run(async ({ user, now }) => {
    const data = onboardingSchema.parse(input);
    connectSchool = data.connectSchool;
    await db.transaction(async (tx) => {
      await tx.update(users).set({ name: data.name, level: data.level, onboardedAt: new Date().toISOString() }).where(eq(users.id, user.id));
      await tx.update(preferences).set(data.preferences).where(eq(preferences.userId, user.id));
      await tx.delete(subjects).where(eq(subjects.userId, user.id));
      await tx.insert(subjects).values(data.subjects.map((s) => ({ ...s, userId: user.id })));
    });
    if (data.demo) await seedDemo(user.id, now.date);
    await replan(user.id);
    return undefined;
  });
  if (result.ok) redirect(connectSchool ? "/?connecter=ecoledirecte" : "/");
  return result;
}

export async function loadDemoData() {
  return run(
    async ({ user, now }) => {
      await seedDemo(user.id, now.date);
      return undefined;
    },
    { replan: true },
  );
}

/** Efface toutes les données du compte (le compte lui-même est conservé) et relance l'accueil. */
export async function resetAllData() {
  const result = await run(async ({ user }) => {
    await db.transaction(async (tx) => {
      await tx.delete(schema.workSessions).where(eq(schema.workSessions.userId, user.id));
      await tx.delete(schema.planRuns).where(eq(schema.planRuns.userId, user.id));
      await tx.delete(schema.tasks).where(eq(schema.tasks.userId, user.id));
      await tx.delete(schema.events).where(eq(schema.events.userId, user.id)); // exceptions : en cascade
      await tx.delete(subjects).where(eq(subjects.userId, user.id));
      await tx.delete(schema.schoolConnections).where(eq(schema.schoolConnections.userId, user.id));
      await tx.delete(schema.schoolLoginAttempts).where(eq(schema.schoolLoginAttempts.userId, user.id));
      await tx
        .update(preferences)
        .set({ ...defaultPreferences(), weekAReference: startOfWeek(nowIn(DEFAULT_TIMEZONE).date) })
        .where(eq(preferences.userId, user.id));
      await tx.update(users).set({ name: "", level: null, onboardedAt: null }).where(eq(users.id, user.id));
    });
    return undefined;
  });
  if (result.ok) redirect("/bienvenue");
  return result;
}
