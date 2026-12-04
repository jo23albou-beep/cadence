"use client";

import { Lock } from "lucide-react";
import { useActionState } from "react";
import { Logo } from "@/components/shell/nav";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/field";
import { unlockSite } from "./actions";

export function UnlockForm({ suite }: { suite: string }) {
  const [state, action, pending] = useActionState(unlockSite, { error: null });
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center px-4">
      <Logo />
      <Card className="mt-8 w-full max-w-sm p-6">
        <div className="mb-4 flex items-center gap-2 text-[15px] font-semibold">
          <Lock className="size-4 text-subtle" /> Ton espace Cadence
        </div>
        <form action={action} className="flex flex-col gap-3">
          <input type="hidden" name="suite" value={suite} />
          <Input type="password" name="password" placeholder="Mot de passe du site" autoFocus autoComplete="current-password" required />
          {state.error ? <p className="text-sm text-danger">{state.error}</p> : null}
          <Button variant="primary" type="submit" loading={pending}>
            Entrer
          </Button>
        </form>
      </Card>
      <p className="mt-4 text-xs text-subtle">Tu ne le retapes qu’une fois par appareil.</p>
    </div>
  );
}
