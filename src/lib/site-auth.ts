/**
 * Connexion à Cadence : constantes partagées entre le proxy et le serveur.
 * Chacun se connecte avec son compte École Directe ; le proxy vérifie seulement la présence
 * du cookie, la session elle-même est contrôlée côté serveur (src/server/auth.ts).
 */
export const SESSION_COOKIE = "cadence_session";
export const LOGIN_PATH = "/connexion";

/**
 * Secret de chiffrement des identifiants scolaires en ligne (variable APP_PASSWORD, ou
 * CADENCE_SECRET). Ce n'est plus un mot de passe à taper : il ne sert qu'à chiffrer.
 */
export function sitePassword(): string | null {
  return process.env.APP_PASSWORD?.trim() || null;
}
