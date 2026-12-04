/**
 * Protection du site en ligne par un mot de passe (variable APP_PASSWORD).
 * Le cookie contient une signature HMAC du mot de passe, jamais le mot de passe lui-même.
 * Web Crypto uniquement : utilisable dans le proxy comme sur le serveur.
 */
export const SITE_COOKIE = "cadence_acces";
export const SITE_LOGIN_PATH = "/acces";

export function sitePassword(): string | null {
  return process.env.APP_PASSWORD?.trim() || null;
}

export async function siteToken(password: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(password), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode("cadence-acces-v1"));
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Comparaison en temps constant. */
export function sameString(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
