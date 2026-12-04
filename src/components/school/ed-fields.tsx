"use client";

import { Eye, EyeOff } from "lucide-react";
import { useState } from "react";
import { cn } from "../ui/cn";
import { Field, Input } from "../ui/field";

/** Identifiant + mot de passe École Directe (page de connexion et réglages). */
export function EdCredentialsFields({
  identifiant,
  motdepasse,
  onIdentifiant,
  onMotdepasse,
}: {
  identifiant: string;
  motdepasse: string;
  onIdentifiant: (v: string) => void;
  onMotdepasse: (v: string) => void;
}) {
  const [showPassword, setShowPassword] = useState(false);
  return (
    <>
      <Field label="Identifiant École Directe" hint="Ton nom d’utilisateur École Directe, pas ton adresse e-mail.">
        {/* Pas d'autocomplétion : sur *.github.dev, Chrome proposerait les identifiants GitHub. */}
        <Input
          value={identifiant}
          onChange={(e) => onIdentifiant(e.target.value)}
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
            onChange={(e) => onMotdepasse(e.target.value)}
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
    </>
  );
}

/** Choix unique : réponse à la question de sécurité ou élève d'un compte parent. */
export function EdChoiceList({
  options,
  value,
  onChange,
}: {
  options: { value: number; label: string }[];
  value: number | null;
  onChange: (v: number) => void;
}) {
  return (
    <div role="radiogroup" className="flex max-h-80 flex-col gap-1.5 overflow-y-auto">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "flex items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left text-sm transition-colors",
            value === o.value
              ? "border-accent bg-[color-mix(in_oklab,var(--accent)_8%,var(--surface))] font-medium"
              : "border-border hover:bg-surface-2",
          )}
        >
          <span
            className={cn(
              "grid size-4 shrink-0 place-items-center rounded-full border-[1.5px]",
              value === o.value ? "border-accent" : "border-border-strong",
            )}
          >
            {value === o.value ? <span className="size-2 rounded-full bg-accent" /> : null}
          </span>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function choiceOptions(
  step: { step: "question"; options: string[] } | { step: "student"; students: { id: number; label: string }[] },
) {
  return step.step === "question" ? step.options.map((label, i) => ({ value: i, label })) : step.students.map((s) => ({ value: s.id, label: s.label }));
}
