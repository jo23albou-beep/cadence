/**
 * Client de l'API (non officielle) d'École Directe.
 *
 * Connexion calquée sur MoyennesED (github.com/diegofino15/moyennesed-v4), application en
 * production qui s'y connecte avec succès :
 *  1. GET  /v3/login.awp?gtk=1 → deux cookies (GTK + un second de même valeur), neufs à
 *     chaque connexion ; renvoyés dans `Cookie`, et GTK dans l'en-tête `X-Gtk`.
 *  2. POST /v3/login.awp, corps `data=<json>` non encodé, identifiant et mot de passe
 *     encodés, `fa: [{ cn, cv, uniq: false }]` toujours présent (vide la première fois).
 *     → 200 connecté · 250 question de sécurité · 505 identifiants refusés.
 *  3. Code 250 : `X-Token` = jeton du corps, `2fa-Token` = en-tête de la réponse.
 *     POST /v3/connexion/doubleauth.awp?verbe=get  → question + propositions (base64)
 *     POST /v3/connexion/doubleauth.awp?verbe=post → { cn, cv }
 *  4. Nouvelle connexion complète avec cn/cv et le dernier `2fa-Token` reçu.
 *  5. Données : `X-Token` (jeton du corps de la connexion) + `X-Gtk` + `Cookie`.
 */

import { createHash } from "node:crypto";

/** Surchargeable pour les tests de bout en bout (faux serveur École Directe). */
const BASE = process.env.ECOLEDIRECTE_API_URL ?? "https://api.ecoledirecte.com/v3";
const API_VERSION = "4.96.3";
const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36";
const WEB_HEADERS = {
  "User-Agent": USER_AGENT,
  Accept: "application/json, text/plain, */*",
  "Accept-Language": "fr-FR,fr;q=0.9",
  Origin: "https://www.ecoledirecte.com",
  Referer: "https://www.ecoledirecte.com/",
};
const FORM = "application/x-www-form-urlencoded";
const TIMEOUT_MS = 20_000;
export class EcoleDirecteError extends Error {
  constructor(
    message: string,
    readonly code?: number,
  ) {
    super(message);
  }
}

export interface EdFa {
  cn: string;
  cv: string;
}

export interface EdStudent {
  id: number;
  firstName: string;
  lastName: string;
  className: string | null;
  school: string | null;
}

export type EdLoginResult = { status: "ok"; students: EdStudent[] } | { status: "2fa" };

interface EdResponse<T = unknown> {
  code: number;
  token?: string;
  message?: string;
  data?: T;
}

// --- Types des données renvoyées (champs utilisés uniquement) -------------------

export interface EdLesson {
  id: number;
  text?: string;
  matiere?: string;
  codeMatiere?: string;
  typeCours?: string;
  start_date: string; // "2026-12-07 08:00"
  end_date: string;
  salle?: string;
  prof?: string;
  isAnnule?: boolean;
}

export interface EdHomeworkSummary {
  matiere?: string;
  codeMatiere?: string;
  aFaire?: boolean;
  idDevoir: number;
  donneLe?: string;
  effectue?: boolean;
  interrogation?: boolean;
}

export interface EdHomeworkDay {
  date?: string;
  matieres?: {
    id?: number;
    matiere?: string;
    codeMatiere?: string;
    nomProf?: string;
    interrogation?: boolean;
    aFaire?: { idDevoir?: number; contenu?: string; effectue?: boolean; donneLe?: string };
  }[];
}

// ---------------------------------------------------------------------------

/** État d'une connexion en cours, pour la reprendre à l'étape suivante (autre requête). */
export interface EdClientState {
  gtk: string;
  cookie: string;
  token: string;
  twoFaToken: string;
}

export class EcoleDirecteClient {
  private gtk = "";
  private cookie = "";
  private token = "";
  private twoFaToken = "";

  snapshot(): EdClientState {
    return { gtk: this.gtk, cookie: this.cookie, token: this.token, twoFaToken: this.twoFaToken };
  }

  static restore(state: EdClientState): EcoleDirecteClient {
    const client = new EcoleDirecteClient();
    Object.assign(client, state);
    return client;
  }

  private async send(path: string, init: { method: "GET" | "POST"; headers: Record<string, string>; body?: string }) {
    const url = `${BASE}${path}${path.includes("?") ? "&" : "?"}v=${API_VERSION}`;
    let res: Response;
    try {
      res = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch (error) {
      console.info(`[ecoledirecte] réseau : ${(error as Error).message}`);
      throw new EcoleDirecteError("Impossible de joindre École Directe. Vérifie ta connexion et réessaie.");
    }
    const twoFa = res.headers.get("2fa-token");
    if (twoFa) this.twoFaToken = twoFa;
    return res;
  }

  private async json<T>(res: Response): Promise<EdResponse<T>> {
    const text = await res.text();
    try {
      return JSON.parse(text) as EdResponse<T>;
    } catch {
      console.info(`[ecoledirecte] réponse non JSON (HTTP ${res.status}) : ${text.slice(0, 200)}`);
      throw new EcoleDirecteError(`Réponse inattendue d'École Directe (HTTP ${res.status}). Réessaie dans quelques minutes.`);
    }
  }

  /** Jeton GTK neuf (avant chaque connexion, comme MoyennesED). */
  private async fetchGtk() {
    const res = await this.send("/login.awp?gtk=1", { method: "GET", headers: WEB_HEADERS });
    const pairs = res.headers.getSetCookie().map((raw) => raw.split(";")[0].trim());
    const gtkPair = pairs.find((p) => p.startsWith("GTK="));
    if (!gtkPair) throw new EcoleDirecteError("École Directe n'a pas fourni de jeton de connexion. Réessaie dans quelques minutes.");
    this.gtk = gtkPair.slice(4);
    this.cookie = [gtkPair, ...pairs.filter((p) => p !== gtkPair)].join("; ");
  }

  /**
   * Connexion par identifiants. `fa` : clés obtenues après la question de sécurité ;
   * le `2fa-Token` reçu à cette étape est renvoyé automatiquement.
   */
  async login(identifiant: string, motdepasse: string, fa?: EdFa | null): Promise<EdLoginResult> {
    await this.fetchGtk();
    // DIAGNOSTIC TEMPORAIRE (code 505 en ligne) : empreintes tronquées, rien en clair.
    console.info(
      `[ecoledirecte] diag : id#${fingerprint(identifiant)} mdp#${fingerprint(motdepasse)} fa=${fa ? "oui" : "non"} ` +
        `cookies=${this.cookie.split("; ").length} gtk=${this.gtk ? "oui" : "non"} région=${process.env.VERCEL_REGION ?? "locale"}`,
    );
    const body = {
      identifiant: encodeURIComponent(identifiant),
      motdepasse: encodeURIComponent(motdepasse),
      isReLogin: false,
      uuid: "",
      fa: [{ cn: fa?.cn ?? "", cv: fa?.cv ?? "", uniq: false }],
    };
    const res = await this.send("/login.awp", {
      method: "POST",
      headers: {
        ...WEB_HEADERS,
        "Content-Type": FORM,
        "X-Gtk": this.gtk,
        Cookie: this.cookie,
        ...(this.twoFaToken ? { "2fa-Token": this.twoFaToken } : {}),
      },
      body: `data=${JSON.stringify(body, null, 4)}`,
    });
    const json = await this.json<{ accounts?: EdAccount[] }>(res);
    if (json.token) this.token = json.token; // 250 : jeton temporaire de la question ; 200 : jeton de session
    return this.handleLogin(json);
  }

  private handleLogin(res: EdResponse<{ accounts?: EdAccount[] }>): EdLoginResult {
    console.info(`[ecoledirecte] connexion : code ${res.code}${res.message ? ` (${res.message})` : ""}`);
    if (res.code === 250) return { status: "2fa" };
    if (res.code === 505) {
      throw new EcoleDirecteError(
        "École Directe refuse cet identifiant ou ce mot de passe (code 505). Vérifie-les sur ecoledirecte.com.",
        505,
      );
    }
    if (res.code === 202) {
      throw new EcoleDirecteError(
        "École Directe demande de personnaliser ton identifiant et ton mot de passe. Connecte-toi une fois sur ecoledirecte.com, puis réessaie.",
        202,
      );
    }
    if (res.code === 240) {
      throw new EcoleDirecteError(
        "Tu dois accepter la charte d'utilisation d'École Directe. Connecte-toi une fois sur ecoledirecte.com, puis réessaie.",
        240,
      );
    }
    if (res.code === 516) throw new EcoleDirecteError("Ton établissement a désactivé l'accès à École Directe (code 516).", 516);
    if (res.code !== 200) {
      throw new EcoleDirecteError(`Connexion refusée par École Directe (code ${res.code}${res.message ? ` : ${res.message}` : ""}).`, res.code);
    }
    return { status: "ok", students: studentsFrom(res.data?.accounts ?? []) };
  }

  /** Requête de la question de sécurité : jeton temporaire + 2fa-Token, sans cookie. */
  private async doubleAuth<T>(verbe: "get" | "post", body: string) {
    const res = await this.send(`/connexion/doubleauth.awp?verbe=${verbe}`, {
      method: "POST",
      headers: { "User-Agent": USER_AGENT, "Content-Type": FORM, "X-Token": this.token, "2fa-Token": this.twoFaToken },
      body,
    });
    return this.json<T>(res);
  }

  /** Question de sécurité de la double authentification (déjà décodée). */
  async getSecurityQuestion(): Promise<{ question: string; options: string[]; raw: string[] }> {
    const res = await this.doubleAuth<{ question: string; propositions: string[] }>("get", "data={}");
    if (res.code !== 200 || !res.data) {
      console.info(`[ecoledirecte] question de sécurité : code ${res.code}${res.message ? ` (${res.message})` : ""}`);
      throw new EcoleDirecteError(`Impossible d'obtenir la question de sécurité (code ${res.code}). Réessaie.`, res.code);
    }
    return {
      question: decodeBase64(res.data.question),
      options: (res.data.propositions ?? []).map(decodeBase64),
      raw: res.data.propositions ?? [],
    };
  }

  /** Envoie la réponse (proposition encodée telle que reçue) et renvoie les clés de confiance. */
  async answerSecurityQuestion(rawChoice: string): Promise<EdFa> {
    // Le JSON est encodé : une réponse en base64 peut contenir « + », que le serveur lirait comme un espace.
    const res = await this.doubleAuth<{ cn: string; cv: string }>(
      "post",
      `data=${encodeURIComponent(JSON.stringify({ choix: rawChoice }))}`,
    );
    if (res.code !== 200 || !res.data?.cn) {
      console.info(`[ecoledirecte] double authentification : code ${res.code}${res.message ? ` (${res.message})` : ""}`);
      throw new EcoleDirecteError(`Réponse refusée par École Directe (code ${res.code}). Vérifie ta réponse et réessaie.`, res.code);
    }
    return { cn: res.data.cn, cv: res.data.cv };
  }

  /** Requête de données authentifiée. */
  private async data<T>(path: string, context: string, body: unknown = {}): Promise<T> {
    const res = await this.send(path, {
      method: "POST",
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "application/json, text/plain, */*",
        "Content-Type": FORM,
        "X-Token": this.token,
        "X-Gtk": this.gtk,
        Cookie: this.cookie,
      },
      body: `data=${encodeURIComponent(JSON.stringify(body))}`,
    });
    const headerToken = res.headers.get("x-token");
    if (headerToken) this.token = headerToken;
    const json = await this.json<T>(res);
    if (json.code === 200) return json.data as T;
    console.info(`[ecoledirecte] ${context} : code ${json.code}${json.message ? ` (${json.message})` : ""}`);
    if (json.code === 520 || json.code === 525) throw new EcoleDirecteError(`Session École Directe expirée (code ${json.code}).`, json.code);
    throw new EcoleDirecteError(`${context} : erreur École Directe (code ${json.code}${json.message ? ` : ${json.message}` : ""}).`, json.code);
  }

  async timetable(studentId: number, from: string, to: string): Promise<EdLesson[]> {
    const data = await this.data<EdLesson[]>(`/E/${studentId}/emploidutemps.awp?verbe=get`, "Emploi du temps", {
      dateDebut: from,
      dateFin: to,
      avecTrous: false,
    });
    return Array.isArray(data) ? data : [];
  }

  /** Devoirs à venir, regroupés par date d'échéance. */
  async homework(studentId: number): Promise<Record<string, EdHomeworkSummary[]>> {
    const data = await this.data<Record<string, EdHomeworkSummary[]>>(`/Eleves/${studentId}/cahierdetexte.awp?verbe=get`, "Cahier de textes");
    return data && typeof data === "object" ? data : {};
  }

  /** Détail (consignes) des devoirs d'une journée. */
  async homeworkDay(studentId: number, date: string): Promise<EdHomeworkDay> {
    return this.data<EdHomeworkDay>(`/Eleves/${studentId}/cahierdetexte/${date}.awp?verbe=get`, "Cahier de textes");
  }
}

// ---------------------------------------------------------------------------

interface EdAccount {
  id: number;
  typeCompte: string;
  prenom?: string;
  nom?: string;
  nomEtablissement?: string;
  profile?: {
    classe?: { libelle?: string };
    eleves?: { id: number; prenom?: string; nom?: string; classe?: { libelle?: string }; nomEtablissement?: string }[];
  };
}

/** Compte élève → lui-même ; compte parent → ses enfants. */
export function studentsFrom(accounts: EdAccount[]): EdStudent[] {
  const out: EdStudent[] = [];
  for (const a of accounts) {
    if (a.typeCompte === "E") {
      out.push({
        id: a.id,
        firstName: a.prenom ?? "",
        lastName: a.nom ?? "",
        className: a.profile?.classe?.libelle ?? null,
        school: a.nomEtablissement ?? null,
      });
    } else {
      for (const e of a.profile?.eleves ?? []) {
        out.push({
          id: e.id,
          firstName: e.prenom ?? "",
          lastName: e.nom ?? "",
          className: e.classe?.libelle ?? null,
          school: e.nomEtablissement ?? a.nomEtablissement ?? null,
        });
      }
    }
  }
  return out;
}

/** DIAGNOSTIC TEMPORAIRE : 6 caractères d'empreinte, trop courts pour retrouver la valeur. */
function fingerprint(value: string): string {
  return createHash("sha256").update(`cadence-diag:${value}`).digest("hex").slice(0, 6);
}

export function decodeBase64(value: string | undefined | null): string {
  if (!value) return "";
  try {
    return Buffer.from(value, "base64").toString("utf8");
  } catch {
    return "";
  }
}
