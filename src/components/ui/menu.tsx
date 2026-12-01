"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import { cn } from "./cn";

export interface MenuItem {
  label: string;
  description?: string;
  icon?: ReactNode;
  onSelect: () => void;
}

/** Petit menu déroulant ancré à un bouton. */
export function Menu({ trigger, items, align = "end" }: { trigger: (toggle: () => void) => ReactNode; items: MenuItem[]; align?: "start" | "end" }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent && e.key !== "Escape") return;
      if (e instanceof PointerEvent && ref.current?.contains(e.target as Node)) return;
      setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      {trigger(() => setOpen((o) => !o))}
      {open ? (
        <div
          role="menu"
          className={cn(
            "absolute top-full z-40 mt-2 w-64 animate-pop-in rounded-2xl border border-border bg-surface p-1.5 shadow-md",
            align === "end" ? "right-0" : "left-0",
          )}
        >
          {items.map((item) => (
            <button
              key={item.label}
              role="menuitem"
              type="button"
              onClick={() => {
                setOpen(false);
                item.onSelect();
              }}
              className="flex w-full items-start gap-3 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-surface-2"
            >
              {item.icon ? <span className="mt-0.5 text-subtle">{item.icon}</span> : null}
              <span>
                <span className="block text-sm font-medium">{item.label}</span>
                {item.description ? <span className="block text-xs text-muted">{item.description}</span> : null}
              </span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
