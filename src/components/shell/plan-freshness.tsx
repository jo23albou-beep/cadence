"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { autoSyncSchool } from "@/server/actions/ecoledirecte";
import { ensureFreshPlan } from "@/server/actions/sessions";

/**
 * À l'ouverture : resynchronise École Directe si besoin (nouveaux devoirs, cours modifiés),
 * sinon prolonge le planning au premier passage de la journée.
 */
export function PlanFreshness() {
  const router = useRouter();
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const synced = await autoSyncSchool().catch(() => false);
      const refreshed = synced || (await ensureFreshPlan().catch(() => false));
      if (refreshed && !cancelled) router.refresh();
    })();
    return () => {
      cancelled = true;
    };
  }, [router]);
  return null;
}
