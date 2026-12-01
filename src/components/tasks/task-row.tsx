"use client";

import { AlertTriangle, CalendarClock, GraduationCap } from "lucide-react";
import { type DateStr, diffDays, formatDuration, formatMinute, relativeDay } from "@/lib/time";
import type { TaskView } from "@/server/queries";
import { Badge } from "../ui/card";
import { RoundCheck } from "../ui/checkbox";
import { cn } from "../ui/cn";
import { ProgressBar } from "../ui/progress";

export function dueText(task: Pick<TaskView, "dueDate" | "kind">, today: DateStr) {
  if (!task.dueDate) return null;
  const d = diffDays(today, task.dueDate);
  const day = relativeDay(task.dueDate, today);
  if (d < 0) return { text: `En retard (${day})`, tone: "danger" as const };
  const prefix = task.kind === "controle" ? "Contrôle" : "Pour";
  return { text: `${prefix} ${day}`, tone: d <= 1 ? ("danger" as const) : d <= 3 ? ("warning" as const) : ("muted" as const) };
}

export function TaskRow({
  task,
  today,
  onToggle,
  onOpen,
  compact,
}: {
  task: TaskView;
  today: DateStr;
  onToggle: (done: boolean) => void;
  onOpen: () => void;
  compact?: boolean;
}) {
  const done = task.status === "done";
  const color = task.subject?.color ?? "var(--accent)";
  const due = dueText(task, today);
  const progress = task.estimatedMinutes ? task.doneMinutes / task.estimatedMinutes : 0;

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onOpen())}
      className={cn(
        "group flex cursor-pointer items-start gap-3 px-4 py-3 transition-colors hover:bg-surface-2/60 focus-visible:bg-surface-2",
        compact ? "sm:px-5" : "sm:px-5 sm:py-3.5",
      )}
    >
      <div className="pt-px">
        <RoundCheck checked={done} onChange={onToggle} color={color} label={done ? "Marquer à faire" : "Marquer comme faite"} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-3">
          <p className={cn("text-[14.5px] leading-snug font-medium", done && "text-subtle line-through decoration-subtle/60")}>
            {task.kind === "controle" ? <GraduationCap className="mr-1.5 -mt-0.5 inline size-4 text-warning" /> : null}
            {task.title}
          </p>
          {!compact && !done ? (
            <span className="shrink-0 pt-0.5 text-xs text-subtle tabular-nums">{formatDuration(task.estimatedMinutes)}</span>
          ) : null}
        </div>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
          {task.subject ? <Badge color={task.subject.color}>{task.subject.name}</Badge> : null}
          {task.kind === "perso" ? <Badge>Perso</Badge> : null}
          {due && !done ? (
            <span
              className={cn(
                "font-medium",
                due.tone === "danger" && "text-danger",
                due.tone === "warning" && "text-warning",
                due.tone === "muted" && "text-muted",
              )}
            >
              {due.text}
            </span>
          ) : null}
          {!done && task.unplacedMinutes > 0 ? (
            <span className="flex items-center gap-1 font-medium text-danger">
              <AlertTriangle className="size-3.5" />
              {formatDuration(task.unplacedMinutes)} non planifiées
            </span>
          ) : !done && task.nextSession ? (
            <span className="flex items-center gap-1 text-subtle">
              <CalendarClock className="size-3.5" />
              {relativeDay(task.nextSession.date, today)} à {formatMinute(task.nextSession.startMinute)}
            </span>
          ) : null}
        </div>
        {!compact && !done && task.doneMinutes > 0 ? (
          <ProgressBar value={progress} color={color} className="mt-2.5 max-w-48" />
        ) : null}
      </div>
    </div>
  );
}
