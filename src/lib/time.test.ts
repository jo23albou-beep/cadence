import { describe, expect, it } from "vitest";
import { expandEvents, occursOn, type RecurringEventLike } from "./recurrence";
import {
  addDays,
  diffDays,
  formatDuration,
  formatMinute,
  mergeIntervals,
  nowIn,
  startOfWeek,
  subtractIntervals,
  weekdayOf,
  weekParity,
} from "./time";

describe("dates", () => {
  it("calcule jours et semaines sans dépendre du fuseau", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-29", 1)).toBe("2026-03-30"); // changement d'heure
    expect(diffDays("2026-12-01", "2026-12-08")).toBe(7);
    expect(weekdayOf("2026-12-07")).toBe(0); // lundi
    expect(weekdayOf("2026-12-13")).toBe(6); // dimanche
    expect(startOfWeek("2026-12-10")).toBe("2026-12-07");
  });

  it("alterne semaines A et B", () => {
    expect(weekParity("2026-12-09", "2026-12-07")).toBe("A");
    expect(weekParity("2026-12-14", "2026-12-07")).toBe("B");
    expect(weekParity("2026-11-30", "2026-12-07")).toBe("B");
    expect(weekParity("2026-11-23", "2026-12-07")).toBe("A");
  });

  it("donne l'heure locale de l'utilisateur", () => {
    const at = new Date("2026-12-01T22:30:00Z");
    expect(nowIn("Europe/Paris", at)).toEqual({ date: "2026-12-01", minute: 23 * 60 + 30 });
    expect(nowIn("Asia/Tokyo", at)).toEqual({ date: "2026-12-02", minute: 7 * 60 + 30 });
  });

  it("formate les heures et durées à la française", () => {
    expect(formatMinute(510)).toBe("8h30");
    expect(formatMinute(1080)).toBe("18h");
    expect(formatDuration(45)).toBe("45 min");
    expect(formatDuration(95)).toBe("1 h 35");
    expect(formatDuration(120)).toBe("2 h");
  });
});

describe("intervalles", () => {
  it("fusionne", () => {
    expect(mergeIntervals([{ start: 50, end: 60 }, { start: 0, end: 10 }, { start: 10, end: 20 }])).toEqual([
      { start: 0, end: 20 },
      { start: 50, end: 60 },
    ]);
  });
  it("soustrait", () => {
    expect(subtractIntervals([{ start: 0, end: 100 }], [{ start: 20, end: 30 }, { start: 90, end: 120 }])).toEqual([
      { start: 0, end: 20 },
      { start: 30, end: 90 },
    ]);
  });
});

describe("récurrence", () => {
  const base: RecurringEventLike = {
    id: "e",
    recurrence: "weekly",
    weekday: 0,
    date: null,
    weekParity: "all",
    validFrom: null,
    validUntil: null,
  };
  const ctx = { weekAReference: "2026-12-07", cancelled: new Set<string>() };

  it("répète chaque semaine le bon jour", () => {
    expect(occursOn(base, "2026-12-07", ctx)).toBe(true);
    expect(occursOn(base, "2026-12-08", ctx)).toBe(false);
    expect(expandEvents([base], "2026-12-01", 21, ctx).map((o) => o.date)).toEqual([
      "2026-12-07",
      "2026-12-14",
      "2026-12-21",
    ]);
  });

  it("gère les semaines A/B", () => {
    const a = { ...base, weekParity: "A" as const };
    expect(occursOn(a, "2026-12-07", ctx)).toBe(true);
    expect(occursOn(a, "2026-12-14", ctx)).toBe(false);
  });

  it("respecte la période de validité et les annulations", () => {
    const e = { ...base, validFrom: "2026-12-10", validUntil: "2026-12-20" };
    expect(occursOn(e, "2026-12-07", ctx)).toBe(false);
    expect(occursOn(e, "2026-12-14", ctx)).toBe(true);
    expect(occursOn(e, "2026-12-21", ctx)).toBe(false);
    expect(occursOn(base, "2026-12-14", { ...ctx, cancelled: new Set(["e:2026-12-14"]) })).toBe(false);
  });

  it("gère les événements ponctuels", () => {
    const once = { ...base, recurrence: "once" as const, weekday: null, date: "2026-12-09" };
    expect(occursOn(once, "2026-12-09", ctx)).toBe(true);
    expect(occursOn(once, "2026-12-16", ctx)).toBe(false);
  });
});
