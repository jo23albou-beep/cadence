import type { Metadata } from "next";
import { getEvents, getSchoolConnection, getSubjects, hasManualClasses } from "@/server/queries";
import { requireUser } from "@/server/user";
import { SettingsView } from "./settings-view";

export const metadata: Metadata = { title: "Paramètres" };

export default async function SettingsPage() {
  const { user, prefs, now } = await requireUser();
  const [subjects, events, connection, manualClasses] = await Promise.all([
    getSubjects(user.id),
    getEvents(user.id),
    getSchoolConnection(user.id),
    hasManualClasses(user.id),
  ]);
  return (
    <SettingsView
      user={{ name: user.name, level: user.level, username: user.username ?? "" }}
      prefs={prefs}
      subjects={subjects}
      activities={events.filter((e) => e.kind !== "class")}
      today={now.date}
      connection={connection}
      hasManualClasses={manualClasses}
    />
  );
}
