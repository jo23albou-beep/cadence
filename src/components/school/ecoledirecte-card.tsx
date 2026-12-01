"use client";

import { AlertTriangle, GraduationCap, RefreshCw, Unplug } from "lucide-react";
import { useState } from "react";
import { useAction } from "@/hooks/use-action";
import { disconnectEcoleDirecte, syncEcoleDirecteNow } from "@/server/actions/ecoledirecte";
import type { SchoolConnectionView } from "@/server/queries";
import { Button } from "../ui/button";
import { Badge } from "../ui/card";
import { EcoleDirecteDialog } from "./ecoledirecte-dialog";

function since(iso: string | null) {
  if (!iso) return "jamais";
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (minutes < 1) return "à l’instant";
  if (minutes < 60) return `il y a ${minutes} min`;
  const hours = Math.round(minutes / 60);
  return hours < 24 ? `il y a ${hours} h` : `il y a ${Math.round(hours / 24)} j`;
}

export function EcoleDirecteCard({ connection, hasManualClasses }: { connection: SchoolConnectionView | null; hasManualClasses: boolean }) {
  const [open, setOpen] = useState(false);
  const { pending, execute } = useAction();
  const connected = connection && connection.status !== "disconnected";

  return (
    <div className="rounded-xl border border-border px-4 py-3.5">
      <div className="flex flex-wrap items-center gap-3">
        <div className="grid size-9 place-items-center rounded-xl bg-[color-mix(in_oklab,#0ea5e9_14%,var(--surface))] text-[#0284c7]">
          <GraduationCap className="size-[18px]" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 text-sm font-medium">
            École Directe
            {connected ? (
              connection.status === "error" ? <Badge tone="warning">Erreur</Badge> : <Badge tone="success">Connecté</Badge>
            ) : null}
          </p>
          <p className="truncate text-xs text-muted">
            {connected
              ? `${connection.accountLabel ?? "Compte connecté"} · synchronisé ${since(connection.lastSyncAt)}`
              : "Emploi du temps, devoirs et contrôles importés automatiquement"}
          </p>
        </div>
        {connected ? (
          <div className="flex gap-2">
            <Button
              size="sm"
              loading={pending}
              onClick={() =>
                execute(() => syncEcoleDirecteNow(), {
                  success: (s) => `Synchronisé : ${s.lessons} cours, ${s.homework} devoirs à faire`,
                })
              }
            >
              {pending ? null : <RefreshCw className="size-3.5" />} Synchroniser
            </Button>
            <Button
              size="sm"
              variant="ghost"
              aria-label="Déconnecter"
              onClick={() => {
                if (!confirm("Déconnecter École Directe ? Tes identifiants seront effacés.")) return;
                const remove = confirm("Supprimer aussi les cours et devoirs importés ?\n(OK = supprimer, Annuler = les garder)");
                execute(() => disconnectEcoleDirecte(remove), { success: "École Directe déconnecté" });
              }}
            >
              <Unplug className="size-3.5" />
            </Button>
          </div>
        ) : (
          <Button size="sm" variant="primary" onClick={() => setOpen(true)}>
            {connection?.status === "disconnected" ? "Reconnecter" : "Connecter"}
          </Button>
        )}
      </div>
      {connection?.lastError ? (
        <p className="mt-2.5 flex items-start gap-1.5 text-xs text-warning">
          <AlertTriangle className="mt-px size-3.5 shrink-0" />
          {connection.lastError}
          {connection.status === "error" ? (
            <button type="button" onClick={() => setOpen(true)} className="ml-1 font-medium underline">
              Reconnecter
            </button>
          ) : null}
        </p>
      ) : null}
      <EcoleDirecteDialog open={open} onClose={() => setOpen(false)} hasManualClasses={hasManualClasses} />
    </div>
  );
}
