/**
 * Comptes : chaque élève a son identifiant et son mot de passe (voir server/auth.ts).
 * APP_PASSWORD, s'il est défini, sert de code d'invitation pour créer un compte :
 * seules les personnes qui le connaissent peuvent s'inscrire.
 * Sans dépendance serveur : utilisable dans le proxy.
 */
export const SESSION_COOKIE = "cadence_session";
export const LOGIN_PATH = "/connexion";

export function sitePassword(): string | null {
  return process.env.APP_PASSWORD?.trim() || null;
}

/** Comparaison en temps constant. */
export function sameString(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
