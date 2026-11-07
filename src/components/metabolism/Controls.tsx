"use client";

import { useEffect, useState, type ReactNode } from "react";
import { GRAMS_ETHANOL_PER_DRINK } from "@/metabolism/day";
import { estimateMaintenance } from "@/metabolism/longterm";
import type { Inputs } from "@/metabolism/types";

type SetInput = <K extends keyof Inputs>(key: K, value: Inputs[K]) => void;

const fmtHour = (h: number) => {
  const hh = Math.floor(h) % 24;
  const mm = Math.round((h - Math.floor(h)) * 60);
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
};

function Slider({
  label,
  value,
  min,
  max,
  step,
  onChange,
  format,
  hint,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
  format?: (v: number) => string;
  hint?: string;
}) {
  const id = `s-${label.replace(/\W+/g, "-").toLowerCase()}`;
  return (
    <div className="flex flex-col gap-0.5">
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="text-xs" style={{ color: "var(--text-secondary)" }} title={hint}>
          {label}
        </label>
        <span className="text-xs font-medium tabular-nums" style={{ color: "var(--text-primary)" }}>
          {format ? format(value) : value}
        </span>
      </div>
      <input
        id={id}
        className="m-range"
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  );
}

function Group({
  title,
  children,
  defaultOpen = true,
  collapseOnMobile = true,
}: {
  title: string;
  children: ReactNode;
  defaultOpen?: boolean;
  collapseOnMobile?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  // On narrow screens the controls sit above the body view; collapse all but
  // the first group so the visualisation isn't pushed far down the page.
  useEffect(() => {
    if (!collapseOnMobile) return;
    const narrow = typeof window !== "undefined" && window.matchMedia("(max-width: 1023px)").matches;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time layout adjustment after mount
    if (narrow) setOpen(false);
  }, [collapseOnMobile]);
  return (
    <div className="flex flex-col gap-2 pt-3" style={{ borderTop: "1px solid var(--border)" }}>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-left"
        style={{ color: "var(--text-muted)" }}
        aria-expanded={open}
      >
        {title}
        <span aria-hidden>{open ? "−" : "+"}</span>
      </button>
      {open && <div className="flex flex-col gap-2.5">{children}</div>}
    </div>
  );
}

function MacroBar({ inputs }: { inputs: Inputs }) {
  const c = inputs.carbsG * 4;
  const p = inputs.proteinG * 4;
  const f = inputs.fatG * 9;
  const a = (inputs.alcoholDrinksPerWeek / 7) * GRAMS_ETHANOL_PER_DRINK * 7;
  const total = c + p + f + a;
  const parts = [
    { k: "Carbs", v: c, color: "var(--m-carb)" },
    { k: "Protein", v: p, color: "var(--m-protein)" },
    { k: "Fat", v: f, color: "var(--m-fat)" },
    { k: "Alcohol", v: a, color: "var(--m-alcohol)" },
  ].filter((x) => x.v > 0);
  const maint = estimateMaintenance(inputs);
  const diff = total - maint;
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex gap-[2px] h-2.5 rounded overflow-hidden" role="img" aria-label="Macronutrient energy split">
        {parts.map((x) => (
          <div key={x.k} style={{ width: `${(100 * x.v) / total}%`, background: x.color }} title={`${x.k}: ${Math.round((100 * x.v) / total)}%`} />
        ))}
      </div>
      <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px]" style={{ color: "var(--text-secondary)" }}>
        {parts.map((x) => (
          <span key={x.k} className="flex items-center gap-1">
            <span className="inline-block w-2 h-2 rounded-sm" style={{ background: x.color }} />
            {x.k} {Math.round((100 * x.v) / total)}%
          </span>
        ))}
      </div>
      <div className="text-xs tabular-nums" style={{ color: "var(--text-secondary)" }}>
        <span style={{ color: "var(--text-primary)" }} className="font-medium">
          {Math.round(total)} kcal
        </span>{" "}
        planned · maintenance ≈ {Math.round(maint / 10) * 10} kcal ·{" "}
        <span style={{ color: "var(--text-primary)" }}>
          {diff >= 0 ? "+" : "−"}
          {Math.abs(Math.round(diff / 10) * 10)} kcal/day
        </span>
      </div>
    </div>
  );
}

export function Controls({ inputs, set }: { inputs: Inputs; set: SetInput }) {
  const proteinPerKg = inputs.proteinG / inputs.weightKg;
  return (
    <div className="flex flex-col gap-3">
      <Group title="Diet" collapseOnMobile={false}>
        <MacroBar inputs={inputs} />
        <Slider label="Carbohydrate" value={inputs.carbsG} min={0} max={500} step={5} onChange={(v) => set("carbsG", v)} format={(v) => `${v} g`} />
        <Slider
          label="Carb quality"
          hint="0 = refined/sugary/liquid, 1 = whole-food, high fibre. Affects absorption speed and fructose load."
          value={inputs.carbQuality}
          min={0}
          max={1}
          step={0.05}
          onChange={(v) => set("carbQuality", v)}
          format={(v) => (v < 0.35 ? "refined" : v < 0.7 ? "mixed" : "whole-food")}
        />
        <Slider
          label="Protein"
          value={inputs.proteinG}
          min={30}
          max={250}
          step={5}
          onChange={(v) => set("proteinG", v)}
          format={(v) => `${v} g · ${proteinPerKg.toFixed(1)} g/kg`}
        />
        <Slider label="Fat" value={inputs.fatG} min={20} max={250} step={5} onChange={(v) => set("fatG", v)} format={(v) => `${v} g`} />
        <Slider
          label="Fat quality"
          hint="0 = mostly saturated, 1 = mostly unsaturated. Mainly affects LDL-C / ApoB."
          value={inputs.fatQuality}
          min={0}
          max={1}
          step={0.05}
          onChange={(v) => set("fatQuality", v)}
          format={(v) => (v < 0.35 ? "mostly saturated" : v < 0.7 ? "mixed" : "mostly unsaturated")}
        />
        <Slider label="Alcohol" value={inputs.alcoholDrinksPerWeek} min={0} max={21} step={1} onChange={(v) => set("alcoholDrinksPerWeek", v)} format={(v) => `${v} drinks/wk`} />
      </Group>

      <Group title="Meal timing">
        <Slider label="Meals per day" value={inputs.mealsPerDay} min={1} max={6} step={1} onChange={(v) => set("mealsPerDay", v)} />
        <Slider
          label="Eating window"
          value={inputs.eatingWindowH}
          min={0}
          max={16}
          step={0.5}
          onChange={(v) => set("eatingWindowH", v)}
          format={(v) => `${v} h · fast ${Math.max(0, 24 - v).toFixed(0)} h`}
        />
        <Slider label="First meal" value={inputs.firstMealHour} min={5} max={14} step={0.5} onChange={(v) => set("firstMealHour", v)} format={fmtHour} />
      </Group>

      <Group title="Movement">
        <Slider label="Daily steps" value={inputs.stepsPerDay} min={1000} max={20000} step={500} onChange={(v) => set("stepsPerDay", v)} format={(v) => v.toLocaleString()} />
        <Slider label="Cardio sessions" value={inputs.aerobicSessionsPerWeek} min={0} max={7} step={1} onChange={(v) => set("aerobicSessionsPerWeek", v)} format={(v) => `${v}/wk`} />
        <Slider label="Cardio duration" value={inputs.aerobicMinutes} min={10} max={120} step={5} onChange={(v) => set("aerobicMinutes", v)} format={(v) => `${v} min`} />
        <Slider
          label="Cardio intensity"
          value={inputs.aerobicIntensity}
          min={0.3}
          max={0.95}
          step={0.05}
          onChange={(v) => set("aerobicIntensity", v)}
          format={(v) => (v < 0.45 ? "easy" : v < 0.7 ? "moderate (zone 2–3)" : v < 0.85 ? "hard" : "intervals / HIIT")}
        />
        <Slider label="Resistance training" value={inputs.resistanceSessionsPerWeek} min={0} max={6} step={1} onChange={(v) => set("resistanceSessionsPerWeek", v)} format={(v) => `${v}/wk`} />
        <Slider label="Training time" value={inputs.exerciseHour} min={5} max={21} step={0.5} onChange={(v) => set("exerciseHour", v)} format={fmtHour} />
      </Group>

      <Group title="Sleep & stress">
        <Slider label="Sleep" value={inputs.sleepHours} min={4} max={9.5} step={0.25} onChange={(v) => set("sleepHours", v)} format={(v) => `${v} h`} />
        <Slider label="Wake time" value={inputs.wakeHour} min={4} max={10} step={0.5} onChange={(v) => set("wakeHour", v)} format={fmtHour} />
        <Slider label="Stress" value={inputs.stress} min={0} max={10} step={0.5} onChange={(v) => set("stress", v)} format={(v) => `${v}/10`} />
      </Group>

      <Group title="Behaviour">
        <label className="flex items-start gap-2 text-xs" style={{ color: "var(--text-secondary)" }}>
          <input type="checkbox" checked={inputs.appetiteFeedback} onChange={(e) => set("appetiteFeedback", e.target.checked)} className="mt-0.5" />
          <span>
            <span style={{ color: "var(--text-primary)" }}>Let appetite change intake.</span> When on, ketones, protein, sleep, eating window and
            falling leptin push actual intake away from the plan. Turn off to see pure physiology at perfect adherence.
          </span>
        </label>
      </Group>

      <Group title="Starting point (you)" defaultOpen={false}>
        <div className="flex gap-2">
          {(["male", "female"] as const).map((sx) => (
            <button
              key={sx}
              type="button"
              onClick={() => set("sex", sx)}
              className="text-xs px-2 py-1 rounded capitalize"
              style={{
                border: "1px solid var(--border)",
                background: inputs.sex === sx ? "var(--text-primary)" : "transparent",
                color: inputs.sex === sx ? "var(--page-plane)" : "var(--text-secondary)",
              }}
            >
              {sx}
            </button>
          ))}
        </div>
        <Slider label="Age" value={inputs.age} min={18} max={80} step={1} onChange={(v) => set("age", v)} format={(v) => `${v} y`} />
        <Slider label="Weight" value={inputs.weightKg} min={45} max={160} step={1} onChange={(v) => set("weightKg", v)} format={(v) => `${v} kg`} />
        <Slider label="Body fat" value={inputs.bodyFatPct} min={8} max={50} step={1} onChange={(v) => set("bodyFatPct", v)} format={(v) => `${v}%`} />
        <Slider
          label="Insulin sensitivity"
          hint="1.0 ≈ a typical healthy adult; 0.3 ≈ marked insulin resistance."
          value={inputs.baselineInsulinSensitivity}
          min={0.25}
          max={1.4}
          step={0.05}
          onChange={(v) => set("baselineInsulinSensitivity", v)}
          format={(v) => `${v.toFixed(2)}× ${v < 0.45 ? "(resistant)" : v < 0.8 ? "(reduced)" : "(healthy)"}`}
        />
        <Slider label="Fitness" value={inputs.baselineFitness} min={0.05} max={0.95} step={0.05} onChange={(v) => set("baselineFitness", v)} format={(v) => (v < 0.3 ? "low" : v < 0.6 ? "moderate" : "high")} />
      </Group>
    </div>
  );
}
