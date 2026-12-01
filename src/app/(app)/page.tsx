import { DashboardView } from "./dashboard-view";
import { getDashboardData, getSubjects } from "@/server/queries";
import { requireUser } from "@/server/user";

export default async function DashboardPage() {
  const { user, prefs, now } = await requireUser();
  const [data, subjects] = await Promise.all([
    getDashboardData(user.id, prefs, now.date, now.minute),
    getSubjects(user.id),
  ]);
  return <DashboardView {...data} subjects={subjects} name={user.name} today={now.date} nowMinute={now.minute} />;
}
