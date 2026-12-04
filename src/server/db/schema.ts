import { sql } from "drizzle-orm";
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import type { Interval } from "@/lib/time";

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());
const createdAt = () =>
  text("created_at")
    .notNull()
    .default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ','now'))`);
const userId = () =>
  text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" });

/** Provenance d'une donnée : saisie manuelle ou synchronisation (V2). */
export type Source = "manual" | "pronote" | "ecoledirecte";

export const users = sqliteTable(
  "users",
  {
    id: id(),
    name: text("name").notNull().default(""),
    level: text("level"),
    onboardedAt: text("onboarded_at"),
    /** Compte de connexion : « ecoledirecte:<id élève> ». Un élève = un profil. */
    loginKey: text("login_key"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("users_login_key_idx").on(t.loginKey)],
);

/** Sessions de connexion : le cookie porte un jeton aléatoire, la base n'en garde que l'empreinte. */
export const authSessions = sqliteTable(
  "auth_sessions",
  {
    id: id(),
    tokenHash: text("token_hash").notNull(),
    userId: userId(),
    createdAt: createdAt(),
    expiresAt: text("expires_at").notNull(),
  },
  (t) => [uniqueIndex("auth_sessions_token_idx").on(t.tokenHash)],
);

export const preferences = sqliteTable("preferences", {
  userId: text("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  /** Plages de travail acceptées, une liste par jour (0 = lundi). */
  availability: text("availability", { mode: "json" }).$type<Interval[][]>().notNull(),
  dailyTargetWeekday: integer("daily_target_weekday").notNull().default(90),
  dailyTargetWeekend: integer("daily_target_weekend").notNull().default(120),
  dailyMaxMinutes: integer("daily_max_minutes").notNull().default(180),
  sessionMinutes: integer("session_minutes").notNull().default(45),
  minSessionMinutes: integer("min_session_minutes").notNull().default(20),
  breakMinutes: integer("break_minutes").notNull().default(10),
  bufferMinutes: integer("buffer_minutes").notNull().default(15),
  preferredPeriod: text("preferred_period", { enum: ["early", "late", "any"] }).notNull().default("early"),
  restDays: text("rest_days", { mode: "json" }).$type<number[]>().notNull(),
  horizonDays: integer("horizon_days").notNull().default(14),
  autoReplan: integer("auto_replan", { mode: "boolean" }).notNull().default(true),
  /** Un lundi en semaine A, pour les emplois du temps alternés. */
  weekAReference: text("week_a_reference").notNull(),
  timezone: text("timezone").notNull().default("Europe/Paris"),
  /** Plage horaire affichée par le calendrier. */
  calendarStartHour: integer("calendar_start_hour").notNull().default(7),
  calendarEndHour: integer("calendar_end_hour").notNull().default(22),
});

export const subjects = sqliteTable(
  "subjects",
  {
    id: id(),
    userId: userId(),
    name: text("name").notNull(),
    color: text("color").notNull(),
    /** 1 = normale, 2 = prioritaire. */
    weight: integer("weight").notNull().default(1),
    /** Temps total souhaité par semaine (0 = pas d'objectif). */
    weeklyGoalMinutes: integer("weekly_goal_minutes").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [index("subjects_user_idx").on(t.userId)],
);

export const events = sqliteTable(
  "events",
  {
    id: id(),
    userId: userId(),
    kind: text("kind", { enum: ["class", "activity", "blocked"] }).notNull(),
    title: text("title").notNull(),
    subjectId: text("subject_id").references(() => subjects.id, { onDelete: "set null" }),
    location: text("location"),
    notes: text("notes"),
    recurrence: text("recurrence", { enum: ["weekly", "once"] }).notNull(),
    weekday: integer("weekday"),
    date: text("date"),
    startMinute: integer("start_minute").notNull(),
    endMinute: integer("end_minute").notNull(),
    weekParity: text("week_parity", { enum: ["all", "A", "B"] }).notNull().default("all"),
    validFrom: text("valid_from"),
    validUntil: text("valid_until"),
    source: text("source").$type<Source>().notNull().default("manual"),
    externalId: text("external_id"),
    createdAt: createdAt(),
  },
  (t) => [index("events_user_idx").on(t.userId), uniqueIndex("events_external_idx").on(t.userId, t.source, t.externalId)],
);

/** Occurrence annulée d'un événement récurrent (cours annulé, absence de prof…). */
export const eventExceptions = sqliteTable(
  "event_exceptions",
  {
    id: id(),
    eventId: text("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    date: text("date").notNull(),
  },
  (t) => [uniqueIndex("event_exceptions_unique").on(t.eventId, t.date)],
);

export const tasks = sqliteTable(
  "tasks",
  {
    id: id(),
    userId: userId(),
    subjectId: text("subject_id").references(() => subjects.id, { onDelete: "set null" }),
    title: text("title").notNull(),
    kind: text("kind", { enum: ["devoir", "controle", "perso"] }).notNull().default("devoir"),
    workType: text("work_type").notNull().default("exercices"),
    dueDate: text("due_date"),
    estimatedMinutes: integer("estimated_minutes").notNull().default(30),
    priority: integer("priority").notNull().default(2),
    notes: text("notes"),
    status: text("status", { enum: ["todo", "done"] }).notNull().default("todo"),
    completedAt: text("completed_at"),
    source: text("source").$type<Source>().notNull().default("manual"),
    externalId: text("external_id"),
    createdAt: createdAt(),
  },
  (t) => [
    index("tasks_user_status_idx").on(t.userId, t.status),
    uniqueIndex("tasks_external_idx").on(t.userId, t.source, t.externalId),
  ],
);

export const planRuns = sqliteTable("plan_runs", {
  id: id(),
  userId: userId(),
  createdAt: createdAt(),
  unplaced: text("unplaced", { mode: "json" })
    .$type<{ taskId: string; minutes: number; reason: string }[]>()
    .notNull(),
  sessionCount: integer("session_count").notNull().default(0),
});

export const workSessions = sqliteTable(
  "work_sessions",
  {
    id: id(),
    userId: userId(),
    taskId: text("task_id").references(() => tasks.id, { onDelete: "cascade" }),
    subjectId: text("subject_id").references(() => subjects.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: ["task", "focus"] }).notNull().default("task"),
    label: text("label").notNull().default(""),
    date: text("date").notNull(),
    startMinute: integer("start_minute").notNull(),
    endMinute: integer("end_minute").notNull(),
    status: text("status", { enum: ["planned", "done", "missed"] }).notNull().default("planned"),
    /** Déplacée ou créée par l'élève : la régénération n'y touche pas. */
    locked: integer("locked", { mode: "boolean" }).notNull().default(false),
    origin: text("origin", { enum: ["auto", "manual"] }).notNull().default("auto"),
    actualMinutes: integer("actual_minutes"),
    planRunId: text("plan_run_id").references(() => planRuns.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("work_sessions_user_date_idx").on(t.userId, t.date)],
);

/** V2 : comptes Pronote / École Directe. Le jeton est chiffré (AES-256-GCM) avant stockage. */
export const schoolConnections = sqliteTable(
  "school_connections",
  {
  id: id(),
  userId: userId(),
  provider: text("provider", { enum: ["pronote", "ecoledirecte"] }).notNull(),
  status: text("status", { enum: ["connected", "error", "disconnected"] }).notNull(),
  encryptedToken: text("encrypted_token"),
  /** Élève connecté, affiché dans les réglages (« Léa Martin · 1ère 3 »). */
  accountLabel: text("account_label"),
  lastSyncAt: text("last_sync_at"),
  lastError: text("last_error"),
  createdAt: createdAt(),
  },
  (t) => [uniqueIndex("school_connections_provider_idx").on(t.userId, t.provider)],
);

/**
 * Connexion à une plateforme en cours (entre l'identifiant et la question de sécurité).
 * Stockée en base, chiffrée : en ligne, chaque étape peut être servie par une instance différente.
 */
export const schoolLoginAttempts = sqliteTable("school_login_attempts", {
  id: id(),
  userId: userId(),
  payload: text("payload").notNull(),
  expiresAt: text("expires_at").notNull(),
});

/**
 * Remplace school_login_attempts (gardée vide) : `userId` est absent quand l'étape sert
 * à se connecter à Cadence, avant de savoir de quel profil il s'agit.
 */
export const edLoginAttempts = sqliteTable("ed_login_attempts", {
  id: id(),
  userId: text("user_id").references(() => users.id, { onDelete: "cascade" }),
  payload: text("payload").notNull(),
  expiresAt: text("expires_at").notNull(),
});

export type User = typeof users.$inferSelect;
export type Preferences = typeof preferences.$inferSelect;
export type Subject = typeof subjects.$inferSelect;
export type CalendarEvent = typeof events.$inferSelect;
export type Task = typeof tasks.$inferSelect;
export type WorkSession = typeof workSessions.$inferSelect;
export type PlanRun = typeof planRuns.$inferSelect;
export type SchoolConnection = typeof schoolConnections.$inferSelect;
