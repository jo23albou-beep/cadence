"use server";

import { and, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db, schema } from "../db";
import { seedDemo } from "../demo";
import { destroySession } from "../auth";
import { getConnection, syncEcoleDirecte } from "../integrations/ecoledirecte/service";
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
    // Connecté via École Directe : premier import maintenant que les matières sont choisies.
    const connection = await getConnection(user.id);
    if (connection?.encryptedToken) {
      connectSchool = false;
      try {
        await syncEcoleDirecte(user.id);
        return undefined; // la synchro replanifie déjà
      } catch (error) {
        console.info(`[onboarding] import École Directe : ${(error as Error).message}`);
      }
    }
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

/** Efface le profil et toutes ses données ; la prochaine connexion repart d'un profil vierge. */
export async function resetAllData() {
  const result = await run(async ({ user }) => {
    await db.delete(users).where(eq(users.id, user.id));
    await destroySession();
    return undefined;
  });
  if (result.ok) redirect("/connexion");
  return result;
}
