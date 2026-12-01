import { addDays, type DateStr, weekdayOf, weekParity } from "./time";

/** Forme minimale d'un événement d'emploi du temps pour le calcul des occurrences. */
export interface RecurringEventLike {
  id: string;
  recurrence: "weekly" | "once";
  weekday: number | null;
  date: DateStr | null;
  weekParity: "all" | "A" | "B";
  validFrom: DateStr | null;
  validUntil: DateStr | null;
}

export interface RecurrenceContext {
  weekAReference: DateStr;
  /** Occurrences annulées, au format `${eventId}:${date}`. */
  cancelled: Set<string>;
}

export const exceptionKey = (eventId: string, date: DateStr) => `${eventId}:${date}`;

export function occursOn(event: RecurringEventLike, date: DateStr, ctx: RecurrenceContext): boolean {
  if (ctx.cancelled.has(exceptionKey(event.id, date))) return false;
  if (event.recurrence === "once") return event.date === date;
  if (event.weekday !== weekdayOf(date)) return false;
  if (event.validFrom && date < event.validFrom) return false;
  if (event.validUntil && date > event.validUntil) return false;
  if (event.weekParity !== "all" && weekParity(date, ctx.weekAReference) !== event.weekParity) return false;
  return true;
}

export interface Occurrence<T> {
  event: T;
  date: DateStr;
}

/** Toutes les occurrences des événements sur `days` jours à partir de `from`. */
export function expandEvents<T extends RecurringEventLike>(
  events: T[],
  from: DateStr,
  days: number,
  ctx: RecurrenceContext,
): Occurrence<T>[] {
  const out: Occurrence<T>[] = [];
  for (let i = 0; i < days; i++) {
    const date = addDays(from, i);
    for (const event of events) if (occursOn(event, date, ctx)) out.push({ event, date });
  }
  return out;
}
