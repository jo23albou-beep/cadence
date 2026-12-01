"use client";

import { Check } from "lucide-react";
import { cn } from "./cn";

/** Case ronde, teintée de la couleur de la matière. */
export function RoundCheck({
  checked,
  onChange,
  color = "var(--accent)",
  label,
  size = "md",
  disabled,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  color?: string;
  label: string;
  size?: "sm" | "md";
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        onChange(!checked);
      }}
      style={{ "--c": color } as React.CSSProperties}
      className={cn(
        "group grid shrink-0 place-items-center rounded-full border-[1.5px] transition-all duration-200 disabled:opacity-50",
        size === "sm" ? "size-[18px]" : "size-[22px]",
        checked ? "border-c bg-c" : "border-border-strong hover:border-c hover:tint",
      )}
    >
      {checked ? (
        <Check className={cn("animate-check text-white", size === "sm" ? "size-3" : "size-3.5")} strokeWidth={3} />
      ) : null}
    </button>
  );
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative h-6 w-10 shrink-0 rounded-full transition-colors duration-200",
        checked ? "bg-accent" : "bg-surface-3",
      )}
    >
      <span
        className={cn(
          "absolute top-0.5 left-0.5 size-5 rounded-full bg-white shadow-sm transition-transform duration-200",
          checked && "translate-x-4",
        )}
      />
    </button>
  );
}
