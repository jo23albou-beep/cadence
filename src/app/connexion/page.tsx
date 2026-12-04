import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SetupNeeded } from "@/components/shell/setup-needed";
import { sitePassword } from "@/lib/site-auth";
import { sessionUser } from "@/server/auth";
import { setupStatus } from "@/server/setup";
import { AuthForm } from "./auth-form";

export const metadata: Metadata = { title: "Connexion" };
export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ suite?: string; mode?: string }> }) {
  const setup = setupStatus();
  if (!setup.ready) return <SetupNeeded database={setup.database} password={setup.password} />;
  if (await sessionUser()) redirect("/");
  const { suite, mode } = await searchParams;
  return <AuthForm suite={suite ?? "/"} initialMode={mode === "inscription" ? "signup" : "signin"} needsInvite={sitePassword() !== null} />;
}
