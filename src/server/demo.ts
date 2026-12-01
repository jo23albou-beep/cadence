import "server-only";
import { eq } from "drizzle-orm";
import { SUGGESTED_SUBJECTS } from "@/lib/constants";
import { addDays, type DateStr, weekdayOf } from "@/lib/time";
import { db, schema } from "./db";

const h = (hours: number, minutes = 0) => hours * 60 + minutes;

/** Prochain jour de la semaine donné (0 = lundi), strictement après `from`. */
function nextWeekday(from: DateStr, weekday: number, minDays = 1): DateStr {
  for (let i = minDays; i < minDays + 7; i++) {
    const d = addDays(from, i);
    if (weekdayOf(d) === weekday) return d;
  }
  return addDays(from, minDays);
}

/**
 * Données d'exemple : un emploi du temps de première, deux activités et une semaine
 * de devoirs réaliste, datés par rapport à aujourd'hui.
 */
export async function seedDemo(userId: string, today: DateStr) {
  const wanted = [
    "Mathématiques",
    "Français",
    "Histoire-Géographie",
    "Anglais",
    "Espagnol",
    "Physique-Chimie",
    "SVT",
  ];
  const existing = await db.select().from(schema.subjects).where(eq(schema.subjects.userId, userId));
  const byName = new Map(existing.map((s) => [s.name, s.id]));
  for (const name of wanted) {
    if (byName.has(name)) continue;
    const color = SUGGESTED_SUBJECTS.find((s) => s.name === name)!.color;
    const weight = name === "Mathématiques" || name === "Physique-Chimie" ? 2 : 1;
    const [row] = await db
      .insert(schema.subjects)
      .values({ userId, name, color, weight, weeklyGoalMinutes: name === "Mathématiques" ? 240 : 0 })
      .returning();
    byName.set(name, row.id);
  }
  const s = (name: string) => byName.get(name)!;

  type Lesson = [weekday: number, start: number, end: number, subject: string, room: string, parity?: "A" | "B"];
  const lessons: Lesson[] = [
    [0, h(8), h(10), "Mathématiques", "B204"],
    [0, h(10, 15), h(11, 15), "Anglais", "C102"],
    [0, h(11, 15), h(12, 15), "Histoire-Géographie", "A010"],
    [0, h(13, 30), h(15, 30), "Physique-Chimie", "Labo 2"],
    [0, h(15, 30), h(16, 30), "Français", "A112"],
    [1, h(8), h(10), "Français", "A112"],
    [1, h(10, 15), h(12, 15), "SVT", "Labo 1"],
    [1, h(13, 30), h(14, 30), "Espagnol", "C014"],
    [1, h(14, 30), h(16, 30), "Mathématiques", "B204"],
    [2, h(8), h(10), "Physique-Chimie", "Labo 2"],
    [2, h(10, 15), h(11, 15), "Anglais", "C102"],
    [2, h(11, 15), h(12, 15), "Mathématiques", "B204"],
    [3, h(8), h(9), "Histoire-Géographie", "A010"],
    [3, h(9), h(11), "Français", "A112"],
    [3, h(11, 15), h(12, 15), "Espagnol", "C014", "A"],
    [3, h(15, 30), h(17), "SVT", "Labo 1"],
    [4, h(8), h(10), "Mathématiques", "B204"],
    [4, h(10, 15), h(12, 15), "Physique-Chimie", "Labo 2", "B"],
    [4, h(13, 30), h(14, 30), "Anglais", "C102"],
    [4, h(14, 30), h(16, 30), "Histoire-Géographie", "A010"],
  ];
  const lessonRows: (typeof schema.events.$inferInsert)[] = lessons.map(([weekday, start, end, subject, room, parity]) => ({
    userId,
    kind: "class",
    title: subject,
    subjectId: s(subject),
    location: room,
    recurrence: "weekly",
    weekday,
    startMinute: start,
    endMinute: end,
    weekParity: parity ?? "all",
  }));
  await db.insert(schema.events).values([
    ...lessonRows,
    {
      userId,
      kind: "class",
      title: "EPS",
      recurrence: "weekly",
      weekday: 3,
      startMinute: h(13, 30),
      endMinute: h(15, 30),
      location: "Gymnase",
    },
    { userId, kind: "activity", title: "Handball", recurrence: "weekly", weekday: 1, startMinute: h(18), endMinute: h(19, 30), location: "Club" },
    { userId, kind: "activity", title: "Handball", recurrence: "weekly", weekday: 3, startMinute: h(18), endMinute: h(19, 30), location: "Club" },
    { userId, kind: "activity", title: "Cours de piano", recurrence: "weekly", weekday: 5, startMinute: h(10), endMinute: h(11), location: "Conservatoire" },
  ]);

  const t = (offset: number) => addDays(today, offset);
  await db.insert(schema.tasks).values([
    {
      userId,
      subjectId: s("Mathématiques"),
      title: "Contrôle — suites numériques",
      kind: "controle",
      workType: "revision",
      dueDate: nextWeekday(today, 4, 3),
      estimatedMinutes: 150,
      priority: 3,
      notes: "Chapitre 3 : suites arithmétiques et géométriques, sens de variation, limites.",
    },
    {
      userId,
      subjectId: s("Anglais"),
      title: "Exercices p. 84, n° 3 à 7",
      kind: "devoir",
      workType: "exercices",
      dueDate: t(2),
      estimatedMinutes: 30,
      priority: 2,
    },
    {
      userId,
      subjectId: s("Histoire-Géographie"),
      title: "Fiche de synthèse — la Révolution française",
      kind: "devoir",
      workType: "redaction",
      dueDate: t(3),
      estimatedMinutes: 60,
      priority: 2,
    },
    {
      userId,
      subjectId: s("Physique-Chimie"),
      title: "DM — mouvement et forces",
      kind: "devoir",
      workType: "exercices",
      dueDate: t(6),
      estimatedMinutes: 120,
      priority: 3,
    },
    {
      userId,
      subjectId: s("Français"),
      title: "Lire 10 poèmes des Fleurs du mal",
      kind: "devoir",
      workType: "lecture",
      dueDate: t(8),
      estimatedMinutes: 90,
      priority: 2,
    },
    {
      userId,
      subjectId: s("SVT"),
      title: "Exposé sur la photosynthèse",
      kind: "devoir",
      workType: "oral",
      dueDate: t(11),
      estimatedMinutes: 180,
      priority: 2,
      notes: "En binôme avec Inès. 10 minutes d'oral + diaporama.",
    },
    {
      userId,
      subjectId: null,
      title: "Ranger le classeur de maths",
      kind: "perso",
      workType: "autre",
      dueDate: null,
      estimatedMinutes: 20,
      priority: 1,
    },
    {
      userId,
      subjectId: s("Espagnol"),
      title: "Apprendre le vocabulaire de l'unité 4",
      kind: "devoir",
      workType: "revision",
      dueDate: t(1),
      estimatedMinutes: 20,
      priority: 2,
      status: "done",
      completedAt: new Date().toISOString(),
    },
  ]);
}
