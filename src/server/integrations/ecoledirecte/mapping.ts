/**
 * Conversion des données École Directe vers le modèle de Cadence. Fonctions pures, testées.
 */
import { SUBJECT_COLORS, SUGGESTED_SUBJECTS } from "@/lib/constants";
import type { DateStr } from "@/lib/time";
import type { EdHomeworkDay, EdHomeworkSummary, EdLesson } from "./client";
import { decodeBase64 } from "./client";

export function normalize(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Mots-clés École Directe → nom de matière Cadence. L'ordre compte (le plus spécifique d'abord). */
const KEYWORDS: [RegExp, string][] = [
  [/\bmath/, "Mathématiques"],
  [/\bphysique|\bchimie|\bp ?c\b/, "Physique-Chimie"],
  [/\bsvt\b|sciences de la vie|vie et de la terre/, "SVT"],
  [/\bhist|\bgeo/, "Histoire-Géographie"],
  [/\bfrancais|\blettres\b/, "Français"],
  [/\banglais|\banglaise|\blv ?1\b.*ang|\bdnl\b/, "Anglais"],
  [/\bespagnol/, "Espagnol"],
  [/\ballemand/, "Allemand"],
  [/\bphilo/, "Philosophie"],
  [/\bses\b|sciences economiques|econom/, "SES"],
  [/\bnsi\b|numerique et sciences informatiques/, "NSI"],
  [/\btechno/, "Technologie"],
];

/** Créneaux qui occupent l'élève sans être une matière à travailler. */
const NOT_A_SUBJECT = /\bperm|vie de classe|\beps\b|education physique|sport|\bcdi\b|\bheure de vie|\bpause|\bdejeuner|\bcantine/;

export function prettySubjectName(raw: string): string {
  const s = raw.trim().toLowerCase();
  return s.replace(/(^|[\s\-/'(])([a-zà-ÿ])/g, (_, sep: string, c: string) => sep + c.toUpperCase()).replace(/\bLv(\d)\b/g, "LV$1");
}

export interface SubjectRef {
  id: string;
  name: string;
}

/**
 * Trouve la matière Cadence qui correspond à un intitulé École Directe.
 * Renvoie `null` pour un créneau sans travail associé (permanence, EPS, vie de classe),
 * `{ create }` quand il faut créer la matière.
 */
export function matchSubject(
  edName: string | undefined,
  subjects: SubjectRef[],
): { id: string } | { create: string } | null {
  if (!edName?.trim()) return null;
  const n = normalize(edName);
  if (NOT_A_SUBJECT.test(n)) return null;

  const exact = subjects.find((s) => normalize(s.name) === n);
  if (exact) return { id: exact.id };

  for (const [re, canonical] of KEYWORDS) {
    if (!re.test(n)) continue;
    const found = subjects.find((s) => normalize(s.name) === normalize(canonical) || re.test(normalize(s.name)));
    return found ? { id: found.id } : { create: canonical };
  }

  const partial = subjects.find((s) => {
    const sn = normalize(s.name);
    return sn.length >= 4 && (n.includes(sn) || sn.includes(n));
  });
  if (partial) return { id: partial.id };
  return { create: prettySubjectName(edName) };
}

export function colorFor(name: string, used: string[]): string {
  const suggested = SUGGESTED_SUBJECTS.find((s) => s.name === name)?.color;
  if (suggested && !used.includes(suggested)) return suggested;
  return SUBJECT_COLORS.find((c) => !used.includes(c)) ?? SUBJECT_COLORS[used.length % SUBJECT_COLORS.length];
}

// ---------------------------------------------------------------------------
// Emploi du temps

export interface MappedLesson {
  externalId: string;
  title: string;
  subjectName: string | undefined;
  date: DateStr;
  startMinute: number;
  endMinute: number;
  location: string | null;
  teacher: string | null;
}

function parseEdDateTime(value: string): { date: DateStr; minute: number } | null {
  const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}):(\d{2})/.exec(value ?? "");
  if (!m) return null;
  return { date: m[1], minute: Number(m[2]) * 60 + Number(m[3]) };
}

export function mapLessons(lessons: EdLesson[]): MappedLesson[] {
  const seen = new Set<string>();
  const out: MappedLesson[] = [];
  for (const l of lessons) {
    if (l.isAnnule) continue; // cours annulé : du temps libre en plus
    if (l.typeCours && /conge|vacance/i.test(l.typeCours)) continue;
    const start = parseEdDateTime(l.start_date);
    const end = parseEdDateTime(l.end_date);
    if (!start || !end || end.date !== start.date || end.minute <= start.minute) continue;
    const externalId = `${l.id}`;
    if (seen.has(externalId)) continue;
    seen.add(externalId);
    const rawTitle = l.matiere?.trim() || l.text?.trim() || l.typeCours || "Cours";
    const isSport = /physique.*sport|\beps\b|education physique/.test(normalize(rawTitle));
    out.push({
      externalId,
      title: isSport ? "EPS" : prettySubjectName(rawTitle),
      subjectName: l.matiere || l.text,
      date: start.date,
      startMinute: start.minute,
      endMinute: end.minute,
      location: l.salle?.trim() || null,
      teacher: l.prof?.trim() || null,
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Devoirs

export interface MappedHomework {
  externalId: string;
  subjectName: string | undefined;
  dueDate: DateStr;
  title: string;
  notes: string | null;
  kind: "devoir" | "controle";
  workType: string;
  estimatedMinutes: number;
  done: boolean;
}

/** HTML du cahier de textes → texte lisible. */
export function htmlToText(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h\d)>/gi, "\n")
    .replace(/<li[^>]*>/gi, "• ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCharCode(Number(n)))
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim();
}

export function guessWorkType(text: string, isTest: boolean): string {
  const t = normalize(text);
  if (isTest || /\breviser|\brevoir|\bapprendre|\bapprend|\bsavoir|\bretenir/.test(t)) return "revision";
  if (/\blire|\blecture|\blis\b/.test(t)) return "lecture";
  if (/\bredig|\bredaction|\bdissert|\bcommentaire|\bparagraphe|\bressentation|\bresume/.test(t)) return "redaction";
  if (/\bexpose|\boral|\bpresentation/.test(t)) return "oral";
  if (/\bprojet|\bdossier/.test(t)) return "projet";
  return "exercices";
}

function estimate(text: string, isTest: boolean): number {
  if (isTest) return 90;
  const words = text.split(/\s+/).filter(Boolean).length;
  if (words > 80) return 60;
  if (words > 35) return 45;
  return 30;
}

function titleFrom(text: string, subject: string | undefined, isTest: boolean): string {
  const firstLine = text.split("\n").map((l) => l.trim()).find((l) => l.length > 0) ?? "";
  // Puce en tête ; ponctuation d'introduction en fin (« Algopython : », « Pour lundi, ») : la suite est dans les consignes.
  const base = firstLine.replace(/^[•\-–*]\s*/, "").replace(/[\s:;,\-–—]+$/, "");
  const short = base.length > 90 ? `${base.slice(0, 87).replace(/\s+\S*$/, "")}…` : base;
  const subjectLabel = subject ? prettySubjectName(subject) : "";
  if (isTest) return short ? `Contrôle — ${short}` : `Contrôle${subjectLabel ? ` de ${subjectLabel}` : ""}`;
  return short || `Travail à faire${subjectLabel ? ` — ${subjectLabel}` : ""}`;
}

/**
 * Fusionne la liste des devoirs (par date) avec le détail de chaque journée.
 * `details` : date → contenu renvoyé par le cahier de textes de ce jour.
 */
export function mapHomework(
  summary: Record<string, EdHomeworkSummary[]>,
  details: Record<string, EdHomeworkDay | undefined>,
): MappedHomework[] {
  const out: MappedHomework[] = [];
  for (const [date, items] of Object.entries(summary)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    const day = details[date];
    for (const item of items ?? []) {
      if (item.aFaire === false) continue;
      const detail = day?.matieres?.find((m) => (m.aFaire?.idDevoir ?? m.id) === item.idDevoir);
      const text = htmlToText(decodeBase64(detail?.aFaire?.contenu));
      const isTest = Boolean(item.interrogation || detail?.interrogation);
      out.push({
        externalId: `${item.idDevoir}`,
        subjectName: item.matiere ?? detail?.matiere,
        dueDate: date,
        title: titleFrom(text, item.matiere, isTest),
        notes: text || null,
        kind: isTest ? "controle" : "devoir",
        workType: guessWorkType(text, isTest),
        estimatedMinutes: estimate(text, isTest),
        done: Boolean(item.effectue ?? detail?.aFaire?.effectue),
      });
    }
  }
  return out;
}
