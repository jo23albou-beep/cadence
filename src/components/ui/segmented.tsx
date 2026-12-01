"use client";

import type { ReactNode } from "react";
import { cn } from "./cn";

export interface SegmentedOption<T extends string | number> {
  value: T;
  label: ReactNode;
}

/** Choix exclusif compact (remplace un groupe de boutons radio). */
export function Segmented<T extends string | number>({
  value,
  onChange,
  options,
  size = "md",
  className,
}: {
  value: T;
  onChange: (value: T) => void;
  options: SegmentedOption<T>[];
  size?: "sm" | "md";
  className?: string;
}) {
  return (
    <div role="radiogroup" className={cn("inline-flex rounded-xl bg-surface-2 p-1", className)}>
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          onClick={() => onChange(o.value)}
          className={cn(
            "flex-1 rounded-lg font-medium whitespace-nowrap transition-all duration-150",
            size === "sm" ? "h-7 px-2.5 text-xs" : "h-8 px-3 text-[13px]",
            o.value === value ? "bg-surface text-text shadow-sm" : "text-muted hover:text-text",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Puces sélectionnables (choix rapide de durée, de jour…). */
export function Chips<T extends string | number>({
  value,
  onChange,
  options,
  multiple,
  className,
}: {
  value: T | T[] | null;
  onChange: (value: T) => void;
  options: SegmentedOption<T>[];
  multiple?: boolean;
  className?: string;
}) {
  const selected = (v: T) => (multiple ? (value as T[]).includes(v) : value === v);
  return (
    <div className={cn("flex flex-wrap gap-1.5", className)}>
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          aria-pressed={selected(o.value)}
          onClick={() => onChange(o.value)}
          className={cn(
            "h-8 rounded-full border px-3 text-[13px] font-medium transition-all duration-150 active:scale-95",
            selected(o.value)
              ? "border-accent bg-[color-mix(in_oklab,var(--accent)_10%,var(--surface))] text-accent"
              : "border-border bg-surface text-muted hover:border-border-strong hover:text-text",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
