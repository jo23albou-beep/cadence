import { NextResponse } from "next/server";
import { ensureSchema } from "@/server/db";
import { setupStatus } from "@/server/setup";

export const dynamic = "force-dynamic";

/**
 * Diagnostic public du déploiement : configuration présente ? base joignable et à jour ?
 * Ne renvoie aucune donnée personnelle ni aucun secret.
 */
export async function GET() {
  const setup = setupStatus();
  let schema: "ok" | "erreur" | "non testé" = "non testé";
  let detail: string | undefined;
  if (setup.database) {
    try {
      await ensureSchema();
      schema = "ok";
    } catch (error) {
      schema = "erreur";
      detail = (error as Error).message.slice(0, 200);
    }
  }
  return NextResponse.json({
    pret: setup.ready && schema === "ok",
    motDePasseDuSite: setup.password ? "configuré" : "manquant",
    baseDeDonnees: setup.database ? "configurée" : "manquante",
    schema,
    ...(detail ? { detail } : {}),
    enLigne: Boolean(process.env.VERCEL),
    // École Directe refuse les serveurs hors de France : doit valoir « cdg1 » (Paris).
    region: process.env.VERCEL_REGION ?? "locale",
  });
}
