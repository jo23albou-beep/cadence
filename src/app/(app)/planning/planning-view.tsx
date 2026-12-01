"use client";

import { AlertTriangle, Check, ChevronDown, Lock, Plus, Sparkles, Wand2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { NewSessionDialog } from "@/components/sessions/new-session-dialog";
import { SessionDialog } from "@/components/sessions/session-dialog";
import { PageHeader } from "@/components/shell/page-header";
import { TaskDialog } from "@/components/tasks/task-dialog";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardHeader } from "@/components/ui/card";
import { Switch } from "@/components/ui/checkbox";
import { cn } from "@/components/ui/cn";
import { useAction } from "@/hooks/use-action";
import {
  addDays,
  type DateStr,
  datesBetween,
  formatDateShort,
  formatDuration,
  formatMinute,
  relativeDay,
  weekdayOf,
} from "@/lib/time";
import { regeneratePlan } from "@/server/actions/sessions";
import { updatePreferences } from "@/server/actions/settings";
import type { Subject } from "@/server/db/schema";
import type { getPlanningData, SessionView, TaskView } from "@/server/queries";
import { LoadChart } from "./load-chart";

type Data = Awaited<ReturnType<typeof getPlanningData>>;

interface Props extends Data {
  runAt: string | null;
  subjects: Subject[];
  today: DateStr;
  nowMinute: number;
  prefs: {
    autoReplan: boolean;
    horizonDays: number;
    dailyTargetWeekday: number;
    dailyTargetWeekend: number;
    dailyMaxMinutes: number;
    restDays: number[];
  };
}

function since(iso: string) {
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (minutes < 1) return "à l’instant";
  if (minutes < 60) return `il y a ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `il y a ${hours} h`;
  return `il y a ${Math.round(hours / 24)} j`;
}

export function PlanningView(props: Props) {
  const { today, nowMinute, sessions, prefs } = props;
  const { pending, execute } = useAction();
  const [openSession, setOpenSession] = useState<SessionView | null>(null);
  const [editingTask, setEditingTask] = useState<TaskView | null>(null);
  const [newSession, setNewSession] = useState(false);
  const [showHow, setShowHow] = useState(false);

  const days = datesBetween(today, prefs.horizonDays);
  const targetOf = (d: DateStr) =>
    prefs.restDays.includes(weekdayOf(d)) ? 0 : weekdayOf(d) >= 5 ? prefs.dailyTargetWeekend : prefs.dailyTargetWeekday;
  const minutesOn = (d: DateStr) => sessions.filter((s) => s.date === d).reduce((sum, s) => sum + s.endMinute - s.startMinute, 0);

  const week = days.slice(0, 7);
  const weekMinutes = week.reduce((sum, d) => sum + minutesOn(d), 0);
  const coveredTasks = new Set(sessions.filter((s) => s.taskId && s.status === "planned").map((s) => s.taskId));
  const openWithWork = props.openTasks.filter((t) => t.estimatedMinutes > t.doneMinutes);

  const regenerate = () =>
    execute(() => regeneratePlan(), {
      success: (r) =>
        r.unplacedCount
          ? `Planning régénéré · ${r.unplacedCount} tâche${r.unplacedCount > 1 ? "s" : ""} à arbitrer`
          : `Planning régénéré · ${r.sessionCount} sessions`,
    });

  return (
    <>
      <PageHeader
        title="Planning intelligent"
        subtitle={
          props.runAt
            ? `Mis à jour ${since(props.runAt)} · ${prefs.horizonDays} prochains jours`
            : "Pas encore généré"
        }
        actions={
          <>
            <Button variant="secondary" onClick={() => setNewSession(true)} className="hidden sm:inline-flex">
              <Plus className="size-4" /> Session
            </Button>
            <Button variant="primary" onClick={regenerate} loading={pending}>
              {pending ? null : <Wand2 className="size-4" />} Régénérer
            </Button>
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="flex min-w-0 flex-col gap-6">
          {/* Synthèse */}
          <Card className="p-5">
            <div className="mb-5 grid grid-cols-3 gap-4">
              <Stat label="7 prochains jours" value={formatDuration(weekMinutes)} />
              <Stat label="Sessions prévues" value={String(sessions.filter((s) => s.status === "planned").length)} />
              <Stat label="Tâches couvertes" value={`${[...coveredTasks].length}/${openWithWork.length}`} />
            </div>
            <LoadChart
              days={days.map((d) => ({ date: d, minutes: minutesOn(d), target: targetOf(d) }))}
              today={today}
              max={Math.max(prefs.dailyTargetWeekday, prefs.dailyTargetWeekend)}
            />
            <p className="mt-3 text-xs text-subtle">Barres : travail planifié · trait : ta durée cible du jour.</p>
          </Card>

          {/* Jour par jour */}
          <div className="flex flex-col gap-5">
            {days.map((d) => {
              const list = sessions.filter((s) => s.date === d);
              const minutes = minutesOn(d);
              const target = targetOf(d);
              if (list.length === 0 && d !== today) {
                return (
                  <div key={d} className="flex items-center justify-between px-1 text-[13px] text-subtle">
                    <span className="first-letter:uppercase">
                      {relativeDay(d, today) === formatDateShort(d) ? formatDateShort(d) : `${relativeDay(d, today)} · ${formatDateShort(d)}`}
                    </span>
                    <span>{target === 0 ? "Repos" : "Rien de prévu"}</span>
                  </div>
                );
              }
              return (
                <section key={d}>
                  <div className="mb-2 flex items-baseline justify-between px-1">
                    <h2 className="text-[14px] font-semibold first-letter:uppercase">
                      {relativeDay(d, today)}
                      {relativeDay(d, today) !== formatDateShort(d) ? (
                        <span className="ml-2 font-normal text-subtle">{formatDateShort(d)}</span>
                      ) : null}
                    </h2>
                    <span className={cn("text-xs tabular-nums", minutes > target && target > 0 ? "font-medium text-warning" : "text-subtle")}>
                      {formatDuration(minutes)} / {formatDuration(target)}
                    </span>
                  </div>
                  <Card className="divide-y divide-border overflow-hidden">
                    {list.length === 0 ? (
                      <p className="px-5 py-4 text-sm text-muted">Plus rien de prévu aujourd’hui.</p>
                    ) : (
                      list.map((s) => <SessionRow key={s.id} s={s} today={today} nowMinute={nowMinute} onOpen={() => setOpenSession(s)} />)
                    )}
                  </Card>
                </section>
              );
            })}
          </div>
        </div>

        <aside className="flex flex-col gap-6">
          {props.unplaced.length > 0 ? (
            <Card className="overflow-hidden border-[color-mix(in_oklab,var(--warning)_40%,var(--border))]">
              <CardHeader title="À arbitrer" icon={<AlertTriangle className="size-4 text-warning" />} subtitle="Ce travail ne rentre pas dans ton planning actuel." />
              <ul className="divide-y divide-border">
                {props.unplaced.map((u) => (
                  <li key={u.taskId} className="px-5 py-3">
                    <button type="button" onClick={() => setEditingTask(u.task)} className="text-left">
                      <p className="text-sm font-medium hover:underline">{u.task.title}</p>
                    </button>
                    <p className="mt-0.5 text-[13px] text-muted">
                      <span className="font-medium text-danger">{formatDuration(u.minutes)} manquantes.</span> {u.reason}
                    </p>
                  </li>
                ))}
              </ul>
              <div className="border-t border-border bg-surface-2/50 px-5 py-3 text-[13px] text-muted">
                <p className="mb-1.5 font-medium text-text">Pistes</p>
                <ul className="list-disc space-y-1 pl-4">
                  <li>Réduire l’estimation d’une tâche ou baisser sa priorité</li>
                  <li>
                    <Link href="/parametres#rythme" className="text-accent hover:underline">
                      Augmenter ta durée maximale par jour
                    </Link>
                  </li>
                  <li>
                    <Link href="/parametres#disponibilites" className="text-accent hover:underline">
                      Ajouter des plages de disponibilité
                    </Link>
                  </li>
                  <li>Annuler un créneau ponctuel dans l’emploi du temps</li>
                </ul>
              </div>
            </Card>
          ) : (
            <Card className="flex items-start gap-3 p-4">
              <div className="grid size-8 shrink-0 place-items-center rounded-full bg-[color-mix(in_oklab,var(--success)_14%,var(--surface))] text-success">
                <Check className="size-4" strokeWidth={2.5} />
              </div>
              <div>
                <p className="text-sm font-semibold">Tout ton travail est planifié</p>
                <p className="text-[13px] text-muted">Chaque tâche a ses sessions avant son échéance.</p>
              </div>
            </Card>
          )}

          <Card className="p-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-semibold">Replanification automatique</p>
                <p className="text-[13px] text-muted">Le planning s’adapte dès que tu ajoutes une tâche ou modifies ton emploi du temps.</p>
              </div>
              <Switch
                checked={prefs.autoReplan}
                label="Replanification automatique"
                onChange={(v) => execute(() => updatePreferences({ autoReplan: v }), { success: v ? "Replanification automatique activée" : "Replanification automatique désactivée" })}
              />
            </div>
          </Card>

          <Card className="overflow-hidden">
            <button type="button" onClick={() => setShowHow((v) => !v)} className="flex w-full items-center justify-between px-4 py-3.5 text-left">
              <span className="flex items-center gap-2 text-sm font-semibold">
                <Sparkles className="size-4 text-accent" /> Comment c’est calculé ?
              </span>
              <ChevronDown className={cn("size-4 text-subtle transition-transform", showHow && "rotate-180")} />
            </button>
            {showHow ? (
              <ul className="space-y-2.5 border-t border-border px-4 py-4 text-[13px] leading-relaxed text-muted">
                <li><b className="text-text">Échéances d’abord.</b> Les tâches les plus proches sont placées en premier, et un devoir « pour jeudi » est fini mercredi.</li>
                <li><b className="text-text">Révisions espacées.</b> Un contrôle est préparé sur plusieurs jours, la dernière révision la veille.</li>
                <li><b className="text-text">Journées équilibrées.</b> Cadence vise ta durée cible et ne dépasse jamais ton maximum, avec des pauses entre les sessions.</li>
                <li><b className="text-text">Tes priorités.</b> Les matières prioritaires passent avant ; le temps libre restant sert tes objectifs par matière.</li>
                <li><b className="text-text">Toi d’abord.</b> Une session que tu déplaces est verrouillée : la régénération n’y touche plus.</li>
              </ul>
            ) : null}
          </Card>
        </aside>
      </div>

      <SessionDialog session={openSession} onClose={() => setOpenSession(null)} today={today} nowMinute={nowMinute} />
      <TaskDialog open={editingTask !== null} onClose={() => setEditingTask(null)} task={editingTask} subjects={props.subjects} today={today} />
      <NewSessionDialog
        open={newSession}
        onClose={() => setNewSession(false)}
        tasks={props.openTasks.map((t) => ({ id: t.id, title: t.title, subjectId: t.subjectId }))}
        subjects={props.subjects}
        defaults={{ date: nowMinute > 20 * 60 ? addDays(today, 1) : today, startMinute: 17 * 60 }}
      />
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-0.5 text-[22px] font-semibold tracking-tight tabular-nums">{value}</p>
    </div>
  );
}

function SessionRow({ s, today, nowMinute, onOpen }: { s: SessionView; today: DateStr; nowMinute: number; onOpen: () => void }) {
  const done = s.status === "done";
  const past = s.date === today && s.endMinute <= nowMinute;
  return (
    <button type="button" onClick={onOpen} className={cn("flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-2/60 sm:px-5", past && !done && "opacity-60")}>
      <div className="w-[104px] shrink-0 text-[13px] whitespace-nowrap text-muted tabular-nums">
        {formatMinute(s.startMinute)} – {formatMinute(s.endMinute)}
      </div>
      <span className="h-8 w-1 shrink-0 rounded-full" style={{ background: s.color }} />
      <div className="min-w-0 flex-1">
        <p className={cn("truncate text-sm font-medium", done && "text-muted line-through")}>{s.title}</p>
        <p className="truncate text-xs text-muted">
          {[s.subjectName, s.label, s.kind === "focus" ? "objectif de la semaine" : null].filter(Boolean).join(" · ")}
        </p>
      </div>
      {done ? <Badge tone="success">Faite</Badge> : null}
      {s.locked ? <Lock className="size-3.5 shrink-0 text-subtle" aria-label="Verrouillée" /> : null}
    </button>
  );
}
