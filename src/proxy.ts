import { type NextRequest, NextResponse } from "next/server";
import { SITE_COOKIE, SITE_LOGIN_PATH, sameString, sitePassword, siteToken } from "@/lib/site-auth";

/** Si APP_PASSWORD est défini, tout le site demande le mot de passe. */
export async function proxy(request: NextRequest) {
  const password = sitePassword();
  if (!password) return NextResponse.next();

  const cookie = request.cookies.get(SITE_COOKIE)?.value ?? "";
  if (cookie && sameString(cookie, await siteToken(password))) return NextResponse.next();

  const url = request.nextUrl.clone();
  url.pathname = SITE_LOGIN_PATH;
  url.search = "";
  const next = request.nextUrl.pathname + request.nextUrl.search;
  if (next !== "/") url.searchParams.set("suite", next);
  return NextResponse.redirect(url);
}

export const config = {
  // Tout sauf la page de connexion et les fichiers statiques.
  matcher: ["/((?!acces|api/sante|_next/static|_next/image|favicon.ico|robots.txt).*)"],
};
