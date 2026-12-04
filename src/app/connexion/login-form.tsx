"use client";

import { GraduationCap, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { choiceOptions, EdChoiceList, EdCredentialsFields } from "@/components/school/ed-fields";
import { Logo } from "@/components/shell/nav";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useAction } from "@/hooks/use-action";
import { loginAnswer, loginChooseStudent, loginStart, type LoginStep } from "./actions";

export function LoginForm() {
  const { pending, execute } = useAction();
  const [identifiant, setIdentifiant] = useState("");
  const [motdepasse, setMotdepasse] = useState("");
  const [step, setStep] = useState<LoginStep | null>(null);
  const [choice, setChoice] = useState<number | null>(null);

  const next = (s: LoginStep) => {
    setChoice(null);
    // Navigation complète : les pages se rechargent avec le nouveau cookie de session.
    if (s.step === "done") window.location.assign(s.next);
    else setStep(s);
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (step === null) execute(() => loginStart({ identifiant, motdepasse }), { onSuccess: next });
    else if (choice !== null && step.step === "question") execute(() => loginAnswer(step.pendingId, choice), { onSuccess: next });
    else if (choice !== null && step.step === "student") execute(() => loginChooseStudent(step.pendingId, choice), { onSuccess: next });
  };

  const choosing = step !== null && step.step !== "done";

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center px-4 py-10">
      <Logo />
      <Card className="mt-8 w-full max-w-sm p-6">
        <div className="mb-1 flex items-center gap-2 text-[17px] font-semibold">
          <GraduationCap className="size-5 text-accent" />
          {choosing && step.step === "question" ? "Question de sécurité" : choosing ? "Quel élève ?" : "Connexion"}
        </div>
        <p className="mb-5 text-sm text-muted">
          {choosing && step.step === "question"
            ? "École Directe vérifie que c’est bien toi. Réponds comme sur le site."
            : choosing
              ? "Ce compte suit plusieurs élèves : chacun a son propre Cadence."
              : "Connecte-toi avec ton compte École Directe : ton emploi du temps et tes devoirs arrivent tout seuls."}
        </p>
        <form onSubmit={submit} className="flex flex-col gap-4">
          {choosing ? (
            <>
              {step.step === "question" ? <p className="text-[15px] font-medium">{step.question}</p> : null}
              <EdChoiceList options={choiceOptions(step)} value={choice} onChange={setChoice} />
            </>
          ) : (
            <EdCredentialsFields identifiant={identifiant} motdepasse={motdepasse} onIdentifiant={setIdentifiant} onMotdepasse={setMotdepasse} />
          )}
          <Button
            variant="primary"
            type="submit"
            loading={pending}
            disabled={choosing ? choice === null : !identifiant || !motdepasse}
          >
            {choosing ? "Valider" : "Se connecter"}
          </Button>
        </form>
      </Card>
      <p className="mt-4 flex max-w-sm gap-2 text-xs leading-relaxed text-subtle">
        <ShieldCheck className="mt-0.5 size-4 shrink-0" />
        Tes identifiants sont chiffrés et ne servent qu’à synchroniser avec École Directe. Chaque élève ne voit que ses
        propres données.
      </p>
    </div>
  );
}
