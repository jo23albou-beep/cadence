import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SetupNeeded } from "@/components/shell/setup-needed";
import { sessionUserId } from "@/server/auth";
import { ensureSchema } from "@/server/db";
import { setupStatus } from "@/server/setup";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Connexion" };
export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const setup = setupStatus();
  if (!setup.ready) return <SetupNeeded database={setup.database} password={setup.password} />;
  await ensureSchema();
  if (await sessionUserId()) redirect("/");
  return <LoginForm />;
}
