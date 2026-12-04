/**
 * Connecte École Directe dans le Cadence local (data/cadence.db) avec les identifiants de
 * `.env.ed.local` et les clés de confiance de `.ed-fa.local.json`, puis lance la vraie
 * synchronisation de l'appli (emploi du temps, devoirs, matières, planification).
 *
 *   npm run ed:check   # une fois, pour répondre à la question de sécurité
 *   npm run ed:sync
 *
 * N'affiche ni identifiants ni données personnelles : seulement des comptes.
 */
import { existsSync, readFileSync } from "node:fs";

const ENV_FILE = ".env.ed.local";
const FA_FILE = ".ed-fa.local.json";

function fail(message: string): never {
  console.error(`✗ ${message}`);
  process.exit(1);
}

if (!existsSync(ENV_FILE)) fail(`${ENV_FILE} introuvable.`);
process.loadEnvFile(ENV_FILE);
// Toujours la base locale, même si des variables de base en ligne traînent dans l'environnement.
for (const key of Object.keys(process.env)) if (/DATABASE|TURSO|LIBSQL/.test(key) && !key.startsWith("ED_")) delete process.env[key];

const identifiant = process.env.ED_IDENTIFIANT ?? "";
const motdepasse = process.env.ED_MOTDEPASSE ?? "";
if (!identifiant || !motdepasse) fail(`ED_IDENTIFIANT ou ED_MOTDEPASSE vide dans ${ENV_FILE}.`);
if (!existsSync(FA_FILE)) fail(`${FA_FILE} introuvable : lance d'abord \`npm run ed:check\` pour répondre à la question de sécurité.`);

async function main() {
  const { and, eq } = await import("drizzle-orm");
  const { db, schema } = await import("../src/server/db");
  const { encrypt } = await import("../src/server/integrations/crypto");
  const { EcoleDirecteClient } = await import("../src/server/integrations/ecoledirecte/client");
  const { syncEcoleDirecte } = await import("../src/server/integrations/ecoledirecte/service");

  const fa = JSON.parse(readFileSync(FA_FILE, "utf8"));
  // Compte Cadence visé : CADENCE_COMPTE (identifiant) dans .env.ed.local, sinon le premier.
  const account = process.env.CADENCE_COMPTE?.trim().toLowerCase();
  const user = await db.query.users.findFirst(account ? { where: eq(schema.users.username, account) } : undefined);
  if (!user) fail(account ? `Aucun compte Cadence « ${account} ».` : "Aucun compte Cadence : crée-en un dans l'appli.");

  // Même étape que la fin de la connexion dans l'appli : identifiants chiffrés + élève.
  const login = await new EcoleDirecteClient().login(identifiant, motdepasse, fa);
  if (login.status === "2fa") fail("École Directe redemande la question de sécurité : relance `npm run ed:check`.");
  const student = login.students[0];
  if (!student) fail("Aucun élève sur ce compte.");
  const encryptedToken = encrypt({ identifiant, motdepasse, fa, studentId: student.id });
  const accountLabel = [`${student.firstName} ${student.lastName}`.trim(), student.className].filter(Boolean).join(" · ");
  await db
    .insert(schema.schoolConnections)
    .values({ userId: user.id, provider: "ecoledirecte", status: "connected", encryptedToken, accountLabel })
    .onConflictDoUpdate({
      target: [schema.schoolConnections.userId, schema.schoolConnections.provider],
      set: { status: "connected", encryptedToken, accountLabel, lastError: null },
    });
  console.log("✓ Compte École Directe enregistré (chiffré) dans la base locale.");

  const summary = await syncEcoleDirecte(user.id);
  console.log(`✓ Synchronisation : ${summary.lessons} cours, ${summary.homework} devoir(s) à faire, ${summary.newSubjects} matière(s) créée(s).`);

  const fromEd = (t: { source: string | null }) => t.source === "ecoledirecte";
  const tasks = (await db.select().from(schema.tasks).where(eq(schema.tasks.userId, user.id))).filter(fromEd);
  const sessions = await db.select().from(schema.workSessions).where(eq(schema.workSessions.userId, user.id));
  const connection = await db.query.schoolConnections.findFirst({
    where: and(eq(schema.schoolConnections.userId, user.id), eq(schema.schoolConnections.provider, "ecoledirecte")),
  });
  console.log(`✓ En base : ${tasks.length} devoir(s) importé(s), ${sessions.length} séance(s) de travail planifiée(s), statut « ${connection?.status} ».`);
}

main().catch((error) => fail((error as Error).message));
