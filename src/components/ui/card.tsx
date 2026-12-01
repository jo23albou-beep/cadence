import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "./cn";

export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("rounded-2xl border border-border bg-surface shadow-sm", className)} {...props} />;
}

export function CardHeader({
  title,
  icon,
  action,
  subtitle,
  className,
}: {
  title: ReactNode;
  icon?: ReactNode;
  action?: ReactNode;
  subtitle?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex items-start justify-between gap-3 px-5 pt-4 pb-2", className)}>
      <div className="min-w-0">
        <h2 className="flex items-center gap-2 text-[15px] font-semibold tracking-tight">
          {icon ? <span className="text-subtle">{icon}</span> : null}
          {title}
        </h2>
        {subtitle ? <p className="mt-0.5 text-[13px] text-muted">{subtitle}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon: ReactNode;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center px-6 py-10 text-center", className)}>
      <div className="mb-3 grid size-11 place-items-center rounded-2xl bg-surface-2 text-subtle">{icon}</div>
      <p className="text-sm font-medium">{title}</p>
      {description ? <p className="mt-1 max-w-xs text-[13px] text-muted">{description}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function Badge({
  children,
  color,
  tone = "neutral",
  className,
}: {
  children: ReactNode;
  color?: string;
  tone?: "neutral" | "accent" | "danger" | "warning" | "success";
  className?: string;
}) {
  const tones = {
    neutral: "bg-surface-2 text-muted",
    accent: "bg-[color-mix(in_oklab,var(--accent)_12%,var(--surface))] text-accent",
    danger: "bg-[color-mix(in_oklab,var(--danger)_12%,var(--surface))] text-danger",
    warning: "bg-[color-mix(in_oklab,var(--warning)_14%,var(--surface))] text-warning",
    success: "bg-[color-mix(in_oklab,var(--success)_12%,var(--surface))] text-success",
  };
  return (
    <span
      style={color ? ({ "--c": color } as React.CSSProperties) : undefined}
      className={cn(
        "inline-flex h-5 items-center gap-1 rounded-md px-1.5 text-[11.5px] font-medium whitespace-nowrap",
        color ? "tint text-c" : tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function SubjectDot({ color, className }: { color: string; className?: string }) {
  return <span className={cn("inline-block size-2 shrink-0 rounded-full", className)} style={{ background: color }} />;
}
