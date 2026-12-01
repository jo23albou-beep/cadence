import "server-only";
import { and, asc, desc, eq, gte, lte } from "drizzle-orm";
import { ACTIVITY_COLOR, BLOCKED_COLOR } from "@/lib/constants";
import { exceptionKey, expandEvents } from "@/lib/recurrence";
import { addDays, type DateStr, diffDays } from "@/lib/time";
import { db, schema } from "./db";
import type { CalendarEvent, Preferences, Subject, Task } from "./db/schema";
import { sessionMinutes } from "./planner-service";

const { workSessions, tasks, events, eventExceptions, subjects, planRuns } = schema;

// ---------------------------------------------------------------------------
// Vues

export interface SessionView {
  id: string;
  date: DateStr;
  startMinute: number;
  endMinute: number;
  status: "planned" | "done" | "missed";
  locked: boolean;
  origin: "auto" | "manual";
  kind: "task" | "focus";
  label: string;
  title: string;
  taskId: string | null;
  taskKind: Task["kind"] | null;
  taskDueDate: DateStr | null;
  subjectId: string | null;
  subjectName: string | null;
  color: string;
}

export interface OccurrenceView {
  eventId: string;
  date: DateStr;
  kind: CalendarEvent["kind"];
  title: string;
  startMinute: number;
  endMinute: number;
  location: string | null;
  subjectId: string | null;
  color: string;
  cancelled: boolean;
  recurrence: CalendarEvent["recurrence"];
}

export interface TaskView extends Task {
  subject: Subject | null;
  doneMinutes: number;
  plannedMinutes: number;
  nextSession: { date: DateStr; startMinute: number } | null;
  unplacedMinutes: number;
}

const NEUTRAL = "#6366f1";

export async function getSubjects(userId: string) {
  return db.select().from(subjects).where(eq(subjects.userId, userId)).orderBy(asc(subjects.name));
}

async function subjectMap(userId: string) {
  return new Map((await getSubjects(userId)).map((s) => [s.id, s]));
}

// ---------------------------------------------------------------------------
// Emploi du temps

export async function getEvents(userId: string) {
  return db.select().from(events).where(eq(events.userId, userId)).orderBy(asc(events.weekday), asc(events.startMinute));
}

/** Occurrences sur une période, y compris celles annulées (affichées barrées). */
export async function getOccurrences(userId: string, prefs: Preferences, from: DateStr, days: number) {
  const [evts, subs] = await Promise.all([getEvents(userId), subjectMap(userId)]);
  const exceptions = await db
    .select({ eventId: eventExceptions.eventId, date: eventExceptions.date })
    .from(eventExceptions)
    .innerJoin(events, eq(events.id, eventExceptions.eventId))
    .where(eq(events.userId, userId));
  const cancelled = new Set(exceptions.map((x) => exceptionKey(x.eventId, x.date)));

  return expandEvents(evts, from, days, { weekAReference: prefs.weekAReference, cancelled: new Set() })
    .map(({ event, date }): OccurrenceView => {
      const subject = event.subjectId ? subs.get(event.subjectId) : undefined;
      return {
        eventId: event.id,
        date,
        kind: event.kind,
        title: event.title,
        startMinute: event.startMinute,
        endMinute: event.endMinute,
        location: event.location,
        subjectId: event.subjectId,
        color: subject?.color ?? (event.kind === "activity" ? ACTIVITY_COLOR : event.kind === "blocked" ? BLOCKED_COLOR : NEUTRAL),
        cancelled: cancelled.has(exceptionKey(event.id, date)),
        recurrence: event.recurrence,
      };
    })
    .sort((a, b) => a.date.localeCompare(b.date) || a.startMinute - b.startMinute);
}

// ---------------------------------------------------------------------------
// Sessions

export async function getSessions(userId: string, from: DateStr, to: DateStr): Promise<SessionView[]> {
  const rows = await db
    .select({ session: workSessions, task: tasks })
    .from(workSessions)
    .leftJoin(tasks, eq(tasks.id, workSessions.taskId))
    .where(and(eq(workSessions.userId, userId), gte(workSessions.date, from), lte(workSessions.date, to)))
    .orderBy(asc(workSessions.date), asc(workSessions.startMinute));
  const subs = await subjectMap(userId);

  return rows.map(({ session: s, task }) => {
    const subject = s.subjectId ? subs.get(s.subjectId) : undefined;
    return {
      id: s.id,
      date: s.date,
      startMinute: s.startMinute,
      endMinute: s.endMinute,
      status: s.status,
      locked: s.locked,
      origin: s.origin,
      kind: s.kind,
      label: s.label,
      title: task?.title ?? (subject ? subject.name : "Session de travail"),
      taskId: s.taskId,
      taskKind: task?.kind ?? null,
      taskDueDate: task?.dueDate ?? null,
      subjectId: s.subjectId,
      subjectName: subject?.name ?? null,
      color: subject?.color ?? NEUTRAL,
    };
  });
}

// ---------------------------------------------------------------------------
// Tâches

export async function getLatestPlanRun(userId: string) {
  return db.query.planRuns.findFirst({ where: eq(planRuns.userId, userId), orderBy: desc(planRuns.createdAt) });
}

export async function getTasks(userId: string, today: DateStr, nowMinute: number): Promise<TaskView[]> {
  const [rows, subs, sessions, run] = await Promise.all([
    db.select().from(tasks).where(eq(tasks.userId, userId)),
    subjectMap(userId),
    db.select().from(workSessions).where(eq(workSessions.userId, userId)),
    getLatestPlanRun(userId),
  ]);
  const unplaced = new Map((run?.unplaced ?? []).map((u) => [u.taskId, u.minutes]));

  return rows
    .map((t) => {
      const own = sessions.filter((s) => s.taskId === t.id);
      const upcoming = own
        .filter(
          (s) => s.status === "planned" && (s.date > today || (s.date === today && s.endMinute > nowMinute)),
        )
        .sort((a, b) => a.date.localeCompare(b.date) || a.startMinute - b.startMinute);
      return {
        ...t,
        subject: t.subjectId ? (subs.get(t.subjectId) ?? null) : null,
        doneMinutes: own.filter((s) => s.status === "done").reduce((sum, s) => sum + sessionMinutes(s), 0),
        plannedMinutes: upcoming.reduce((sum, s) => sum + (s.endMinute - s.startMinute), 0),
        nextSession: upcoming[0] ? { date: upcoming[0].date, startMinute: upcoming[0].startMinute } : null,
        unplacedMinutes: t.status === "todo" ? (unplaced.get(t.id) ?? 0) : 0,
      };
    })
    .sort(compareTasks);
}

/** Non faites d'abord, puis par échéance, puis par priorité. */
function compareTasks(a: Task, b: Task) {
  if (a.status !== b.status) return a.status === "todo" ? -1 : 1;
  const da = a.dueDate ?? "9999-12-31";
  const dbb = b.dueDate ?? "9999-12-31";
  return da.localeCompare(dbb) || b.priority - a.priority || a.title.localeCompare(b.title);
}

/** Une tâche est urgente si elle est en retard, due sous 2 jours, ou un contrôle sous 5 jours. */
export function isUrgent(task: Pick<Task, "status" | "dueDate" | "kind">, today: DateStr) {
  if (task.status !== "todo" || !task.dueDate) return false;
  const days = diffDays(today, task.dueDate);
  return days <= 2 || (task.kind === "controle" && days <= 5);
}

// ---------------------------------------------------------------------------
// Pages

export async function getDashboardData(userId: string, prefs: Preferences, today: DateStr, nowMinute: number) {
  const weekAgo = addDays(today, -7);
  const [occurrences, sessions, allTasks, run] = await Promise.all([
    getOccurrences(userId, prefs, today, 2),
    getSessions(userId, weekAgo, addDays(today, 1)),
    getTasks(userId, today, nowMinute),
    getLatestPlanRun(userId),
  ]);
  const todayOccurrences = occurrences.filter((o) => o.date === today && !o.cancelled);
  const todaySessions = sessions.filter((s) => s.date === today && s.status !== "missed");
  const toConfirm = sessions.filter(
    (s) => s.status === "planned" && (s.date < today || (s.date === today && s.endMinute <= nowMinute)),
  );
  const taskTitles = new Map(allTasks.map((t) => [t.id, t.title]));
  const unplaced = (run?.unplaced ?? [])
    .filter((u) => taskTitles.has(u.taskId))
    .map((u) => ({ ...u, title: taskTitles.get(u.taskId)! }));

  return {
    todayOccurrences,
    tomorrowOccurrences: occurrences.filter((o) => o.date !== today && !o.cancelled),
    todaySessions,
    toConfirm,
    urgentTasks: allTasks.filter((t) => isUrgent(t, today)).slice(0, 6),
    openTaskCount: allTasks.filter((t) => t.status === "todo").length,
    unplaced,
    hasEvents: occurrences.length > 0 || (await getEvents(userId)).length > 0,
  };
}

export async function getPlanningData(userId: string, prefs: Preferences, today: DateStr, nowMinute: number) {
  const end = addDays(today, prefs.horizonDays - 1);
  const [sessions, allTasks, run, occurrences] = await Promise.all([
    getSessions(userId, today, end),
    getTasks(userId, today, nowMinute),
    getLatestPlanRun(userId),
    getOccurrences(userId, prefs, today, prefs.horizonDays),
  ]);
  const taskTitles = new Map(allTasks.map((t) => [t.id, t]));
  return {
    sessions: sessions.filter((s) => s.status !== "missed"),
    occurrences: occurrences.filter((o) => !o.cancelled),
    run,
    unplaced: (run?.unplaced ?? [])
      .filter((u) => taskTitles.has(u.taskId))
      .map((u) => ({ ...u, task: taskTitles.get(u.taskId)! })),
    openTasks: allTasks.filter((t) => t.status === "todo"),
  };
}

// ---------------------------------------------------------------------------
// Connexions ENT (jamais les identifiants : uniquement l'état affichable)

export interface SchoolConnectionView {
  status: "connected" | "error" | "disconnected";
  accountLabel: string | null;
  lastSyncAt: string | null;
  lastError: string | null;
}

export async function getSchoolConnection(userId: string): Promise<SchoolConnectionView | null> {
  const row = await db.query.schoolConnections.findFirst({
    where: and(eq(schema.schoolConnections.userId, userId), eq(schema.schoolConnections.provider, "ecoledirecte")),
  });
  return row ? { status: row.status, accountLabel: row.accountLabel, lastSyncAt: row.lastSyncAt, lastError: row.lastError } : null;
}

export async function hasManualClasses(userId: string) {
  const row = await db.query.events.findFirst({
    where: and(eq(events.userId, userId), eq(events.kind, "class"), eq(events.source, "manual")),
  });
  return Boolean(row);
}
