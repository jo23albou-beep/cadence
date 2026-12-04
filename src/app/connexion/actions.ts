"use server";

import { redirect } from "next/navigation";
import { sameString, sitePassword } from "@/lib/site-auth";
import { AuthError, endSession, login, register } from "@/server/auth";

export type AuthState = { error: string | null };

const slowDown = () => new Promise((r) => setTimeout(r, 700)); // freine les essais en rafale

function target(form: FormData) {
  const suite = String(form.get("suite") ?? "/");
  return suite.startsWith("/") && !suite.startsWith("//") ? suite : "/";
}

export async function signIn(_: AuthState, form: FormData): Promise<AuthState> {
  const username = String(form.get("username") ?? "");
  const password = String(form.get("password") ?? "");
  if (!username.trim() || !password) return { error: "Entre ton identifiant et ton mot de passe." };
  try {
    await login(username, password);
  } catch (error) {
    if (!(error instanceof AuthError)) throw error;
    await slowDown();
    return { error: error.message };
  }
  redirect(target(form));
}

export async function signUp(_: AuthState, form: FormData): Promise<AuthState> {
  const username = String(form.get("username") ?? "").trim();
  const password = String(form.get("password") ?? "");
  const confirm = String(form.get("confirm") ?? "");
  const code = String(form.get("code") ?? "");

  const invite = sitePassword();
  if (invite && !sameString(code.trim(), invite)) {
    await slowDown();
    return { error: "Code d’invitation incorrect." };
  }
  if (!/^[\p{L}\p{N}._-]{2,40}$/u.test(username)) {
    return { error: "Identifiant : 2 à 40 caractères, lettres, chiffres, point, tiret ou _ (sans espace)." };
  }
  if (password.length < 6) return { error: "Mot de passe : au moins 6 caractères." };
  if (password.length > 200) return { error: "Mot de passe trop long." };
  if (password !== confirm) return { error: "Les deux mots de passe ne sont pas identiques." };

  try {
    await register(username, password);
  } catch (error) {
    if (error instanceof AuthError) return { error: error.message };
    throw error;
  }
  redirect("/");
}

export async function signOut() {
  await endSession();
  redirect("/connexion");
}
