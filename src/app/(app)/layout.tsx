import { redirect } from "next/navigation";
import { MobileNav, Sidebar } from "@/components/shell/nav";
import { PlanFreshness } from "@/components/shell/plan-freshness";
import { SetupNeeded } from "@/components/shell/setup-needed";
import { setupStatus } from "@/server/setup";
import { requireUser } from "@/server/user";

export const dynamic = "force-dynamic";
/** L'import École Directe enchaîne de nombreuses requêtes. */
export const maxDuration = 60;

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const setup = setupStatus();
  if (!setup.ready) return <SetupNeeded database={setup.database} password={setup.password} />;
  const { user } = await requireUser();
  if (!user.onboardedAt) redirect("/bienvenue");

  return (
    <>
      <Sidebar name={user.name} level={user.level} />
      <main className="min-h-dvh pb-24 md:pb-10 md:pl-60">
        <div className="mx-auto w-full max-w-6xl px-4 pt-6 sm:px-6 md:pt-10 lg:px-10">{children}</div>
      </main>
      <MobileNav />
      <PlanFreshness />
    </>
  );
}
