"use client";

import { useEffect, useState } from "react";
import { type DateStr, inputToMinute, minuteToInput } from "@/lib/time";
import { useAction } from "@/hooks/use-action";
import { createSession } from "@/server/actions/sessions";
import type { Subject } from "@/server/db/schema";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Field, Input, Select } from "../ui/field";

export interface OpenTask {
  id: string;
  title: string;
  subjectId: string | null;
}

/** Ajouter soi-même une session de travail (toujours verrouillée). */
export function NewSessionDialog({
  open,
  onClose,
  tasks,
  subjects,
  defaults,
}: {
  open: boolean;
  onClose: () => void;
  tasks: OpenTask[];
  subjects: Subject[];
  defaults: { date: DateStr; startMinute: number };
}) {
  const { pending, execute } = useAction();
  const [target, setTarget] = useState("");
  const [date, setDate] = useState(defaults.date);
  const [start, setStart] = useState("17:00");
  const [end, setEnd] = useState("17:45");

  useEffect(() => {
    if (!open) return;
    setTarget(tasks[0] ? `task:${tasks[0].id}` : subjects[0] ? `subject:${subjects[0].id}` : "");
    setDate(defaults.date);
    setStart(minuteToInput(defaults.startMinute));
    setEnd(minuteToInput(Math.min(defaults.startMinute + 45, 24 * 60 - 5)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const [kind, id] = target.split(":");
    const ok = await execute(
      () =>
        createSession({
          taskId: kind === "task" ? id : null,
          subjectId: kind === "subject" ? id : null,
          date,
          startMinute: inputToMinute(start),
          endMinute: inputToMinute(end),
        }),
      { success: "Session ajoutée" },
    );
    if (ok) onClose();
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="sm"
      title="Nouvelle session de travail"
      description="Tu choisis le créneau, Cadence organise le reste autour."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Annuler
          </Button>
          <Button variant="primary" type="submit" form="session-form" loading={pending} disabled={!target}>
            Ajouter
          </Button>
        </>
      }
    >
      <form id="session-form" onSubmit={submit} className="flex flex-col gap-4">
        <Field label="Pour">
          <Select value={target} onChange={(e) => setTarget(e.target.value)}>
            {tasks.length ? (
              <optgroup label="Une tâche">
                {tasks.map((t) => (
                  <option key={t.id} value={`task:${t.id}`}>
                    {t.title}
                  </option>
                ))}
              </optgroup>
            ) : null}
            {subjects.length ? (
              <optgroup label="Du travail personnel en…">
                {subjects.map((s) => (
                  <option key={s.id} value={`subject:${s.id}`}>
                    {s.name}
                  </option>
                ))}
              </optgroup>
            ) : null}
          </Select>
        </Field>
        <Field label="Date">
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Début">
            <Input type="time" step={300} value={start} onChange={(e) => setStart(e.target.value)} />
          </Field>
          <Field label="Fin">
            <Input type="time" step={300} value={end} onChange={(e) => setEnd(e.target.value)} />
          </Field>
        </div>
      </form>
    </Dialog>
  );
}
