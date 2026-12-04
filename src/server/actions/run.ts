import "server-only";
import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { ZodError } from "zod";
import { afterChange } from "../planner-service";
import { requireUser } from "../user";

export type ActionResult<T = undefined> = { ok: true; data: T } | { ok: false; error: string };

export class UserError extends Error {}

/**
 * Enveloppe commune des Server Actions : utilisateur courant, replanification éventuelle,
 * invalidation du cache des pages, et erreurs transformées en messages lisibles.
 */
export async function run<T>(
  fn: (ctx: Awaited<ReturnType<typeof requireUser>>) => Promise<T>,
  options: { replan?: boolean } = {},
): Promise<ActionResult<T>> {
  try {
    const ctx = await requireUser();
    const data = await fn(ctx);
    if (options.replan) await afterChange(ctx.user.id);
    revalidatePath("/", "layout");
    return { ok: true, data };
  } catch (error) {
    unstable_rethrow(error); // session expirée : laisser passer la redirection vers la connexion
    if (error instanceof ZodError) return { ok: false, error: error.issues[0]?.message ?? "Données invalides" };
    if (error instanceof UserError) return { ok: false, error: error.message };
    console.error(error);
    return { ok: false, error: "Une erreur est survenue. Réessaie dans un instant." };
  }
}
