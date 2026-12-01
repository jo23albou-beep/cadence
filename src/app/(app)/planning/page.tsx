import type { Metadata } from "next";
import { getPlanningData, getSubjects } from "@/server/queries";
import { requireUser } from "@/server/user";
import { PlanningView } from "./planning-view";

export const metadata: Metadata = { title: "Planning" };

export default async function PlanningPage() {
  const { user, prefs, now } = await requireUser();
  const [data, subjects] = await Promise.all([getPlanningData(user.id, prefs, now.date, now.minute), getSubjects(user.id)]);
  return (
    <PlanningView
      {...data}
      runAt={data.run?.createdAt ?? null}
      subjects={subjects}
      today={now.date}
      nowMinute={now.minute}
      prefs={{
        autoReplan: prefs.autoReplan,
        horizonDays: prefs.horizonDays,
        dailyTargetWeekday: prefs.dailyTargetWeekday,
        dailyTargetWeekend: prefs.dailyTargetWeekend,
        dailyMaxMinutes: prefs.dailyMaxMinutes,
        restDays: prefs.restDays,
      }}
    />
  );
}
