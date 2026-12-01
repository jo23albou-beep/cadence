"use client";

import { CheckCircle2, Plus } from "lucide-react";
import { useMemo, useOptimistic, useState, useTransition } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/shell/page-header";
import { TaskDialog } from "@/components/tasks/task-dialog";
import { TaskRow } from "@/components/tasks/task-row";
import { Button } from "@/components/ui/button";
import { Card, EmptyState, SubjectDot } from "@/components/ui/card";
import { cn } from "@/components/ui/cn";
import { Segmented } from "@/components/ui/segmented";
import { addDays, type DateStr, formatDuration, startOfWeek } from "@/lib/time";
import { setTaskDone } from "@/server/actions/tasks";
import type { Subject } from "@/server/db/schema";
import type { TaskView } from "@/server/queries";

type Status = "todo" | "done";
type GroupBy = "due" | "subject";

function dueGroup(task: TaskView, today: DateStr): [order: number, label: string] {
  if (!task.dueDate) return [7, "Sans échéance"];
  const endOfWeek = addDays(startOfWeek(today), 6);
  if (task.dueDate < today) return [0, "En retard"];
  if (task.dueDate === today) return [1, "Aujourd’hui"];
  if (task.dueDate === addDays(today, 1)) return [2, "Demain"];
  if (task.dueDate <= endOfWeek) return [3, "Cette semaine"];
  if (task.dueDate <= addDays(endOfWeek, 7)) return [4, "La semaine prochaine"];
  return [5, "Plus tard"];
}

export function TasksView({ tasks, subjects, today }: { tasks: TaskView[]; subjects: Subject[]; today: DateStr }) {
  const [status, setStatus] = useState<Status>("todo");
  const [groupBy, setGroupBy] = useState<GroupBy>("due");
  const [subjectFilter, setSubjectFilter] = useState<string | null>(null);
  const [editing, setEditing] = useState<TaskView | null>(null);
  const [creating, setCreating] = useState(false);
  const [, startTransition] = useTransition();

  const [optimistic, setOptimistic] = useOptimistic(tasks, (state, change: { id: string; done: boolean }) =>
    state.map((t) => (t.id === change.id ? { ...t, status: change.done ? ("done" as const) : ("todo" as const) } : t)),
  );

  const toggle = (task: TaskView, done: boolean) =>
    startTransition(async () => {
      setOptimistic({ id: task.id, done });
      const r = await setTaskDone(task.id, done);
      if (!r.ok) toast.error(r.error);
      else if (done) toast.success("Tâche terminée", { action: { label: "Annuler", onClick: () => setTaskDone(task.id, false) } });
    });

  const visible = optimistic.filter(
    (t) => t.status === status && (!subjectFilter || t.subjectId === subjectFilter),
  );

  const groups = useMemo(() => {
    if (status === "done") {
      const sorted = [...visible].sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? ""));
      return [{ key: "done", label: "Terminées", color: null as string | null, items: sorted }];
    }
    const map = new Map<string, { key: string; label: string; order: number | string; color: string | null; items: TaskView[] }>();
    for (const t of visible) {
      const [order, label] =
        groupBy === "due" ? dueGroup(t, today) : [t.subject?.name ?? "~", t.subject?.name ?? "Sans matière"];
      const g = map.get(label) ?? { key: label, label, order, color: groupBy === "subject" ? (t.subject?.color ?? null) : null, items: [] };
      g.items.push(t);
      map.set(label, g);
    }
    return [...map.values()].sort((a, b) => (a.order < b.order ? -1 : a.order > b.order ? 1 : 0));
  }, [visible, status, groupBy, today]);

  const todoCount = optimistic.filter((t) => t.status === "todo").length;
  const todoMinutes = optimistic
    .filter((t) => t.status === "todo")
    .reduce((sum, t) => sum + Math.max(0, t.estimatedMinutes - t.doneMinutes), 0);

  return (
    <>
      <PageHeader
        title="Tâches"
        subtitle={
          todoCount === 0
            ? "Rien à faire pour l’instant."
            : `${todoCount} à faire · environ ${formatDuration(todoMinutes)} de travail`
        }
        actions={
          <Button variant="primary" onClick={() => setCreating(true)}>
            <Plus className="size-4" /> Nouvelle tâche
          </Button>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Segmented
          value={status}
          onChange={setStatus}
          options={[
            { value: "todo", label: "À faire" },
            { value: "done", label: "Terminées" },
          ]}
        />
        {status === "todo" ? (
          <Segmented
            value={groupBy}
            onChange={setGroupBy}
            options={[
              { value: "due", label: "Par échéance" },
              { value: "subject", label: "Par matière" },
            ]}
          />
        ) : null}
      </div>

      {subjects.length > 1 ? (
        <div className="-mx-4 mb-5 flex gap-1.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
          <FilterChip active={!subjectFilter} onClick={() => setSubjectFilter(null)}>
            Toutes
          </FilterChip>
          {subjects.map((s) => (
            <FilterChip key={s.id} active={subjectFilter === s.id} onClick={() => setSubjectFilter(subjectFilter === s.id ? null : s.id)}>
              <SubjectDot color={s.color} /> {s.name}
            </FilterChip>
          ))}
        </div>
      ) : null}

      {groups.length === 0 || visible.length === 0 ? (
        <Card>
          <EmptyState
            icon={<CheckCircle2 className="size-5" />}
            title={status === "todo" ? "Tout est fait !" : "Aucune tâche terminée"}
            description={
              status === "todo"
                ? "Ajoute un devoir ou une révision : Cadence lui trouvera un créneau."
                : "Les tâches cochées apparaîtront ici."
            }
            action={
              status === "todo" ? (
                <Button variant="primary" onClick={() => setCreating(true)}>
                  <Plus className="size-4" /> Ajouter une tâche
                </Button>
              ) : null
            }
          />
        </Card>
      ) : (
        <div className="flex flex-col gap-6">
          {groups.map((g) => (
            <section key={g.key}>
              <h2 className="mb-2 flex items-center gap-2 px-1 text-[13px] font-semibold text-muted">
                {g.color ? <SubjectDot color={g.color} /> : null}
                <span className={cn(g.label === "En retard" && "text-danger")}>{g.label}</span>
                <span className="font-normal text-subtle">{g.items.length}</span>
              </h2>
              <Card className="divide-y divide-border overflow-hidden">
                {g.items.map((t) => (
                  <TaskRow key={t.id} task={t} today={today} onToggle={(d) => toggle(t, d)} onOpen={() => setEditing(t)} />
                ))}
              </Card>
            </section>
          ))}
        </div>
      )}

      <TaskDialog
        open={creating || editing !== null}
        onClose={() => {
          setCreating(false);
          setEditing(null);
        }}
        task={editing}
        subjects={subjects}
        today={today}
        defaults={subjectFilter ? { subjectId: subjectFilter } : undefined}
      />
    </>
  );
}

function FilterChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium transition-colors",
        active ? "border-text bg-text text-bg" : "border-border bg-surface text-muted hover:text-text",
      )}
    >
      {children}
    </button>
  );
}
