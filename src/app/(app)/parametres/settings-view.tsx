"use client";

import { Dumbbell, Link2, LogOut, Plus, RotateCcw, Star, Trash2, Wand2, X } from "lucide-react";
import { signOut } from "@/app/connexion/actions";
import { type ReactNode, useMemo, useState } from "react";
import { EventDialog } from "@/components/calendar/event-dialog";
import { PageHeader } from "@/components/shell/page-header";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Switch } from "@/components/ui/checkbox";
import { cn } from "@/components/ui/cn";
import { Field, Input, Select } from "@/components/ui/field";
import { Chips, Segmented } from "@/components/ui/segmented";
import { useAction } from "@/hooks/use-action";
import {
  addDays,
  type DateStr,
  formatDuration,
  formatMinute,
  type Interval,
  inputToMinute,
  minuteToInput,
  startOfWeek,
  WEEKDAY_LABELS,
  WEEKDAY_SHORT,
  weekParity,
} from "@/lib/time";
import { loadDemoData, resetAllData, updatePreferences, updateProfile } from "@/server/actions/settings";
import type { CalendarEvent, Preferences, Subject } from "@/server/db/schema";
import { SubjectDialog } from "./subject-dialog";
import { EcoleDirecteCard } from "@/components/school/ecoledirecte-card";
import type { SchoolConnectionView } from "@/server/queries";

type EditablePrefs = Omit<Preferences, "userId" | "timezone">;

const minutesOptions = (values: number[]) => values.map((m) => ({ value: m, label: m === 0 ? "Aucune" : formatDuration(m) }));

export function SettingsView({
  user,
  prefs: initialPrefs,
  subjects,
  activities,
  today,
  connection,
  hasManualClasses,
}: {
  user: { name: string; level: string | null; username: string };
  prefs: Preferences;
  subjects: Subject[];
  activities: CalendarEvent[];
  today: DateStr;
  connection: SchoolConnectionView | null;
  hasManualClasses: boolean;
}) {
  const { pending, execute } = useAction();
  const username = user.username;
  const [name, setName] = useState(user.name);
  const [level, setLevel] = useState(user.level ?? "");
  const [prefs, setPrefs] = useState<EditablePrefs>(initialPrefs);
  const [subjectDialog, setSubjectDialog] = useState<{ subject: Subject | null } | null>(null);
  const [activityDialog, setActivityDialog] = useState<{ event: CalendarEvent | null } | null>(null);

  const set = <K extends keyof EditablePrefs>(key: K, value: EditablePrefs[K]) => setPrefs((p) => ({ ...p, [key]: value }));

  const prefsDirty = useMemo(() => {
    const keys = Object.keys(prefs) as (keyof EditablePrefs)[];
    return keys.some((k) => JSON.stringify(prefs[k]) !== JSON.stringify(initialPrefs[k]));
  }, [prefs, initialPrefs]);
  const profileDirty = name !== user.name || level !== (user.level ?? "");
  const dirty = prefsDirty || profileDirty;

  const save = async () => {
    if (profileDirty) {
      await execute(() => updateProfile({ name, level: level || null }), { success: prefsDirty ? undefined : "Profil enregistré" });
    }
    if (prefsDirty) {
      await execute(() => updatePreferences(prefs), {
        success: "Préférences enregistrées · planning mis à jour",
      });
    }
  };

  const currentParity = weekParity(today, prefs.weekAReference);

  return (
    <>
      <PageHeader title="Paramètres" subtitle="Ton rythme, tes disponibilités et tes objectifs. Tout reste modifiable à tout moment." />

      <div className="flex flex-col gap-6 pb-20">
        <Section title="Profil">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Prénom">
              <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
            </Field>
            <Field label="Classe">
              <Input value={level} onChange={(e) => setLevel(e.target.value)} placeholder="Ex. Première" maxLength={40} />
            </Field>
          </div>
        </Section>

        <Section id="rythme" title="Rythme de travail" description="Cadence vise ta durée cible et ne dépasse jamais le maximum.">
          <div className="grid gap-5 sm:grid-cols-3">
            <Field label="Cible en semaine">
              <Select value={prefs.dailyTargetWeekday} onChange={(e) => set("dailyTargetWeekday", Number(e.target.value))}>
                {minutesOptions([0, 30, 45, 60, 75, 90, 120, 150, 180, 240]).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </Select>
            </Field>
            <Field label="Cible le week-end">
              <Select value={prefs.dailyTargetWeekend} onChange={(e) => set("dailyTargetWeekend", Number(e.target.value))}>
                {minutesOptions([0, 30, 60, 90, 120, 150, 180, 240, 300]).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </Select>
            </Field>
            <Field label="Maximum par jour">
              <Select value={prefs.dailyMaxMinutes} onChange={(e) => set("dailyMaxMinutes", Number(e.target.value))}>
                {minutesOptions([60, 90, 120, 150, 180, 210, 240, 300, 360, 420]).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </Select>
            </Field>
          </div>

          <Field label="Durée des sessions" className="mt-5" group>
            <Chips
              value={prefs.sessionMinutes}
              onChange={(v) => {
                set("sessionMinutes", v);
                set("minSessionMinutes", Math.min(prefs.minSessionMinutes, v));
              }}
              options={[
                { value: 25, label: "Courtes · 25 min" },
                { value: 45, label: "Moyennes · 45 min" },
                { value: 60, label: "Longues · 1 h" },
                { value: 90, label: "Très longues · 1 h 30" },
              ]}
            />
          </Field>

          <div className="mt-5 grid gap-5 sm:grid-cols-3">
            <Field label="Session minimale" hint="En dessous, un créneau est ignoré.">
              <Select value={prefs.minSessionMinutes} onChange={(e) => set("minSessionMinutes", Number(e.target.value))}>
                {minutesOptions([10, 15, 20, 25, 30, 45].filter((m) => m <= prefs.sessionMinutes)).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </Select>
            </Field>
            <Field label="Pause entre deux sessions">
              <Select value={prefs.breakMinutes} onChange={(e) => set("breakMinutes", Number(e.target.value))}>
                {minutesOptions([0, 5, 10, 15, 20, 30]).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </Select>
            </Field>
            <Field label="Battement après un cours" hint="Trajet, goûter, décompression.">
              <Select value={prefs.bufferMinutes} onChange={(e) => set("bufferMinutes", Number(e.target.value))}>
                {minutesOptions([0, 10, 15, 20, 30, 45, 60]).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </Select>
            </Field>
          </div>

          <div className="mt-5 grid gap-5 sm:grid-cols-2">
            <Field label="Moment préféré" group>
              <Segmented
                value={prefs.preferredPeriod}
                onChange={(v) => set("preferredPeriod", v)}
                options={[
                  { value: "early", label: "Dès que possible" },
                  { value: "late", label: "Plutôt le soir" },
                ]}
              />
            </Field>
            <Field label="Jours de repos" group>
              <Chips
                value={prefs.restDays}
                multiple
                onChange={(d) => set("restDays", prefs.restDays.includes(d) ? prefs.restDays.filter((x) => x !== d) : [...prefs.restDays, d].sort())}
                options={WEEKDAY_SHORT.map((label, i) => ({ value: i, label }))}
              />
            </Field>
          </div>

          <div className="mt-5 grid gap-5 sm:grid-cols-2">
            <Field label="Horizon de planification">
              <Select value={prefs.horizonDays} onChange={(e) => set("horizonDays", Number(e.target.value))}>
                {[7, 10, 14, 21, 28].map((d) => <option key={d} value={d}>{d} jours</option>)}
              </Select>
            </Field>
            <div className="flex items-center justify-between gap-4 rounded-xl bg-surface-2 px-4 py-3">
              <div>
                <p className="text-sm font-medium">Replanification automatique</p>
                <p className="text-xs text-muted">Après chaque changement.</p>
              </div>
              <Switch checked={prefs.autoReplan} onChange={(v) => set("autoReplan", v)} label="Replanification automatique" />
            </div>
          </div>
        </Section>

        <Section id="disponibilites" title="Disponibilités" description="Les moments où tu acceptes de travailler. Tes cours et activités en sont retirés automatiquement.">
          <AvailabilityEditor value={prefs.availability} restDays={prefs.restDays} onChange={(v) => set("availability", v)} />
        </Section>

        <Section
          title="Matières et objectifs"
          description="Les matières prioritaires passent en premier ; l’objectif hebdomadaire réserve du temps en plus quand c’est possible."
          action={
            <Button size="sm" onClick={() => setSubjectDialog({ subject: null })}>
              <Plus className="size-3.5" /> Matière
            </Button>
          }
        >
          <ul className="-mx-2 divide-y divide-border">
            {subjects.map((s) => (
              <li key={s.id}>
                <button type="button" onClick={() => setSubjectDialog({ subject: s })} className="flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left transition-colors hover:bg-surface-2">
                  <span className="size-3 rounded-full" style={{ background: s.color }} />
                  <span className="flex-1 text-sm font-medium">{s.name}</span>
                  {s.weight === 2 ? (
                    <Badge tone="accent">
                      <Star className="size-3 fill-current" /> Prioritaire
                    </Badge>
                  ) : null}
                  <span className="w-20 text-right text-xs text-muted">{s.weeklyGoalMinutes ? `${formatDuration(s.weeklyGoalMinutes)}/sem.` : ""}</span>
                </button>
              </li>
            ))}
          </ul>
        </Section>

        <Section
          title="Activités personnelles"
          description="Sport, musique, trajets, job, temps pour toi… Cadence ne place jamais de travail dessus."
          action={
            <Button size="sm" onClick={() => setActivityDialog({ event: null })}>
              <Plus className="size-3.5" /> Activité
            </Button>
          }
        >
          {activities.length === 0 ? (
            <p className="text-sm text-muted">Aucune activité pour l’instant.</p>
          ) : (
            <ul className="-mx-2 divide-y divide-border">
              {activities.map((a) => (
                <li key={a.id}>
                  <button type="button" onClick={() => setActivityDialog({ event: a })} className="flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left transition-colors hover:bg-surface-2">
                    <Dumbbell className="size-4 text-subtle" />
                    <span className="flex-1 truncate text-sm font-medium">{a.title}</span>
                    <span className="text-xs text-muted">
                      {a.recurrence === "weekly" ? `${WEEKDAY_LABELS[a.weekday ?? 0]}` : a.date} · {formatMinute(a.startMinute)} – {formatMinute(a.endMinute)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section title="Emploi du temps">
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Cette semaine est une…" hint="Pour les cours qui n’ont lieu qu’une semaine sur deux." group>
              <Segmented
                value={currentParity}
                onChange={(p) => {
                  if (p === currentParity) return;
                  // Décale la référence d'une semaine pour inverser A et B.
                  const monday = startOfWeek(today);
                  set("weekAReference", p === "A" ? monday : addDays(monday, -7));
                }}
                options={[
                  { value: "A", label: "Semaine A" },
                  { value: "B", label: "Semaine B" },
                ]}
              />
            </Field>
            <Field label="Heures affichées dans le calendrier" group>
              <div className="flex items-center gap-2">
                <Select aria-label="Heure de début" value={prefs.calendarStartHour} onChange={(e) => set("calendarStartHour", Number(e.target.value))}>
                  {Array.from({ length: 13 }, (_, h) => <option key={h} value={h}>{h}h</option>)}
                </Select>
                <span className="text-subtle">→</span>
                <Select aria-label="Heure de fin" value={prefs.calendarEndHour} onChange={(e) => set("calendarEndHour", Number(e.target.value))}>
                  {Array.from({ length: 12 }, (_, i) => i + 13).map((h) => <option key={h} value={h}>{h}h</option>)}
                </Select>
              </div>
            </Field>
          </div>
        </Section>

        <Section id="ent" title="Connexion à l’ENT" description="Récupère automatiquement ton emploi du temps, tes devoirs et tes contrôles.">
          <div className="flex flex-col gap-3">
            <EcoleDirecteCard connection={connection} hasManualClasses={hasManualClasses} />
            <div className="flex items-center gap-3 rounded-xl border border-border px-4 py-3.5 opacity-70">
              <div className="grid size-9 place-items-center rounded-xl bg-surface-2 text-subtle">
                <Link2 className="size-4" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">Pronote</p>
                <p className="truncate text-xs text-muted">Identifiants, QR code ou ENT régional</p>
              </div>
              <Badge>Bientôt</Badge>
            </div>
          </div>
          <p className="mt-3 text-xs text-subtle">
            École Directe n’a pas d’API officielle : Cadence utilise la même connexion que le site. Si l’éditeur la modifie, la
            synchronisation peut s’interrompre ; tes données saisies à la main restent toujours disponibles.
          </p>
        </Section>

        <Section title="Données">
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => execute(() => loadDemoData(), { success: "Exemple chargé : emploi du temps, activités et devoirs" })} loading={pending}>
              <Wand2 className="size-4" /> Charger un exemple
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                if (confirm("Effacer toutes tes données (emploi du temps, tâches, réglages, connexion École Directe) ? Ton compte est conservé. C’est définitif.")) execute(() => resetAllData());
              }}
            >
              <Trash2 className="size-4" /> Tout effacer
            </Button>
          </div>
        </Section>

        <Section title="Compte">
          <p className="mb-3 text-sm text-muted">
            Connecté en tant que <b className="text-text">{username}</b>
          </p>
          <form action={signOut}>
            <Button type="submit">
              <LogOut className="size-4" /> Se déconnecter
            </Button>
          </form>
        </Section>
      </div>

      {/* Barre d'enregistrement */}
      <div
        className={cn(
          "fixed inset-x-0 bottom-[calc(64px+env(safe-area-inset-bottom))] z-20 flex justify-center px-4 transition-all duration-300 md:bottom-6 md:pl-60",
          dirty ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-4 opacity-0",
        )}
      >
        <div className="flex items-center gap-3 rounded-2xl border border-border bg-surface py-2 pr-2 pl-4 shadow-lg">
          <span className="text-sm text-muted">Modifications non enregistrées</span>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setPrefs(initialPrefs);
              setName(user.name);
              setLevel(user.level ?? "");
            }}
          >
            <RotateCcw className="size-3.5" /> Annuler
          </Button>
          <Button size="sm" variant="primary" onClick={save} loading={pending}>
            Enregistrer
          </Button>
        </div>
      </div>

      <SubjectDialog open={subjectDialog !== null} onClose={() => setSubjectDialog(null)} subject={subjectDialog?.subject ?? null} usedColors={subjects.map((s) => s.color)} />
      <EventDialog
        open={activityDialog !== null}
        onClose={() => setActivityDialog(null)}
        event={activityDialog?.event}
        defaults={{ kind: "activity", startMinute: 18 * 60, endMinute: 19 * 60 }}
        subjects={subjects}
        today={today}
      />
    </>
  );
}

function Section({ id, title, description, action, children }: { id?: string; title: string; description?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <Card id={id} className="scroll-mt-6 p-5 sm:p-6">
      <div className="mb-5 flex items-start justify-between gap-4">
        <div>
          <h2 className="text-[15px] font-semibold tracking-tight">{title}</h2>
          {description ? <p className="mt-0.5 text-[13px] text-muted">{description}</p> : null}
        </div>
        {action}
      </div>
      {children}
    </Card>
  );
}

function AvailabilityEditor({ value, restDays, onChange }: { value: Interval[][]; restDays: number[]; onChange: (v: Interval[][]) => void }) {
  const update = (day: number, ranges: Interval[]) => onChange(value.map((r, i) => (i === day ? ranges : r)));
  return (
    <div className="flex flex-col divide-y divide-border">
      {WEEKDAY_LABELS.map((label, day) => {
        const ranges = value[day] ?? [];
        const rest = restDays.includes(day);
        return (
          <div key={label} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-start">
            <span className={cn("w-24 shrink-0 pt-2 text-sm font-medium", rest && "text-subtle")}>{label}</span>
            <div className="flex flex-1 flex-wrap items-center gap-2">
              {rest ? <span className="pt-1.5 text-sm text-subtle">Jour de repos</span> : null}
              {!rest && ranges.length === 0 ? <span className="pt-1.5 text-sm text-subtle">Pas de travail</span> : null}
              {!rest &&
                ranges.map((r, i) => (
                  <div key={i} className="flex items-center gap-1 rounded-xl border border-border bg-surface-2/50 py-1 pr-1 pl-2">
                    <input
                      type="time"
                      step={300}
                      value={minuteToInput(r.start)}
                      onChange={(e) => update(day, ranges.map((x, j) => (j === i ? { ...x, start: inputToMinute(e.target.value) } : x)))}
                      className="bg-transparent text-sm tabular-nums outline-none"
                      aria-label={`${label} début`}
                    />
                    <span className="text-subtle">–</span>
                    <input
                      type="time"
                      step={300}
                      value={minuteToInput(r.end)}
                      onChange={(e) => update(day, ranges.map((x, j) => (j === i ? { ...x, end: inputToMinute(e.target.value) } : x)))}
                      className="bg-transparent text-sm tabular-nums outline-none"
                      aria-label={`${label} fin`}
                    />
                    <button type="button" onClick={() => update(day, ranges.filter((_, j) => j !== i))} className="grid size-6 place-items-center rounded-md text-subtle hover:bg-surface-3 hover:text-text" aria-label="Retirer la plage">
                      <X className="size-3.5" />
                    </button>
                  </div>
                ))}
              {!rest ? (
                <button
                  type="button"
                  onClick={() => {
                    const last = ranges[ranges.length - 1];
                    const start = last ? Math.min(last.end + 60, 22 * 60) : 17 * 60;
                    update(day, [...ranges, { start, end: Math.min(start + 120, 23 * 60 + 55) }]);
                  }}
                  className="flex h-9 items-center gap-1 rounded-xl px-2.5 text-[13px] font-medium text-muted hover:bg-surface-2 hover:text-text"
                >
                  <Plus className="size-3.5" /> Plage
                </button>
              ) : null}
            </div>
          </div>
        );
      })}
    </div>
  );
}
