import "server-only";
import { randomUUID } from "node:crypto";
import { and, eq, gte, inArray, lte } from "drizzle-orm";
import { addDays, type DateStr, nowIn, startOfWeek } from "@/lib/time";
import { db, schema } from "../../db";
import { replan } from "../../planner-service";
import { decrypt, encrypt } from "../crypto";
import {
  EcoleDirecteClient,
  EcoleDirecteError,
  type EdFa,
  type EdHomeworkDay,
  type EdLoginResult,
  type EdRememberedSession,
  type EdStudent,
} from "./client";
import { colorFor, mapHomework, mapLessons, matchSubject } from "./mapping";

const { schoolConnections, events, tasks, subjects, preferences } = schema;
const PROVIDER = "ecoledirecte" as const;
const SOURCE = "ecoledirecte" as const;

/** Semaines d'emploi du temps importées (à partir de la semaine en cours). */
const TIMETABLE_WEEKS = 4;
/** Nombre maximal de journées de devoirs dont on lit le détail. */
const MAX_HOMEWORK_DAYS = 25;

interface StoredCredentials {
  identifiant: string;
  /** Secours si le jeton durable expire (chiffré, comme le reste). */
  motdepasse: string;
  fa: EdFa | null;
  studentId: number;
  uuid?: string;
  session?: EdRememberedSession | null;
}

// ---------------------------------------------------------------------------
// Connexion en plusieurs étapes (identifiants → question de sécurité → choix de l'élève)

interface Pending {
  userId: string;
  client: EcoleDirecteClient;
  identifiant: string;
  motdepasse: string;
  replaceManual: boolean;
  rawOptions: string[];
  fa: EdFa | null;
  uuid: string;
  session: EdRememberedSession | null;
  students: EdStudent[];
  expires: number;
}

const store = globalThis as unknown as { cadenceEdPending?: Map<string, Pending> };
const pending: Map<string, Pending> = (store.cadenceEdPending ??= new Map());

function getPending(userId: string, id: string) {
  for (const [key, p] of pending) if (p.expires < Date.now()) pending.delete(key);
  const p = pending.get(id);
  if (!p || p.userId !== userId) throw new EcoleDirecteError("La connexion a expiré. Recommence depuis le début.");
  return p;
}

export interface ImportSummary {
  lessons: number;
  homework: number;
  newSubjects: number;
}

export type ConnectStep =
  | { step: "question"; pendingId: string; question: string; options: string[] }
  | { step: "student"; pendingId: string; students: { id: number; label: string }[] }
  | { step: "done"; label: string; summary: ImportSummary };

const studentLabel = (s: EdStudent) =>
  [`${s.firstName} ${s.lastName}`.trim(), s.className].filter(Boolean).join(" · ") || `Élève ${s.id}`;

export async function startConnect(
  userId: string,
  identifiant: string,
  motdepasse: string,
  replaceManual: boolean,
): Promise<ConnectStep> {
  const client = new EcoleDirecteClient();
  const uuid = randomUUID();
  const result = await client.login(identifiant, motdepasse, null, uuid);
  const p: Pending = {
    userId,
    client,
    identifiant,
    motdepasse,
    replaceManual,
    rawOptions: [],
    fa: null,
    uuid,
    session: null,
    students: [],
    expires: Date.now() + 10 * 60_000,
  };
  const pendingId = randomUUID();
  pending.set(pendingId, p);

  if (result.status === "2fa") {
    const q = await client.getSecurityQuestion();
    p.rawOptions = q.raw;
    return { step: "question", pendingId, question: q.question, options: q.options };
  }
  p.session = result.session;
  return afterLogin(pendingId, p, result.students);
}

export async function answerQuestion(userId: string, pendingId: string, optionIndex: number): Promise<ConnectStep> {
  const p = getPending(userId, pendingId);
  const raw = p.rawOptions[optionIndex];
  if (raw === undefined) throw new EcoleDirecteError("Choisis une réponse.");
  p.fa = await p.client.answerSecurityQuestion(raw);
  const result = await p.client.login(p.identifiant, p.motdepasse, p.fa, p.uuid);
  if (result.status !== "ok") throw new EcoleDirecteError("École Directe demande encore une vérification. Réessaie.");
  p.session = result.session;
  return afterLogin(pendingId, p, result.students);
}

export async function chooseStudent(userId: string, pendingId: string, studentId: number): Promise<ConnectStep> {
  const p = getPending(userId, pendingId);
  const student = p.students.find((s) => s.id === studentId);
  if (!student) throw new EcoleDirecteError("Élève introuvable.");
  return finish(pendingId, p, student);
}

async function afterLogin(pendingId: string, p: Pending, students: EdStudent[]): Promise<ConnectStep> {
  if (students.length === 0) throw new EcoleDirecteError("Aucun compte élève n'est associé à ces identifiants.");
  if (students.length > 1) {
    p.students = students;
    return { step: "student", pendingId, students: students.map((s) => ({ id: s.id, label: studentLabel(s) })) };
  }
  return finish(pendingId, p, students[0]);
}

async function finish(pendingId: string, p: Pending, student: EdStudent): Promise<ConnectStep> {
  const credentials: StoredCredentials = {
    identifiant: p.identifiant,
    motdepasse: p.motdepasse,
    fa: p.fa,
    studentId: student.id,
    uuid: p.uuid,
    session: p.session,
  };
  const label = studentLabel(student);
  await db
    .insert(schoolConnections)
    .values({ userId: p.userId, provider: PROVIDER, status: "connected", encryptedToken: encrypt(credentials), accountLabel: label })
    .onConflictDoUpdate({
      target: [schoolConnections.userId, schoolConnections.provider],
      set: { status: "connected", encryptedToken: encrypt(credentials), accountLabel: label, lastError: null },
    });

  if (p.replaceManual) {
    await db.delete(events).where(and(eq(events.userId, p.userId), eq(events.kind, "class"), eq(events.source, "manual")));
  }

  const summary = await importData(p.userId, p.client, student.id);
  pending.delete(pendingId);
  return { step: "done", label, summary };
}

// ---------------------------------------------------------------------------
// Synchronisation

export async function getConnection(userId: string) {
  return db.query.schoolConnections.findFirst({
    where: and(eq(schoolConnections.userId, userId), eq(schoolConnections.provider, PROVIDER)),
  });
}

/** Se reconnecte avec les identifiants mémorisés et réimporte tout. */
export async function syncEcoleDirecte(userId: string): Promise<ImportSummary> {
  const connection = await getConnection(userId);
  if (!connection?.encryptedToken) throw new EcoleDirecteError("Aucun compte École Directe connecté.");

  try {
    const creds = decrypt<StoredCredentials>(connection.encryptedToken);
    let client = new EcoleDirecteClient();
    let result: EdLoginResult | null = null;

    // 1. Jeton durable : ni mot de passe, ni question de sécurité.
    if (creds.session) {
      try {
        const r = await client.relogin(creds.session, creds.fa);
        if (r.status === "ok") result = r;
      } catch (error) {
        if (error instanceof EcoleDirecteError && error.code === undefined) throw error; // réseau
      }
    }
    // 2. Secours : identifiants mémorisés.
    if (!result) {
      client = new EcoleDirecteClient();
      const r = await client.login(creds.identifiant, creds.motdepasse, creds.fa, creds.session?.uuid ?? creds.uuid);
      if (r.status === "2fa") {
        throw new EcoleDirecteError("École Directe demande une nouvelle vérification : reconnecte ton compte.", 250);
      }
      result = r;
    }

    if (result.session && result.session.accessToken !== creds.session?.accessToken) {
      await db
        .update(schoolConnections)
        .set({ encryptedToken: encrypt({ ...creds, session: result.session }) })
        .where(eq(schoolConnections.id, connection.id));
    }
    return await importData(userId, client, creds.studentId);
  } catch (error) {
    const message = error instanceof EcoleDirecteError ? error.message : "La synchronisation a échoué.";
    const needsReconnect = error instanceof EcoleDirecteError && (error.code === 250 || error.code === 505);
    await db
      .update(schoolConnections)
      .set({ status: needsReconnect ? "disconnected" : "error", lastError: message })
      .where(eq(schoolConnections.id, connection.id));
    throw error;
  }
}

/** Synchronisation automatique si la dernière date de plus de `maxAgeMinutes`. Ne lève jamais. */
export async function syncIfStale(userId: string, maxAgeMinutes = 120): Promise<boolean> {
  const connection = await getConnection(userId);
  if (!connection || connection.status === "disconnected") return false;
  const last = connection.lastSyncAt ? new Date(connection.lastSyncAt).getTime() : 0;
  if (Date.now() - last < maxAgeMinutes * 60_000) return false;
  try {
    await syncEcoleDirecte(userId);
    return true;
  } catch {
    return false;
  }
}

export async function disconnect(userId: string, removeImported: boolean) {
  await db.delete(schoolConnections).where(and(eq(schoolConnections.userId, userId), eq(schoolConnections.provider, PROVIDER)));
  if (removeImported) {
    await db.delete(events).where(and(eq(events.userId, userId), eq(events.source, SOURCE)));
    await db.delete(tasks).where(and(eq(tasks.userId, userId), eq(tasks.source, SOURCE), eq(tasks.status, "todo")));
  }
}

async function importData(userId: string, client: EcoleDirecteClient, studentId: number): Promise<ImportSummary> {
  const prefs = await db.query.preferences.findFirst({ where: eq(preferences.userId, userId) });
  const today = nowIn(prefs?.timezone ?? "Europe/Paris").date;
  const from = startOfWeek(today);
  const to = addDays(from, TIMETABLE_WEEKS * 7 - 1);

  // 1. Récupération (avant toute écriture : en cas d'échec, rien n'est modifié).
  const lessons = mapLessons(await client.timetable(studentId, from, to));
  const summary = await client.homework(studentId);
  const dates = Object.keys(summary)
    .filter((d) => d >= today)
    .sort()
    .slice(0, MAX_HOMEWORK_DAYS);
  const details: Record<DateStr, EdHomeworkDay | undefined> = {};
  for (const date of dates) {
    try {
      details[date] = await client.homeworkDay(studentId, date);
    } catch {
      details[date] = undefined; // le devoir est importé sans consignes détaillées
    }
  }
  const homework = mapHomework(Object.fromEntries(dates.map((d) => [d, summary[d]])), details);

  // 2. Matières : correspondance avec celles de l'élève, création si besoin.
  const existing = await db.select().from(subjects).where(eq(subjects.userId, userId));
  const refs = existing.map((s) => ({ id: s.id, name: s.name }));
  const used = existing.map((s) => s.color);
  const cache = new Map<string, string | null>();
  let newSubjects = 0;
  const resolve = async (name: string | undefined): Promise<string | null> => {
    const key = name ?? "";
    if (cache.has(key)) return cache.get(key)!;
    const match = matchSubject(name, refs);
    let id: string | null = null;
    if (match && "id" in match) id = match.id;
    else if (match) {
      const color = colorFor(match.create, used);
      const [row] = await db.insert(subjects).values({ userId, name: match.create, color }).returning();
      refs.push({ id: row.id, name: row.name });
      used.push(color);
      newSubjects++;
      id = row.id;
    }
    cache.set(key, id);
    return id;
  };
  // 3. Emploi du temps : remplacement complet de la période importée.
  const lessonRows: (typeof events.$inferInsert)[] = [];
  for (const l of lessons) {
    const subjectId = await resolve(l.subjectName);
    lessonRows.push({
      userId,
      kind: "class",
      title: refs.find((r) => r.id === subjectId)?.name ?? l.title,
      subjectId,
      location: l.location,
      notes: l.teacher ? `Professeur : ${l.teacher}` : null,
      recurrence: "once",
      date: l.date,
      startMinute: l.startMinute,
      endMinute: l.endMinute,
      source: SOURCE,
      externalId: `${l.date}:${l.externalId}`,
    });
  }

  // 4. Devoirs : mise à jour sans écraser ce que l'élève a réglé (durée, priorité).
  const knownTasks = await db
    .select()
    .from(tasks)
    .where(and(eq(tasks.userId, userId), eq(tasks.source, SOURCE)));
  const byExternal = new Map(knownTasks.map((t) => [t.externalId, t]));
  const homeworkSubjects = new Map<string, string | null>();
  for (const h of homework) homeworkSubjects.set(h.externalId, await resolve(h.subjectName));

  await db.transaction(async (tx) => {
    await tx
      .delete(events)
      .where(and(eq(events.userId, userId), eq(events.source, SOURCE), gte(events.date, from), lte(events.date, to)));
    for (let i = 0; i < lessonRows.length; i += 200) await tx.insert(events).values(lessonRows.slice(i, i + 200));

    for (const h of homework) {
      const subjectId = homeworkSubjects.get(h.externalId) ?? null;
      const known = byExternal.get(h.externalId);
      if (known) {
        await tx
          .update(tasks)
          .set({
            title: h.title,
            notes: h.notes,
            dueDate: h.dueDate,
            kind: h.kind,
            subjectId,
            ...(h.done && known.status === "todo" ? { status: "done" as const, completedAt: new Date().toISOString() } : {}),
          })
          .where(eq(tasks.id, known.id));
      } else {
        await tx.insert(tasks).values({
          userId,
          subjectId,
          title: h.title,
          notes: h.notes,
          kind: h.kind,
          workType: h.workType,
          dueDate: h.dueDate,
          estimatedMinutes: h.estimatedMinutes,
          priority: h.kind === "controle" ? 3 : 2,
          status: h.done ? "done" : "todo",
          completedAt: h.done ? new Date().toISOString() : null,
          source: SOURCE,
          externalId: h.externalId,
        });
      }
    }

    // Devoirs à venir retirés du cahier de textes → retirés de Cadence.
    const current = new Set(homework.map((h) => h.externalId));
    const removed = knownTasks
      .filter((t) => t.status === "todo" && t.dueDate && t.dueDate >= today && !current.has(t.externalId ?? ""))
      .map((t) => t.id);
    if (removed.length) await tx.delete(tasks).where(inArray(tasks.id, removed));

    await tx
      .update(schoolConnections)
      .set({ status: "connected", lastSyncAt: new Date().toISOString(), lastError: null })
      .where(and(eq(schoolConnections.userId, userId), eq(schoolConnections.provider, PROVIDER)));
  });

  await replan(userId);
  return { lessons: lessonRows.length, homework: homework.filter((h) => !h.done).length, newSubjects };
}
