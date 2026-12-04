import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SetupNeeded } from "@/components/shell/setup-needed";
import { getConnection } from "@/server/integrations/ecoledirecte/service";
import { setupStatus } from "@/server/setup";
import { requireUser } from "@/server/user";
import { Onboarding } from "./onboarding";

export const metadata: Metadata = { title: "Bienvenue" };
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export default async function WelcomePage() {
  const setup = setupStatus();
  if (!setup.ready) return <SetupNeeded database={setup.database} password={setup.password} />;
  const { user, prefs } = await requireUser();
  if (user.onboardedAt) redirect("/");
  const connection = await getConnection(user.id);
  return (
    <Onboarding
      availability={prefs.availability}
      weekAReference={prefs.weekAReference}
      defaultName={user.name}
      schoolConnected={Boolean(connection?.encryptedToken)}
    />
  );
}
