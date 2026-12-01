/**
 * Moteur de planification de Cadence.
 *
 * Fonction pure : mêmes entrées → même planning. Aucune I/O, aucune lecture de l'horloge.
 *
 * Étapes :
 *  1. temps libre par jour = disponibilités − occupations (± battement) − sessions fixes (± pause)
 *  2. découpage des tâches en sessions de la durée préférée
 *  3. traitement par échéance la plus proche (EDF), puis priorité, puis poids de la matière
 *  4. chaque session est placée sur le jour au meilleur score (charge, marge, espacement…)
 *  5. repli : session raccourcie, sinon travail signalé comme non planifié avec la raison
 *  6. temps restant sous la durée cible → sessions d'approfondissement (objectifs par matière)
 */
import {
  addDays,
  type DateStr,
  diffDays,
  formatDateShort,
  formatDuration,
  type Interval,
  roundDownTo,
  roundUpTo,
  startOfWeek,
  subtractIntervals,
  weekdayOf,
} from "../time";
import type {
  PlannedSession,
  PlannerInput,
  PlannerOutput,
  PlannerPrefs,
  PlannerTask,
  UnplacedWork,
} from "./types";

/** Toutes les heures produites sont alignées sur une grille de 5 minutes. */
const STEP = 5;

/** Jusqu'à 1,4 × la durée préférée, une tâche reste d'un seul tenant (1 h avec des sessions de 45 min). */
const SINGLE_SESSION_TOLERANCE = 1.4;

// Poids du score de placement (plus bas = meilleur jour).
const W = {
  load: 40, // courbe quadratique jusqu'à la durée cible
  overTarget: 60, // franchir la durée cible
  overTargetPerMinute: 3,
  lastDay: 25, // finir la veille de l'échéance plutôt que plus tôt
  sameTaskSameDay: 20,
  sameTaskSameDayExam: 60, // révisions espacées
  examSpacing: 10, // distance au jour idéal de révision
  sameSubjectSameDay: 6,
  partialBonus: 0.5, // en repli, préférer les morceaux les plus longs
  focusSameSubject: 30,
} as const;

interface DayState {
  index: number;
  date: DateStr;
  free: Interval[];
  load: number;
  target: number;
  max: number;
  taskCount: Map<string, number>;
  subjectCount: Map<string, number>;
}

interface Job {
  task: PlannerTask;
  /** Dernier jour (index dans l'horizon) où l'on peut travailler sur la tâche. */
  deadline: number;
  /** Jours jusqu'à l'échéance réelle, pour le tri (Infinity si aucune). */
  dueIn: number;
  overdue: boolean;
  weight: number;
  chunks: number[];
  totalChunks: number;
}

// ---------------------------------------------------------------------------
// Utilitaires exportés (testés séparément)

/**
 * Découpe une durée en sessions proches de la durée préférée.
 * 100 min / 45 → [50, 50] plutôt que [45, 45, 10].
 */
export function splitMinutes(total: number, preferred: number, min: number, minChunks = 1): number[] {
  const rounded = roundUpTo(Math.max(total, 0), STEP);
  if (rounded === 0) return [];
  let n = rounded <= preferred * SINGLE_SESSION_TOLERANCE ? 1 : Math.max(2, Math.round(rounded / preferred));
  n = Math.max(n, minChunks);
  while (n > 1 && rounded / n < min) n--;
  const size = roundUpTo(rounded / n, STEP);
  const chunks: number[] = [];
  let left = rounded;
  while (left > 0) {
    const c = Math.min(size, left);
    chunks.push(c);
    left -= c;
  }
  return chunks;
}

/** Aligne des intervalles libres sur la grille et retire les miettes. */
function normalizeFree(intervals: Interval[]): Interval[] {
  return intervals
    .map((i) => ({ start: roundUpTo(i.start, STEP), end: roundDownTo(i.end, STEP) }))
    .filter((i) => i.end - i.start >= STEP);
}

// ---------------------------------------------------------------------------

export function plan(input: PlannerInput): PlannerOutput {
  const { prefs } = input;
  const days = buildDays(input);
  const subjectWeight = new Map(input.subjects.map((s) => [s.id, s.weight]));
  const sessions: PlannedSession[] = [];
  const unplaced: UnplacedWork[] = [];

  const place = (day: DayState, slot: Interval, s: Omit<PlannedSession, "date" | "start" | "end">) => {
    sessions.push({ ...s, date: day.date, start: slot.start, end: slot.end });
    reserve(day, slot, prefs.breakMinutes);
    if (s.taskId) day.taskCount.set(s.taskId, (day.taskCount.get(s.taskId) ?? 0) + 1);
    if (s.subjectId) day.subjectCount.set(s.subjectId, (day.subjectCount.get(s.subjectId) ?? 0) + 1);
  };

  // --- 1. Tâches à échéance -------------------------------------------------
  const jobs = input.tasks
    .filter((t) => t.remainingMinutes > 0)
    .map((task) => buildJob(task, input, subjectWeight.get(task.subjectId ?? "") ?? 1))
    .filter((job): job is Job => job !== null)
    .sort(
      (a, b) =>
        a.dueIn - b.dueIn ||
        Number(b.overdue) - Number(a.overdue) ||
        b.task.priority - a.task.priority ||
        b.weight - a.weight ||
        b.task.remainingMinutes - a.task.remainingMinutes ||
        a.task.id.localeCompare(b.task.id),
    );

  for (const job of jobs) {
    const candidates = days.slice(0, job.deadline + 1);
    let chunkIndex = 0;
    let missing = 0;

    while (job.chunks.length > 0) {
      const duration = job.chunks.shift()!;
      const choice =
        bestFullSlot(job, candidates, duration, chunkIndex, prefs) ??
        bestPartialSlot(job, candidates, duration, chunkIndex, prefs);

      if (!choice) {
        missing += duration + job.chunks.reduce((a, b) => a + b, 0);
        job.chunks = [];
        break;
      }

      place(choice.day, choice.slot, {
        taskId: job.task.id,
        subjectId: job.task.subjectId,
        kind: "task",
        label: "",
      });
      const placed = choice.slot.end - choice.slot.start;
      if (placed < duration) job.chunks.unshift(duration - placed);
      chunkIndex++;
    }

    if (missing > 0) {
      unplaced.push({ taskId: job.task.id, minutes: missing, reason: unplacedReason(job, candidates, input) });
    }
  }

  // --- 2. Objectifs hebdomadaires par matière --------------------------------
  planFocusSessions(input, days, sessions, place);

  labelSessions(sessions, input);
  sessions.sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start);

  return {
    sessions,
    unplaced,
    days: days.map((d) => ({ date: d.date, plannedMinutes: d.load, targetMinutes: d.target })),
  };
}

// ---------------------------------------------------------------------------
// Construction de l'état

function buildDays(input: PlannerInput): DayState[] {
  const { prefs } = input;
  const days: DayState[] = [];
  for (let index = 0; index < input.horizonDays; index++) {
    const date = addDays(input.today, index);
    const weekday = weekdayOf(date);
    const rest = prefs.restDays.includes(weekday);

    let available = rest ? [] : (prefs.availability[weekday] ?? []).map((i) => ({ ...i }));
    if (index === 0) {
      // Pas de session dans le passé, ni dans les 10 prochaines minutes.
      const earliest = roundUpTo(input.nowMinute + 10, STEP);
      available = subtractIntervals(available, [{ start: 0, end: earliest }]);
    }

    const busy = (input.busy[date] ?? []).map((b) => ({
      start: b.start - prefs.bufferMinutes,
      end: b.end + prefs.bufferMinutes,
    }));
    const fixed = input.fixed.filter((f) => f.date === date);
    const fixedBlocks = fixed.map((f) => ({ start: f.start - prefs.breakMinutes, end: f.end + prefs.breakMinutes }));

    const taskCount = new Map<string, number>();
    const subjectCount = new Map<string, number>();
    for (const f of fixed) {
      if (f.taskId) taskCount.set(f.taskId, (taskCount.get(f.taskId) ?? 0) + 1);
      if (f.subjectId) subjectCount.set(f.subjectId, (subjectCount.get(f.subjectId) ?? 0) + 1);
    }

    const target = rest ? 0 : (prefs.dailyTargetMinutes[weekday] ?? 0);
    days.push({
      index,
      date,
      free: normalizeFree(subtractIntervals(available, [...busy, ...fixedBlocks])),
      load: fixed.reduce((sum, f) => sum + (f.end - f.start), 0),
      target,
      max: Math.max(prefs.dailyMaxMinutes, target),
      taskCount,
      subjectCount,
    });
  }
  return days;
}

function buildJob(task: PlannerTask, input: PlannerInput, weight: number): Job | null {
  const { prefs, horizonDays, today } = input;
  const last = horizonDays - 1;
  let deadline = last;
  let dueIn = Infinity;
  let overdue = false;

  if (task.dueDate) {
    dueIn = diffDays(today, task.dueDate);
    if (dueIn < 0) {
      // En retard : à rattraper au plus vite.
      overdue = true;
      deadline = Math.min(1, last);
    } else if (dueIn === 0) {
      deadline = 0; // pour aujourd'hui : dernière chance
    } else {
      // Un devoir « pour jeudi » se termine mercredi.
      deadline = dueIn - 1;
      if (deadline > last) {
        // Révisions d'un contrôle lointain : on attend qu'il entre dans l'horizon,
        // réviser trois semaines avant n'a pas d'intérêt.
        if (task.kind === "controle") return null;
        deadline = last;
      }
    }
  }

  const minChunks = task.kind === "controle" && task.remainingMinutes >= 2 * prefs.minSessionMinutes ? 2 : 1;
  const chunks = splitMinutes(task.remainingMinutes, prefs.sessionMinutes, prefs.minSessionMinutes, minChunks);
  return { task, deadline, dueIn, overdue, weight, chunks, totalChunks: chunks.length };
}

// ---------------------------------------------------------------------------
// Placement

interface Choice {
  day: DayState;
  slot: Interval;
  score: number;
}

function findSlot(day: DayState, duration: number, period: PlannerPrefs["preferredPeriod"]): Interval | null {
  const fits = day.free.filter((i) => i.end - i.start >= duration);
  if (fits.length === 0) return null;
  if (period === "late") {
    const i = fits[fits.length - 1];
    return { start: i.end - duration, end: i.end };
  }
  const i = fits[0];
  return { start: i.start, end: i.start + duration };
}

function reserve(day: DayState, slot: Interval, breakMinutes: number) {
  day.free = normalizeFree(
    subtractIntervals(day.free, [{ start: slot.start - breakMinutes, end: slot.end + breakMinutes }]),
  );
  day.load += slot.end - slot.start;
}

function largestFree(day: DayState): number {
  return day.free.reduce((max, i) => Math.max(max, i.end - i.start), 0);
}

/** Jour idéal pour la k-ième révision d'un contrôle : réparties, la dernière la veille. */
function idealExamDay(job: Job, k: number): number {
  const n = job.totalChunks;
  const d = job.deadline;
  if (n <= 1) return d;
  const spread = Math.min(d, Math.max(2, n * 2 - 1));
  const start = d - spread;
  return Math.min(d, Math.round(start + (spread * k) / (n - 1)));
}

function scoreDay(job: Job, day: DayState, duration: number, k: number): number {
  const loadAfter = day.load + duration;
  let score = W.load * (loadAfter / Math.max(day.target, 1)) ** 2;
  if (loadAfter > day.target) score += W.overTarget + W.overTargetPerMinute * (loadAfter - day.target);

  const sameTask = day.taskCount.get(job.task.id) ?? 0;
  const sameSubject = job.task.subjectId ? (day.subjectCount.get(job.task.subjectId) ?? 0) - sameTask : 0;
  score += W.sameSubjectSameDay * Math.max(0, sameSubject);

  if (job.task.kind === "controle") {
    score += W.examSpacing * Math.abs(day.index - idealExamDay(job, k));
    score += W.sameTaskSameDayExam * sameTask;
  } else {
    // Avancer le travail, d'autant plus qu'il est prioritaire.
    const earliness = job.overdue ? 20 : job.dueIn === Infinity ? 1 : 1.5 + 1.5 * job.task.priority + 1.5 * (job.weight - 1);
    score += earliness * day.index;
    const slack = job.deadline - day.index;
    if (job.deadline > 0) score += W.lastDay / (slack + 1);
    score += W.sameTaskSameDay * sameTask;
  }
  return score;
}

function bestFullSlot(job: Job, days: DayState[], duration: number, k: number, prefs: PlannerPrefs): Choice | null {
  let best: Choice | null = null;
  for (const day of days) {
    if (day.load + duration > day.max) continue;
    const slot = findSlot(day, duration, prefs.preferredPeriod);
    if (!slot) continue;
    const score = scoreDay(job, day, duration, k);
    if (!best || score < best.score) best = { day, slot, score };
  }
  return best;
}

/** Repli : aucun jour n'a la place pour la session entière → on prend le plus gros morceau possible. */
function bestPartialSlot(job: Job, days: DayState[], duration: number, k: number, prefs: PlannerPrefs): Choice | null {
  const minLength = Math.min(prefs.minSessionMinutes, duration);
  let best: Choice | null = null;
  for (const day of days) {
    const length = roundDownTo(Math.min(duration, largestFree(day), day.max - day.load), STEP);
    if (length < minLength) continue;
    const slot = findSlot(day, length, prefs.preferredPeriod);
    if (!slot) continue;
    const score = scoreDay(job, day, length, k) - W.partialBonus * length;
    if (!best || score < best.score) best = { day, slot, score };
  }
  return best;
}

function unplacedReason(job: Job, days: DayState[], input: PlannerInput): string {
  const minLength = Math.min(input.prefs.minSessionMinutes, 15);
  const when = job.task.dueDate ? formatDateShort(job.task.dueDate) : null;

  if (job.overdue) return "Tâche en retard : plus de créneau libre aujourd'hui ni demain.";
  if (job.dueIn === 0) return "À rendre aujourd'hui : plus de créneau libre aujourd'hui.";
  const anyFree = days.some((d) => largestFree(d) >= minLength);
  const anyCapacity = days.some((d) => d.max - d.load >= minLength);
  const before = when ? ` avant le ${when}` : "";
  if (!anyFree) return `Plus aucun créneau libre${before}.`;
  if (!anyCapacity)
    return `Limite de ${formatDuration(input.prefs.dailyMaxMinutes)} de travail par jour atteinte${before}.`;
  return `Les créneaux restants${before} sont trop courts.`;
}

// ---------------------------------------------------------------------------
// Objectifs hebdomadaires

function planFocusSessions(
  input: PlannerInput,
  days: DayState[],
  sessions: PlannedSession[],
  place: (day: DayState, slot: Interval, s: Omit<PlannedSession, "date" | "start" | "end">) => void,
) {
  const { prefs } = input;
  const goals = input.subjects
    .filter((s) => s.weeklyGoalMinutes > 0)
    .sort((a, b) => b.weight - a.weight || a.name.localeCompare(b.name));
  if (goals.length === 0) return;

  const key = (date: DateStr, subjectId: string) => `${startOfWeek(date)}|${subjectId}`;
  const done = new Map<string, number>();
  const add = (date: DateStr, subjectId: string | null, minutes: number) => {
    if (!subjectId) return;
    done.set(key(date, subjectId), (done.get(key(date, subjectId)) ?? 0) + minutes);
  };
  for (const f of input.fixed) add(f.date, f.subjectId, f.end - f.start);
  for (const s of sessions) add(s.date, s.subjectId, s.end - s.start);

  const weeks = new Map<DateStr, DayState[]>();
  for (const day of days) {
    const w = startOfWeek(day.date);
    weeks.set(w, [...(weeks.get(w) ?? []), day]);
  }

  for (const [week, weekDays] of weeks) {
    // Semaine partielle (début ou fin d'horizon) : objectif au prorata.
    const fraction = weekDays.length / 7;
    const need = new Map(
      goals.map((s) => [s.id, Math.round(s.weeklyGoalMinutes * fraction) - (done.get(`${week}|${s.id}`) ?? 0)]),
    );

    // Tour à tour, en commençant par les matières prioritaires : aucune n'est oubliée.
    let progress = true;
    while (progress) {
      progress = false;
      for (const subject of goals) {
        const remaining = need.get(subject.id)!;
        if (remaining < prefs.minSessionMinutes) continue;
        const rest = roundUpTo(remaining, STEP);
        const duration = rest <= prefs.sessionMinutes * SINGLE_SESSION_TOLERANCE ? rest : prefs.sessionMinutes;

        let best: Choice | null = null;
        for (const day of weekDays) {
          // Le travail en plus ne doit jamais dépasser la durée cible.
          if (day.load + duration > day.target) continue;
          const slot = findSlot(day, duration, prefs.preferredPeriod);
          if (!slot) continue;
          const score =
            W.load * ((day.load + duration) / Math.max(day.target, 1)) ** 2 +
            W.focusSameSubject * (day.subjectCount.get(subject.id) ?? 0) +
            0.5 * day.index;
          if (!best || score < best.score) best = { day, slot, score };
        }
        if (!best) continue;

        place(best.day, best.slot, { taskId: null, subjectId: subject.id, kind: "focus", label: "Approfondissement" });
        need.set(subject.id, remaining - duration);
        progress = true;
      }
    }
  }
}

// ---------------------------------------------------------------------------

function labelSessions(sessions: PlannedSession[], input: PlannerInput) {
  const byTask = new Map<string, PlannedSession[]>();
  for (const s of sessions) {
    if (!s.taskId) continue;
    byTask.set(s.taskId, [...(byTask.get(s.taskId) ?? []), s]);
  }
  const tasks = new Map(input.tasks.map((t) => [t.id, t]));
  for (const [taskId, list] of byTask) {
    const task = tasks.get(taskId)!;
    list.sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start);
    const n = list.length;
    list.forEach((s, i) => {
      if (task.kind === "controle") {
        const isEve = task.dueDate !== null && s.date === addDays(task.dueDate, -1);
        s.label = i === n - 1 && isEve && n > 1 ? "Révision finale" : n > 1 ? `Révision ${i + 1}/${n}` : "Révision";
      } else {
        s.label = n > 1 ? `Partie ${i + 1}/${n}` : "";
      }
    });
  }
}
