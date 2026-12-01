"use client";

import { CalendarOff, ChevronDown, RotateCcw, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { EVENT_KINDS, type EventKindKey } from "@/lib/constants";
import { type DateStr, formatDateLong, inputToMinute, minuteToInput, WEEKDAY_SHORT, weekdayOf } from "@/lib/time";
import { useAction } from "@/hooks/use-action";
import { createEvent, deleteEvent, setOccurrenceCancelled, updateEvent } from "@/server/actions/events";
import type { CalendarEvent, Subject } from "@/server/db/schema";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { Dialog } from "../ui/dialog";
import { Field, Input, Select, Textarea } from "../ui/field";
import { Chips, Segmented } from "../ui/segmented";

export interface EventDefaults {
  kind?: EventKindKey;
  date?: DateStr;
  startMinute?: number;
  endMinute?: number;
}

export function EventDialog({
  open,
  onClose,
  subjects,
  today,
  event,
  occurrence,
  defaults,
}: {
  open: boolean;
  onClose: () => void;
  subjects: Subject[];
  today: DateStr;
  event?: CalendarEvent | null;
  /** Occurrence cliquée dans le calendrier (pour « annuler ce jour-là »). */
  occurrence?: { date: DateStr; cancelled: boolean } | null;
  defaults?: EventDefaults;
}) {
  const { pending, execute } = useAction();
  const [kind, setKind] = useState<EventKindKey>("class");
  const [subjectId, setSubjectId] = useState("");
  const [title, setTitle] = useState("");
  const [location, setLocation] = useState("");
  const [notes, setNotes] = useState("");
  const [recurrence, setRecurrence] = useState<"weekly" | "once">("weekly");
  const [weekdays, setWeekdays] = useState<number[]>([]);
  const [date, setDate] = useState(today);
  const [start, setStart] = useState("08:00");
  const [end, setEnd] = useState("09:00");
  const [parity, setParity] = useState<"all" | "A" | "B">("all");
  const [validFrom, setValidFrom] = useState("");
  const [validUntil, setValidUntil] = useState("");
  const [advanced, setAdvanced] = useState(false);

  useEffect(() => {
    if (!open) return;
    const baseDate = event?.date ?? defaults?.date ?? today;
    const k = (event?.kind ?? defaults?.kind ?? "class") as EventKindKey;
    setKind(k);
    setSubjectId(event?.subjectId ?? "");
    setTitle(event?.title ?? "");
    setLocation(event?.location ?? "");
    setNotes(event?.notes ?? "");
    setRecurrence(event?.recurrence ?? (k === "blocked" ? "once" : "weekly"));
    setWeekdays(event?.weekday != null ? [event.weekday] : [weekdayOf(baseDate)]);
    setDate(baseDate);
    const s = event?.startMinute ?? defaults?.startMinute ?? 8 * 60;
    setStart(minuteToInput(s));
    setEnd(minuteToInput(event?.endMinute ?? defaults?.endMinute ?? Math.min(s + 60, 24 * 60 - 5)));
    setParity(event?.weekParity ?? "all");
    setValidFrom(event?.validFrom ?? "");
    setValidUntil(event?.validUntil ?? "");
    setAdvanced(Boolean(event?.validFrom || event?.validUntil || event?.notes));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, event?.id, occurrence?.date]);

  const pickSubject = (id: string) => {
    const previous = subjects.find((s) => s.id === subjectId)?.name;
    setSubjectId(id);
    const next = subjects.find((s) => s.id === id)?.name;
    // Le titre suit la matière, sauf s'il a été personnalisé.
    if (next && (!title || title === previous)) setTitle(next);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const input = {
      kind,
      title: title || (kind === "blocked" ? "Indisponible" : ""),
      subjectId: kind === "class" ? subjectId || null : null,
      location,
      notes,
      recurrence,
      weekdays,
      date: recurrence === "once" ? date : null,
      startMinute: inputToMinute(start),
      endMinute: inputToMinute(end),
      weekParity: parity,
      validFrom: validFrom || null,
      validUntil: validUntil || null,
    };
    const ok = await execute(() => (event ? updateEvent(event.id, input) : createEvent(input)), {
      success: event ? "Créneau mis à jour" : (n) => (n && n > 1 ? `${n} créneaux ajoutés` : "Créneau ajouté"),
    });
    if (ok) onClose();
  };

  const toggleDay = (d: number) =>
    setWeekdays((current) => (current.includes(d) ? current.filter((x) => x !== d) : [...current, d].sort()));

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={event ? `Modifier : ${event.title}` : "Ajouter à l’emploi du temps"}
      description={occurrence ? <span className="first-letter:uppercase">{formatDateLong(occurrence.date)}</span> : undefined}
      footer={
        <>
          {event ? (
            <Button
              variant="ghost"
              className="mr-auto text-danger hover:text-danger"
              onClick={async () => {
                const msg =
                  event.recurrence === "weekly"
                    ? "Supprimer ce créneau pour toutes les semaines ?"
                    : "Supprimer ce créneau ?";
                if (!confirm(msg)) return;
                if (await execute(() => deleteEvent(event.id), { success: "Créneau supprimé" })) onClose();
              }}
            >
              <Trash2 className="size-4" /> Supprimer
            </Button>
          ) : null}
          <Button variant="ghost" onClick={onClose}>
            Annuler
          </Button>
          <Button variant="primary" type="submit" form="event-form" loading={pending}>
            {event ? "Enregistrer" : "Ajouter"}
          </Button>
        </>
      }
    >
      <form id="event-form" onSubmit={submit} className="flex flex-col gap-5">
        {event && occurrence && event.recurrence === "weekly" ? (
          <div className="flex items-center justify-between gap-3 rounded-xl bg-surface-2 px-3.5 py-2.5 text-[13px]">
            <span className="text-muted">
              {occurrence.cancelled ? "Annulé ce jour-là." : "Pas lieu cette fois-ci ? Le temps libéré sera utilisé."}
            </span>
            <Button
              size="sm"
              loading={pending}
              onClick={() =>
                execute(() => setOccurrenceCancelled(event.id, occurrence.date, !occurrence.cancelled), {
                  success: occurrence.cancelled ? "Créneau rétabli" : "Annulé pour ce jour",
                  onSuccess: onClose,
                })
              }
            >
              {occurrence.cancelled ? <RotateCcw className="size-3.5" /> : <CalendarOff className="size-3.5" />}
              {occurrence.cancelled ? "Rétablir" : "Annuler ce jour-là"}
            </Button>
          </div>
        ) : null}

        <Segmented
          value={kind}
          onChange={setKind}
          className="w-full"
          options={(Object.keys(EVENT_KINDS) as EventKindKey[]).map((k) => ({ value: k, label: EVENT_KINDS[k].label }))}
        />

        {kind === "class" ? (
          <Field label="Matière">
            <Select value={subjectId} onChange={(e) => pickSubject(e.target.value)}>
              <option value="">Autre (sans matière)</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}

        <Field label="Nom">
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={kind === "class" ? "Ex. Mathématiques" : kind === "activity" ? "Ex. Basket, conservatoire, trajet…" : "Ex. Rendez-vous, temps pour moi"}
            maxLength={120}
          />
        </Field>

        <Segmented
          value={recurrence}
          onChange={setRecurrence}
          options={[
            { value: "weekly", label: "Chaque semaine" },
            { value: "once", label: "Une seule fois" },
          ]}
        />

        {recurrence === "weekly" ? (
          <div className="flex flex-col gap-3">
            <Chips value={weekdays} multiple onChange={toggleDay} options={WEEKDAY_SHORT.map((label, i) => ({ value: i, label }))} />
            <Field label="Semaines" group>
              <Segmented
                value={parity}
                onChange={setParity}
                size="sm"
                options={[
                  { value: "all", label: "Toutes" },
                  { value: "A", label: "Semaine A" },
                  { value: "B", label: "Semaine B" },
                ]}
              />
            </Field>
          </div>
        ) : (
          <Field label="Date">
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="max-w-48" />
          </Field>
        )}

        <div className="grid grid-cols-2 gap-3">
          <Field label="Début">
            <Input type="time" step={300} value={start} onChange={(e) => setStart(e.target.value)} />
          </Field>
          <Field label="Fin">
            <Input type="time" step={300} value={end} onChange={(e) => setEnd(e.target.value)} />
          </Field>
        </div>

        {kind !== "blocked" ? (
          <Field label={kind === "class" ? "Salle" : "Lieu"}>
            <Input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Facultatif" maxLength={120} />
          </Field>
        ) : null}

        <button
          type="button"
          onClick={() => setAdvanced((a) => !a)}
          className="flex items-center gap-1.5 self-start text-[13px] font-medium text-muted hover:text-text"
        >
          <ChevronDown className={cn("size-4 transition-transform", advanced && "rotate-180")} />
          Plus d’options
        </button>
        {advanced ? (
          <div className="flex flex-col gap-4">
            {recurrence === "weekly" ? (
              <div className="grid grid-cols-2 gap-3">
                <Field label="À partir du">
                  <Input type="date" value={validFrom} onChange={(e) => setValidFrom(e.target.value)} />
                </Field>
                <Field label="Jusqu’au">
                  <Input type="date" value={validUntil} onChange={(e) => setValidUntil(e.target.value)} />
                </Field>
              </div>
            ) : null}
            <Field label="Notes">
              <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} />
            </Field>
          </div>
        ) : null}
      </form>
    </Dialog>
  );
}
