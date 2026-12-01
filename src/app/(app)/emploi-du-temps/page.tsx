import type { Metadata } from "next";
import { WeekCalendar } from "@/components/calendar/week-calendar";
import { PageHeader } from "@/components/shell/page-header";
import { addDays, isDateStr, startOfWeek, weekParity } from "@/lib/time";
import { getEvents, getOccurrences, getSessions, getSubjects, getTasks } from "@/server/queries";
import { requireUser } from "@/server/user";

export const metadata: Metadata = { title: "Emploi du temps" };

export default async function TimetablePage({ searchParams }: { searchParams: Promise<{ semaine?: string }> }) {
  const { user, prefs, now } = await requireUser();
  const { semaine } = await searchParams;
  const weekStart = startOfWeek(semaine && isDateStr(semaine) ? semaine : now.date);

  const [occurrences, sessions, events, subjects, tasks] = await Promise.all([
    getOccurrences(user.id, prefs, weekStart, 7),
    getSessions(user.id, weekStart, addDays(weekStart, 6)),
    getEvents(user.id),
    getSubjects(user.id),
    getTasks(user.id, now.date, now.minute),
  ]);

  return (
    <>
      <PageHeader title="Emploi du temps" subtitle="Tes cours, tes activités et tes sessions de travail, au même endroit." />
      <WeekCalendar
        weekStart={weekStart}
        today={now.date}
        nowMinute={now.minute}
        parity={weekParity(weekStart, prefs.weekAReference)}
        occurrences={occurrences}
        sessions={sessions}
        events={events}
        subjects={subjects}
        openTasks={tasks.filter((t) => t.status === "todo").map((t) => ({ id: t.id, title: t.title, subjectId: t.subjectId }))}
        startHour={prefs.calendarStartHour}
        endHour={prefs.calendarEndHour}
      />
    </>
  );
}
