"use client";

import { CheckCircle2, Eye, EyeOff, ShieldCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAction } from "@/hooks/use-action";
import {
  answerEcoleDirecteQuestion,
  chooseEcoleDirecteStudent,
  connectEcoleDirecte,
} from "@/server/actions/ecoledirecte";
import type { ConnectStep } from "@/server/integrations/ecoledirecte/service";
import { Button } from "../ui/button";
import { Switch } from "../ui/checkbox";
import { cn } from "../ui/cn";
import { Dialog } from "../ui/dialog";
import { Field, Input } from "../ui/field";

export function EcoleDirecteDialog({
  open,
  onClose,
  hasManualClasses,
}: {
  open: boolean;
  onClose: () => void;
  hasManualClasses: boolean;
}) {
  const router = useRouter();
  const { pending, execute } = useAction();
  const [identifiant, setIdentifiant] = useState("");
  const [motdepasse, setMotdepasse] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [replaceManual, setReplaceManual] = useState(true);
  const [step, setStep] = useState<ConnectStep | null>(null);
  const [choice, setChoice] = useState<number | null>(null);

  useEffect(() => {
    if (!open) return;
    setStep(null);
    setChoice(null);
    setMotdepasse("");
  }, [open]);

  const next = (s: ConnectStep) => {
    setChoice(null);
    setStep(s);
    if (s.step === "done") router.refresh();
  };

  const submitCredentials = (e: React.FormEvent) => {
    e.preventDefault();
    execute(() => connectEcoleDirecte({ identifiant, motdepasse, replaceManual }), { onSuccess: next });
  };

  const submitChoice = (e: React.FormEvent) => {
    e.preventDefault();
    if (choice === null || !step) return;
    if (step.step === "question") execute(() => answerEcoleDirecteQuestion(step.pendingId, choice), { onSuccess: next });
    if (step.step === "student") execute(() => chooseEcoleDirecteStudent(step.pendingId, choice), { onSuccess: next });
  };

  const title =
    step?.step === "question"
      ? "Question de sécurité"
      : step?.step === "student"
        ? "Quel élève ?"
        : step?.step === "done"
          ? "C’est connecté !"
          : "Connecter École Directe";

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="sm"
      title={title}
      description={
        step === null
          ? "Ton emploi du temps et tes devoirs arriveront automatiquement dans Cadence."
          : step.step === "question"
            ? "École Directe vérifie que c’est bien toi. Réponds comme sur le site."
            : undefined
      }
      footer={
        step?.step === "done" ? (
          <Button
            variant="primary"
            onClick={() => {
              onClose();
              router.push("/planning");
            }}
          >
            Voir mon planning
          </Button>
        ) : (
          <>
            <Button variant="ghost" onClick={onClose}>
              Annuler
            </Button>
            <Button
              variant="primary"
              type="submit"
              form="ed-form"
              loading={pending}
              disabled={step === null ? !identifiant || !motdepasse : choice === null}
            >
              {step === null ? "Se connecter" : "Valider"}
            </Button>
          </>
        )
      }
    >
      {step === null ? (
        <form id="ed-form" onSubmit={submitCredentials} className="flex flex-col gap-4">
          <Field label="Identifiant École Directe" hint="Ton nom d’utilisateur École Directe, pas ton adresse e-mail.">
            {/* Pas d'autocomplétion : sur *.github.dev, Chrome proposerait les identifiants GitHub. */}
            <Input
              value={identifiant}
              onChange={(e) => setIdentifiant(e.target.value)}
              name="cadence-ed-login"
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              data-1p-ignore
              data-lpignore="true"
              placeholder="Ex. jdupont"
              autoFocus
            />
          </Field>
          <Field label="Mot de passe École Directe">
            <div className="relative">
              <Input
                type={showPassword ? "text" : "password"}
                value={motdepasse}
                onChange={(e) => setMotdepasse(e.target.value)}
                name="cadence-ed-secret"
                autoComplete="new-password"
                data-1p-ignore
                data-lpignore="true"
                className="pr-10"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? "Masquer le mot de passe" : "Afficher le mot de passe"}
                className="absolute top-1/2 right-2 grid size-7 -translate-y-1/2 place-items-center rounded-md text-subtle hover:text-text"
              >
                {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </div>
          </Field>
          {hasManualClasses ? (
            <div className="flex items-center justify-between gap-4 rounded-xl bg-surface-2 px-3.5 py-3">
              <div>
                <p className="text-sm font-medium">Remplacer mes cours saisis à la main</p>
                <p className="text-xs text-muted">Évite les doublons avec l’emploi du temps d’École Directe.</p>
              </div>
              <Switch checked={replaceManual} onChange={setReplaceManual} label="Remplacer mes cours saisis à la main" />
            </div>
          ) : null}
          <p className="flex gap-2 text-xs leading-relaxed text-subtle">
            <ShieldCheck className="mt-0.5 size-4 shrink-0" />
            Tes identifiants restent dans ton espace Cadence, chiffrés, et servent uniquement à synchroniser avec École
            Directe. Tu peux te déconnecter à tout moment dans les paramètres.
          </p>
        </form>
      ) : step.step === "question" || step.step === "student" ? (
        <form id="ed-form" onSubmit={submitChoice} className="flex flex-col gap-4">
          {step.step === "question" ? <p className="text-[15px] font-medium">{step.question}</p> : null}
          <div role="radiogroup" className="flex max-h-80 flex-col gap-1.5 overflow-y-auto">
            {(step.step === "question"
              ? step.options.map((label, i) => ({ value: i, label }))
              : step.students.map((s) => ({ value: s.id, label: s.label }))
            ).map((o) => (
              <button
                key={o.value}
                type="button"
                role="radio"
                aria-checked={choice === o.value}
                onClick={() => setChoice(o.value)}
                className={cn(
                  "flex items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left text-sm transition-colors",
                  choice === o.value
                    ? "border-accent bg-[color-mix(in_oklab,var(--accent)_8%,var(--surface))] font-medium"
                    : "border-border hover:bg-surface-2",
                )}
              >
                <span
                  className={cn(
                    "grid size-4 shrink-0 place-items-center rounded-full border-[1.5px]",
                    choice === o.value ? "border-accent" : "border-border-strong",
                  )}
                >
                  {choice === o.value ? <span className="size-2 rounded-full bg-accent" /> : null}
                </span>
                {o.label}
              </button>
            ))}
          </div>
          {pending ? <p className="text-center text-xs text-muted">Import de ton emploi du temps et de tes devoirs…</p> : null}
        </form>
      ) : (
        <div className="flex flex-col items-center gap-3 py-4 text-center">
          <CheckCircle2 className="size-10 text-success" />
          <p className="font-semibold">{step.label}</p>
          <p className="text-sm text-muted">
            {step.summary.lessons} cours et {step.summary.homework} devoir{step.summary.homework > 1 ? "s" : ""} importés
            {step.summary.newSubjects ? `, ${step.summary.newSubjects} matière${step.summary.newSubjects > 1 ? "s" : ""} ajoutée${step.summary.newSubjects > 1 ? "s" : ""}` : ""}.
            <br />
            Ton planning a été recalculé. Cadence se resynchronise toute seule à chaque ouverture.
          </p>
        </div>
      )}
    </Dialog>
  );
}
