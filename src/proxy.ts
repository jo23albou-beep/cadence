import { type NextRequest, NextResponse } from "next/server";
import { LOGIN_PATH, SESSION_COOKIE } from "@/lib/site-auth";

/**
 * Sans cookie de session : direction la page de connexion (École Directe).
 * Ici, seulement la présence du cookie ; sa validité est contrôlée côté serveur (requireUser),
 * qui renvoie aussi vers la connexion si la session est inconnue ou expirée.
 */
export async function proxy(request: NextRequest) {
  if (request.cookies.get(SESSION_COOKIE)?.value) return NextResponse.next();

  const url = request.nextUrl.clone();
  url.pathname = LOGIN_PATH;
  url.search = "";
  return NextResponse.redirect(url);
}

export const config = {
  // Tout sauf la page de connexion, le diagnostic public et les fichiers statiques.
  matcher: ["/((?!connexion|api/sante|_next/static|_next/image|favicon.ico|robots.txt).*)"],
};
