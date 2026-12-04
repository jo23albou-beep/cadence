"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SITE_COOKIE, sameString, sitePassword, siteToken } from "@/lib/site-auth";

export async function unlockSite(_: { error: string | null }, form: FormData): Promise<{ error: string | null }> {
  const expected = sitePassword();
  const given = String(form.get("password") ?? "");
  const suite = String(form.get("suite") ?? "/");
  const target = suite.startsWith("/") && !suite.startsWith("//") ? suite : "/";
  if (!expected) redirect(target);

  if (!sameString(await siteToken(given), await siteToken(expected))) {
    await new Promise((r) => setTimeout(r, 700)); // freine les essais en rafale
    return { error: "Mot de passe incorrect." };
  }
  (await cookies()).set(SITE_COOKIE, await siteToken(expected), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
  redirect(target);
}
