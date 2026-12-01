import { describe, expect, it } from "vitest";
import { addDays, type DateStr, type Interval, overlaps, weekdayOf } from "../time";
import { plan, splitMinutes } from "./engine";
import type { PlannerInput, PlannerPrefs, PlannerTask, PlannedSession } from "./types";

const MONDAY = "2026-12-07";

const h = (hours: number, minutes = 0) => hours * 60 + minutes;

const prefs: PlannerPrefs = {
  availability: [
    [{ start: h(13), end: h(21, 30) }],
    [{ start: h(13), end: h(21, 30) }],
    [{ start: h(13), end: h(21, 30) }],
    [{ start: h(13), end: h(21, 30) }],
    [{ start: h(13), end: h(21, 30) }],
    [
      { start: h(9, 30), end: h(12, 30) },
      { start: h(14), end: h(18, 30) },
    ],
    [{ start: h(14), end: h(18, 30) }],
  ],
  dailyTargetMinutes: [90, 90, 120, 90, 60, 150, 90],
  dailyMaxMinutes: 180,
  sessionMinutes: 45,
  minSessionMinutes: 20,
  breakMinutes: 10,
  bufferMinutes: 15,
  preferredPeriod: "early",
  restDays: [],
};

/** Cours du lundi au vendredi, mercredi après-midi libre, sport mardi 18h–19h30. */
function busyFor(start: DateStr, days: number): Record<DateStr, Interval[]> {
  const busy: Record<DateStr, Interval[]> = {};
  for (let i = 0; i < days; i++) {
    const date = addDays(start, i);
    const wd = weekdayOf(date);
    if (wd <= 4) busy[date] = [{ start: h(8), end: wd === 2 ? h(12) : h(17) }];
    if (wd === 1) (busy[date] ??= []).push({ start: h(18), end: h(19, 30) });
  }
  return busy;
}

function task(partial: Partial<PlannerTask> & { id: string }): PlannerTask {
  return {
    title: partial.id,
    subjectId: partial.id,
    kind: "devoir",
    dueDate: null,
    remainingMinutes: 60,
    priority: 2,
    ...partial,
  };
}

function input(overrides: Partial<PlannerInput> = {}): PlannerInput {
  return {
    today: MONDAY,
    nowMinute: h(7),
    horizonDays: 14,
    busy: busyFor(MONDAY, 14),
    fixed: [],
    tasks: [],
    subjects: [],
    prefs,
    ...overrides,
  };
}

/** Invariants qui doivent tenir pour n'importe quel planning. */
function assertValid(inp: PlannerInput, sessions: PlannedSession[]) {
  for (const s of sessions) {
    expect(s.end).toBeGreaterThan(s.start);
    expect(s.start % 5).toBe(0);
    // Jamais pendant un cours / une activité (battement compris).
    for (const b of inp.busy[s.date] ?? []) {
      expect(overlaps(s, { start: b.start - inp.prefs.bufferMinutes, end: b.end + inp.prefs.bufferMinutes })).toBe(false);
    }
    // Toujours dans une plage de disponibilité.
    const avail = inp.prefs.availability[weekdayOf(s.date)];
    expect(avail.some((a) => s.start >= a.start && s.end <= a.end)).toBe(true);
    // Jamais sur une session fixe.
    for (const f of inp.fixed.filter((f) => f.date === s.date)) expect(overlaps(s, f)).toBe(false);
  }
  // Pas de chevauchement entre sessions, pause respectée.
  const byDay = Map.groupBy(sessions, (s) => s.date);
  for (const [, list] of byDay) {
    const sorted = [...list].sort((a, b) => a.start - b.start);
    for (let i = 1; i < sorted.length; i++) {
      expect(sorted[i].start - sorted[i - 1].end).toBeGreaterThanOrEqual(inp.prefs.breakMinutes);
    }
    const load = list.reduce((sum, s) => sum + s.end - s.start, 0);
    expect(load).toBeLessThanOrEqual(inp.prefs.dailyMaxMinutes);
  }
}

const minutesFor = (sessions: PlannedSession[], taskId: string) =>
  sessions.filter((s) => s.taskId === taskId).reduce((sum, s) => sum + s.end - s.start, 0);

describe("splitMinutes", () => {
  it("garde une tâche courte en une seule session", () => {
    expect(splitMinutes(30, 45, 20)).toEqual([30]);
    expect(splitMinutes(60, 45, 20)).toEqual([60]);
  });
  it("équilibre les sessions plutôt que de laisser une miette", () => {
    expect(splitMinutes(100, 45, 20)).toEqual([50, 50]);
    expect(splitMinutes(120, 45, 20)).toEqual([40, 40, 40]);
  });
  it("respecte un nombre minimal de sessions sans descendre sous la durée minimale", () => {
    expect(splitMinutes(60, 45, 20, 2)).toEqual([30, 30]);
    expect(splitMinutes(30, 45, 20, 2)).toEqual([30]);
  });
  it("arrondit à 5 minutes", () => {
    expect(splitMinutes(22, 45, 20)).toEqual([25]);
    expect(splitMinutes(0, 45, 20)).toEqual([]);
  });
});

describe("plan — scénario de la semaine type", () => {
  const inp = input({
    tasks: [
      task({ id: "maths", kind: "controle", dueDate: "2026-12-11", remainingMinutes: 120, priority: 3 }),
      task({ id: "histoire", dueDate: "2026-12-10", remainingMinutes: 60 }),
      task({ id: "anglais", dueDate: "2026-12-09", remainingMinutes: 30 }),
    ],
  });
  const out = plan(inp);

  it("produit un planning valide", () => assertValid(inp, out.sessions));

  it("place tout le travail", () => {
    expect(out.unplaced).toEqual([]);
    expect(minutesFor(out.sessions, "maths")).toBe(120);
    expect(minutesFor(out.sessions, "histoire")).toBe(60);
    expect(minutesFor(out.sessions, "anglais")).toBe(30);
  });

  it("finit chaque devoir avant le jour où il est dû", () => {
    for (const s of out.sessions) {
      const t = inp.tasks.find((t) => t.id === s.taskId)!;
      expect(s.date < t.dueDate!).toBe(true);
    }
  });

  it("espace les révisions du contrôle, la dernière la veille", () => {
    const maths = out.sessions.filter((s) => s.taskId === "maths");
    expect(new Set(maths.map((s) => s.date)).size).toBe(maths.length);
    expect(maths.at(-1)!.date).toBe("2026-12-10");
    expect(maths.at(-1)!.label).toBe("Révision finale");
  });

  it("ne travaille pas pendant le sport du mardi", () => {
    const tuesday = out.sessions.filter((s) => s.date === "2026-12-08");
    for (const s of tuesday) expect(overlaps(s, { start: h(17, 45), end: h(19, 45) })).toBe(false);
  });

  it("répartit la charge au lieu de tout mettre le premier jour", () => {
    const monday = out.sessions.filter((s) => s.date === MONDAY).reduce((a, s) => a + s.end - s.start, 0);
    expect(monday).toBeLessThanOrEqual(90);
  });

  it("est déterministe", () => expect(plan(inp)).toEqual(out));
});

describe("plan — contraintes et replis", () => {
  it("ne place rien dans le passé", () => {
    const inp = input({ nowMinute: h(19), tasks: [task({ id: "a", dueDate: "2026-12-08", remainingMinutes: 45 })] });
    const out = plan(inp);
    const today = out.sessions.filter((s) => s.date === MONDAY);
    for (const s of today) expect(s.start).toBeGreaterThanOrEqual(h(19, 10));
    expect(minutesFor(out.sessions, "a")).toBe(45);
  });

  it("signale le travail impossible à placer, avec la raison", () => {
    // Pour demain, 3 h de travail, mais il ne reste que 15 min ce soir (sous le minimum de 20).
    const inp = input({ nowMinute: h(21, 5), tasks: [task({ id: "a", dueDate: "2026-12-08", remainingMinutes: 180 })] });
    const out = plan(inp);
    expect(out.unplaced).toHaveLength(1);
    expect(out.unplaced[0].minutes).toBe(180);
    expect(out.unplaced[0].reason).toMatch(/créneau/);
  });

  it("raccourcit une session quand seul un petit créneau reste", () => {
    // 60 min pour demain, mais le seul créneau libre ce soir fait 40 min (21h–21h40).
    const inp = input({
      nowMinute: h(20, 50),
      tasks: [task({ id: "a", dueDate: "2026-12-08", remainingMinutes: 60 })],
    });
    inp.prefs = { ...prefs, availability: prefs.availability.map(() => [{ start: h(13), end: h(21, 40) }]) };
    const out = plan(inp);
    expect(minutesFor(out.sessions, "a")).toBe(40);
    expect(out.unplaced[0].minutes).toBe(20);
  });

  it("respecte les sessions verrouillées", () => {
    const fixed = [{ date: MONDAY, start: h(17, 15), end: h(18, 45), taskId: "x", subjectId: null }];
    const inp = input({ fixed, tasks: [task({ id: "a", dueDate: "2026-12-08", remainingMinutes: 60 })] });
    const out = plan(inp);
    assertValid(inp, out.sessions);
    // Lundi déjà chargé de 90 min (la cible) : le devoir passe le soir, ou pas du tout lundi.
    expect(out.days[0].plannedMinutes).toBeLessThanOrEqual(prefs.dailyMaxMinutes);
  });

  it("ne travaille jamais un jour de repos", () => {
    const inp = input({
      prefs: { ...prefs, restDays: [6] },
      tasks: [task({ id: "a", dueDate: "2026-12-15", remainingMinutes: 600 })],
    });
    const out = plan(inp);
    expect(out.sessions.some((s) => weekdayOf(s.date) === 6)).toBe(false);
  });

  it("rattrape une tâche en retard dès que possible", () => {
    const inp = input({ tasks: [task({ id: "a", dueDate: "2026-12-04", remainingMinutes: 45 })] });
    const out = plan(inp);
    expect(out.sessions[0].date <= addDays(MONDAY, 1)).toBe(true);
  });

  it("n'anticipe pas les révisions d'un contrôle hors horizon", () => {
    const inp = input({ tasks: [task({ id: "a", kind: "controle", dueDate: "2027-01-15", remainingMinutes: 120 })] });
    const out = plan(inp);
    expect(out.sessions).toEqual([]);
    expect(out.unplaced).toEqual([]);
  });

  it("traite d'abord l'échéance la plus proche quand le temps manque", () => {
    const inp = input({
      horizonDays: 2,
      prefs: { ...prefs, dailyMaxMinutes: 60 },
      tasks: [
        task({ id: "tard", dueDate: "2026-12-09", remainingMinutes: 60, priority: 3 }),
        task({ id: "tot", dueDate: "2026-12-08", remainingMinutes: 60, priority: 1 }),
      ],
    });
    const out = plan(inp);
    expect(minutesFor(out.sessions, "tot")).toBe(60);
  });
});

describe("plan — objectifs par matière", () => {
  const subjects = [
    { id: "maths", name: "Maths", weight: 2, weeklyGoalMinutes: 180 },
    { id: "physique", name: "Physique", weight: 1, weeklyGoalMinutes: 90 },
  ];

  it("ajoute des sessions d'approfondissement jusqu'à l'objectif, sans dépasser la cible quotidienne", () => {
    const inp = input({ subjects, horizonDays: 7 });
    const out = plan(inp);
    assertValid(inp, out.sessions);
    const total = (id: string) => out.sessions.filter((s) => s.subjectId === id).reduce((a, s) => a + s.end - s.start, 0);
    expect(total("maths")).toBeGreaterThanOrEqual(180);
    expect(total("physique")).toBeGreaterThanOrEqual(90);
    for (const d of out.days) expect(d.plannedMinutes).toBeLessThanOrEqual(d.targetMinutes);
  });

  it("compte les devoirs de la matière dans l'objectif", () => {
    const inp = input({
      subjects: [subjects[0]],
      horizonDays: 7,
      tasks: [task({ id: "dm", subjectId: "maths", dueDate: "2026-12-11", remainingMinutes: 120 })],
    });
    const out = plan(inp);
    const focus = out.sessions.filter((s) => s.kind === "focus").reduce((a, s) => a + s.end - s.start, 0);
    expect(focus).toBeLessThanOrEqual(60);
  });
});

describe("plan — sessions fixes", () => {
  it("compte une session verrouillée dans le temps déjà prévu de sa journée", () => {
    const fixed = [{ date: MONDAY, start: h(17, 15), end: h(18, 45), taskId: "x", subjectId: null }];
    const out = plan(input({ fixed }));
    expect(out.days[0].plannedMinutes).toBe(90);
  });
});
