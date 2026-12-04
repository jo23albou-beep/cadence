import { type NextRequest, NextResponse } from "next/server";
import { LOGIN_PATH, SESSION_COOKIE } from "@/lib/site-auth";

/**
 * Sans cookie de session, direction la page de connexion. La validité de la session est
 * vérifiée côté serveur (server/user.ts), qui renvoie aussi vers la connexion si besoin.
 */
export function proxy(request: NextRequest) {
  if (request.cookies.get(SESSION_COOKIE)?.value) return NextResponse.next();

  const url = request.nextUrl.clone();
  url.pathname = LOGIN_PATH;
  url.search = "";
  const next = request.nextUrl.pathname + request.nextUrl.search;
  if (next !== "/") url.searchParams.set("suite", next);
  return NextResponse.redirect(url);
}

export const config = {
  // Tout sauf les pages de connexion et les fichiers statiques.
  matcher: ["/((?!connexion|acces|api/sante|_next/static|_next/image|favicon.ico|robots.txt).*)"],
};
