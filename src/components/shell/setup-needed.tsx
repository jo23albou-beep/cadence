import { Database, KeyRound } from "lucide-react";
import { Logo } from "./nav";

/** Affiché en ligne tant que la base ou la clé de chiffrement (APP_PASSWORD) ne sont pas configurées. */
export function SetupNeeded({ database, password }: { database: boolean; password: boolean }) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-lg flex-col justify-center px-5 py-10">
      <Logo />
      <h1 className="mt-8 text-2xl font-semibold tracking-tight">Encore une étape</h1>
      <p className="mt-2 text-sm text-muted">Le site est en ligne, mais il manque sa configuration dans Vercel :</p>
      <ul className="mt-6 flex flex-col gap-3">
        <Item done={password} icon={<KeyRound className="size-4" />} title="Clé de chiffrement">
          Settings → Environment Variables → ajoute <code className="rounded bg-surface-2 px-1">APP_PASSWORD</code> (une longue
          phrase secrète : elle chiffre les identifiants École Directe, personne n’a à la taper).
        </Item>
        <Item done={database} icon={<Database className="size-4" />} title="Base de données">
          Onglet Storage → Create Database → Turso → Connect au projet.
        </Item>
      </ul>
      <p className="mt-6 text-sm text-muted">
        Puis onglet Deployments → ⋯ sur le dernier déploiement → <b>Redeploy</b>.
      </p>
    </div>
  );
}

function Item({ done, icon, title, children }: { done: boolean; icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <li className="flex gap-3 rounded-xl border border-border bg-surface p-4">
      <span className={done ? "text-success" : "text-warning"}>{icon}</span>
      <div>
        <p className="text-sm font-semibold">
          {title} {done ? <span className="font-normal text-success">· OK</span> : <span className="font-normal text-warning">· à faire</span>}
        </p>
        {!done ? <p className="mt-1 text-[13px] leading-relaxed text-muted">{children}</p> : null}
      </div>
    </li>
  );
}
