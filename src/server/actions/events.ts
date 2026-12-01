"use server";

import { and, eq } from "drizzle-orm";
import { db, schema } from "../db";
import { run, UserError } from "./run";
import { type EventInput, eventSchema } from "./validation";

const { events, eventExceptions, subjects } = schema;

async function assertSubject(userId: string, subjectId: string | null) {
  if (!subjectId) return;
  const found = await db.query.subjects.findFirst({ where: and(eq(subjects.id, subjectId), eq(subjects.userId, userId)) });
  if (!found) throw new UserError("Matière introuvable");
}

async function assertEvent(userId: string, id: string) {
  const event = await db.query.events.findFirst({ where: and(eq(events.id, id), eq(events.userId, userId)) });
  if (!event) throw new UserError("Créneau introuvable");
  return event;
}

function toRow(data: ReturnType<typeof eventSchema.parse>, weekday: number | null) {
  const { weekdays: _weekdays, ...rest } = data;
  return {
    ...rest,
    subjectId: data.kind === "class" ? data.subjectId : null,
    weekday: data.recurrence === "weekly" ? weekday : null,
    date: data.recurrence === "once" ? data.date : null,
    weekParity: data.recurrence === "weekly" ? data.weekParity : ("all" as const),
  };
}

/** Crée un créneau ; un créneau hebdomadaire sur plusieurs jours crée un créneau par jour. */
export async function createEvent(input: EventInput) {
  return run(
    async ({ user }) => {
      const data = eventSchema.parse(input);
      await assertSubject(user.id, data.subjectId);
      const days = data.recurrence === "weekly" ? [...new Set(data.weekdays)] : [null];
      await db.insert(events).values(days.map((d) => ({ ...toRow(data, d), userId: user.id })));
      return days.length;
    },
    { replan: true },
  );
}

export async function updateEvent(id: string, input: EventInput) {
  return run(
    async ({ user }) => {
      const data = eventSchema.parse(input);
      await assertSubject(user.id, data.subjectId);
      await assertEvent(user.id, id);
      const [first, ...others] = data.recurrence === "weekly" ? [...new Set(data.weekdays)] : [null];
      await db.update(events).set(toRow(data, first)).where(eq(events.id, id));
      // Jours ajoutés lors de la modification → nouveaux créneaux.
      if (others.length) await db.insert(events).values(others.map((d) => ({ ...toRow(data, d), userId: user.id })));
      return undefined;
    },
    { replan: true },
  );
}

export async function deleteEvent(id: string) {
  return run(
    async ({ user }) => {
      await db.delete(events).where(and(eq(events.id, id), eq(events.userId, user.id)));
      return undefined;
    },
    { replan: true },
  );
}

/** Annule une seule occurrence (cours annulé, sortie scolaire…) : du temps libre en plus. */
export async function setOccurrenceCancelled(eventId: string, date: string, cancelled: boolean) {
  return run(
    async ({ user }) => {
      const event = await assertEvent(user.id, eventId);
      if (event.recurrence === "once") {
        if (cancelled) await db.delete(events).where(eq(events.id, eventId));
        return undefined;
      }
      if (cancelled) await db.insert(eventExceptions).values({ eventId, date }).onConflictDoNothing();
      else
        await db
          .delete(eventExceptions)
          .where(and(eq(eventExceptions.eventId, eventId), eq(eventExceptions.date, date)));
      return undefined;
    },
    { replan: true },
  );
}
