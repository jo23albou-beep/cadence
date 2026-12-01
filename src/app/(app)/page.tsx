import { DashboardView } from "./dashboard-view";
import { getDashboardData, getSchoolConnection, getSubjects, hasManualClasses } from "@/server/queries";
import { requireUser } from "@/server/user";

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ connecter?: string }> }) {
  const { user, prefs, now } = await requireUser();
  const { connecter } = await searchParams;
  const [data, subjects, school, manualClasses] = await Promise.all([
    getDashboardData(user.id, prefs, now.date, now.minute),
    getSubjects(user.id),
    getSchoolConnection(user.id),
    hasManualClasses(user.id),
  ]);
  return (
    <DashboardView
      {...data}
      subjects={subjects}
      name={user.name}
      today={now.date}
      nowMinute={now.minute}
      school={school}
      manualClasses={manualClasses}
      openSchoolDialog={connecter === "ecoledirecte"}
    />
  );
}
