import "server-only";
import { and, eq, gt, gte, inArray, lt, or } from "drizzle-orm";
import { plan } from "@/lib/planner/engine";
import type { FixedSession, PlannerInput, PlannerTask } from "@/lib/planner/types";
import { exceptionKey, expandEvents } from "@/lib/recurrence";
import { addDays, type DateStr, type Interval, nowIn } from "@/lib/time";
import { db, schema } from "./db";
import type { Preferences } from "./db/schema";

const { workSessions, tasks, events, eventExceptions, subjects, planRuns } = schema;

export function sessionMinutes(s: { startMinute: number; endMinute: number; actualMinutes: number | null }) {
  return s.actualMinutes ?? s.endMinute - s.startMinute;
}

/** Occupations (cours, activités, créneaux bloqués) par date, sur une période. */
export async function loadBusy(userId: string, prefs: Preferences, from: DateStr, days: number) {
  const evts = await db.select().from(events).where(eq(events.userId, userId));
  const exceptions = evts.length
    ? await db
        .select()
        .from(eventExceptions)
        .where(
          inArray(
            eventExceptions.eventId,
            evts.map((e) => e.id),
          ),
        )
    : [];
  const cancelled = new Set(exceptions.map((x) => exceptionKey(x.eventId, x.date)));
  const occurrences = expandEvents(evts, from, days, { weekAReference: prefs.weekAReference, cancelled });

  const busy: Record<DateStr, Interval[]> = {};
  for (const { event, date } of occurrences) {
    (busy[date] ??= []).push({ start: event.startMinute, end: event.endMinute });
  }
  return { busy, occurrences, cancelled };
}

export interface ReplanResult {
  sessionCount: number;
  unplacedCount: number;
}

/**
 * Régénère le planning.
 *
 * Conserve : les sessions faites, les sessions verrouillées (déplacées ou créées par
 * l'élève), la session en cours et le passé. Remplace toutes les autres sessions futures.
 * Les sessions passées non confirmées comptent comme « pas faites » : leur temps est
 * replanifié, et l'élève peut les confirmer ensuite depuis l'accueil.
 */
export async function replan(userId: string): Promise<ReplanResult> {
  const prefs = await db.query.preferences.findFirst({ where: eq(schema.preferences.userId, userId) });
  if (!prefs) throw new Error("Préférences introuvables");
  const now = nowIn(prefs.timezone);
  const horizonEnd = addDays(now.date, prefs.horizonDays - 1);

  // Sessions futures remplaçables : planifiées, automatiques, non verrouillées, pas commencées.
  const isFutureReplaceable = and(
    eq(workSessions.userId, userId),
    eq(workSessions.status, "planned"),
    eq(workSessions.locked, false),
    or(gt(workSessions.date, now.date), and(eq(workSessions.date, now.date), gte(workSessions.startMinute, now.minute))),
  );

  const [todoTasks, allSubjects, { busy }] = await Promise.all([
    db.select().from(tasks).where(and(eq(tasks.userId, userId), eq(tasks.status, "todo"))),
    db.select().from(subjects).where(eq(subjects.userId, userId)),
    loadBusy(userId, prefs, now.date, prefs.horizonDays),
  ]);

  return db.transaction(async (tx) => {
    await tx.delete(workSessions).where(isFutureReplaceable);

    const kept = await tx.select().from(workSessions).where(eq(workSessions.userId, userId));

    // Temps restant de chaque tâche = estimé − fait − déjà prévu dans une session conservée.
    const isPast = (s: (typeof kept)[number]) =>
      s.date < now.date || (s.date === now.date && s.endMinute <= now.minute);
    const covered = new Map<string, number>();
    for (const s of kept) {
      if (!s.taskId) continue;
      const counts = s.status === "done" || (s.status === "planned" && !isPast(s));
      if (counts) covered.set(s.taskId, (covered.get(s.taskId) ?? 0) + sessionMinutes(s));
    }

    const plannerTasks: PlannerTask[] = todoTasks.map((t) => ({
      id: t.id,
      title: t.title,
      subjectId: t.subjectId,
      kind: t.kind,
      dueDate: t.dueDate,
      remainingMinutes: Math.max(0, t.estimatedMinutes - (covered.get(t.id) ?? 0)),
      priority: Math.min(3, Math.max(1, t.priority)) as 1 | 2 | 3,
    }));

    // Ce qui occupe déjà du temps dans l'horizon.
    const fixed: FixedSession[] = kept
      .filter((s) => s.date >= now.date && s.date <= horizonEnd && s.status !== "missed")
      .filter((s) => s.status === "done" || !isPast(s))
      .map((s) => ({
        date: s.date,
        start: s.startMinute,
        end: s.endMinute,
        taskId: s.taskId,
        subjectId: s.subjectId,
      }));

    const weekday = prefs.dailyTargetWeekday;
    const weekend = prefs.dailyTargetWeekend;
    const input: PlannerInput = {
      today: now.date,
      nowMinute: now.minute,
      horizonDays: prefs.horizonDays,
      busy,
      fixed,
      tasks: plannerTasks,
      subjects: allSubjects.map((s) => ({
        id: s.id,
        name: s.name,
        weight: s.weight,
        weeklyGoalMinutes: s.weeklyGoalMinutes,
      })),
      prefs: {
        availability: prefs.availability,
        dailyTargetMinutes: [weekday, weekday, weekday, weekday, weekday, weekend, weekend],
        dailyMaxMinutes: prefs.dailyMaxMinutes,
        sessionMinutes: prefs.sessionMinutes,
        minSessionMinutes: prefs.minSessionMinutes,
        breakMinutes: prefs.breakMinutes,
        bufferMinutes: prefs.bufferMinutes,
        preferredPeriod: prefs.preferredPeriod,
        restDays: prefs.restDays,
      },
    };

    const output = plan(input);

    const [run] = await tx
      .insert(planRuns)
      .values({ userId, unplaced: output.unplaced, sessionCount: output.sessions.length })
      .returning();

    if (output.sessions.length > 0) {
      await tx.insert(workSessions).values(
        output.sessions.map((s) => ({
          userId,
          taskId: s.taskId,
          subjectId: s.subjectId,
          kind: s.kind,
          label: s.label,
          date: s.date,
          startMinute: s.start,
          endMinute: s.end,
          planRunId: run.id,
        })),
      );
    }

    // On ne garde que l'historique récent des générations.
    const old = await tx
      .select({ id: planRuns.id })
      .from(planRuns)
      .where(and(eq(planRuns.userId, userId), lt(planRuns.createdAt, run.createdAt)))
      .orderBy(planRuns.createdAt);
    if (old.length > 20) {
      await tx.delete(planRuns).where(
        inArray(
          planRuns.id,
          old.slice(0, old.length - 20).map((r) => r.id),
        ),
      );
    }

    return { sessionCount: output.sessions.length, unplacedCount: output.unplaced.length };
  });
}

/** Replanifie si l'élève a laissé la replanification automatique activée. */
export async function afterChange(userId: string) {
  const prefs = await db.query.preferences.findFirst({ where: eq(schema.preferences.userId, userId) });
  if (prefs?.autoReplan) await replan(userId);
}

/** Planning généré un jour précédent (l'horizon a raccourci) → à rafraîchir. */
export async function isPlanStale(userId: string, timezone: string) {
  const last = await db.query.planRuns.findFirst({
    where: eq(planRuns.userId, userId),
    orderBy: (r, { desc }) => desc(r.createdAt),
  });
  if (!last) return true;
  return nowIn(timezone, new Date(last.createdAt)).date < nowIn(timezone).date;
}
