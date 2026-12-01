"use client";

import { useState } from "react";
import { cn } from "@/components/ui/cn";
import { type DateStr, formatDateShort, formatDayNumber, formatDuration, WEEKDAY_SHORT, weekdayOf } from "@/lib/time";

export interface DayLoad {
  date: DateStr;
  minutes: number;
  target: number;
}

/**
 * Charge de travail planifiée par jour (une seule série, une seule teinte).
 * La cible quotidienne est un repère, pas une seconde série ; le dépassement est
 * signalé par le texte de l'info-bulle, jamais par la couleur seule.
 */
export function LoadChart({ days, today, max }: { days: DayLoad[]; today: DateStr; max: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const scale = Math.max(60, max, ...days.map((d) => Math.max(d.minutes, d.target)));
  const height = 120;
  const y = (m: number) => (m / scale) * height;
  const gridLines = [60, 120, 180, 240, 300].filter((m) => m < scale);

  return (
    <div className="relative">
      <div className="relative flex" style={{ height }}>
        {/* Grille horizontale discrète */}
        {gridLines.map((m) => (
          <div key={m} className="pointer-events-none absolute inset-x-0 border-t border-dashed border-border" style={{ bottom: y(m) }}>
            <span className="absolute -top-2 right-0 bg-surface pl-1 text-[10px] text-subtle tabular-nums">{m / 60} h</span>
          </div>
        ))}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 border-t border-border-strong" />

        {days.map((d, i) => {
          const over = d.minutes > d.target && d.target > 0;
          return (
            <div
              key={d.date}
              className="relative flex flex-1 cursor-default items-end justify-center"
              onPointerEnter={() => setHover(i)}
              onPointerLeave={() => setHover(null)}
            >
              {/* Barre : 4 px arrondis en haut, ancrée à la ligne de base */}
              <div
                className={cn("w-[min(22px,60%)] rounded-t-[4px] transition-[height,opacity] duration-500 ease-out", hover !== null && hover !== i && "opacity-55")}
                style={{ height: Math.max(d.minutes ? 3 : 0, y(d.minutes)), background: "var(--accent)" }}
              />
              {/* Repère de cible */}
              {d.target > 0 ? (
                <div className="pointer-events-none absolute h-0.5 w-[min(30px,80%)] rounded-full bg-text/35" style={{ bottom: y(d.target) - 1 }} />
              ) : null}
              {over ? <span className="pointer-events-none absolute text-[10px] font-semibold text-warning" style={{ bottom: y(d.minutes) + 3 }}>!</span> : null}
            </div>
          );
        })}
      </div>

      {/* Axe des jours */}
      <div className="mt-2 flex">
        {days.map((d) => (
          <div key={d.date} className="flex flex-1 flex-col items-center leading-tight">
            <span className={cn("text-[10.5px]", d.date === today ? "font-semibold text-accent" : "text-subtle")}>{WEEKDAY_SHORT[weekdayOf(d.date)].slice(0, 1)}</span>
            <span className={cn("text-[11px] tabular-nums", d.date === today ? "font-semibold text-accent" : "text-muted")}>{formatDayNumber(d.date)}</span>
          </div>
        ))}
      </div>

      {/* Info-bulle */}
      {hover !== null ? (
        <div
          className="pointer-events-none absolute -top-2 z-10 w-max -translate-x-1/2 -translate-y-full rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs shadow-md"
          style={{ left: `${((hover + 0.5) / days.length) * 100}%` }}
        >
          <p className="font-semibold first-letter:uppercase">{formatDateShort(days[hover].date)}</p>
          <p className="text-muted">
            {formatDuration(days[hover].minutes)} planifiées · cible {formatDuration(days[hover].target)}
          </p>
          {days[hover].minutes > days[hover].target && days[hover].target > 0 ? (
            <p className="font-medium text-warning">Au-dessus de ta cible</p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
