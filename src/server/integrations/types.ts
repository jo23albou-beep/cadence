/**
 * Contrat des connecteurs Pronote / École Directe (V2).
 *
 * Chaque connecteur convertit les données de sa plateforme vers ce format normalisé ;
 * la synchronisation les écrit ensuite dans `events`, `event_exceptions` et `tasks` avec
 * `source` + `externalId` (upsert idempotent, sans écraser les champs modifiés par l'élève).
 * Voir docs/ARCHITECTURE.md §3.
 */
import type { DateStr } from "@/lib/time";

export type Provider = "pronote" | "ecoledirecte";

export interface ExternalLesson {
  externalId: string;
  subjectName: string;
  date: DateStr;
  startMinute: number;
  endMinute: number;
  room: string | null;
  teacher: string | null;
  cancelled: boolean;
}

export interface ExternalHomework {
  externalId: string;
  subjectName: string;
  dueDate: DateStr;
  description: string;
  /** Contrôle annoncé (interrogation, DS…) plutôt que devoir. */
  isEvaluation: boolean;
  done: boolean;
}

export interface ConnectorSession {
  /** Jeton réutilisable, stocké chiffré. Jamais le mot de passe. */
  token: string;
  expiresAt: string | null;
}

export interface SchoolConnector {
  provider: Provider;
  authenticate(credentials: Record<string, string>): Promise<ConnectorSession>;
  fetchTimetable(session: ConnectorSession, from: DateStr, to: DateStr): Promise<ExternalLesson[]>;
  fetchHomework(session: ConnectorSession, from: DateStr, to: DateStr): Promise<ExternalHomework[]>;
}
