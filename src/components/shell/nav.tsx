"use client";

import { CalendarDays, CheckCircle2, Home, LogOut, Settings2, Sparkles } from "lucide-react";
import { signOut } from "@/app/connexion/actions";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "../ui/cn";

const items = [
  { href: "/", label: "Accueil", icon: Home },
  { href: "/emploi-du-temps", label: "Emploi du temps", short: "Agenda", icon: CalendarDays },
  { href: "/taches", label: "Tâches", icon: CheckCircle2 },
  { href: "/planning", label: "Planning", icon: Sparkles },
  { href: "/parametres", label: "Paramètres", short: "Réglages", icon: Settings2 },
];

const isActive = (pathname: string, href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

export function Logo({ className }: { className?: string }) {
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <div className="relative grid size-8 place-items-center overflow-hidden rounded-[10px] bg-accent text-accent-fg shadow-sm">
        <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
          <path d="M5 15.5 9 11l3.5 3.5L19 8" />
        </svg>
      </div>
      <span className="text-[17px] font-semibold tracking-tight">Cadence</span>
    </div>
  );
}

export function Sidebar({ name, level }: { name: string; level: string | null }) {
  const pathname = usePathname();
  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-border bg-bg px-3 py-5 md:flex">
      <Logo className="px-2.5" />
      <nav className="mt-8 flex flex-col gap-0.5">
        {items.map(({ href, label, icon: Icon }) => {
          const active = isActive(pathname, href);
          return (
            <Link
              key={href}
              href={href}
              className={cn(
                "group flex h-9 items-center gap-3 rounded-xl px-2.5 text-[14px] font-medium transition-colors",
                active ? "bg-surface text-text shadow-sm ring-1 ring-border" : "text-muted hover:bg-surface-2 hover:text-text",
              )}
            >
              <Icon className={cn("size-[18px]", active ? "text-accent" : "text-subtle group-hover:text-muted")} />
              {label}
            </Link>
          );
        })}
      </nav>
      <div className="mt-auto flex items-center gap-3 rounded-xl px-2.5 py-2">
        <div className="grid size-8 place-items-center rounded-full bg-surface-3 text-[13px] font-semibold text-muted">
          {(name || "?").slice(0, 1).toUpperCase()}
        </div>
        <div className="min-w-0">
          <p className="truncate text-[13px] font-medium">{name || "Mon profil"}</p>
          {level ? <p className="truncate text-xs text-subtle">{level}</p> : null}
        </div>
        <form action={signOut} className="ml-auto">
          <button type="submit" title="Se déconnecter" aria-label="Se déconnecter" className="grid size-8 place-items-center rounded-lg text-subtle hover:bg-surface-2 hover:text-text">
            <LogOut className="size-4" />
          </button>
        </form>
      </div>
    </aside>
  );
}

export function MobileNav() {
  const pathname = usePathname();
  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-[color-mix(in_oklab,var(--bg)_88%,transparent)] pb-[env(safe-area-inset-bottom)] backdrop-blur-xl md:hidden">
      <div className="grid grid-cols-5">
        {items.map(({ href, label, short, icon: Icon }) => {
          const active = isActive(pathname, href);
          return (
            <Link
              key={href}
              href={href}
              className={cn(
                "flex h-14 flex-col items-center justify-center gap-1 text-[10.5px] font-medium transition-colors",
                active ? "text-accent" : "text-subtle",
              )}
            >
              <Icon className="size-[21px]" strokeWidth={active ? 2.2 : 1.8} />
              {short ?? label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
