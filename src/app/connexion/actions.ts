"use server";

import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { z } from "zod";
import { LOGIN_PATH } from "@/lib/site-auth";
import type { ActionResult } from "@/server/actions/run";
import { createSession, destroySession } from "@/server/auth";
import { db, ensureSchema, schema } from "@/server/db";
import { EcoleDirecteError } from "@/server/integrations/ecoledirecte/client";
import { answerQuestion, chooseStudent, type ConnectStep, startConnect } from "@/server/integrations/ecoledirecte/service";

/** Étapes de connexion vues par le navigateur : à la fin, seulement la page où aller. */
export type LoginStep = Exclude<ConnectStep, { step: "done" }> | { step: "done"; next: string };

const credentialsSchema = z.object({
  identifiant: z.string().trim().min(1, "Entre ton identifiant École Directe").max(100),
  motdepasse: z.string().min(1, "Entre ton mot de passe").max(200),
});

async function loginRun(fn: () => Promise<ConnectStep>): Promise<ActionResult<LoginStep>> {
  try {
    await ensureSchema();
    const step = await fn();
    if (step.step !== "done") return { ok: true, data: step };
    await createSession(step.userId);
    const user = await db.query.users.findFirst({ where: eq(schema.users.id, step.userId) });
    return { ok: true, data: { step: "done", next: user?.onboardedAt ? "/" : "/bienvenue" } };
  } catch (error) {
    await new Promise((r) => setTimeout(r, 500)); // freine les essais en rafale
    if (error instanceof z.ZodError) return { ok: false, error: error.issues[0]?.message ?? "Données invalides" };
    if (error instanceof EcoleDirecteError) return { ok: false, error: error.message };
    console.error(error);
    return { ok: false, error: "La connexion a échoué. Réessaie dans un instant." };
  }
}

export async function loginStart(input: z.input<typeof credentialsSchema>) {
  return loginRun(async () => {
    const data = credentialsSchema.parse(input);
    return startConnect(null, data.identifiant, data.motdepasse, false);
  });
}

export async function loginAnswer(pendingId: string, optionIndex: number) {
  return loginRun(() => answerQuestion(null, pendingId, optionIndex));
}

export async function loginChooseStudent(pendingId: string, studentId: number) {
  return loginRun(() => chooseStudent(null, pendingId, studentId));
}

export async function logout() {
  await destroySession();
  redirect(LOGIN_PATH);
}
