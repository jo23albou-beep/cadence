"use client";

import { Ban, Check, Lock, RotateCcw, Trash2, Unlock, X } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { TASK_KINDS } from "@/lib/constants";
import { type DateStr, formatDateLong, formatDateShort, formatDuration, formatMinute, inputToMinute, minuteToInput } from "@/lib/time";
import { useAction } from "@/hooks/use-action";
import {
  blockSessionSlot,
  deleteSession,
  moveSession,
  setSessionLocked,
  setSessionStatus,
} from "@/server/actions/sessions";
import { setTaskDone } from "@/server/actions/tasks";
import type { SessionView } from "@/server/queries";
import { Badge } from "../ui/card";
import { Button } from "../ui/button";
import { Switch } from "../ui/checkbox";
import { Dialog } from "../ui/dialog";
import { Input } from "../ui/field";

/** Propose de terminer la tâche quand sa dernière session est cochée. */
export function offerTaskCompletion(taskId: string, title: string) {
  toast(`Dernière session de « ${title} » faite !`, {
    description: "Marquer la tâche comme terminée ?",
    action: {
      label: "Terminer",
      onClick: async () => {
        const r = await setTaskDone(taskId, true);
        if (r.ok) toast.success("Tâche terminée 🎉");
      },
    },
    duration: 8000,
  });
}

export function SessionDialog({
  session,
  onClose,
  today,
  nowMinute,
}: {
  session: SessionView | null;
  onClose: () => void;
  today: DateStr;
  nowMinute: number;
}) {
  const { pending, execute } = useAction();
  const [date, setDate] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");

  useEffect(() => {
    if (!session) return;
    setDate(session.date);
    setStart(minuteToInput(session.startMinute));
    setEnd(minuteToInput(session.endMinute));
  }, [session?.id, session?.date, session?.startMinute, session?.endMinute]);

  if (!session) return <Dialog open={false} onClose={onClose} title="">{null}</Dialog>;

  const s = session;
  const started = s.date < today || (s.date === today && s.startMinute <= nowMinute);
  const changed = date !== s.date || inputToMinute(start) !== s.startMinute || inputToMinute(end) !== s.endMinute;

  const markDone = () =>
    execute(() => setSessionStatus(s.id, "done"), {
      success: "Bravo, session faite ✓",
      onSuccess: (r) => {
        if (r.lastOne && r.taskId) offerTaskCompletion(r.taskId, s.title);
        onClose();
      },
    });

  return (
    <Dialog
      open
      onClose={onClose}
      size="sm"
      title={
        <span className="flex items-center gap-2.5">
          <span className="h-5 w-1 shrink-0 rounded-full" style={{ background: s.color }} />
          <span className="truncate">{s.title}</span>
        </span>
      }
      description={
        <span className="flex flex-wrap items-center gap-1.5 pt-1">
          {s.subjectName ? <Badge color={s.color}>{s.subjectName}</Badge> : null}
          {s.label ? <Badge>{s.label}</Badge> : null}
          {s.taskKind === "controle" && s.taskDueDate ? (
            <Badge tone="warning">Contrôle le {formatDateShort(s.taskDueDate)}</Badge>
          ) : s.taskKind && s.taskDueDate ? (
            <Badge>
              {TASK_KINDS[s.taskKind].short} pour le {formatDateShort(s.taskDueDate)}
            </Badge>
          ) : null}
          {s.locked ? (
            <Badge tone="accent">
              <Lock className="size-3" /> Verrouillée
            </Badge>
          ) : null}
        </span>
      }
    >
      <div className="flex flex-col gap-5">
        <p className="text-sm text-muted first-letter:uppercase">
          {formatDateLong(s.date)} · {formatMinute(s.startMinute)} – {formatMinute(s.endMinute)} ·{" "}
          {formatDuration(s.endMinute - s.startMinute)}
        </p>

        {s.status === "planned" ? (
          <div className="grid grid-cols-2 gap-2">
            <Button variant="primary" size="lg" onClick={markDone} loading={pending}>
              <Check className="size-4" /> C’est fait
            </Button>
            <Button
              size="lg"
              disabled={!started}
              title={started ? undefined : "Disponible une fois la session commencée"}
              onClick={() =>
                execute(() => setSessionStatus(s.id, "missed"), {
                  success: "Pas grave : le temps a été replacé ailleurs",
                  onSuccess: onClose,
                })
              }
            >
              <X className="size-4" /> Pas faite
            </Button>
          </div>
        ) : (
          <div className="flex items-center justify-between rounded-xl bg-surface-2 px-3.5 py-3 text-sm">
            <span className={s.status === "done" ? "font-medium text-success" : "text-muted"}>
              {s.status === "done" ? "✓ Session faite" : "Session non faite — son temps a été replacé"}
            </span>
            <Button size="sm" variant="ghost" onClick={() => execute(() => setSessionStatus(s.id, "planned"))}>
              <RotateCcw className="size-3.5" /> Annuler
            </Button>
          </div>
        )}

        <div className="flex flex-col gap-3">
          <p className="text-[13px] font-medium text-muted">Déplacer</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-[1.4fr_1fr_1fr]">
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Date" className="col-span-2 sm:col-span-1" />
            <Input type="time" step={300} value={start} onChange={(e) => setStart(e.target.value)} aria-label="Début" />
            <Input type="time" step={300} value={end} onChange={(e) => setEnd(e.target.value)} aria-label="Fin" />
          </div>
          {changed ? (
            <Button
              variant="secondary"
              loading={pending}
              onClick={() =>
                execute(
                  () => moveSession(s.id, { date, startMinute: inputToMinute(start), endMinute: inputToMinute(end) }),
                  { success: "Session déplacée et verrouillée", onSuccess: onClose },
                )
              }
            >
              Enregistrer le nouvel horaire
            </Button>
          ) : null}
        </div>

        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-[13px] font-medium">Verrouiller</p>
            <p className="text-xs text-subtle">Une session verrouillée n’est jamais déplacée par la régénération.</p>
          </div>
          <Switch
            checked={s.locked}
            label="Verrouiller"
            onChange={(locked) =>
              execute(() => setSessionLocked(s.id, locked), {
                success: locked ? "Session verrouillée" : "Session déverrouillée",
                onSuccess: onClose,
              })
            }
          />
        </div>

        <div className="flex flex-col gap-1 border-t border-border pt-3">
          {s.status === "planned" ? (
            <button
              type="button"
              className="flex h-10 items-center gap-3 rounded-lg px-2 text-left text-sm text-muted transition-colors hover:bg-surface-2 hover:text-text"
              onClick={() =>
                execute(() => blockSessionSlot(s.id), {
                  success: "Créneau bloqué, session replacée",
                  onSuccess: onClose,
                })
              }
            >
              <Ban className="size-4" /> Je ne suis pas dispo à ce moment-là
            </button>
          ) : null}
          <button
            type="button"
            className="flex h-10 items-center gap-3 rounded-lg px-2 text-left text-sm text-danger transition-colors hover:bg-surface-2"
            onClick={() => execute(() => deleteSession(s.id), { success: "Session supprimée", onSuccess: onClose })}
          >
            <Trash2 className="size-4" /> Supprimer la session
          </button>
          {s.locked ? null : (
            <p className="px-2 pt-1 text-xs text-subtle">
              <Unlock className="mr-1 inline size-3" />
              Proposée automatiquement : elle peut changer si ton planning évolue.
            </p>
          )}
        </div>
      </div>
    </Dialog>
  );
}
