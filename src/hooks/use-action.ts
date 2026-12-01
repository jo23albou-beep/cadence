"use client";

import { useCallback, useTransition } from "react";
import { toast } from "sonner";
import type { ActionResult } from "@/server/actions/run";

/**
 * Appelle une Server Action dans une transition React et affiche les erreurs en toast.
 * Renvoie `true` en cas de succès, pour enchaîner (fermer une fenêtre…).
 */
export function useAction() {
  const [pending, startTransition] = useTransition();

  const execute = useCallback(
    <T>(
      action: () => Promise<ActionResult<T>>,
      options: { success?: string | ((data: T) => string | null); onSuccess?: (data: T) => void } = {},
    ) =>
      new Promise<boolean>((resolve) => {
        startTransition(async () => {
          const result = await action();
          if (!result.ok) {
            toast.error(result.error);
            resolve(false);
            return;
          }
          const message = typeof options.success === "function" ? options.success(result.data) : options.success;
          if (message) toast.success(message);
          options.onSuccess?.(result.data);
          resolve(true);
        });
      }),
    [],
  );

  return { pending, execute };
}
