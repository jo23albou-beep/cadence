"use server";

import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { EcoleDirecteError } from "../integrations/ecoledirecte/client";
import {
  answerQuestion,
  chooseStudent,
  disconnect,
  startConnect,
  syncEcoleDirecte,
  syncIfStale,
} from "../integrations/ecoledirecte/service";
import { requireUser } from "../user";
import { run, UserError } from "./run";

/** Les erreurs École Directe ont déjà un message lisible : on le montre tel quel. */
async function edRun<T>(fn: (userId: string) => Promise<T>) {
  return run(async ({ user }) => {
    try {
      return await fn(user.id);
    } catch (error) {
      unstable_rethrow(error);
      if (error instanceof EcoleDirecteError) throw new UserError(error.message);
      throw error;
    }
  });
}

const credentialsSchema = z.object({
  identifiant: z.string().trim().min(1, "Entre ton identifiant École Directe").max(100),
  motdepasse: z.string().min(1, "Entre ton mot de passe").max(200),
  replaceManual: z.boolean(),
});

export async function connectEcoleDirecte(input: z.input<typeof credentialsSchema>) {
  return edRun(async (userId) => {
    const data = credentialsSchema.parse(input);
    return startConnect(userId, data.identifiant, data.motdepasse, data.replaceManual);
  });
}

export async function answerEcoleDirecteQuestion(pendingId: string, optionIndex: number) {
  return edRun((userId) => answerQuestion(userId, pendingId, optionIndex));
}

export async function chooseEcoleDirecteStudent(pendingId: string, studentId: number) {
  return edRun((userId) => chooseStudent(userId, pendingId, studentId));
}

export async function syncEcoleDirecteNow() {
  return edRun((userId) => syncEcoleDirecte(userId));
}

export async function disconnectEcoleDirecte(removeImported: boolean) {
  return edRun((userId) => disconnect(userId, removeImported));
}

/** Appelée à l'ouverture de l'app : resynchronise si la dernière synchro date de plus de 2 h. */
export async function autoSyncSchool() {
  const { user } = await requireUser();
  if (!user.onboardedAt) return false;
  return syncIfStale(user.id);
}
