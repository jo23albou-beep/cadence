/**
 * Utilitaires de temps « heure murale ».
 *
 * Une date est une chaîne locale `YYYY-MM-DD`, une heure un nombre de minutes depuis
 * minuit. Aucun calcul ne dépend du fuseau du serveur : les objets Date ne sont utilisés
 * qu'en UTC, comme calculatrice de calendrier.
 */

export type DateStr = string;

/** 0 = lundi … 6 = dimanche (convention scolaire française). */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export interface Interval {
  start: number;
  end: number;
}

const DAY_MS = 86_400_000;

function toUtc(date: DateStr): Date {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function fromUtc(d: Date): DateStr {
  return d.toISOString().slice(0, 10);
}

export function isDateStr(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(toUtc(value).getTime());
}

export function addDays(date: DateStr, days: number): DateStr {
  return fromUtc(new Date(toUtc(date).getTime() + days * DAY_MS));
}

/** Nombre de jours de `from` à `to` (positif si `to` est après). */
export function diffDays(from: DateStr, to: DateStr): number {
  return Math.round((toUtc(to).getTime() - toUtc(from).getTime()) / DAY_MS);
}

export function weekdayOf(date: DateStr): Weekday {
  return ((toUtc(date).getUTCDay() + 6) % 7) as Weekday;
}

export function startOfWeek(date: DateStr): DateStr {
  return addDays(date, -weekdayOf(date));
}

export function datesBetween(from: DateStr, count: number): DateStr[] {
  return Array.from({ length: count }, (_, i) => addDays(from, i));
}

/** Semaine A ou B, relativement à un lundi de référence en semaine A. */
export function weekParity(date: DateStr, weekAReference: DateStr): "A" | "B" {
  const weeks = Math.floor(diffDays(startOfWeek(weekAReference), startOfWeek(date)) / 7);
  return ((weeks % 2) + 2) % 2 === 0 ? "A" : "B";
}

/** Date et minute courantes dans le fuseau de l'utilisateur. */
export function nowIn(timeZone: string, at: Date = new Date()): { date: DateStr; minute: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(at);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    minute: Number(get("hour")) * 60 + Number(get("minute")),
  };
}

// ---------------------------------------------------------------------------
// Minutes

export function roundUpTo(value: number, step: number): number {
  return Math.ceil(value / step) * step;
}

export function roundDownTo(value: number, step: number): number {
  return Math.floor(value / step) * step;
}

/** 510 → "8h30", 1080 → "18h". */
export function formatMinute(minute: number): string {
  const h = Math.floor(minute / 60);
  const m = minute % 60;
  return m === 0 ? `${h}h` : `${h}h${String(m).padStart(2, "0")}`;
}

/** 510 → "08:30" (valeur d'un <input type="time">). */
export function minuteToInput(minute: number): string {
  return `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
}

export function inputToMinute(value: string): number {
  const [h, m] = value.split(":").map(Number);
  return h * 60 + (m || 0);
}

/** 95 → "1 h 35", 45 → "45 min", 120 → "2 h". */
export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h} h` : `${h} h ${String(m).padStart(2, "0")}`;
}

// ---------------------------------------------------------------------------
// Dates lisibles (français)

const fmt = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("fr-FR", { ...options, timeZone: "UTC" });

const longFmt = fmt({ weekday: "long", day: "numeric", month: "long" });
const shortFmt = fmt({ weekday: "short", day: "numeric", month: "short" });
const dayNumFmt = fmt({ day: "numeric" });
const monthFmt = fmt({ month: "long", year: "numeric" });

export const formatDateLong = (date: DateStr) => longFmt.format(toUtc(date));
export const formatDateShort = (date: DateStr) => shortFmt.format(toUtc(date)).replace(/\./g, "");
export const formatDayNumber = (date: DateStr) => dayNumFmt.format(toUtc(date));
export const formatMonth = (date: DateStr) => monthFmt.format(toUtc(date));

export const WEEKDAY_LABELS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];
export const WEEKDAY_SHORT = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];

/** « aujourd'hui », « demain », « jeudi », « lun. 8 déc. » selon la distance. */
export function relativeDay(date: DateStr, today: DateStr): string {
  const d = diffDays(today, date);
  if (d === 0) return "aujourd'hui";
  if (d === 1) return "demain";
  if (d === -1) return "hier";
  if (d > 1 && d < 7) return WEEKDAY_LABELS[weekdayOf(date)].toLowerCase();
  return formatDateShort(date);
}

// ---------------------------------------------------------------------------
// Intervalles

/** Trie et fusionne des intervalles qui se chevauchent ou se touchent. */
export function mergeIntervals(intervals: Interval[]): Interval[] {
  const sorted = intervals.filter((i) => i.end > i.start).sort((a, b) => a.start - b.start);
  const out: Interval[] = [];
  for (const i of sorted) {
    const last = out[out.length - 1];
    if (last && i.start <= last.end) last.end = Math.max(last.end, i.end);
    else out.push({ ...i });
  }
  return out;
}

/** `base` privé de toutes les zones de `remove`. */
export function subtractIntervals(base: Interval[], remove: Interval[]): Interval[] {
  let result = mergeIntervals(base);
  for (const r of mergeIntervals(remove)) {
    const next: Interval[] = [];
    for (const b of result) {
      if (r.end <= b.start || r.start >= b.end) {
        next.push(b);
        continue;
      }
      if (r.start > b.start) next.push({ start: b.start, end: r.start });
      if (r.end < b.end) next.push({ start: r.end, end: b.end });
    }
    result = next;
  }
  return result;
}

export function overlaps(a: Interval, b: Interval): boolean {
  return a.start < b.end && b.start < a.end;
}
