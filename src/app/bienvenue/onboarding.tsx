"use client";

import { ArrowLeft, ArrowRight, Check, GraduationCap, Plus, Sparkles, Star, Wand2 } from "lucide-react";
import { useState } from "react";
import { Logo } from "@/components/shell/nav";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { Input } from "@/components/ui/field";
import { Chips } from "@/components/ui/segmented";
import { useAction } from "@/hooks/use-action";
import { SUBJECT_COLORS, SUGGESTED_SUBJECTS } from "@/lib/constants";
import { type DateStr, formatDuration, type Interval } from "@/lib/time";
import { completeOnboarding } from "@/server/actions/settings";

interface SubjectChoice {
  name: string;
  color: string;
  weight: number;
  weeklyGoalMinutes: number;
}

const LEVELS = ["6e", "5e", "4e", "3e", "Seconde", "Première", "Terminale", "Supérieur"];
const STEPS = ["Toi", "Matières", "Priorités", "Rythme", "C’est parti"];

const SESSION_STYLES = {
  25: { label: "Courtes", detail: "25 min, pause 5 min", break: 5, min: 15 },
  45: { label: "Moyennes", detail: "45 min, pause 10 min", break: 10, min: 20 },
  60: { label: "Longues", detail: "1 h, pause 15 min", break: 15, min: 25 },
} as const;

export function Onboarding({
  availability,
  weekAReference,
  defaultName = "",
  schoolConnected = false,
}: {
  availability: Interval[][];
  weekAReference: DateStr;
  defaultName?: string;
  /** Connecté avec École Directe : la dernière étape lance l'import au lieu de proposer de connecter. */
  schoolConnected?: boolean;
}) {
  const { pending, execute } = useAction();
  const [step, setStep] = useState(0);
  const [name, setName] = useState(defaultName);
  const [level, setLevel] = useState<string | null>(null);
  const [subjects, setSubjects] = useState<SubjectChoice[]>(
    SUGGESTED_SUBJECTS.slice(0, 7).map((s) => ({ ...s, weight: 1, weeklyGoalMinutes: 0 })),
  );
  const [custom, setCustom] = useState("");
  const [weekday, setWeekday] = useState(90);
  const [weekend, setWeekend] = useState(120);
  const [period, setPeriod] = useState<"early" | "late">("early");
  const [sessionStyle, setSessionStyle] = useState<25 | 45 | 60>(45);
  const [restDay, setRestDay] = useState<number | null>(null);

  const has = (n: string) => subjects.some((s) => s.name === n);
  const toggleSubject = (n: string) => {
    if (has(n)) setSubjects(subjects.filter((s) => s.name !== n));
    else {
      const suggested = SUGGESTED_SUBJECTS.find((s) => s.name === n);
      const color = suggested?.color ?? SUBJECT_COLORS.find((c) => !subjects.some((s) => s.color === c)) ?? SUBJECT_COLORS[0];
      setSubjects([...subjects, { name: n, color, weight: 1, weeklyGoalMinutes: 0 }]);
    }
  };
  const patch = (n: string, p: Partial<SubjectChoice>) => setSubjects(subjects.map((s) => (s.name === n ? { ...s, ...p } : s)));

  const finish = (demo: boolean, connectSchool = false) => {
    const style = SESSION_STYLES[sessionStyle];
    execute(() =>
      completeOnboarding({
        name,
        level,
        subjects,
        demo,
        connectSchool,
        preferences: {
          availability,
          weekAReference,
          dailyTargetWeekday: weekday,
          dailyTargetWeekend: weekend,
          dailyMaxMinutes: Math.max(120, Math.ceil((Math.max(weekday, weekend) * 1.6) / 30) * 30),
          sessionMinutes: sessionStyle,
          minSessionMinutes: style.min,
          breakMinutes: style.break,
          preferredPeriod: period,
          restDays: restDay === null ? [] : [restDay],
        },
      }),
    );
  };

  const canContinue = step !== 1 || subjects.length > 0;

  return (
    <div className="flex min-h-dvh flex-col items-center px-4 pt-8 pb-10 sm:pt-14">
      <Logo />
      <div className="mt-8 flex items-center gap-1.5" aria-label={`Étape ${step + 1} sur ${STEPS.length}`}>
        {STEPS.map((label, i) => (
          <div key={label} className={cn("h-1.5 rounded-full transition-all duration-300", i === step ? "w-8 bg-accent" : i < step ? "w-4 bg-accent/50" : "w-4 bg-surface-3")} />
        ))}
      </div>

      <div key={step} className="mt-8 w-full max-w-xl animate-pop-in">
        {step === 0 ? (
          <Step title="Salut ! On fait connaissance ?" subtitle="Cadence organise ton travail scolaire à ta place : tu n’auras plus à te demander quoi faire, ni quand.">
            <label className="flex flex-col gap-2">
              <span className="text-sm font-medium">Comment tu t’appelles ?</span>
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ton prénom" autoFocus maxLength={60} className="h-12 text-base" />
            </label>
            <div className="mt-6 flex flex-col gap-2">
              <span className="text-sm font-medium">En quelle classe es-tu ?</span>
              <Chips value={level} onChange={(v) => setLevel(v === level ? null : v)} options={LEVELS.map((l) => ({ value: l, label: l }))} />
            </div>
          </Step>
        ) : null}

        {step === 1 ? (
          <Step title="Quelles sont tes matières ?" subtitle="Tu pourras en ajouter ou en retirer plus tard.">
            <div className="flex flex-wrap gap-2">
              {[...SUGGESTED_SUBJECTS.map((s) => s.name), ...subjects.filter((s) => !SUGGESTED_SUBJECTS.some((x) => x.name === s.name)).map((s) => s.name)].map((n) => {
                const chosen = subjects.find((s) => s.name === n);
                return (
                  <button
                    key={n}
                    type="button"
                    onClick={() => toggleSubject(n)}
                    aria-pressed={Boolean(chosen)}
                    style={chosen ? ({ "--c": chosen.color } as React.CSSProperties) : undefined}
                    className={cn(
                      "flex h-10 items-center gap-2 rounded-xl border px-3.5 text-sm font-medium transition-all active:scale-95",
                      chosen ? "tint border-c text-c" : "border-border bg-surface text-muted hover:text-text",
                    )}
                  >
                    {chosen ? <Check className="size-4" strokeWidth={2.5} /> : <Plus className="size-4" />}
                    {n}
                  </button>
                );
              })}
            </div>
            <form
              className="mt-5 flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                const n = custom.trim();
                if (n && !has(n)) toggleSubject(n);
                setCustom("");
              }}
            >
              <Input value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="Autre matière (ex. Latin, Arts plastiques…)" maxLength={60} />
              <Button type="submit" disabled={!custom.trim()}>
                Ajouter
              </Button>
            </form>
          </Step>
        ) : null}

        {step === 2 ? (
          <Step
            title="Où veux-tu mettre le paquet ?"
            subtitle="Touche l’étoile des matières que tu veux privilégier, et choisis combien de temps tu veux leur consacrer chaque semaine (devoirs compris)."
          >
            <ul className="flex flex-col gap-2">
              {subjects.map((s) => (
                <li key={s.name} className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-surface px-3 py-2.5">
                  <button
                    type="button"
                    onClick={() => patch(s.name, { weight: s.weight === 2 ? 1 : 2 })}
                    aria-pressed={s.weight === 2}
                    aria-label={`Privilégier ${s.name}`}
                    className={cn("grid size-8 place-items-center rounded-lg transition-colors", s.weight === 2 ? "text-warning" : "text-subtle hover:text-muted")}
                  >
                    <Star className={cn("size-[18px]", s.weight === 2 && "fill-current")} />
                  </button>
                  <span className="size-2.5 rounded-full" style={{ background: s.color }} />
                  <span className="min-w-0 flex-1 text-sm font-medium">{s.name}</span>
                  <select
                    value={s.weeklyGoalMinutes}
                    onChange={(e) => patch(s.name, { weeklyGoalMinutes: Number(e.target.value) })}
                    className="h-8 rounded-lg border border-border bg-surface-2 px-2 text-[13px] text-muted outline-none"
                    aria-label={`Temps par semaine en ${s.name}`}
                  >
                    {[0, 60, 120, 180, 240, 300].map((m) => (
                      <option key={m} value={m}>
                        {m === 0 ? "Selon les devoirs" : `${formatDuration(m)} / semaine`}
                      </option>
                    ))}
                  </select>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-[13px] text-subtle">Les autres matières ne sont pas oubliées : leurs devoirs et contrôles sont toujours planifiés.</p>
          </Step>
        ) : null}

        {step === 3 ? (
          <Step title="Ton rythme" subtitle="Pour que le planning soit réaliste et ne te surcharge pas.">
            <div className="flex flex-col gap-6">
              <Question label="Combien de temps veux-tu travailler par jour, en semaine ?">
                <Chips value={weekday} onChange={setWeekday} options={[30, 45, 60, 90, 120, 150].map((m) => ({ value: m, label: formatDuration(m) }))} />
              </Question>
              <Question label="Et le week-end ?">
                <Chips value={weekend} onChange={setWeekend} options={[0, 60, 120, 180, 240].map((m) => ({ value: m, label: m === 0 ? "Pas du tout" : formatDuration(m) }))} />
              </Question>
              <Question label="Après les cours, tu préfères…">
                <Chips
                  value={period}
                  onChange={setPeriod}
                  options={[
                    { value: "early", label: "T’y mettre tout de suite" },
                    { value: "late", label: "Travailler plutôt le soir" },
                  ]}
                />
              </Question>
              <Question label="Des sessions courtes ou longues ?">
                <div className="grid grid-cols-3 gap-2">
                  {([25, 45, 60] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setSessionStyle(m)}
                      aria-pressed={sessionStyle === m}
                      className={cn(
                        "rounded-xl border px-3 py-3 text-left transition-all",
                        sessionStyle === m ? "border-accent bg-[color-mix(in_oklab,var(--accent)_8%,var(--surface))]" : "border-border bg-surface hover:border-border-strong",
                      )}
                    >
                      <p className={cn("text-sm font-semibold", sessionStyle === m && "text-accent")}>{SESSION_STYLES[m].label}</p>
                      <p className="text-xs text-muted">{SESSION_STYLES[m].detail}</p>
                    </button>
                  ))}
                </div>
              </Question>
              <Question label="Un jour sans travail du tout ?">
                <Chips
                  value={restDay ?? -1}
                  onChange={(v) => setRestDay(v === -1 ? null : v)}
                  options={[
                    { value: -1, label: "Non" },
                    { value: 5, label: "Samedi" },
                    { value: 6, label: "Dimanche" },
                  ]}
                />
              </Question>
            </div>
          </Step>
        ) : null}

        {step === 4 ? (
          <Step title={name ? `Tout est prêt, ${name} !` : "Tout est prêt !"} subtitle="Dernière question : comment veux-tu commencer ?">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <StartCard
                  icon={<GraduationCap className="size-5" />}
                  title={schoolConnected ? "Importer depuis École Directe" : "Avec École Directe"}
                  text={
                    schoolConnected
                      ? "Ton emploi du temps, tes devoirs et tes contrôles arrivent de ton compte, et ton planning se construit tout seul."
                      : "Tu connectes ton compte : ton emploi du temps, tes devoirs et tes contrôles sont importés, et ton planning se construit tout seul."
                  }
                  onClick={() => finish(false, !schoolConnected)}
                  disabled={pending}
                  highlight
                />
              </div>
              <StartCard
                icon={<Wand2 className="size-5" />}
                title="Avec un exemple"
                text="Un emploi du temps, des activités et quelques devoirs pour voir Cadence planifier. Tu pourras tout modifier."
                onClick={() => finish(true)}
                disabled={pending}
              />
              <StartCard
                icon={<Sparkles className="size-5" />}
                title="Partir de zéro"
                text="Tu saisis toi-même ton emploi du temps et tes devoirs. Le planning se construit au fur et à mesure."
                onClick={() => finish(false)}
                disabled={pending}
              />
            </div>
            {pending ? <p className="mt-4 text-center text-sm text-muted">Construction de ton planning…</p> : null}
          </Step>
        ) : null}

        {step < 4 ? (
          <div className="mt-8 flex items-center justify-between">
            <Button variant="ghost" onClick={() => setStep(step - 1)} className={cn(step === 0 && "invisible")}>
              <ArrowLeft className="size-4" /> Retour
            </Button>
            <Button variant="primary" size="lg" onClick={() => setStep(step + 1)} disabled={!canContinue}>
              Continuer <ArrowRight className="size-4" />
            </Button>
          </div>
        ) : (
          <div className="mt-8">
            <Button variant="ghost" onClick={() => setStep(3)}>
              <ArrowLeft className="size-4" /> Retour
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

function Step({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <section>
      <h1 className="text-[28px] leading-tight font-semibold tracking-[-0.02em] sm:text-[32px]">{title}</h1>
      <p className="mt-2 mb-8 text-[15px] leading-relaxed text-muted">{subtitle}</p>
      {children}
    </section>
  );
}

function Question({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2.5">
      <span className="text-sm font-medium">{label}</span>
      {children}
    </div>
  );
}

function StartCard({ icon, title, text, onClick, disabled, highlight }: { icon: React.ReactNode; title: string; text: string; onClick: () => void; disabled?: boolean; highlight?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "flex flex-col items-start gap-3 rounded-2xl border p-5 text-left shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md disabled:pointer-events-none disabled:opacity-60",
        highlight ? "border-accent bg-[color-mix(in_oklab,var(--accent)_6%,var(--surface))]" : "border-border bg-surface",
      )}
    >
      <div className={cn("grid size-10 place-items-center rounded-xl", highlight ? "bg-accent text-accent-fg" : "bg-surface-2 text-muted")}>{icon}</div>
      <div>
        <p className="font-semibold">{title}</p>
        <p className="mt-1 text-[13px] leading-relaxed text-muted">{text}</p>
      </div>
    </button>
  );
}
