"use client";

import { Lock, UserPlus } from "lucide-react";
import { useActionState, useState } from "react";
import { Logo } from "@/components/shell/nav";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/field";
import { signIn, signUp } from "./actions";

type Mode = "signin" | "signup";

export function AuthForm({ suite, initialMode, needsInvite }: { suite: string; initialMode: Mode; needsInvite: boolean }) {
  const [mode, setMode] = useState<Mode>(initialMode);
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center px-4 py-10">
      <Logo />
      <Card className="mt-8 w-full max-w-sm p-6">
        {mode === "signin" ? <SignIn suite={suite} /> : <SignUp needsInvite={needsInvite} />}
      </Card>
      <p className="mt-4 text-sm text-muted">
        {mode === "signin" ? "Pas encore de compte ? " : "Déjà un compte ? "}
        <button type="button" className="font-medium text-accent hover:underline" onClick={() => setMode(mode === "signin" ? "signup" : "signin")}>
          {mode === "signin" ? "Créer mon compte" : "Me connecter"}
        </button>
      </p>
    </div>
  );
}

function SignIn({ suite }: { suite: string }) {
  const [state, action, pending] = useActionState(signIn, { error: null });
  const [username, setUsername] = useState(""); // contrôlé : gardé après une erreur
  return (
    <>
      <div className="mb-4 flex items-center gap-2 text-[15px] font-semibold">
        <Lock className="size-4 text-subtle" /> Connexion
      </div>
      <form action={action} className="flex flex-col gap-3">
        <input type="hidden" name="suite" value={suite} />
        <Field label="Identifiant">
          <Input name="username" value={username} onChange={(e) => setUsername(e.target.value)} autoFocus autoComplete="username" autoCapitalize="none" required />
        </Field>
        <Field label="Mot de passe">
          <Input type="password" name="password" autoComplete="current-password" required />
        </Field>
        {state.error ? <p className="text-sm text-danger">{state.error}</p> : null}
        <Button variant="primary" type="submit" loading={pending}>
          Se connecter
        </Button>
      </form>
    </>
  );
}

function SignUp({ needsInvite }: { needsInvite: boolean }) {
  const [state, action, pending] = useActionState(signUp, { error: null });
  const [username, setUsername] = useState("");
  return (
    <>
      <div className="mb-4 flex items-center gap-2 text-[15px] font-semibold">
        <UserPlus className="size-4 text-subtle" /> Créer mon compte
      </div>
      <form action={action} className="flex flex-col gap-3">
        <Field label="Identifiant" hint="Ton prénom ou un pseudo, sans espace.">
          <Input name="username" value={username} onChange={(e) => setUsername(e.target.value)} autoFocus autoComplete="username" autoCapitalize="none" required minLength={2} maxLength={40} />
        </Field>
        <Field label="Mot de passe" hint="Au moins 6 caractères.">
          <Input type="password" name="password" autoComplete="new-password" required minLength={6} />
        </Field>
        <Field label="Confirme le mot de passe">
          <Input type="password" name="confirm" autoComplete="new-password" required minLength={6} />
        </Field>
        {needsInvite ? (
          <Field label="Code d’invitation" hint="Demande-le à la personne qui t’a invité.">
            <Input type="password" name="code" autoComplete="off" required />
          </Field>
        ) : null}
        {state.error ? <p className="text-sm text-danger">{state.error}</p> : null}
        <Button variant="primary" type="submit" loading={pending}>
          Créer mon compte
        </Button>
      </form>
    </>
  );
}
