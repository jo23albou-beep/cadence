"use client";

import { Check, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/checkbox";
import { cn } from "@/components/ui/cn";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/field";
import { Chips } from "@/components/ui/segmented";
import { useAction } from "@/hooks/use-action";
import { SUBJECT_COLORS } from "@/lib/constants";
import { formatDuration } from "@/lib/time";
import { createSubject, deleteSubject, updateSubject } from "@/server/actions/settings";
import type { Subject } from "@/server/db/schema";

export const GOAL_OPTIONS = [0, 60, 120, 180, 240, 300, 360].map((m) => ({ value: m, label: m === 0 ? "Aucun" : formatDuration(m) }));

export function SubjectDialog({ open, onClose, subject, usedColors }: { open: boolean; onClose: () => void; subject: Subject | null; usedColors: string[] }) {
  const { pending, execute } = useAction();
  const [name, setName] = useState("");
  const [color, setColor] = useState<string>(SUBJECT_COLORS[0]);
  const [weight, setWeight] = useState(1);
  const [goal, setGoal] = useState(0);

  useEffect(() => {
    if (!open) return;
    setName(subject?.name ?? "");
    setColor(subject?.color ?? SUBJECT_COLORS.find((c) => !usedColors.includes(c)) ?? SUBJECT_COLORS[0]);
    setWeight(subject?.weight ?? 1);
    setGoal(subject?.weeklyGoalMinutes ?? 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, subject?.id]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const input = { name, color, weight, weeklyGoalMinutes: goal };
    const ok = await execute(() => (subject ? updateSubject(subject.id, input) : createSubject(input)), {
      success: subject ? "Matière mise à jour" : "Matière ajoutée",
    });
    if (ok) onClose();
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="sm"
      title={subject ? subject.name : "Nouvelle matière"}
      footer={
        <>
          {subject ? (
            <Button
              variant="ghost"
              className="mr-auto text-danger hover:text-danger"
              onClick={async () => {
                if (!confirm(`Supprimer ${subject.name} ? Les tâches et cours associés resteront, sans matière.`)) return;
                if (await execute(() => deleteSubject(subject.id), { success: "Matière supprimée" })) onClose();
              }}
            >
              <Trash2 className="size-4" />
            </Button>
          ) : null}
          <Button variant="ghost" onClick={onClose}>
            Annuler
          </Button>
          <Button variant="primary" type="submit" form="subject-form" loading={pending}>
            Enregistrer
          </Button>
        </>
      }
    >
      <form id="subject-form" onSubmit={submit} className="flex flex-col gap-5">
        <Field label="Nom">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex. Mathématiques" autoFocus={!subject} maxLength={60} />
        </Field>
        <Field label="Couleur" group>
          <div className="flex flex-wrap gap-2">
            {SUBJECT_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={c}
                onClick={() => setColor(c)}
                className={cn("grid size-8 place-items-center rounded-full transition-transform hover:scale-110", color === c && "ring-2 ring-text ring-offset-2 ring-offset-surface")}
                style={{ background: c }}
              >
                {color === c ? <Check className="size-4 text-white" strokeWidth={3} /> : null}
              </button>
            ))}
          </div>
        </Field>
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-sm font-medium">Matière prioritaire</p>
            <p className="text-xs text-muted">Ses tâches passent en premier et sont faites plus tôt.</p>
          </div>
          <Switch checked={weight === 2} onChange={(v) => setWeight(v ? 2 : 1)} label="Matière prioritaire" />
        </div>
        <Field label="Temps à y consacrer par semaine" hint="Devoirs compris. S’il reste du temps libre, Cadence ajoute des sessions d’approfondissement pour l’atteindre." group>
          <Chips value={goal} onChange={setGoal} options={GOAL_OPTIONS} />
        </Field>
      </form>
    </Dialog>
  );
}
