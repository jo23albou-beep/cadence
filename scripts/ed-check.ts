/**
 * Teste la connexion à École Directe avec les identifiants de `.env.ed.local`.
 *
 *   npm run ed:check
 *
 * N'affiche jamais l'identifiant, le mot de passe ni de données personnelles : seulement
 * les codes de réponse et des comptes (élèves, cours, devoirs). Si École Directe pose sa
 * question de sécurité, elle est demandée dans le terminal (lancement interactif
 * uniquement) ; les clés de confiance obtenues sont gardées dans `.ed-fa.local.json`
 * (ignoré par Git) pour que les lancements suivants n'aient plus à y répondre.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { EcoleDirecteClient, EcoleDirecteError, type EdFa } from "../src/server/integrations/ecoledirecte/client";

const ENV_FILE = ".env.ed.local";
const FA_FILE = ".ed-fa.local.json";

function fail(message: string): never {
  console.error(`✗ ${message}`);
  process.exit(1);
}

if (!existsSync(ENV_FILE)) fail(`${ENV_FILE} introuvable.`);
process.loadEnvFile(ENV_FILE);
const identifiant = process.env.ED_IDENTIFIANT ?? "";
const motdepasse = process.env.ED_MOTDEPASSE ?? "";
if (!identifiant || !motdepasse) fail(`ED_IDENTIFIANT ou ED_MOTDEPASSE vide dans ${ENV_FILE}.`);

function savedFa(): EdFa | null {
  try {
    const fa = JSON.parse(readFileSync(FA_FILE, "utf8")) as EdFa;
    return fa.cn && fa.cv ? fa : null;
  } catch {
    return null;
  }
}

async function askSecurityQuestion(client: EcoleDirecteClient): Promise<EdFa> {
  const { question, options, raw } = await client.getSecurityQuestion();
  if (!process.stdin.isTTY) {
    fail("École Directe pose sa question de sécurité : lance `npm run ed:check` une fois dans ton terminal pour y répondre.");
  }
  console.log(`\nQuestion de sécurité : ${question}`);
  options.forEach((option, i) => console.log(`  ${i + 1}. ${option}`));
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = Number(await rl.question("Ton choix (numéro) : "));
  rl.close();
  if (!Number.isInteger(answer) || answer < 1 || answer > raw.length) fail("Choix invalide.");
  const fa = await client.answerSecurityQuestion(raw[answer - 1]);
  writeFileSync(FA_FILE, JSON.stringify(fa), { mode: 0o600 });
  console.log(`✓ Réponse acceptée, clés de confiance gardées dans ${FA_FILE}.`);
  return fa;
}

function isoDate(d: Date) {
  return d.toISOString().slice(0, 10);
}

async function main() {
  const client = new EcoleDirecteClient();
  let fa = savedFa();
  let result = await client.login(identifiant, motdepasse, fa);
  if (result.status === "2fa") {
    if (fa) console.log("Les clés de confiance gardées ne suffisent plus, nouvelle question de sécurité.");
    fa = await askSecurityQuestion(client);
    result = await client.login(identifiant, motdepasse, fa);
    if (result.status === "2fa") fail("École Directe redemande la question de sécurité après la réponse.");
  }
  console.log(`✓ Connecté (${result.students.length} élève(s) sur le compte).`);

  const from = new Date();
  const to = new Date(from.getTime() + 13 * 24 * 3600 * 1000);
  for (const [i, student] of result.students.entries()) {
    const label = `Élève ${i + 1}${student.className ? ` (${student.className})` : ""}`;
    const lessons = await client.timetable(student.id, isoDate(from), isoDate(to));
    const homework = await client.homework(student.id);
    const homeworkCount = Object.values(homework).reduce((n, day) => n + day.length, 0);
    console.log(
      `✓ ${label} : ${lessons.length} cours sur 14 jours, ${homeworkCount} devoir(s) sur ${Object.keys(homework).length} jour(s).`,
    );
  }
}

main().catch((error) => {
  if (error instanceof EcoleDirecteError) fail(`${error.message}${error.code ? ` [code ${error.code}]` : ""}`);
  fail((error as Error).message);
});
