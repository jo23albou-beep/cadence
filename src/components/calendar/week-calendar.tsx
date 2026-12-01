"use client";

import { Ban, BookOpen, Check, ChevronLeft, ChevronRight, Dumbbell, Lock, Plus, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useOptimistic, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import {
  addDays,
  type DateStr,
  datesBetween,
  formatDateShort,
  formatDayNumber,
  formatMinute,
  formatMonth,
  WEEKDAY_SHORT,
} from "@/lib/time";
import { moveSession } from "@/server/actions/sessions";
import type { CalendarEvent, Subject } from "@/server/db/schema";
import type { OccurrenceView, SessionView } from "@/server/queries";
import { NewSessionDialog, type OpenTask } from "../sessions/new-session-dialog";
import { SessionDialog } from "../sessions/session-dialog";
import { Button } from "../ui/button";
import { Badge } from "../ui/card";
import { cn } from "../ui/cn";
import { Menu } from "../ui/menu";
import { type EventDefaults, EventDialog } from "./event-dialog";
import { layoutColumns } from "./layout";

const SNAP = 5;

interface Props {
  weekStart: DateStr;
  today: DateStr;
  nowMinute: number;
  parity: "A" | "B";
  occurrences: OccurrenceView[];
  sessions: SessionView[];
  events: CalendarEvent[];
  subjects: Subject[];
  openTasks: OpenTask[];
  startHour: number;
  endHour: number;
}

type Layer = "class" | "activity" | "work";
type CalendarItem = { type: "occ"; o: OccurrenceView } | { type: "ses"; s: SessionView };

interface Drag {
  id: string;
  mode: "move" | "resize";
  originX: number;
  originY: number;
  date: DateStr;
  start: number;
  end: number;
  moved: boolean;
}

export function WeekCalendar(props: Props) {
  const { weekStart, today, nowMinute, occurrences, events, subjects, openTasks } = props;
  const router = useRouter();
  const days = datesBetween(weekStart, 7);
  const [selectedDay, setSelectedDay] = useState<DateStr>(days.includes(today) ? today : weekStart);
  const [hidden, setHidden] = useState<Set<Layer>>(new Set());
  const [, startTransition] = useTransition();

  // Fenêtres
  const [openSession, setOpenSession] = useState<SessionView | null>(null);
  const [eventDialog, setEventDialog] = useState<{
    event: CalendarEvent | null;
    occurrence: { date: DateStr; cancelled: boolean } | null;
    defaults?: EventDefaults;
  } | null>(null);
  const [newSession, setNewSession] = useState<{ date: DateStr; startMinute: number } | null>(null);

  const [sessions, applyMove] = useOptimistic(
    props.sessions,
    (state, m: { id: string; date: DateStr; start: number; end: number }) =>
      state.map((s) => (s.id === m.id ? { ...s, date: m.date, startMinute: m.start, endMinute: m.end, locked: true } : s)),
  );

  useEffect(() => setSelectedDay(days.includes(today) ? today : weekStart), [weekStart]); // eslint-disable-line react-hooks/exhaustive-deps

  // Plage horaire affichée : celle des préférences, élargie si un élément en sort.
  const allItems = [...occurrences.map((o) => [o.startMinute, o.endMinute]), ...sessions.map((s) => [s.startMinute, s.endMinute])];
  const startHour = Math.min(props.startHour, ...allItems.map(([s]) => Math.floor(s / 60)));
  const endHour = Math.max(props.endHour, ...allItems.map(([, e]) => Math.ceil(e / 60)));
  const rangeStart = startHour * 60;
  const rangeEnd = endHour * 60;

  const gridRef = useRef<HTMLDivElement>(null);
  const [hourPx, setHourPx] = useState(48);
  useEffect(() => {
    const update = () => setHourPx(window.innerWidth < 768 ? 56 : 48);
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  const ppm = hourPx / 60;
  const top = (minute: number) => (minute - rangeStart) * ppm;

  // ---- Glisser-déposer (souris / stylet) -----------------------------------
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);

  const beginDrag = (e: React.PointerEvent, s: SessionView, mode: Drag["mode"]) => {
    if (e.pointerType === "touch" || e.button !== 0) return; // au doigt : on ouvre la fiche
    e.stopPropagation();
    const d = { id: s.id, mode, originX: e.clientX, originY: e.clientY, date: s.date, start: s.startMinute, end: s.endMinute, moved: false };
    dragRef.current = d;
    setDrag(d);

    const original = s;
    const onMove = (ev: PointerEvent) => {
      const cur = dragRef.current;
      if (!cur || !gridRef.current) return;
      const dx = ev.clientX - cur.originX;
      const dy = ev.clientY - cur.originY;
      if (!cur.moved && Math.hypot(dx, dy) < 4) return;
      const dm = Math.round(dy / ppm / SNAP) * SNAP;
      let next: Drag;
      if (cur.mode === "resize") {
        const end = Math.min(rangeEnd, Math.max(original.startMinute + 15, original.endMinute + dm));
        next = { ...cur, end, moved: true };
      } else {
        const duration = original.endMinute - original.startMinute;
        const start = Math.min(rangeEnd - duration, Math.max(rangeStart, original.startMinute + dm));
        const colWidth = gridRef.current.clientWidth / (window.innerWidth < 768 ? 1 : 7);
        const dayShift = window.innerWidth < 768 ? 0 : Math.round(dx / colWidth);
        const index = Math.min(6, Math.max(0, days.indexOf(original.date) + dayShift));
        next = { ...cur, date: days[index], start, end: start + duration, moved: true };
      }
      dragRef.current = next;
      setDrag(next);
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      const cur = dragRef.current;
      dragRef.current = null;
      setDrag(null);
      if (!cur) return;
      if (!cur.moved) {
        setOpenSession(original);
        return;
      }
      if (cur.date === original.date && cur.start === original.startMinute && cur.end === original.endMinute) return;
      startTransition(async () => {
        applyMove({ id: cur.id, date: cur.date, start: cur.start, end: cur.end });
        const r = await moveSession(cur.id, { date: cur.date, startMinute: cur.start, endMinute: cur.end });
        if (!r.ok) toast.error(r.error);
        else toast.success(`Session déplacée à ${formatMinute(cur.start)} et verrouillée`);
      });
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  // ---- Clic sur un créneau vide → ajout -------------------------------------
  const clickEmpty = (e: React.MouseEvent<HTMLDivElement>, date: DateStr) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const minute = rangeStart + Math.floor((e.clientY - rect.top) / ppm / 30) * 30;
    setEventDialog({
      event: null,
      occurrence: null,
      defaults: { kind: "activity", date, startMinute: minute, endMinute: Math.min(minute + 60, rangeEnd) },
    });
  };

  const eventsById = useMemo(() => new Map(events.map((e) => [e.id, e])), [events]);
  const layerOf = (o: OccurrenceView): Layer => (o.kind === "class" ? "class" : "activity");
  const visibleDays = days;

  const goWeek = (offset: number) => router.push(`/emploi-du-temps?semaine=${addDays(weekStart, offset * 7)}`);
  const hours = Array.from({ length: endHour - startHour }, (_, i) => startHour + i);
  const weekLabel = formatWeekRange(weekStart);

  const toggleLayer = (l: Layer) =>
    setHidden((h) => {
      const next = new Set(h);
      if (next.has(l)) next.delete(l);
      else next.add(l);
      return next;
    });

  return (
    <div>
      {/* Barre d'outils */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="flex items-center rounded-xl border border-border bg-surface shadow-sm">
            <button type="button" aria-label="Semaine précédente" onClick={() => goWeek(-1)} className="grid size-9 place-items-center rounded-l-xl text-muted hover:bg-surface-2 hover:text-text">
              <ChevronLeft className="size-4" />
            </button>
            <button
              type="button"
              onClick={() => router.push("/emploi-du-temps")}
              className="h-9 border-x border-border px-3 text-[13px] font-medium hover:bg-surface-2"
            >
              Aujourd’hui
            </button>
            <button type="button" aria-label="Semaine suivante" onClick={() => goWeek(1)} className="grid size-9 place-items-center rounded-r-xl text-muted hover:bg-surface-2 hover:text-text">
              <ChevronRight className="size-4" />
            </button>
          </div>
          <div className="ml-1">
            <p className="text-[15px] font-semibold tracking-tight first-letter:uppercase">{weekLabel}</p>
          </div>
          <Badge tone="accent">Semaine {props.parity}</Badge>
        </div>

        <div className="flex items-center gap-2">
          <div className="hidden items-center gap-1 sm:flex">
            <LegendToggle label="Cours" active={!hidden.has("class")} onClick={() => toggleLayer("class")} swatch={<span className="size-2.5 rounded-sm bg-accent/70" />} />
            <LegendToggle label="Activités" active={!hidden.has("activity")} onClick={() => toggleLayer("activity")} swatch={<span className="size-2.5 rounded-sm bg-[#78716c]" />} />
            <LegendToggle label="Travail" active={!hidden.has("work")} onClick={() => toggleLayer("work")} swatch={<span className="size-2.5 rounded-sm border border-dashed border-accent" />} />
          </div>
          <Menu
            trigger={(toggle) => (
              <Button variant="primary" onClick={toggle}>
                <Plus className="size-4" /> Ajouter
              </Button>
            )}
            items={[
              { label: "Cours", description: "Un cours de ton emploi du temps", icon: <BookOpen className="size-4" />, onSelect: () => setEventDialog({ event: null, occurrence: null, defaults: { kind: "class", date: selectedDay } }) },
              { label: "Activité", description: "Sport, musique, trajet, job…", icon: <Dumbbell className="size-4" />, onSelect: () => setEventDialog({ event: null, occurrence: null, defaults: { kind: "activity", date: selectedDay, startMinute: 18 * 60 } }) },
              { label: "Créneau bloqué", description: "Un moment où tu ne veux pas travailler", icon: <Ban className="size-4" />, onSelect: () => setEventDialog({ event: null, occurrence: null, defaults: { kind: "blocked", date: selectedDay, startMinute: 18 * 60 } }) },
              { label: "Session de travail", description: "Placée par toi, jamais déplacée", icon: <Sparkles className="size-4" />, onSelect: () => setNewSession({ date: selectedDay, startMinute: 17 * 60 }) },
            ]}
          />
        </div>
      </div>

      {/* Sélecteur de jour (mobile) */}
      <div className="mb-3 grid grid-cols-7 gap-1 md:hidden">
        {days.map((d, i) => {
          const has = occurrences.some((o) => o.date === d) || sessions.some((s) => s.date === d);
          return (
            <button
              key={d}
              type="button"
              onClick={() => setSelectedDay(d)}
              className={cn(
                "flex flex-col items-center gap-0.5 rounded-xl py-2 transition-colors",
                d === selectedDay ? "bg-text text-bg" : d === today ? "text-accent" : "text-muted",
              )}
            >
              <span className="text-[11px] font-medium">{WEEKDAY_SHORT[i]}</span>
              <span className="text-[15px] font-semibold">{formatDayNumber(d)}</span>
              <span className={cn("size-1 rounded-full", has ? (d === selectedDay ? "bg-bg" : "bg-subtle") : "bg-transparent")} />
            </button>
          );
        })}
      </div>

      {/* Grille */}
      <div className="overflow-hidden rounded-2xl border border-border bg-surface shadow-sm">
        <div className="sticky top-0 z-20 hidden border-b border-border bg-surface/95 backdrop-blur md:grid md:grid-cols-[52px_repeat(7,1fr)]">
          <div />
          {visibleDays.map((d, i) => (
            <div key={d} className="flex items-baseline justify-center gap-1.5 border-l border-border py-2.5">
              <span className={cn("text-xs font-medium", d === today ? "text-accent" : "text-muted")}>{WEEKDAY_SHORT[i]}</span>
              <span
                className={cn(
                  "grid size-7 place-items-center rounded-full text-[14px] font-semibold",
                  d === today ? "bg-accent text-accent-fg" : "text-text",
                )}
              >
                {formatDayNumber(d)}
              </span>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-[44px_1fr] md:grid-cols-[52px_1fr]">
          {/* Heures */}
          <div className="relative" style={{ height: (endHour - startHour) * hourPx }}>
            {hours.map((h) => (
              <span key={h} className="absolute right-2 -translate-y-1/2 text-[11px] text-subtle tabular-nums" style={{ top: (h - startHour) * hourPx }}>
                {h === startHour ? "" : `${h}h`}
              </span>
            ))}
          </div>

          <div ref={gridRef} className="relative grid grid-cols-1 md:grid-cols-7" style={{ height: (endHour - startHour) * hourPx }}>
            {/* Lignes horaires */}
            <div className="pointer-events-none absolute inset-0">
              {hours.map((h) => (
                <div key={h} className="absolute inset-x-0 border-t border-border/70" style={{ top: (h - startHour) * hourPx }} />
              ))}
            </div>

            {visibleDays.map((date) => {
              const dayOcc = occurrences.filter((o) => o.date === date && !hidden.has(layerOf(o)));
              const daySessions = hidden.has("work")
                ? []
                : sessions
                    .filter((s) => s.status !== "missed")
                    .map((s) => (drag?.moved && drag.id === s.id ? { ...s, date: drag.date, startMinute: drag.start, endMinute: drag.end } : s))
                    .filter((s) => s.date === date);
              const placed = layoutColumns<CalendarItem>([
                ...dayOcc.map((o) => ({ key: `o:${o.eventId}`, start: o.startMinute, end: o.endMinute, item: { type: "occ" as const, o } })),
                ...daySessions.map((s) => ({ key: `s:${s.id}`, start: s.startMinute, end: s.endMinute, item: { type: "ses" as const, s } })),
              ]);
              const isToday = date === today;

              return (
                <div
                  key={date}
                  className={cn(
                    "relative border-border md:border-l",
                    date !== selectedDay && "hidden md:block",
                    isToday && "bg-[color-mix(in_oklab,var(--accent)_3%,transparent)]",
                  )}
                  onClick={(e) => e.target === e.currentTarget && clickEmpty(e, date)}
                >
                  {placed.map(({ key, start, end, col, cols, item }) => {
                    const style = {
                      top: top(start) + 1,
                      height: Math.max(14, (end - start) * ppm - 2),
                      left: `calc(${(col / cols) * 100}% + 2px)`,
                      width: `calc(${100 / cols}% - 4px)`,
                    };
                    if (item.type === "occ") {
                      const o = item.o;
                      return (
                        <OccurrenceBlock
                          key={key}
                          o={o}
                          style={style}
                          onClick={() => setEventDialog({ event: eventsById.get(o.eventId) ?? null, occurrence: { date: o.date, cancelled: o.cancelled } })}
                        />
                      );
                    }
                    const s = item.s;
                    const past = s.date < today || (s.date === today && s.endMinute <= nowMinute);
                    return (
                      <SessionBlock
                        key={key}
                        s={s}
                        past={past}
                        dragging={drag !== null && drag.id === s.id && drag.moved}
                        style={style}
                        onPointerDown={(e) => beginDrag(e, s, "move")}
                        onResizeStart={(e) => beginDrag(e, s, "resize")}
                        onTap={() => setOpenSession(s)}
                      />
                    );
                  })}

                  {isToday && nowMinute >= rangeStart && nowMinute <= rangeEnd ? (
                    <div className="pointer-events-none absolute inset-x-0 z-10 flex items-center" style={{ top: top(nowMinute) }}>
                      <span className="-ml-1 size-2 rounded-full bg-danger" />
                      <span className="h-px flex-1 bg-danger" />
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <p className="mt-3 hidden text-xs text-subtle md:block">
        Astuce : fais glisser une session pour la déplacer, tire son bord inférieur pour changer sa durée. Clique sur un créneau vide pour ajouter une activité.
      </p>

      <SessionDialog session={openSession} onClose={() => setOpenSession(null)} today={today} nowMinute={nowMinute} />
      <EventDialog
        open={eventDialog !== null}
        onClose={() => setEventDialog(null)}
        event={eventDialog?.event}
        occurrence={eventDialog?.occurrence}
        defaults={eventDialog?.defaults}
        subjects={subjects}
        today={today}
      />
      <NewSessionDialog
        open={newSession !== null}
        onClose={() => setNewSession(null)}
        tasks={openTasks}
        subjects={subjects}
        defaults={newSession ?? { date: today, startMinute: 17 * 60 }}
      />
    </div>
  );
}

function LegendToggle({ label, active, onClick, swatch }: { label: string; active: boolean; onClick: () => void; swatch: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn("flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium transition-all", active ? "text-text" : "text-subtle line-through opacity-60")}
    >
      {swatch}
      {label}
    </button>
  );
}

/** Assez de hauteur pour une deuxième ligne (horaire) ? */
const roomy = (style: React.CSSProperties) => Number(style.height) >= 38;

function formatWeekRange(weekStart: DateStr) {
  const end = addDays(weekStart, 6);
  const sameMonth = weekStart.slice(0, 7) === end.slice(0, 7);
  if (sameMonth) return `${formatDayNumber(weekStart)} – ${formatDayNumber(end)} ${formatMonth(end)}`;
  const short = (d: DateStr) => formatDateShort(d).replace(/^\S+\s/, "");
  return `${short(weekStart)} – ${short(end)} ${end.slice(0, 4)}`;
}

function OccurrenceBlock({ o, style, onClick }: { o: OccurrenceView; style: React.CSSProperties; onClick: () => void }) {
  const short = !roomy(style);
  return (
    <button
      type="button"
      onClick={onClick}
      style={{ ...style, "--c": o.color } as React.CSSProperties}
      className={cn(
        "absolute flex flex-col justify-start overflow-hidden rounded-lg px-2 text-left transition-[filter,opacity] hover:brightness-[0.97]",
        short ? "py-0.5" : "py-1.5",
        o.kind === "class" && "tint border-l-[3px] border-c",
        o.kind === "activity" && "tint border border-[color-mix(in_oklab,var(--c)_30%,transparent)]",
        o.kind === "blocked" && "hatched border border-dashed border-border-strong bg-surface-2",
        o.cancelled && "opacity-40",
      )}
    >
      <p className={cn("truncate text-[12px] leading-tight font-semibold", o.kind === "blocked" ? "text-muted" : "text-c", o.cancelled && "line-through")}>
        {o.kind === "activity" ? <Dumbbell className="mr-1 -mt-px inline size-3" /> : null}
        {o.title}
      </p>
      {!short ? (
        <p className="truncate text-[11px] leading-tight text-muted">
          {formatMinute(o.startMinute)} – {formatMinute(o.endMinute)}
          {o.location ? ` · ${o.location}` : ""}
        </p>
      ) : null}
    </button>
  );
}

function SessionBlock({
  s,
  past,
  dragging,
  style,
  onPointerDown,
  onResizeStart,
  onTap,
}: {
  s: SessionView;
  past: boolean;
  dragging: boolean;
  style: React.CSSProperties;
  onPointerDown: (e: React.PointerEvent) => void;
  onResizeStart: (e: React.PointerEvent) => void;
  onTap: () => void;
}) {
  const done = s.status === "done";
  const short = !roomy(style);
  const pointerType = useRef<string>("");
  return (
    <div
      role="button"
      tabIndex={0}
      onPointerDown={(e) => {
        pointerType.current = e.pointerType;
        onPointerDown(e);
      }}
      onClick={(e) => {
        // À la souris, le clic est géré par la fin du glisser ; au doigt ou au clavier, il ouvre la fiche.
        if (pointerType.current === "touch" || e.detail === 0) onTap();
      }}
      onKeyDown={(e) => e.key === "Enter" && onTap()}
      style={{ ...style, "--c": s.color } as React.CSSProperties}
      className={cn(
        "group absolute cursor-grab overflow-hidden rounded-lg border-[1.5px] px-2 text-left select-none active:cursor-grabbing",
        short ? "py-0.5" : "py-1.5",
        done ? "tint-strong border-transparent" : "border-dashed border-c bg-surface",
        past && !done && "opacity-60",
        dragging && "z-30 shadow-lg ring-2 ring-[var(--ring)]",
      )}
    >
      <p className="flex items-center gap-1 truncate text-[12px] leading-tight font-semibold text-c">
        {done ? <Check className="size-3 shrink-0" strokeWidth={3} /> : s.locked ? <Lock className="size-3 shrink-0" /> : <Sparkles className="size-3 shrink-0" />}
        <span className="truncate">{s.title}</span>
      </p>
      {!short ? (
        <p className="truncate text-[11px] leading-tight text-muted">
          {formatMinute(s.startMinute)} – {formatMinute(s.endMinute)}
          {s.label ? ` · ${s.label}` : ""}
        </p>
      ) : null}
      {!done ? (
        <span
          onPointerDown={onResizeStart}
          className="absolute inset-x-0 bottom-0 h-2 cursor-ns-resize opacity-0 group-hover:opacity-100"
          aria-hidden
        >
          <span className="mx-auto mt-0.5 block h-0.5 w-6 rounded-full bg-c" />
        </span>
      ) : null}
    </div>
  );
}
