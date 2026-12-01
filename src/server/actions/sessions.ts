"use server";

import { and, eq } from "drizzle-orm";
import { db, schema } from "../db";
import { isPlanStale, replan } from "../planner-service";
import { requireUser } from "../user";
import { run, UserError } from "./run";
import { newSessionSchema, sessionTimeSchema } from "./validation";

const { workSessions, events, tasks, subjects } = schema;

async function getOwnSession(userId: string, id: string) {
  const session = await db.query.workSessions.findFirst({
    where: and(eq(workSessions.id, id), eq(workSessions.userId, userId)),
  });
  if (!session) throw new UserError("Session introuvable");
  return session;
}

/**
 * Fait / pas faite / à refaire.
 * « Pas faite » rend son temps à la tâche : il est replacé à la prochaine génération.
 */
export async function setSessionStatus(id: string, status: "planned" | "done" | "missed") {
  return run(
    async ({ user }) => {
      const s = await getOwnSession(user.id, id);
      await db
        .update(workSessions)
        .set({ status, actualMinutes: status === "done" ? s.endMinute - s.startMinute : null })
        .where(eq(workSessions.id, id));

      // Toutes les sessions de la tâche sont faites et il n'en reste aucune ? On le signale.
      if (status === "done" && s.taskId) {
        const rest = await db.query.workSessions.findFirst({
          where: and(eq(workSessions.taskId, s.taskId), eq(workSessions.status, "planned")),
        });
        return { taskId: s.taskId, lastOne: !rest };
      }
      return { taskId: s.taskId, lastOne: false };
    },
    { replan: true },
  );
}

/** Déplacer / redimensionner une session : elle devient verrouillée. */
export async function moveSession(id: string, input: { date: string; startMinute: number; endMinute: number }) {
  return run(
    async ({ user }) => {
      const data = sessionTimeSchema.parse(input);
      await getOwnSession(user.id, id);
      await db
        .update(workSessions)
        .set({ ...data, locked: true, status: "planned" })
        .where(eq(workSessions.id, id));
      return undefined;
    },
    { replan: true },
  );
}

export async function setSessionLocked(id: string, locked: boolean) {
  return run(
    async ({ user }) => {
      await getOwnSession(user.id, id);
      await db.update(workSessions).set({ locked }).where(eq(workSessions.id, id));
      return undefined;
    },
    { replan: true },
  );
}

export async function deleteSession(id: string) {
  return run(
    async ({ user }) => {
      await getOwnSession(user.id, id);
      await db.delete(workSessions).where(eq(workSessions.id, id));
      return undefined;
    },
    { replan: true },
  );
}

/** « Je ne suis pas dispo à ce moment-là » : bloque le créneau et replace la session ailleurs. */
export async function blockSessionSlot(id: string) {
  return run(
    async ({ user }) => {
      const s = await getOwnSession(user.id, id);
      await db.insert(events).values({
        userId: user.id,
        kind: "blocked",
        title: "Indisponible",
        recurrence: "once",
        date: s.date,
        startMinute: s.startMinute,
        endMinute: s.endMinute,
      });
      await db.delete(workSessions).where(eq(workSessions.id, id));
      return undefined;
    },
    { replan: true },
  );
}

/** Session ajoutée à la main : toujours verrouillée. */
export async function createSession(input: {
  taskId: string | null;
  subjectId: string | null;
  date: string;
  startMinute: number;
  endMinute: number;
}) {
  return run(
    async ({ user }) => {
      const data = newSessionSchema.parse(input);
      let subjectId = data.subjectId;
      if (data.taskId) {
        const task = await db.query.tasks.findFirst({ where: and(eq(tasks.id, data.taskId), eq(tasks.userId, user.id)) });
        if (!task) throw new UserError("Tâche introuvable");
        subjectId = task.subjectId;
      } else if (subjectId) {
        const subject = await db.query.subjects.findFirst({
          where: and(eq(subjects.id, subjectId), eq(subjects.userId, user.id)),
        });
        if (!subject) throw new UserError("Matière introuvable");
      }
      await db.insert(workSessions).values({
        userId: user.id,
        taskId: data.taskId,
        subjectId,
        kind: data.taskId ? "task" : "focus",
        label: data.taskId ? "" : "Travail personnel",
        date: data.date,
        startMinute: data.startMinute,
        endMinute: data.endMinute,
        locked: true,
        origin: "manual",
      });
      return undefined;
    },
    { replan: true },
  );
}

/** Bouton « Régénérer » : replanifie même si la replanification automatique est coupée. */
export async function regeneratePlan() {
  return run(async ({ user }) => replan(user.id));
}

/** Au premier affichage de la journée, prolonge l'horizon du planning. */
export async function ensureFreshPlan() {
  const { user, prefs } = await requireUser();
  if (!user.onboardedAt || !prefs.autoReplan) return false;
  if (!(await isPlanStale(user.id, prefs.timezone))) return false;
  return (await run(async () => replan(user.id))).ok;
}
