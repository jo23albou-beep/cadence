"use client";

import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  GraduationCap,
  Check,
  Dumbbell,
  Flame,
  Plus,
  Sparkles,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useOptimistic, useState, useTransition } from "react";
import { toast } from "sonner";
import { EcoleDirecteDialog } from "@/components/school/ecoledirecte-dialog";
import { offerTaskCompletion, SessionDialog } from "@/components/sessions/session-dialog";
import { PageHeader } from "@/components/shell/page-header";
import { TaskDialog } from "@/components/tasks/task-dialog";
import { TaskRow } from "@/components/tasks/task-row";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardHeader, EmptyState } from "@/components/ui/card";
import { RoundCheck } from "@/components/ui/checkbox";
import { cn } from "@/components/ui/cn";
import { ProgressRing } from "@/components/ui/progress";
import { type DateStr, formatDateLong, formatDuration, formatMinute, relativeDay } from "@/lib/time";
import { setSessionStatus } from "@/server/actions/sessions";
import { setTaskDone } from "@/server/actions/tasks";
import type { Subject } from "@/server/db/schema";
import type { getDashboardData, OccurrenceView, SchoolConnectionView, SessionView, TaskView } from "@/server/queries";

type Data = Awaited<ReturnType<typeof getDashboardData>>;

export function DashboardView(
  props: Data & {
    subjects: Subject[];
    name: string;
    today: DateStr;
    nowMinute: number;
    school: SchoolConnectionView | null;
    manualClasses: boolean;
    openSchoolDialog: boolean;
  },
) {
  const { today, nowMinute, subjects } = props;
  const router = useRouter();
  const [schoolDialog, setSchoolDialog] = useState(props.openSchoolDialog);
  const [openSession, setOpenSession] = useState<SessionView | null>(null);
  const [editingTask, setEditingTask] = useState<TaskView | null>(null);
  const [creatingTask, setCreatingTask] = useState(false);
  const [, startTransition] = useTransition();

  const [sessions, setStatus] = useOptimistic(
    // Une session d'aujourd'hui déjà terminée est dans les deux listes : une seule fois ici.
    [...new Map([...props.todaySessions, ...props.toConfirm].map((s) => [s.id, s])).values()],
    (state, change: { id: string; status: SessionView["status"] }) =>
      state.map((s) => (s.id === change.id ? { ...s, status: change.status } : s)),
  );
  const today_ = sessions.filter((s) => s.date === today && s.status !== "missed");
  const toConfirm = sessions.filter((s) => props.toConfirm.some((c) => c.id === s.id) && s.status === "planned");

  const updateStatus = (s: SessionView, status: SessionView["status"]) =>
    startTransition(async () => {
      setStatus({ id: s.id, status });
      const r = await setSessionStatus(s.id, status);
      if (!r.ok) return void toast.error(r.error);
      if (status === "done") {
        if (r.data.lastOne && r.data.taskId) offerTaskCompletion(r.data.taskId, s.title);
        else toast.success("Session faite ✓");
      }
      if (status === "missed") toast("Pas grave, son temps a été replacé dans ton planning.");
    });

  const [tasks, setTaskStatus] = useOptimistic(props.urgentTasks, (state, change: { id: string; done: boolean }) =>
    state.map((t) => (t.id === change.id ? { ...t, status: change.done ? ("done" as const) : ("todo" as const) } : t)),
  );
  const toggleTask = (t: TaskView, done: boolean) =>
    startTransition(async () => {
      setTaskStatus({ id: t.id, done });
      const r = await setTaskDone(t.id, done);
      if (!r.ok) toast.error(r.error);
      else if (done) toast.success("Tâche terminée");
    });

  const planned = today_.reduce((sum, s) => sum + s.endMinute - s.startMinute, 0);
  const done = today_.filter((s) => s.status === "done").reduce((sum, s) => sum + s.endMinute - s.startMinute, 0);
  const remaining = today_.filter((s) => s.status === "planned" && s.endMinute > nowMinute);
  const greeting = nowMinute < 18 * 60 ? "Bonjour" : "Bonsoir";

  return (
    <>
      <PageHeader
        title={props.name ? `${greeting}, ${props.name}` : greeting}
        subtitle={<span className="first-letter:uppercase">{formatDateLong(today)}</span>}
        actions={
          <Button variant="primary" onClick={() => setCreatingTask(true)}>
            <Plus className="size-4" /> Tâche
          </Button>
        }
      />

      {!props.school ? (
        <Card className="mb-6 flex flex-col items-start gap-4 p-5 sm:flex-row sm:items-center">
          <div className="grid size-11 shrink-0 place-items-center rounded-2xl bg-[color-mix(in_oklab,#0ea5e9_14%,var(--surface))] text-[#0284c7]">
            <GraduationCap className="size-5" />
          </div>
          <div className="flex-1">
            <p className="font-semibold">Connecte ton compte École Directe</p>
            <p className="text-sm text-muted">
              Ton emploi du temps, tes devoirs et tes contrôles arrivent tout seuls, et ton planning se met à jour à chaque nouveau devoir.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {!props.hasEvents ? (
              <Link href="/emploi-du-temps">
                <Button variant="ghost">Saisir à la main</Button>
              </Link>
            ) : null}
            <Button variant="primary" onClick={() => setSchoolDialog(true)}>
              Connecter <ArrowRight className="size-4" />
            </Button>
          </div>
        </Card>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="flex flex-col gap-6">
          {/* Journée */}
          <Card>
            <div className="flex items-center gap-4 px-5 pt-5 pb-4">
              <ProgressRing value={planned ? done / planned : 0} size={60} stroke={5}>
                <span className="text-[13px] font-semibold tabular-nums">{planned ? Math.round((done / planned) * 100) : 0}%</span>
              </ProgressRing>
              <div className="min-w-0">
                <p className="text-[15px] font-semibold tracking-tight">
                  {planned === 0
                    ? "Pas de travail prévu aujourd’hui"
                    : done >= planned
                      ? "Journée bouclée, bravo !"
                      : `${formatDuration(planned - done)} de travail restant`}
                </p>
                <p className="text-sm text-muted">
                  {planned === 0
                    ? "Profite, ou avance une tâche si tu en as envie."
                    : `${formatDuration(done)} faites sur ${formatDuration(planned)} · ${remaining.length} session${remaining.length > 1 ? "s" : ""} à venir`}
                </p>
              </div>
            </div>
            <Timeline
              occurrences={props.todayOccurrences}
              sessions={today_}
              nowMinute={nowMinute}
              onOpen={setOpenSession}
              onToggle={(s, d) => updateStatus(s, d ? "done" : "planned")}
            />
          </Card>

          {/* À confirmer */}
          {toConfirm.length > 0 ? (
            <Card>
              <CardHeader title="As-tu fait ces sessions ?" subtitle="Ce qui n’a pas été fait est replanifié automatiquement." icon={<Flame className="size-4" />} />
              <div className="divide-y divide-border pb-1">
                {toConfirm.map((s) => (
                  <div key={s.id} className="flex items-center gap-3 px-5 py-3">
                    <span className="h-8 w-1 shrink-0 rounded-full" style={{ background: s.color }} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{s.title}</p>
                      <p className="text-xs text-muted first-letter:uppercase">
                        {relativeDay(s.date, today)} · {formatMinute(s.startMinute)} – {formatMinute(s.endMinute)}
                      </p>
                    </div>
                    <Button size="sm" variant="subtle" onClick={() => updateStatus(s, "missed")} aria-label="Pas faite">
                      <X className="size-3.5" /> <span className="hidden sm:inline">Pas faite</span>
                    </Button>
                    <Button size="sm" variant="primary" onClick={() => updateStatus(s, "done")} aria-label="Faite">
                      <Check className="size-3.5" /> <span className="hidden sm:inline">Faite</span>
                    </Button>
                  </div>
                ))}
              </div>
            </Card>
          ) : null}
        </div>

        <div className="flex flex-col gap-6">
          {props.unplaced.length > 0 ? (
            <Link href="/planning" className="block">
              <Card className="border-[color-mix(in_oklab,var(--warning)_40%,var(--border))] p-4 transition-shadow hover:shadow-md">
                <div className="flex gap-3">
                  <AlertTriangle className="mt-0.5 size-5 shrink-0 text-warning" />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold">
                      {props.unplaced.length === 1 ? "Une tâche n’a pas pu être planifiée" : `${props.unplaced.length} tâches n’ont pas pu être planifiées`}
                    </p>
                    <p className="mt-0.5 truncate text-[13px] text-muted">{props.unplaced.map((u) => u.title).join(", ")}</p>
                    <p className="mt-2 flex items-center gap-1 text-[13px] font-medium text-accent">
                      Voir les solutions <ArrowRight className="size-3.5" />
                    </p>
                  </div>
                </div>
              </Card>
            </Link>
          ) : null}

          <Card className="overflow-hidden">
            <CardHeader
              title="Urgent"
              icon={<Flame className="size-4" />}
              action={
                <Link href="/taches" className="text-[13px] font-medium text-muted hover:text-text">
                  {props.openTaskCount} à faire
                </Link>
              }
            />
            {tasks.length === 0 ? (
              <p className="px-5 pt-1 pb-5 text-sm text-muted">Rien d’urgent. Tout est sous contrôle 👌</p>
            ) : (
              <div className="divide-y divide-border">
                {tasks.map((t) => (
                  <TaskRow key={t.id} task={t} today={today} compact onToggle={(d) => toggleTask(t, d)} onOpen={() => setEditingTask(t)} />
                ))}
              </div>
            )}
          </Card>

          <NextClasses today={props.todayOccurrences} tomorrow={props.tomorrowOccurrences} nowMinute={nowMinute} />
        </div>
      </div>

      <SessionDialog session={openSession} onClose={() => setOpenSession(null)} today={today} nowMinute={nowMinute} />
      <EcoleDirecteDialog
        open={schoolDialog}
        onClose={() => {
          setSchoolDialog(false);
          if (props.openSchoolDialog) router.replace("/");
        }}
        hasManualClasses={props.manualClasses}
      />
      <TaskDialog
        open={creatingTask || editingTask !== null}
        onClose={() => {
          setCreatingTask(false);
          setEditingTask(null);
        }}
        task={editingTask}
        subjects={subjects}
        today={today}
      />
    </>
  );
}

function Timeline({
  occurrences,
  sessions,
  nowMinute,
  onOpen,
  onToggle,
}: {
  occurrences: OccurrenceView[];
  sessions: SessionView[];
  nowMinute: number;
  onOpen: (s: SessionView) => void;
  onToggle: (s: SessionView, done: boolean) => void;
}) {
  const items = [
    ...occurrences.map((o) => ({ type: "occ" as const, start: o.startMinute, end: o.endMinute, o })),
    ...sessions.map((s) => ({ type: "ses" as const, start: s.startMinute, end: s.endMinute, s })),
  ].sort((a, b) => a.start - b.start || a.end - b.end);

  if (items.length === 0) {
    return <EmptyState icon={<Sparkles className="size-5" />} title="Journée libre" description="Aucun cours ni session prévus aujourd’hui." className="pt-2" />;
  }

  const nextIndex = items.findIndex((i) => i.end > nowMinute);

  return (
    <ol className="relative px-5 pb-4">
      {items.map((item, idx) => {
        const current = item.start <= nowMinute && item.end > nowMinute;
        const isNext = !current && idx === nextIndex;
        const past = item.end <= nowMinute;
        return (
          <li key={item.type === "occ" ? `o${item.o.eventId}` : `s${item.s.id}`} className="relative flex gap-3">
            <div className="w-11 shrink-0 pt-2.5 text-right text-xs text-subtle tabular-nums">{formatMinute(item.start)}</div>
            <div className="relative flex flex-col items-center">
              <span
                className={cn(
                  "mt-3.5 size-2 rounded-full ring-4 ring-surface",
                  current ? "bg-danger" : past ? "bg-surface-3" : "bg-border-strong",
                )}
              />
              {idx < items.length - 1 ? <span className="w-px flex-1 bg-border" /> : null}
            </div>
            {item.type === "occ" ? (
              <div className={cn("min-w-0 flex-1 py-2", past && "opacity-50")}>
                <p className="flex items-center gap-1.5 text-sm text-muted">
                  {item.o.kind === "activity" ? <Dumbbell className="size-3.5" /> : <BookOpen className="size-3.5" />}
                  <span className="truncate font-medium text-text">{item.o.title}</span>
                  {current ? <Badge tone="danger">En cours</Badge> : null}
                </p>
                <p className="text-xs text-subtle">
                  jusqu’à {formatMinute(item.o.endMinute)}
                  {item.o.location ? ` · ${item.o.location}` : ""}
                </p>
              </div>
            ) : (
              <div
                role="button"
                tabIndex={0}
                onClick={() => onOpen(item.s)}
                onKeyDown={(e) => e.key === "Enter" && onOpen(item.s)}
                style={{ "--c": item.s.color } as React.CSSProperties}
                className={cn(
                  "my-1 flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-xl border px-3 py-2.5 transition-all hover:shadow-sm",
                  item.s.status === "done" ? "tint border-transparent" : "border-border bg-surface",
                  (current || isNext) && item.s.status !== "done" && "border-c shadow-sm",
                )}
              >
                <RoundCheck checked={item.s.status === "done"} onChange={(d) => onToggle(item.s, d)} color={item.s.color} label="Session faite" />
                <div className="min-w-0 flex-1">
                  <p className={cn("truncate text-sm font-semibold", item.s.status === "done" && "text-muted line-through decoration-subtle/50")}>{item.s.title}</p>
                  <p className="truncate text-xs text-muted">
                    {formatMinute(item.s.startMinute)} – {formatMinute(item.s.endMinute)}
                    {item.s.subjectName ? ` · ${item.s.subjectName}` : ""}
                    {item.s.label ? ` · ${item.s.label}` : ""}
                  </p>
                </div>
                {current && item.s.status !== "done" ? <Badge tone="danger">Maintenant</Badge> : isNext && item.s.status !== "done" ? <Badge tone="accent">À suivre</Badge> : null}
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}

function NextClasses({ today, tomorrow, nowMinute }: { today: OccurrenceView[]; tomorrow: OccurrenceView[]; nowMinute: number }) {
  const upcomingToday = today.filter((o) => o.kind === "class" && o.endMinute > nowMinute);
  const list = upcomingToday.length ? upcomingToday : tomorrow.filter((o) => o.kind === "class");
  const label = upcomingToday.length ? "Prochains cours" : "Cours de demain";
  return (
    <Card className="overflow-hidden">
      <CardHeader title={label} icon={<BookOpen className="size-4" />} />
      {list.length === 0 ? (
        <p className="px-5 pt-1 pb-5 text-sm text-muted">Pas de cours prévu.</p>
      ) : (
        <ul className="px-5 pb-4">
          {list.slice(0, 5).map((o) => (
            <li key={`${o.eventId}${o.date}`} className="flex items-center gap-3 py-1.5">
              <span className="w-11 shrink-0 text-xs text-subtle tabular-nums">{formatMinute(o.startMinute)}</span>
              <span className="size-2 shrink-0 rounded-full" style={{ background: o.color }} />
              <span className="min-w-0 flex-1 truncate text-sm">{o.title}</span>
              {o.location ? <span className="shrink-0 text-xs text-subtle">{o.location}</span> : null}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
