"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { initialFast, liverGlyCap, mealTimes, muscleGlyCap, simulateDay } from "@/metabolism/day";
import { initialSlow, vatKg } from "@/metabolism/longterm";
import { PRESETS, presetInputs } from "@/metabolism/presets";
import type { OrganId } from "@/metabolism/catalog";
import type { Inputs, Snapshot } from "@/metabolism/types";
import { BodyMap } from "./BodyMap";
import { Band, ChartCard, DayLine, Series } from "./charts";
import { Controls } from "./Controls";
import { buildInsights, Distinctions, InsightList } from "./Insights";
import { LongTermPanel, ReportCard } from "./LongTerm";
import { OrganPanel } from "./OrganPanel";
import { useSimulation } from "./useSimulation";

const HORIZONS = [
  { days: 28, label: "4 weeks" },
  { days: 91, label: "3 months" },
  { days: 182, label: "6 months" },
  { days: 365, label: "1 year" },
  { days: 730, label: "2 years" },
];

const SNAPSHOTS = [
  { day: 0, label: "Day 1" },
  { day: 2, label: "Day 3" },
  { day: 6, label: "Week 1" },
  { day: 13, label: "Week 2" },
  { day: 29, label: "Month 1" },
  { day: 90, label: "Month 3" },
  { day: 181, label: "Month 6" },
  { day: 364, label: "Year 1" },
  { day: 729, label: "Year 2" },
];

function Card({ title, subtitle, children, right }: { title: string; subtitle?: string; children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <section className="rounded-lg p-4 flex flex-col gap-3 min-w-0" style={{ background: "var(--surface-1)", border: "1px solid var(--border)" }}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>
            {title}
          </h2>
          {subtitle && (
            <p className="text-xs mt-0.5" style={{ color: "var(--text-secondary)" }}>
              {subtitle}
            </p>
          )}
        </div>
        {right}
      </div>
      {children}
    </section>
  );
}

function Pill({ active, onClick, children, title }: { active: boolean; onClick: () => void; children: React.ReactNode; title?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-pressed={active}
      className="text-xs px-2.5 py-1 rounded-md whitespace-nowrap"
      style={{
        border: "1px solid var(--border)",
        background: active ? "var(--text-primary)" : "var(--surface-1)",
        color: active ? "var(--page-plane)" : "var(--text-secondary)",
      }}
    >
      {children}
    </button>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-md p-2.5 flex flex-col gap-0.5" style={{ border: "1px solid var(--border)" }}>
      <span className="text-[10px] uppercase tracking-wide" style={{ color: "var(--text-muted)" }}>
        {label}
      </span>
      <span className="text-base font-semibold tabular-nums" style={{ color: "var(--text-primary)" }}>
        {value}
      </span>
      {sub && (
        <span className="text-[11px]" style={{ color: "var(--text-secondary)" }}>
          {sub}
        </span>
      )}
    </div>
  );
}

function dayBands(inputs: Inputs, training: boolean): Band[] {
  const bands: Band[] = [];
  const sleepStart = (inputs.wakeHour - inputs.sleepHours + 24) % 24;
  if (sleepStart + inputs.sleepHours > 24) {
    bands.push({ x1: sleepStart, x2: 24, kind: "sleep" }, { x1: 0, x2: inputs.wakeHour, kind: "sleep" });
  } else if (sleepStart < inputs.wakeHour) {
    bands.push({ x1: sleepStart, x2: inputs.wakeHour, kind: "sleep" });
  } else {
    bands.push({ x1: 0, x2: inputs.wakeHour, kind: "sleep" });
  }
  for (const m of mealTimes(inputs)) bands.push({ x1: m, x2: Math.min(24, m + 0.4), kind: "meal" });
  if (training) {
    const len = (inputs.aerobicSessionsPerWeek > 0 ? inputs.aerobicMinutes / 60 : 0) + (inputs.resistanceSessionsPerWeek > 0 ? 0.75 : 0);
    if (len > 0) bands.push({ x1: inputs.exerciseHour, x2: Math.min(24, inputs.exerciseHour + len), kind: "exercise" });
  }
  return bands;
}

export function MetabolismSimulator() {
  // Open on scenario C vs Typical so the first view is a meaningful contrast.
  const [presetId, setPresetId] = useState<string | null>("C");
  const [inputs, setInputs] = useState<Inputs>(() => presetInputs("C"));
  const [compare, setCompare] = useState<{ label: string; inputs: Inputs } | null>(() => ({ label: "Typical Western", inputs: presetInputs("typical") }));
  const [horizon, setHorizon] = useState(365);
  const [snapDay, setSnapDay] = useState(0);
  const [trainingDay, setTrainingDay] = useState(true);
  const [cursor, setCursor] = useState(8.5);
  const [playing, setPlaying] = useState(false);
  const [organ, setOrgan] = useState<OrganId | null>("liver");

  const set = useCallback(<K extends keyof Inputs>(key: K, value: Inputs[K]) => {
    setInputs((prev) => ({ ...prev, [key]: value }));
    setPresetId(null);
  }, []);

  const applyPreset = (id: string) => {
    setInputs((prev) => ({
      ...presetInputs(id),
      // keep the person's own starting point
      sex: prev.sex,
      age: prev.age,
      heightCm: prev.heightCm,
      weightKg: prev.weightKg,
      bodyFatPct: prev.bodyFatPct,
      baselineInsulinSensitivity: prev.baselineInsulinSensitivity,
      baselineFitness: prev.baselineFitness,
    }));
    setPresetId(id);
  };

  const snapOptions = useMemo(() => SNAPSHOTS.filter((s) => s.day < horizon), [horizon]);
  const captureDays = useMemo(() => snapOptions.map((s) => s.day), [snapOptions]);
  const compareInputs = useMemo(() => (compare ? { ...compare.inputs, ...personOf(inputs) } : null), [compare, inputs]);
  const sim = useSimulation(inputs, compareInputs, horizon, captureDays);

  // Snapshot for the day view: from the long-term run, or the initial state.
  const snapshot: Snapshot = useMemo(() => {
    const found = sim.range?.typical.snapshots.find((s) => s.day === snapDay);
    if (found) return found;
    const slow = initialSlow(inputs);
    return { day: 0, slow, fast: initialFast(slow) };
  }, [sim.range, snapDay, inputs]);

  const hasTraining = inputs.aerobicSessionsPerWeek > 0 || inputs.resistanceSessionsPerWeek > 0;
  const isTraining = trainingDay && hasTraining;
  const dayResult = useMemo(
    () =>
      simulateDay(snapshot.slow, snapshot.fast, inputs, {
        day: snapshot.day,
        aerobic: isTraining && inputs.aerobicSessionsPerWeek > 0,
        resistance: isTraining && inputs.resistanceSessionsPerWeek > 0,
        intakeScale: snapshot.slow.intakeScale,
        record: true,
      }),
    [snapshot, inputs, isTraining],
  );
  const trace = dayResult.trace;
  const point = trace[Math.min(trace.length - 1, Math.max(0, Math.round(cursor * 6)))];
  const bands = useMemo(() => dayBands(inputs, isTraining), [inputs, isTraining]);

  // Playback: 1 simulated hour per second.
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const tickFn = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      setCursor((c) => (c + dt) % 24);
      raf = requestAnimationFrame(tickFn);
    };
    raf = requestAnimationFrame(tickFn);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  const pts = sim.range?.typical.points;
  const startPt = pts?.[0];
  const endPt = pts?.[pts.length - 1];
  const snapPt = pts?.[Math.min(pts.length - 1, snapDay)];
  const insights = useMemo(() => buildInsights(inputs, dayResult.summary, startPt, endPt), [inputs, dayResult.summary, startPt, endPt]);
  const s = dayResult.summary;

  const fuelSeries: Series[] = [
    { key: "carbOx", label: "Carbohydrate", color: "var(--m-carb)" },
    { key: "fatOx", label: "Fat", color: "var(--m-fat)" },
    { key: "ketoneOx", label: "Ketones", color: "var(--m-ketone)" },
    { key: "proteinOx", label: "Protein", color: "var(--m-protein)" },
    ...(inputs.alcoholDrinksPerWeek > 0 ? [{ key: "alcoholOx", label: "Alcohol", color: "var(--m-alcohol)" }] : []),
  ];
  const glySeries: Series[] = [
    { key: "liverGly", label: "Liver", color: "var(--m-carb)" },
    { key: "muscleGly", label: "Muscle", color: "var(--m-ketone)" },
  ];
  const one = (key: string, label: string): Series[] => [{ key, label, color: "var(--m-carb)" }];
  const snapLabel = snapOptions.find((o) => o.day === snapDay)?.label ?? "Day 1";
  const presetName = PRESETS.find((p) => p.id === presetId)?.name ?? "Custom plan";

  return (
    <main className="max-w-[1500px] w-full mx-auto px-4 sm:px-6 py-6 flex flex-col gap-5">
      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h1 className="text-xl font-semibold" style={{ color: "var(--text-primary)" }}>
            Metabolism Simulator
          </h1>
          <Link href="/" className="text-xs underline" style={{ color: "var(--text-muted)" }}>
            ← Usage dashboard
          </Link>
        </div>
        <p className="text-sm max-w-3xl" style={{ color: "var(--text-secondary)" }}>
          Change what you eat, when you eat, how you move, sleep and stress, and watch how glucose, insulin, glycogen, fatty acids and ketones respond
          within a day. Then see how those days compound into body composition, liver fat, insulin sensitivity and lab markers over months.
        </p>
        <p className="text-xs max-w-3xl" style={{ color: "var(--text-muted)" }}>
          Educational model with simplified, illustrative physiology. Not a diagnostic or medical tool. Curves show plausible directions and rough
          magnitudes, not predictions for any individual.
        </p>
      </header>

      {/* Scenario bar */}
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs mr-1" style={{ color: "var(--text-muted)" }}>
            Scenario:
          </span>
          {PRESETS.map((p) => (
            <Pill key={p.id} active={presetId === p.id} onClick={() => applyPreset(p.id)} title={p.description}>
              {p.short}
            </Pill>
          ))}
          {presetId === null && <Pill active onClick={() => {}}>Custom</Pill>}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs" style={{ color: "var(--text-secondary)" }}>
          <span>{PRESETS.find((p) => p.id === presetId)?.description ?? "Your custom settings."}</span>
          <span className="mx-1" style={{ color: "var(--baseline)" }}>
            |
          </span>
          <button type="button" className="underline" onClick={() => setCompare({ label: presetName, inputs })}>
            Pin as comparison
          </button>
          {compare && (
            <>
              <span>
                Comparing with <span style={{ color: "var(--m-fat)" }}>■</span> {compare.label}
              </span>
              <button type="button" className="underline" onClick={() => setCompare(null)}>
                clear
              </button>
            </>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[300px_minmax(0,1fr)] gap-5 items-start">
        {/* Controls */}
        <aside className="rounded-lg p-4 lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto" style={{ background: "var(--surface-1)", border: "1px solid var(--border)" }}>
          <h2 className="text-sm font-semibold mb-1" style={{ color: "var(--text-primary)" }}>
            Inputs you control
          </h2>
          <Controls inputs={inputs} set={set} />
        </aside>

        <div className="flex flex-col gap-5 min-w-0">
          {/* Body + organ */}
          <Card
            title="Inside the body"
            subtitle={`A ${isTraining ? "training" : "rest"} day at ${snapLabel.toLowerCase()} of this plan. Scrub or play through the day, then click an organ.`}
            right={
              <div className="flex flex-wrap gap-1 items-center">
                {snapOptions.map((o) => (
                  <Pill key={o.day} active={snapDay === o.day} onClick={() => setSnapDay(o.day)}>
                    {o.label}
                  </Pill>
                ))}
              </div>
            }
          >
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => setPlaying(!playing)}
                className="text-xs px-3 py-1 rounded-md font-medium"
                style={{ background: "var(--text-primary)", color: "var(--page-plane)" }}
              >
                {playing ? "❚❚ Pause" : "▶ Play day"}
              </button>
              <input
                aria-label="Time of day"
                className="m-range flex-1 min-w-[160px]"
                type="range"
                min={0}
                max={23.99}
                step={1 / 6}
                value={cursor}
                onChange={(e) => {
                  setPlaying(false);
                  setCursor(Number(e.target.value));
                }}
              />
              {hasTraining && (
                <div className="flex gap-1">
                  <Pill active={trainingDay} onClick={() => setTrainingDay(true)}>
                    Training day
                  </Pill>
                  <Pill active={!trainingDay} onClick={() => setTrainingDay(false)}>
                    Rest day
                  </Pill>
                </div>
              )}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-4 items-start">
              <BodyMap
                point={point}
                liverGlyCap={liverGlyCap(snapshot.slow)}
                muscleGlyCap={muscleGlyCap(snapshot.slow)}
                vatKg={vatKg(snapshot.slow)}
                liverFatPct={snapshot.slow.liverFatPct}
                bodyFatPct={(100 * snapshot.slow.fatMassKg) / (snapshot.slow.fatMassKg + snapshot.slow.leanMassKg)}
                selected={organ}
                onSelect={(id) => setOrgan(organ === id ? null : id)}
              />
              <div className="flex flex-col gap-4">
                <OrganPanel
                  id={organ}
                  point={point}
                  ctx={{ liverFatPct: snapshot.slow.liverFatPct, vatKg: vatKg(snapshot.slow), ISp: snapshot.slow.periphIS, ISh: snapshot.slow.hepaticIS }}
                />
                <div className="grid grid-cols-2 gap-2">
                  <Stat label="Mean glucose" value={`${s.meanGlucose.toFixed(0)}`} sub={`peak ${s.peakGlucose.toFixed(0)} · SD ${s.sdGlucose.toFixed(0)} mg/dL`} />
                  <Stat label="Ketones" value={`${s.meanBhb.toFixed(2)} mM`} sub={`${s.hoursInKetosis.toFixed(1)} h ≥ 0.5 mM`} />
                  <Stat label="Fat burned vs eaten" value={`${Math.round(s.fatOxG)} / ${Math.round(s.fatEatenG)} g`} sub="oxidised / dietary" />
                  <Stat label="Fuel flexibility (RER)" value={`${s.rerMin.toFixed(2)}–${s.rerMax.toFixed(2)}`} sub="0.7 all fat · 1.0 all carb" />
                  <Stat label="Energy in / out" value={`${Math.round(s.intakeKcal)} / ${Math.round(s.expenditureKcal)}`} sub="kcal today" />
                  <Stat label="Hunger" value={`${s.meanHunger.toFixed(1)} / 10`} sub={`peak ${s.peakHunger.toFixed(1)} (subjective)`} />
                </div>
              </div>
            </div>
          </Card>

          {/* Within-day dynamics */}
          <Card
            title="Minutes to hours"
            subtitle="The same day as above. Click any chart to move the time cursor. Grey = sleep · yellow = meals · orange = exercise."
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
              <ChartCard title="Blood glucose (mg/dL)" measure="wearable" note="What a CGM would show (minus ~10 min lag).">
                <DayLine data={trace} series={one("glucose", "Glucose")} unit="mg/dL" cursor={cursor} onCursor={setCursor} bands={bands} refs={[{ y: 140, label: "140" }]} />
              </ChartCard>
              <ChartCard title="Insulin (µU/mL)" measure="lab" note="Only the fasting value is measurable in routine care.">
                <DayLine data={trace} series={one("insulin", "Insulin")} unit="µU/mL" digits={1} cursor={cursor} onCursor={setCursor} bands={bands} />
              </ChartCard>
              <ChartCard title="Glucagon (pg/mL)" measure="simulated" note="Rises with fasting, protein and exercise; falls with glucose & insulin.">
                <DayLine data={trace} series={one("glucagon", "Glucagon")} unit="pg/mL" cursor={cursor} onCursor={setCursor} bands={bands} />
              </ChartCard>
              <ChartCard title="Fuel burned (kcal/min)" measure="simulated" legend={fuelSeries} note="Which fuels are being oxidised: metabolic flexibility in action.">
                <DayLine data={trace} series={fuelSeries} unit="kcal/min" digits={2} cursor={cursor} onCursor={setCursor} bands={bands} stacked />
              </ChartCard>
              <ChartCard title="Glycogen stores (g)" measure="simulated" legend={glySeries} note="Liver glycogen buffers blood glucose; it drains in 1–3 days of very low carb.">
                <DayLine data={trace} series={glySeries} unit="g" cursor={cursor} onCursor={setCursor} bands={bands} domain={[0, "auto"]} />
              </ChartCard>
              <ChartCard title="Ketones, BHB (mmol/L)" measure="home" note="≥0.5 mM is nutritional ketosis. A blood ketone meter measures this.">
                <DayLine data={trace} series={one("bhb", "BHB")} unit="mM" digits={2} cursor={cursor} onCursor={setCursor} bands={bands} refs={[{ y: 0.5, label: "0.5" }]} domain={[0, "auto"]} />
              </ChartCard>
              <ChartCard title="Free fatty acids (mmol/L)" measure="simulated" note="Fat released from adipose. Insulin is the brake, exercise the accelerator.">
                <DayLine data={trace} series={one("ffa", "FFA")} unit="mM" digits={2} cursor={cursor} onCursor={setCursor} bands={bands} domain={[0, "auto"]} />
              </ChartCard>
              <ChartCard title="Hunger (0–10)" measure="home" note="Subjective. Ghrelin rises between meals; protein, fibre and ketones damp it.">
                <DayLine data={trace} series={one("hunger", "Hunger")} unit="/10" digits={1} cursor={cursor} onCursor={setCursor} bands={bands} domain={[0, 10]} />
              </ChartCard>
              <ChartCard title="Respiratory exchange ratio" measure="simulated" note="0.7 = burning fat, 1.0 = burning carbs. Measured with indirect calorimetry.">
                <DayLine data={trace} series={one("rer", "RER")} unit="" digits={2} cursor={cursor} onCursor={setCursor} bands={bands} domain={[0.68, 1.02]} />
              </ChartCard>
            </div>
          </Card>

          {/* Long term */}
          <Card
            title="Weeks to years"
            subtitle={sim.computing && !sim.range ? "Simulating…" : `Every day of the horizon is simulated minute by minute, then compounded. The vertical line marks the day shown above.${sim.computing ? " Updating…" : ""}`}
            right={
              <div className="flex flex-wrap gap-1">
                {HORIZONS.map((h) => (
                  <Pill
                    key={h.days}
                    active={horizon === h.days}
                    onClick={() => {
                      setHorizon(h.days);
                      if (snapDay >= h.days) setSnapDay(0);
                    }}
                  >
                    {h.label}
                  </Pill>
                ))}
              </div>
            }
          >
            {sim.range ? (
              <div className="flex flex-col gap-5" style={{ opacity: sim.computing ? 0.6 : 1, transition: "opacity 150ms" }}>
                <LongTermPanel range={sim.range} compare={sim.compareRange} compareLabel={compare?.label ?? ""} cursorDay={snapPt?.day ?? 1} />
                <div className="flex flex-col gap-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wide" style={{ color: "var(--text-muted)" }}>
                    Report card: start vs end of horizon
                  </h3>
                  <ReportCard range={sim.range} compare={sim.compareRange} compareLabel={compare?.label ?? ""} />
                </div>
              </div>
            ) : (
              <div className="h-40 flex items-center justify-center text-sm" style={{ color: "var(--text-muted)" }}>
                Simulating…
              </div>
            )}
          </Card>

          <Card title="What this run is showing" subtitle="Generated from the current simulation.">
            <InsightList items={insights} />
          </Card>

          <Card title="Key distinctions" subtitle="Ideas the model is built to keep apart.">
            <Distinctions />
          </Card>

          <p className="text-[11px] leading-relaxed" style={{ color: "var(--text-muted)" }}>
            Model notes: a minute-level compartment model (gut → portal → liver ↔ blood ↔ muscle / brain; pancreas insulin & glucagon; adipose lipolysis;
            hepatic ketogenesis) runs every simulated day. Slow variables (fat & lean mass, liver fat, visceral fat, insulin sensitivity, fitness,
            keto-adaptation, lipids, HbA1c, beta-cell function) relax toward lifestyle-driven targets with time constants from days to years. Parameters
            are illustrative. See docs/metabolic-simulator.md. {sim.ms > 0 && `Last run ${Math.round(sim.ms)} ms.`}
          </p>
        </div>
      </div>
    </main>
  );
}

function personOf(i: Inputs) {
  return {
    sex: i.sex,
    age: i.age,
    heightCm: i.heightCm,
    weightKg: i.weightKg,
    bodyFatPct: i.bodyFatPct,
    baselineInsulinSensitivity: i.baselineInsulinSensitivity,
    baselineFitness: i.baselineFitness,
  };
}
