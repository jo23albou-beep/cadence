/**
 * Client de l'API (non officielle) d'École Directe.
 *
 * Protocole observé sur api.ecoledirecte.com :
 *  1. GET  /v3/login.awp?gtk=1            → cookie GTK (à renvoyer en cookie + en-tête X-Gtk)
 *  2. POST /v3/login.awp                  → code 200 (connecté), 250 (double authentification), 505 (identifiants)
 *  3. POST /v3/connexion/doubleauth.awp?verbe=get   → question + propositions (base64)
 *     POST /v3/connexion/doubleauth.awp?verbe=post  → { cn, cv } à rejouer dans `fa` au login
 *  4. Chaque réponse peut renouveler le jeton (en-tête X-Token) : on garde toujours le dernier.
 *
 * Les corps sont envoyés sous la forme `data=<json encodé>`.
 */

/** Surchargeable pour les tests de bout en bout (faux serveur École Directe). */
const BASE = process.env.ECOLEDIRECTE_API_URL ?? "https://api.ecoledirecte.com/v3";
/** Version du client web officiel transmise en paramètre ; l'API accepte les versions récentes. */
const API_VERSION = "4.75.0";
const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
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

export type EdLoginResult =
  | { status: "ok"; students: EdStudent[] }
  | { status: "2fa" };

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

export class EcoleDirecteClient {
  private cookies = new Map<string, string>();
  private token = "";
  private twoFaToken = "";

  /** Échange HTTP avec gestion des cookies et du jeton. */
  private async call<T>(path: string, body: unknown = {}, method: "GET" | "POST" = "POST"): Promise<EdResponse<T>> {
    const url = `${BASE}${path}${path.includes("?") ? "&" : "?"}v=${API_VERSION}`;
    const headers: Record<string, string> = {
      "User-Agent": USER_AGENT,
      Accept: "application/json, text/plain, */*",
      Origin: "https://www.ecoledirecte.com",
      Referer: "https://www.ecoledirecte.com/",
    };
    if (this.cookies.size) headers.Cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; ");
    const gtk = this.cookies.get("GTK");
    if (gtk) headers["X-Gtk"] = gtk;
    if (this.token) headers["X-Token"] = this.token;
    if (this.twoFaToken) headers["2FA-Token"] = this.twoFaToken;
    if (method === "POST") headers["Content-Type"] = "application/x-www-form-urlencoded";

    let res: Response;
    try {
      res = await fetch(url, {
        method,
        headers,
        body: method === "POST" ? `data=${encodeURIComponent(JSON.stringify(body))}` : undefined,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (error) {
      console.info(`[ecoledirecte] réseau : ${(error as Error).message}`);
      throw new EcoleDirecteError("Impossible de joindre École Directe. Vérifie ta connexion et réessaie.");
    }

    for (const raw of res.headers.getSetCookie()) {
      const [pair] = raw.split(";");
      const eq = pair.indexOf("=");
      if (eq > 0) this.cookies.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
    }
    const headerToken = res.headers.get("x-token");
    if (headerToken) this.token = headerToken;
    const headerTwoFa = res.headers.get("2fa-token");
    if (headerTwoFa) this.twoFaToken = headerTwoFa;

    if (method === "GET") return { code: res.ok ? 200 : res.status };

    const text = await res.text();
    let json: EdResponse<T>;
    try {
      json = JSON.parse(text);
    } catch {
      console.info(`[ecoledirecte] réponse non JSON (HTTP ${res.status}) : ${text.slice(0, 200)}`);
      throw new EcoleDirecteError(`Réponse inattendue d'École Directe (HTTP ${res.status}). Réessaie dans quelques minutes.`);
    }
    if (json.token) this.token = json.token;
    return json;
  }

  private ensureOk<T>(res: EdResponse<T>, context: string): T {
    if (res.code === 200) return res.data as T;
    console.info(`[ecoledirecte] ${context} : code ${res.code}${res.message ? ` (${res.message})` : ""}`);
    if (res.code === 520 || res.code === 525) throw new EcoleDirecteError(`Session École Directe expirée (code ${res.code}).`, res.code);
    throw new EcoleDirecteError(`${context} : erreur École Directe (code ${res.code}${res.message ? ` : ${res.message}` : ""}).`, res.code);
  }

  async login(identifiant: string, motdepasse: string, fa?: EdFa | null): Promise<EdLoginResult> {
    if (!this.cookies.has("GTK")) await this.call("/login.awp?gtk=1", undefined, "GET");

    const res = await this.call<{ accounts?: EdAccount[] }>("/login.awp", {
      identifiant,
      motdepasse,
      isRelogin: false,
      uuid: "",
      ...(fa ? { fa: [fa] } : {}),
    });

    console.info(`[ecoledirecte] connexion : code ${res.code}${res.message ? ` (${res.message})` : ""}`);
    if (res.code === 250) return { status: "2fa" };
    if (res.code === 505) {
      throw new EcoleDirecteError(
        "École Directe refuse cet identifiant ou ce mot de passe (code 505). Vérifie-les sur ecoledirecte.com. " +
          "Si tu te connectes d'habitude avec EduConnect ou l'ENT de ta région, ces identifiants-là ne marchent pas ici : " +
          "il faut un identifiant École Directe propre (voir l'aide).",
        505,
      );
    }
    if (res.code === 516) throw new EcoleDirecteError("Ton établissement a désactivé l'accès à École Directe.", 516);
    if (res.code === 517) throw new EcoleDirecteError("École Directe a refusé la connexion (version). Réessaie plus tard.", 517);
    if (res.code !== 200) {
      throw new EcoleDirecteError(`Connexion refusée par École Directe (code ${res.code}${res.message ? ` : ${res.message}` : ""}).`, res.code);
    }

    this.twoFaToken = "";
    return { status: "ok", students: studentsFrom(res.data?.accounts ?? []) };
  }

  /** Question de sécurité de la double authentification (déjà décodée). */
  async getSecurityQuestion(): Promise<{ question: string; options: string[]; raw: string[] }> {
    const data = this.ensureOk(
      await this.call<{ question: string; propositions: string[] }>("/connexion/doubleauth.awp?verbe=get"),
      "Double authentification",
    );
    return {
      question: decodeBase64(data.question),
      options: data.propositions.map(decodeBase64),
      raw: data.propositions,
    };
  }

  /** Envoie la réponse (proposition encodée telle que reçue) et renvoie les clés de confiance. */
  async answerSecurityQuestion(rawChoice: string): Promise<EdFa> {
    const res = await this.call<{ cn: string; cv: string }>("/connexion/doubleauth.awp?verbe=post", { choix: rawChoice });
    if (res.code !== 200 || !res.data?.cn) {
      console.info(`[ecoledirecte] double authentification : code ${res.code}${res.message ? ` (${res.message})` : ""}`);
      throw new EcoleDirecteError(`Réponse refusée par École Directe (code ${res.code}). Vérifie ta réponse et réessaie.`, res.code);
    }
    return { cn: res.data.cn, cv: res.data.cv };
  }

  async timetable(studentId: number, from: string, to: string): Promise<EdLesson[]> {
    const data = this.ensureOk(
      await this.call<EdLesson[]>(`/E/${studentId}/emploidutemps.awp?verbe=get`, {
        dateDebut: from,
        dateFin: to,
        avecTrous: false,
      }),
      "Emploi du temps",
    );
    return Array.isArray(data) ? data : [];
  }

  /** Devoirs à venir, regroupés par date d'échéance. */
  async homework(studentId: number): Promise<Record<string, EdHomeworkSummary[]>> {
    const data = this.ensureOk(
      await this.call<Record<string, EdHomeworkSummary[]>>(`/Eleves/${studentId}/cahierdetexte.awp?verbe=get`),
      "Cahier de textes",
    );
    return data && typeof data === "object" ? data : {};
  }

  /** Détail (consignes) des devoirs d'une journée. */
  async homeworkDay(studentId: number, date: string): Promise<EdHomeworkDay> {
    return this.ensureOk(
      await this.call<EdHomeworkDay>(`/Eleves/${studentId}/cahierdetexte/${date}.awp?verbe=get`),
      "Cahier de textes",
    );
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

export function decodeBase64(value: string | undefined | null): string {
  if (!value) return "";
  try {
    return Buffer.from(value, "base64").toString("utf8");
  } catch {
    return "";
  }
}
