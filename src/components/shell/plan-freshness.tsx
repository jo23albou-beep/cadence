"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { ensureFreshPlan } from "@/server/actions/sessions";

/** Au premier passage de la journée, prolonge le planning (l'horizon avance d'un jour). */
export function PlanFreshness() {
  const router = useRouter();
  useEffect(() => {
    let cancelled = false;
    ensureFreshPlan().then((refreshed) => {
      if (refreshed && !cancelled) router.refresh();
    });
    return () => {
      cancelled = true;
    };
  }, [router]);
  return null;
}
