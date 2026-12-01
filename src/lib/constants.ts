import type { Interval } from "./time";

export const SUBJECT_COLORS = [
  "#6366f1", // indigo
  "#0ea5e9", // bleu ciel
  "#14b8a6", // sarcelle
  "#22c55e", // vert
  "#84cc16", // citron vert
  "#eab308", // ambre
  "#f97316", // orange
  "#ef4444", // rouge
  "#ec4899", // rose
  "#a855f7", // violet
  "#8b5cf6", // lavande
  "#64748b", // ardoise
] as const;

export const SUGGESTED_SUBJECTS: { name: string; color: string }[] = [
  { name: "Mathématiques", color: "#6366f1" },
  { name: "Français", color: "#ec4899" },
  { name: "Histoire-Géographie", color: "#f97316" },
  { name: "Anglais", color: "#0ea5e9" },
  { name: "Espagnol", color: "#eab308" },
  { name: "Allemand", color: "#84cc16" },
  { name: "Physique-Chimie", color: "#a855f7" },
  { name: "SVT", color: "#22c55e" },
  { name: "Philosophie", color: "#8b5cf6" },
  { name: "SES", color: "#14b8a6" },
  { name: "NSI", color: "#64748b" },
  { name: "Technologie", color: "#ef4444" },
];

export const TASK_KINDS = {
  devoir: { label: "Devoir", short: "Devoir" },
  controle: { label: "Contrôle / évaluation", short: "Contrôle" },
  perso: { label: "Tâche personnelle", short: "Perso" },
} as const;
export type TaskKindKey = keyof typeof TASK_KINDS;

export const WORK_TYPES = {
  exercices: "Exercices",
  revision: "Révision",
  lecture: "Lecture",
  redaction: "Rédaction",
  oral: "Oral / exposé",
  projet: "Projet",
  autre: "Autre",
} as const;
export type WorkTypeKey = keyof typeof WORK_TYPES;

export const PRIORITIES = {
  1: { label: "Basse", tone: "muted" },
  2: { label: "Normale", tone: "default" },
  3: { label: "Haute", tone: "danger" },
} as const;

export const EVENT_KINDS = {
  class: { label: "Cours", plural: "Cours" },
  activity: { label: "Activité", plural: "Activités" },
  blocked: { label: "Créneau bloqué", plural: "Créneaux bloqués" },
} as const;
export type EventKindKey = keyof typeof EVENT_KINDS;

export const ACTIVITY_COLOR = "#78716c";
export const BLOCKED_COLOR = "#a8a29e";

/** Durées proposées dans les formulaires (minutes). */
export const DURATION_PRESETS = [15, 30, 45, 60, 90, 120, 180];

const h = (hours: number, minutes = 0) => hours * 60 + minutes;

/** Disponibilités par défaut : après les cours en semaine, matin + après-midi le week-end. */
export function defaultAvailability(): Interval[][] {
  return [
    [{ start: h(16, 30), end: h(21, 30) }],
    [{ start: h(16, 30), end: h(21, 30) }],
    [{ start: h(13, 30), end: h(21, 30) }],
    [{ start: h(16, 30), end: h(21, 30) }],
    [{ start: h(16, 30), end: h(21, 30) }],
    [
      { start: h(9, 30), end: h(12, 30) },
      { start: h(14), end: h(18, 30) },
    ],
    [{ start: h(14), end: h(18, 30) }],
  ];
}
