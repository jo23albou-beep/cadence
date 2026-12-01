"use server";

import { and, eq, gte } from "drizzle-orm";
import { db, schema } from "../db";
import { run, UserError } from "./run";
import { type TaskInput, taskSchema } from "./validation";

const { tasks, subjects, workSessions } = schema;

async function assertSubject(userId: string, subjectId: string | null) {
  if (!subjectId) return;
  const found = await db.query.subjects.findFirst({
    where: and(eq(subjects.id, subjectId), eq(subjects.userId, userId)),
  });
  if (!found) throw new UserError("Matière introuvable");
}

export async function createTask(input: TaskInput) {
  return run(
    async ({ user }) => {
      const data = taskSchema.parse(input);
      await assertSubject(user.id, data.subjectId);
      const [task] = await db
        .insert(tasks)
        .values({ ...data, userId: user.id })
        .returning({ id: tasks.id });
      return task.id;
    },
    { replan: true },
  );
}

export async function updateTask(id: string, input: TaskInput) {
  return run(
    async ({ user }) => {
      const data = taskSchema.parse(input);
      await assertSubject(user.id, data.subjectId);
      const updated = await db
        .update(tasks)
        .set(data)
        .where(and(eq(tasks.id, id), eq(tasks.userId, user.id)))
        .returning({ id: tasks.id });
      if (updated.length === 0) throw new UserError("Tâche introuvable");
      // Les sessions suivent la matière de leur tâche.
      await db.update(workSessions).set({ subjectId: data.subjectId }).where(eq(workSessions.taskId, id));
      return undefined;
    },
    { replan: true },
  );
}

export async function deleteTask(id: string) {
  return run(
    async ({ user }) => {
      await db.delete(tasks).where(and(eq(tasks.id, id), eq(tasks.userId, user.id)));
      return undefined;
    },
    { replan: true },
  );
}

/** Cocher / décocher une tâche. Une tâche terminée libère ses sessions futures. */
export async function setTaskDone(id: string, done: boolean) {
  return run(
    async ({ user, now }) => {
      const updated = await db
        .update(tasks)
        .set({ status: done ? "done" : "todo", completedAt: done ? new Date().toISOString() : null })
        .where(and(eq(tasks.id, id), eq(tasks.userId, user.id)))
        .returning({ id: tasks.id });
      if (updated.length === 0) throw new UserError("Tâche introuvable");
      if (done) {
        await db
          .delete(workSessions)
          .where(
            and(eq(workSessions.taskId, id), eq(workSessions.status, "planned"), gte(workSessions.date, now.date)),
          );
      }
      return undefined;
    },
    { replan: true },
  );
}

/** « Il me faut plus de temps » : allonge l'estimation, le planning suit. */
export async function addTaskTime(id: string, minutes: number) {
  return run(
    async ({ user }) => {
      const task = await db.query.tasks.findFirst({ where: and(eq(tasks.id, id), eq(tasks.userId, user.id)) });
      if (!task) throw new UserError("Tâche introuvable");
      const estimatedMinutes = Math.min(20 * 60, Math.max(5, task.estimatedMinutes + minutes));
      await db.update(tasks).set({ estimatedMinutes, status: "todo", completedAt: null }).where(eq(tasks.id, id));
      return estimatedMinutes;
    },
    { replan: true },
  );
}
