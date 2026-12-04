import { describe, expect, it } from "vitest";
import { studentsFrom } from "./client";
import { guessWorkType, htmlToText, mapHomework, mapLessons, matchSubject, prettySubjectName } from "./mapping";

const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64");

describe("matchSubject", () => {
  const subjects = [
    { id: "m", name: "Mathématiques" },
    { id: "hg", name: "Histoire-Géographie" },
    { id: "a", name: "Anglais" },
  ];

  it("reconnaît les intitulés d'École Directe", () => {
    expect(matchSubject("MATHEMATIQUES", subjects)).toEqual({ id: "m" });
    expect(matchSubject("HISTOIRE-GEOGRAPHIE", subjects)).toEqual({ id: "hg" });
    expect(matchSubject("ANGLAIS LV1", subjects)).toEqual({ id: "a" });
  });

  it("propose de créer une matière inconnue, avec un nom propre", () => {
    expect(matchSubject("PHYSIQUE-CHIMIE", subjects)).toEqual({ create: "Physique-Chimie" });
    expect(matchSubject("LATIN", subjects)).toEqual({ create: "Latin" });
  });

  it("ignore les créneaux sans travail", () => {
    expect(matchSubject("ED.PHYSIQUE & SPORT.", subjects)).toBeNull();
    expect(matchSubject("EPS", subjects)).toBeNull();
    expect(matchSubject("PERMANENCE", subjects)).toBeNull();
    expect(matchSubject("", subjects)).toBeNull();
  });

  it("met en forme les noms", () => {
    expect(prettySubjectName("ESPAGNOL LV2")).toBe("Espagnol LV2");
    expect(prettySubjectName("SCIENCES ECONOMIQUES ET SOCIALES")).toBe("Sciences Economiques Et Sociales");
  });
});

describe("mapLessons", () => {
  it("convertit les cours, ignore les annulés et les doublons", () => {
    const out = mapLessons([
      { id: 1, matiere: "MATHEMATIQUES", start_date: "2026-12-07 08:00", end_date: "2026-12-07 09:55", salle: "B204 " },
      { id: 1, matiere: "MATHEMATIQUES", start_date: "2026-12-07 08:00", end_date: "2026-12-07 09:55" },
      { id: 2, matiere: "ANGLAIS", start_date: "2026-12-07 10:00", end_date: "2026-12-07 11:00", isAnnule: true },
      { id: 3, matiere: "", text: "PERMANENCE", start_date: "2026-12-07 11:00", end_date: "2026-12-07 12:00" },
      { id: 4, start_date: "n'importe quoi", end_date: "" },
      { id: 5, matiere: "ED.PHYSIQUE & SPORT.", start_date: "2026-12-07 15:30", end_date: "2026-12-07 17:25" },
    ]);
    expect(out.pop()).toMatchObject({ externalId: "5", title: "EPS" });
    expect(out).toEqual([
      {
        externalId: "1",
        title: "Mathematiques",
        subjectName: "MATHEMATIQUES",
        date: "2026-12-07",
        startMinute: 480,
        endMinute: 595,
        location: "B204",
        teacher: null,
      },
      expect.objectContaining({ externalId: "3", title: "Permanence", startMinute: 660 }),
    ]);
  });
});

describe("mapHomework", () => {
  it("fusionne la liste et le détail des devoirs", () => {
    const out = mapHomework(
      {
        "2026-12-09": [
          { idDevoir: 10, matiere: "FRANCAIS", aFaire: true, effectue: false },
          { idDevoir: 11, matiere: "MATHEMATIQUES", aFaire: true, interrogation: true, effectue: false },
        ],
        "2026-12-10": [{ idDevoir: 12, matiere: "ANGLAIS", aFaire: true, effectue: true }],
      },
      {
        "2026-12-09": {
          matieres: [
            { id: 10, aFaire: { idDevoir: 10, contenu: b64("<p>Lire les pages 12 à 20&nbsp;du roman</p><p>Prendre des notes</p>") } },
            { id: 11, aFaire: { idDevoir: 11, contenu: b64("<p>Chapitre 3 : suites</p>") } },
          ],
        },
      },
    );
    expect(out).toHaveLength(3);
    expect(out[0]).toMatchObject({
      externalId: "10",
      dueDate: "2026-12-09",
      title: "Lire les pages 12 à 20 du roman",
      notes: "Lire les pages 12 à 20 du roman\nPrendre des notes",
      kind: "devoir",
      workType: "lecture",
      estimatedMinutes: 30,
      done: false,
    });
    expect(out[1]).toMatchObject({ kind: "controle", title: "Contrôle — Chapitre 3 : suites", workType: "revision", estimatedMinutes: 90 });
    expect(out[2]).toMatchObject({ externalId: "12", title: "Travail à faire — Anglais", done: true, notes: null });
  });

  it("retire la ponctuation d'introduction en fin de titre", () => {
    const titleOf = (html: string) =>
      mapHomework(
        { "2026-12-09": [{ idDevoir: 1, matiere: "TECHNOLOGIE", aFaire: true }] },
        { "2026-12-09": { matieres: [{ id: 1, aFaire: { idDevoir: 1, contenu: b64(html) } }] } },
      )[0].title;
    expect(titleOf("<p>Algopython:</p><p>Finir les niveaux 1 à 5</p>")).toBe("Algopython");
    expect(titleOf("<p>Pour lundi :</p><p>Exercice 4</p>")).toBe("Pour lundi");
    expect(titleOf("<p>Exercice 3 p. 45.</p>")).toBe("Exercice 3 p. 45.");
  });

  it("devine le type de travail", () => {
    expect(guessWorkType("Apprendre la leçon 4", false)).toBe("revision");
    expect(guessWorkType("Rédiger un paragraphe argumenté", false)).toBe("redaction");
    expect(guessWorkType("Exercices 3 et 4 p. 112", false)).toBe("exercices");
  });

  it("nettoie le HTML", () => {
    expect(htmlToText("<ul><li>Ex 1</li><li>Ex 2</li></ul>")).toBe("• Ex 1\n• Ex 2");
  });
});

describe("studentsFrom", () => {
  it("gère les comptes élève et parent", () => {
    expect(
      studentsFrom([
        { id: 1, typeCompte: "E", prenom: "Léa", nom: "Martin", nomEtablissement: "Lycée X", profile: { classe: { libelle: "1ère 3" } } },
      ]),
    ).toEqual([{ id: 1, firstName: "Léa", lastName: "Martin", className: "1ère 3", school: "Lycée X" }]);
    expect(
      studentsFrom([
        {
          id: 9,
          typeCompte: "1",
          nomEtablissement: "Collège Y",
          profile: { eleves: [{ id: 2, prenom: "Tom" }, { id: 3, prenom: "Zoé", classe: { libelle: "4B" } }] },
        },
      ]).map((s) => [s.id, s.firstName, s.className, s.school]),
    ).toEqual([
      [2, "Tom", null, "Collège Y"],
      [3, "Zoé", "4B", "Collège Y"],
    ]);
  });
});
