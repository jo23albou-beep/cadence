import type { Metadata } from "next";
import { getSubjects, getTasks } from "@/server/queries";
import { requireUser } from "@/server/user";
import { TasksView } from "./tasks-view";

export const metadata: Metadata = { title: "Tâches" };

export default async function TasksPage() {
  const { user, now } = await requireUser();
  const [tasks, subjects] = await Promise.all([getTasks(user.id, now.date, now.minute), getSubjects(user.id)]);
  return <TasksView tasks={tasks} subjects={subjects} today={now.date} />;
}
