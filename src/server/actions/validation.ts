import { z } from "zod";
import { WORK_TYPES } from "@/lib/constants";
import { isDateStr } from "@/lib/time";

const dateStr = z.string().refine(isDateStr, "Date invalide");
const minute = z.number().int().min(0).max(24 * 60);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => (v ? v : null));

export const taskSchema = z.object({
  title: z.string().trim().min(1, "Donne un nom à la tâche").max(200),
  subjectId: z.string().nullable(),
  kind: z.enum(["devoir", "controle", "perso"]),
  workType: z.enum(Object.keys(WORK_TYPES) as [string, ...string[]]),
  dueDate: dateStr.nullable(),
  estimatedMinutes: z.number().int().min(5, "Durée minimale : 5 min").max(20 * 60, "Durée maximale : 20 h"),
  priority: z.number().int().min(1).max(3),
  notes: optionalText(5000),
});
export type TaskInput = z.input<typeof taskSchema>;

export const eventSchema = z
  .object({
    kind: z.enum(["class", "activity", "blocked"]),
    title: z.string().trim().min(1, "Donne un nom").max(120),
    subjectId: z.string().nullable(),
    location: optionalText(120),
    notes: optionalText(2000),
    recurrence: z.enum(["weekly", "once"]),
    /** Jours de répétition (création multiple possible : « lundi et jeudi »). */
    weekdays: z.array(z.number().int().min(0).max(6)),
    date: dateStr.nullable(),
    startMinute: minute,
    endMinute: minute,
    weekParity: z.enum(["all", "A", "B"]),
    validFrom: dateStr.nullable(),
    validUntil: dateStr.nullable(),
  })
  .refine((e) => e.endMinute > e.startMinute, { message: "L'heure de fin doit être après l'heure de début" })
  .refine((e) => e.recurrence === "once" || e.weekdays.length > 0, { message: "Choisis au moins un jour" })
  .refine((e) => e.recurrence === "weekly" || e.date !== null, { message: "Choisis une date" })
  .refine((e) => !e.validFrom || !e.validUntil || e.validFrom <= e.validUntil, {
    message: "La période de validité est incohérente",
  });
export type EventInput = z.input<typeof eventSchema>;

export const sessionTimeSchema = z
  .object({ date: dateStr, startMinute: minute, endMinute: minute })
  .refine((s) => s.endMinute - s.startMinute >= 5, { message: "Une session dure au moins 5 minutes" });

export const newSessionSchema = z
  .object({
    taskId: z.string().nullable(),
    subjectId: z.string().nullable(),
    date: dateStr,
    startMinute: minute,
    endMinute: minute,
  })
  .refine((s) => s.endMinute - s.startMinute >= 5, { message: "Une session dure au moins 5 minutes" })
  .refine((s) => s.taskId || s.subjectId, { message: "Choisis une tâche ou une matière" });

const interval = z.object({ start: minute, end: minute }).refine((i) => i.end > i.start, {
  message: "Une plage doit finir après avoir commencé",
});

export const preferencesSchema = z
  .object({
    availability: z.array(z.array(interval)).length(7),
    dailyTargetWeekday: z.number().int().min(0).max(600),
    dailyTargetWeekend: z.number().int().min(0).max(600),
    dailyMaxMinutes: z.number().int().min(15).max(720),
    sessionMinutes: z.number().int().min(10).max(180),
    minSessionMinutes: z.number().int().min(5).max(120),
    breakMinutes: z.number().int().min(0).max(60),
    bufferMinutes: z.number().int().min(0).max(90),
    preferredPeriod: z.enum(["early", "late", "any"]),
    restDays: z.array(z.number().int().min(0).max(6)),
    horizonDays: z.number().int().min(3).max(28),
    autoReplan: z.boolean(),
    weekAReference: dateStr,
    calendarStartHour: z.number().int().min(0).max(12),
    calendarEndHour: z.number().int().min(13).max(24),
  })
  .partial()
  .refine((p) => !p.minSessionMinutes || !p.sessionMinutes || p.minSessionMinutes <= p.sessionMinutes, {
    message: "La durée minimale doit être inférieure à la durée préférée",
  });
export type PreferencesInput = z.input<typeof preferencesSchema>;

export const subjectSchema = z.object({
  name: z.string().trim().min(1, "Donne un nom à la matière").max(60),
  color: z.string().regex(/^#[0-9a-f]{6}$/i),
  weight: z.number().int().min(1).max(2),
  weeklyGoalMinutes: z.number().int().min(0).max(1200),
});
export type SubjectInput = z.input<typeof subjectSchema>;

export const onboardingSchema = z.object({
  name: z.string().trim().max(60),
  level: optionalText(40),
  subjects: z.array(subjectSchema).min(1, "Choisis au moins une matière"),
  preferences: preferencesSchema,
  demo: z.boolean(),
  connectSchool: z.boolean().default(false),
});
export type OnboardingInput = z.input<typeof onboardingSchema>;
