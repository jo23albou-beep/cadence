import type { DateStr, Interval } from "../time";

export type TaskKind = "devoir" | "controle" | "perso";
export type PreferredPeriod = "early" | "late" | "any";

export interface PlannerPrefs {
  /** Plages où l'élève accepte de travailler, indexées par jour (0 = lundi). */
  availability: Interval[][];
  /** Durée de travail visée par jour (souple), indexée par jour. */
  dailyTargetMinutes: number[];
  /** Durée de travail maximale par jour (stricte). */
  dailyMaxMinutes: number;
  /** Durée de session préférée. */
  sessionMinutes: number;
  /** En dessous, une session n'a pas de sens. */
  minSessionMinutes: number;
  /** Pause entre deux sessions consécutives. */
  breakMinutes: number;
  /** Battement avant/après un cours ou une activité (trajet, décompression). */
  bufferMinutes: number;
  preferredPeriod: PreferredPeriod;
  /** Jours sans travail (0 = lundi). */
  restDays: number[];
}

export interface PlannerTask {
  id: string;
  title: string;
  subjectId: string | null;
  kind: TaskKind;
  /** Jour où le travail doit être rendu / jour du contrôle. `null` = sans échéance. */
  dueDate: DateStr | null;
  /** Minutes restant à planifier (estimé − fait − déjà verrouillé). */
  remainingMinutes: number;
  priority: 1 | 2 | 3;
}

export interface PlannerSubject {
  id: string;
  name: string;
  /** 1 = normale, 2 = prioritaire. */
  weight: number;
  /** Temps total souhaité par semaine dans la matière (0 = pas d'objectif). */
  weeklyGoalMinutes: number;
}

/** Session qui occupe du temps et que le moteur ne doit pas déplacer (faite ou verrouillée). */
export interface FixedSession {
  date: DateStr;
  start: number;
  end: number;
  taskId: string | null;
  subjectId: string | null;
}

export interface PlannerInput {
  today: DateStr;
  nowMinute: number;
  horizonDays: number;
  /** Créneaux occupés (cours, activités, créneaux bloqués) par date. */
  busy: Record<DateStr, Interval[]>;
  fixed: FixedSession[];
  tasks: PlannerTask[];
  subjects: PlannerSubject[];
  prefs: PlannerPrefs;
}

export interface PlannedSession {
  taskId: string | null;
  subjectId: string | null;
  kind: "task" | "focus";
  date: DateStr;
  start: number;
  end: number;
  label: string;
}

export interface UnplacedWork {
  taskId: string;
  minutes: number;
  reason: string;
}

export interface DayLoad {
  date: DateStr;
  plannedMinutes: number;
  targetMinutes: number;
}

export interface PlannerOutput {
  sessions: PlannedSession[];
  unplaced: UnplacedWork[];
  days: DayLoad[];
}
