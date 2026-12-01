"use client";

import { Clock, Plus, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { DURATION_PRESETS, TASK_KINDS, type TaskKindKey, WORK_TYPES, type WorkTypeKey } from "@/lib/constants";
import { addDays, type DateStr, formatDateShort, formatDuration, weekdayOf } from "@/lib/time";
import { useAction } from "@/hooks/use-action";
import { addTaskTime, createTask, deleteTask, updateTask } from "@/server/actions/tasks";
import type { Subject, Task } from "@/server/db/schema";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Field, Input, Select, Textarea } from "../ui/field";
import { Chips, Segmented } from "../ui/segmented";

export interface TaskDialogProps {
  open: boolean;
  onClose: () => void;
  subjects: Subject[];
  today: DateStr;
  task?: (Task & { doneMinutes?: number; plannedMinutes?: number }) | null;
  defaults?: Partial<Pick<Task, "subjectId" | "dueDate" | "kind">>;
}

/** Prochains jours de classe (lundi → vendredi) pour choisir l'échéance en un geste. */
function nextSchoolDays(today: DateStr, count: number) {
  const days: DateStr[] = [];
  for (let i = 1; days.length < count && i < 21; i++) {
    const d = addDays(today, i);
    if (weekdayOf(d) <= 4) days.push(d);
  }
  return days;
}

export function TaskDialog({ open, onClose, subjects, today, task, defaults }: TaskDialogProps) {
  const editing = Boolean(task);
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<TaskKindKey>("devoir");
  const [subjectId, setSubjectId] = useState<string>("");
  const [dueDate, setDueDate] = useState<string>("");
  const [estimated, setEstimated] = useState(30);
  const [priority, setPriority] = useState(2);
  const [workType, setWorkType] = useState<WorkTypeKey>("exercices");
  const [notes, setNotes] = useState("");
  const { pending, execute } = useAction();

  useEffect(() => {
    if (!open) return;
    setTitle(task?.title ?? "");
    setKind((task?.kind ?? defaults?.kind ?? "devoir") as TaskKindKey);
    setSubjectId(task?.subjectId ?? defaults?.subjectId ?? "");
    setDueDate(task?.dueDate ?? defaults?.dueDate ?? addDays(today, 1));
    setEstimated(task?.estimatedMinutes ?? 30);
    setPriority(task?.priority ?? 2);
    setWorkType((task?.workType ?? "exercices") as WorkTypeKey);
    setNotes(task?.notes ?? "");
    // Réinitialisé seulement à l'ouverture, pas à chaque rafraîchissement du parent.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, task?.id]);

  const changeKind = (k: TaskKindKey) => {
    setKind(k);
    if (k === "controle") {
      setWorkType("revision");
      if (estimated < 60) setEstimated(90);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const input = {
      title,
      kind,
      subjectId: subjectId || null,
      dueDate: dueDate || null,
      estimatedMinutes: estimated,
      priority,
      workType,
      notes,
    };
    const ok = await execute(() => (task ? updateTask(task.id, input) : createTask(input)), {
      success: task ? "Tâche mise à jour" : "Tâche ajoutée au planning",
    });
    if (ok) onClose();
  };

  const dueLabel = kind === "controle" ? "Date du contrôle" : kind === "perso" ? "Échéance (facultative)" : "À rendre pour le";
  const progress = task ? (task.doneMinutes ?? 0) : 0;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={editing ? "Modifier la tâche" : "Nouvelle tâche"}
      size="md"
      footer={
        <>
          {task ? (
            <Button
              variant="ghost"
              className="mr-auto text-danger hover:text-danger"
              onClick={async () => {
                if (!confirm("Supprimer cette tâche et ses sessions prévues ?")) return;
                if (await execute(() => deleteTask(task.id), { success: "Tâche supprimée" })) onClose();
              }}
            >
              <Trash2 className="size-4" /> Supprimer
            </Button>
          ) : null}
          <Button variant="ghost" onClick={onClose}>
            Annuler
          </Button>
          <Button variant="primary" type="submit" form="task-form" loading={pending}>
            {editing ? "Enregistrer" : "Ajouter"}
          </Button>
        </>
      }
    >
      <form id="task-form" onSubmit={submit} className="flex flex-col gap-5">
        <Segmented
          value={kind}
          onChange={changeKind}
          className="w-full"
          options={(Object.keys(TASK_KINDS) as TaskKindKey[]).map((k) => ({ value: k, label: TASK_KINDS[k].short }))}
        />

        <Input
          autoFocus={!editing}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={kind === "controle" ? "Ex. Contrôle sur les suites" : "Ex. Exercices 4 à 8 page 112"}
          className="h-11 text-[15px] font-medium"
          aria-label="Nom de la tâche"
          maxLength={200}
        />

        <div className="grid grid-cols-2 gap-3">
          <Field label="Matière">
            <Select value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
              <option value="">Aucune</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Type de travail">
            <Select value={workType} onChange={(e) => setWorkType(e.target.value as WorkTypeKey)}>
              {(Object.keys(WORK_TYPES) as WorkTypeKey[]).map((k) => (
                <option key={k} value={k}>
                  {WORK_TYPES[k]}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        <Field label={dueLabel} group>
          <div className="flex flex-col gap-2">
            <Chips
              value={dueDate}
              onChange={(v) => setDueDate(v)}
              options={[
                ...nextSchoolDays(today, 5).map((d) => ({ value: d, label: formatDateShort(d) })),
                ...(kind === "perso" ? [{ value: "", label: "Sans échéance" }] : []),
              ]}
            />
            <Input type="date" value={dueDate} min={editing ? undefined : today} onChange={(e) => setDueDate(e.target.value)} className="w-auto max-w-48" />
          </div>
        </Field>

        <Field
          group
          label={kind === "controle" ? "Temps de révision total" : "Temps estimé"}
          hint={
            kind === "controle"
              ? "Réparti en plusieurs révisions espacées, la dernière la veille."
              : "Les tâches longues sont découpées en plusieurs sessions."
          }
        >
          <div className="flex flex-wrap items-center gap-2">
            <Chips value={estimated} onChange={setEstimated} options={DURATION_PRESETS.map((m) => ({ value: m, label: formatDuration(m) }))} />
            <div className="flex items-center gap-1.5">
              <Input
                type="number"
                min={5}
                max={1200}
                step={5}
                value={estimated}
                onChange={(e) => setEstimated(Number(e.target.value))}
                className="h-8 w-20 text-center"
                aria-label="Durée en minutes"
              />
              <span className="text-xs text-subtle">min</span>
            </div>
          </div>
        </Field>

        {task ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-surface-2 px-3.5 py-2.5 text-[13px]">
            <span className="flex items-center gap-2 text-muted">
              <Clock className="size-4 text-subtle" />
              {formatDuration(progress)} faites · {formatDuration(task.plannedMinutes ?? 0)} prévues
            </span>
            <Button
              size="sm"
              variant="secondary"
              loading={pending}
              onClick={() =>
                execute(() => addTaskTime(task.id, 15), {
                  success: (m) => `Estimation portée à ${formatDuration(m)}`,
                  onSuccess: (m) => setEstimated(m),
                })
              }
            >
              <Plus className="size-3.5" /> Il me faut 15 min de plus
            </Button>
          </div>
        ) : null}

        <Field label="Priorité" group>
          <Segmented
            value={priority}
            onChange={setPriority}
            options={[
              { value: 1, label: "Basse" },
              { value: 2, label: "Normale" },
              { value: 3, label: "Haute" },
            ]}
          />
        </Field>

        <Field label="Détails">
          <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Consignes, pages, chapitres…" rows={3} />
        </Field>
      </form>
    </Dialog>
  );
}
