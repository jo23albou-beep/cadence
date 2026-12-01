import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireUser } from "@/server/user";
import { Onboarding } from "./onboarding";

export const metadata: Metadata = { title: "Bienvenue" };
export const dynamic = "force-dynamic";

export default async function WelcomePage() {
  const { user, prefs } = await requireUser();
  if (user.onboardedAt) redirect("/");
  return <Onboarding availability={prefs.availability} weekAReference={prefs.weekAReference} />;
}
