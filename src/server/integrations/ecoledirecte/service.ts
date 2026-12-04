import "server-only";
import { and, eq, gte, inArray, isNull, lt, lte } from "drizzle-orm";
import { addDays, type DateStr, nowIn, startOfWeek } from "@/lib/time";
import { db, schema } from "../../db";
import { replan } from "../../planner-service";
import { createUser } from "../../create-user";
import { decrypt, encrypt } from "../crypto";
import {
  EcoleDirecteClient,
  EcoleDirecteError,
  type EdClientState,
  type EdFa,
  type EdHomeworkDay,
  type EdStudent,
} from "./client";
import { colorFor, mapHomework, mapLessons, matchSubject } from "./mapping";

const { schoolConnections, edLoginAttempts, events, tasks, subjects, preferences, users } = schema;
const PROVIDER = "ecoledirecte" as const;
const SOURCE = "ecoledirecte" as const;

/** Semaines d'emploi du temps importées (à partir de la semaine en cours). */
const TIMETABLE_WEEKS = 4;
/** Nombre maximal de journées de devoirs dont on lit le détail. */
const MAX_HOMEWORK_DAYS = 25;

interface StoredCredentials {
  identifiant: string;
  /** Chiffré : sert à se reconnecter à chaque synchronisation (avec cn/cv, sans question). */
  motdepasse: string;
  fa: EdFa | null;
  studentId: number;
}

// ---------------------------------------------------------------------------
// Connexion en plusieurs étapes (identifiants → question de sécurité → choix de l'élève)

interface Pending {
  /** null : connexion à Cadence (le profil n'est connu qu'à la fin). */
  userId: string | null;
  client: EcoleDirecteClient;
  identifiant: string;
  motdepasse: string;
  replaceManual: boolean;
  rawOptions: string[];
  fa: EdFa | null;
  students: EdStudent[];
}

type PendingRecord = Omit<Pending, "client" | "userId"> & { client: EdClientState };

const PENDING_TTL_MS = 10 * 60_000;

/** Enregistre (chiffrée) la connexion en cours : l'étape suivante peut arriver sur une autre instance. */
async function savePending(p: Pending, id?: string): Promise<string> {
  const { client, userId, ...rest } = p;
  const payload = encrypt({ ...rest, client: client.snapshot() } satisfies PendingRecord);
  const expiresAt = new Date(Date.now() + PENDING_TTL_MS).toISOString();
  if (id) {
    await db.update(edLoginAttempts).set({ payload, expiresAt }).where(eq(edLoginAttempts.id, id));
    return id;
  }
  await db.delete(edLoginAttempts).where(lt(edLoginAttempts.expiresAt, new Date().toISOString()));
  const [row] = await db.insert(edLoginAttempts).values({ userId, payload, expiresAt }).returning({ id: edLoginAttempts.id });
  return row.id;
}

async function loadPending(userId: string | null, id: string): Promise<Pending> {
  const row = await db.query.edLoginAttempts.findFirst({
    where: and(eq(edLoginAttempts.id, id), userId ? eq(edLoginAttempts.userId, userId) : isNull(edLoginAttempts.userId)),
  });
  if (!row || row.expiresAt < new Date().toISOString()) {
    throw new EcoleDirecteError("La connexion a expiré. Recommence depuis le début.");
  }
  const record = decrypt<PendingRecord>(row.payload);
  return { ...record, userId, client: EcoleDirecteClient.restore(record.client) };
}

const deletePending = (id: string) => db.delete(edLoginAttempts).where(eq(edLoginAttempts.id, id));

export interface ImportSummary {
  lessons: number;
  homework: number;
  newSubjects: number;
}

export type ConnectStep =
  | { step: "question"; pendingId: string; question: string; options: string[] }
  | { step: "student"; pendingId: string; students: { id: number; label: string }[] }
  /** `summary` : null pour une connexion à Cadence (l'import se fait ensuite). */
  | { step: "done"; label: string; summary: ImportSummary | null; userId: string };

const studentLabel = (s: EdStudent) =>
  [`${s.firstName} ${s.lastName}`.trim(), s.className].filter(Boolean).join(" · ") || `Élève ${s.id}`;

export async function startConnect(
  userId: string | null,
  identifiant: string,
  motdepasse: string,
  replaceManual: boolean,
): Promise<ConnectStep> {
  const client = new EcoleDirecteClient();
  const result = await client.login(identifiant, motdepasse);
  const p: Pending = { userId, client, identifiant, motdepasse, replaceManual, rawOptions: [], fa: null, students: [] };

  if (result.status === "2fa") {
    const q = await client.getSecurityQuestion();
    p.rawOptions = q.raw;
    const pendingId = await savePending(p);
    return { step: "question", pendingId, question: q.question, options: q.options };
  }
  return afterLogin(null, p, result.students);
}

export async function answerQuestion(userId: string | null, pendingId: string, optionIndex: number): Promise<ConnectStep> {
  const p = await loadPending(userId, pendingId);
  const raw = p.rawOptions[optionIndex];
  if (raw === undefined) throw new EcoleDirecteError("Choisis une réponse.");
  p.fa = await p.client.answerSecurityQuestion(raw);
  // Comme MoyennesED : nouvelle connexion complète avec les clés obtenues.
  const result = await p.client.login(p.identifiant, p.motdepasse, p.fa);
  if (result.status !== "ok") throw new EcoleDirecteError("École Directe demande encore une vérification. Réessaie.");
  return afterLogin(pendingId, p, result.students);
}

export async function chooseStudent(userId: string | null, pendingId: string, studentId: number): Promise<ConnectStep> {
  const p = await loadPending(userId, pendingId);
  const student = p.students.find((s) => s.id === studentId);
  if (!student) throw new EcoleDirecteError("Élève introuvable.");
  return finish(pendingId, p, student);
}

async function afterLogin(pendingId: string | null, p: Pending, students: EdStudent[]): Promise<ConnectStep> {
  if (students.length === 0) throw new EcoleDirecteError("Aucun compte élève n'est associé à ces identifiants.");
  if (students.length > 1) {
    p.students = students;
    const id = await savePending(p, pendingId ?? undefined);
    return { step: "student", pendingId: id, students: students.map((s) => ({ id: s.id, label: studentLabel(s) })) };
  }
  return finish(pendingId, p, students[0]);
}

async function finish(pendingId: string | null, p: Pending, student: EdStudent): Promise<ConnectStep> {
  const credentials: StoredCredentials = {
    identifiant: p.identifiant,
    motdepasse: p.motdepasse,
    fa: p.fa,
    studentId: student.id,
  };
  const label = studentLabel(student);
  const loginKey = edLoginKey(student.id);
  const userId = p.userId ?? (await loginUser(loginKey, student));
  if (p.userId) {
    // Connexion depuis les réglages : le compte École Directe ne doit pas déjà avoir son propre profil.
    const owner = await db.query.users.findFirst({ where: eq(users.loginKey, loginKey) });
    if (owner && owner.id !== userId) {
      throw new EcoleDirecteError("Ce compte École Directe a déjà son propre profil Cadence : déconnecte-toi et connecte-toi avec lui.");
    }
    if (!owner) await db.update(users).set({ loginKey }).where(and(eq(users.id, userId), isNull(users.loginKey)));
  }
  await db
    .insert(schoolConnections)
    .values({ userId, provider: PROVIDER, status: "connected", encryptedToken: encrypt(credentials), accountLabel: label })
    .onConflictDoUpdate({
      target: [schoolConnections.userId, schoolConnections.provider],
      set: { status: "connected", encryptedToken: encrypt(credentials), accountLabel: label, lastError: null },
    });

  if (p.replaceManual) {
    await db.delete(events).where(and(eq(events.userId, userId), eq(events.kind, "class"), eq(events.source, "manual")));
  }

  // Connexion à Cadence : pas d'import ici (rapide) ; il suit l'accueil ou la synchro automatique.
  const summary = p.userId ? await importData(userId, p.client, student.id) : null;
  if (pendingId) await deletePending(pendingId);
  return { step: "done", label, summary, userId };
}

export const edLoginKey = (studentId: number) => `${PROVIDER}:${studentId}`;

/**
 * Profil d'un élève qui se connecte : le sien, sinon un profil d'avant les comptes déjà relié
 * à cet élève (repris), sinon un nouveau profil.
 */
export async function loginUser(loginKey: string, student: EdStudent): Promise<string> {
  const existing = await db.query.users.findFirst({ where: eq(users.loginKey, loginKey) });
  if (existing) return existing.id;

  const legacy = await db
    .select({ userId: users.id, token: schoolConnections.encryptedToken })
    .from(users)
    .innerJoin(schoolConnections, and(eq(schoolConnections.userId, users.id), eq(schoolConnections.provider, PROVIDER)))
    .where(isNull(users.loginKey));
  for (const row of legacy) {
    try {
      if (row.token && decrypt<StoredCredentials>(row.token).studentId === student.id) {
        await db.update(users).set({ loginKey }).where(eq(users.id, row.userId));
        return row.userId;
      }
    } catch {
      // identifiants chiffrés avec une autre clé : ce profil n'est pas repris
    }
  }
  const user = await createUser({ name: student.firstName, loginKey });
  return user.id;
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
    const client = new EcoleDirecteClient();
    const result = await client.login(creds.identifiant, creds.motdepasse, creds.fa);
    if (result.status === "2fa") {
      throw new EcoleDirecteError("École Directe demande une nouvelle vérification : reconnecte ton compte.", 250);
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
  // Une journée à la fois : le jeton peut changer à chaque réponse.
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
