"use client";

import { ORGANS, type OrganId } from "@/metabolism/catalog";
import type { DayPoint } from "@/metabolism/types";

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between gap-3 text-xs py-0.5">
      <span style={{ color: "var(--text-secondary)" }}>{k}</span>
      <span className="tabular-nums font-medium" style={{ color: "var(--text-primary)" }}>
        {v}
      </span>
    </div>
  );
}

function liveRows(id: OrganId, p: DayPoint, ctx: { liverFatPct: number; vatKg: number; ISp: number; ISh: number }): [string, string][] {
  switch (id) {
    case "brain":
      return [
        ["Glucose used", `${(p.brainGlucose * 60).toFixed(1)} g/h`],
        ["Blood ketones", `${p.bhb.toFixed(2)} mM`],
        ["Hunger (subjective)", p.hunger == null ? "asleep" : `${p.hunger.toFixed(1)} / 10`],
        ["GLP-1 signal", p.glp1.toFixed(2)],
      ];
    case "pancreas":
      return [
        ["Insulin", `${p.insulin.toFixed(1)} µU/mL`],
        ["Glucagon", `${p.glucagon.toFixed(0)} pg/mL`],
        ["Insulin : glucagon", (p.insulin / Math.max(1, p.glucagon / 10)).toFixed(2)],
        ["Blood glucose", `${p.glucose.toFixed(0)} mg/dL`],
      ];
    case "liver":
      return [
        ["Glycogen", `${p.liverGly.toFixed(0)} g`],
        ["Glucose output", `${(p.hepaticOutput * 60).toFixed(1)} g/h`],
        ["…of which gluconeogenesis", `${(p.gluconeogenesis * 60).toFixed(1)} g/h`],
        ["Glycogen synthesis", `${(p.glycogenSynthesisLiver * 60).toFixed(1)} g/h`],
        ["Ketone production (rel.)", `${Math.round(p.ketogenesis * 100)}%`],
        ["Liver fat", `${ctx.liverFatPct.toFixed(1)}%`],
        ["Hepatic insulin sensitivity", `${ctx.ISh.toFixed(2)}×`],
      ];
    case "muscle":
      return [
        ["Glycogen", `${p.muscleGly.toFixed(0)} g`],
        ["Glucose uptake", `${(p.muscleUptake * 60).toFixed(1)} g/h`],
        ["Carb burn", `${p.carbOx.toFixed(2)} kcal/min`],
        ["Fat burn", `${p.fatOx.toFixed(2)} kcal/min`],
        ["Exercising", p.exercising ? "yes" : "no"],
        ["Muscle insulin sensitivity", `${ctx.ISp.toFixed(2)}×`],
      ];
    case "adipose":
      return [
        ["Free fatty acids", `${p.ffa.toFixed(2)} mM`],
        ["Lipolysis (rel.)", `${Math.round(p.lipolysis * 100)}%`],
        ["Insulin (brake on lipolysis)", `${p.insulin.toFixed(1)} µU/mL`],
        ["Visceral fat", `${ctx.vatKg.toFixed(2)} kg`],
      ];
    case "gut":
      return [
        ["Nutrient absorption", `${(p.gutAbsorb * 60).toFixed(1)} g/h`],
        ["GLP-1 / incretin signal", p.glp1.toFixed(2)],
        ["State", p.eating ? "absorbing a meal" : "post-absorptive"],
      ];
  }
}

export function OrganPanel({
  id,
  point,
  ctx,
}: {
  id: OrganId | null;
  point: DayPoint;
  ctx: { liverFatPct: number; vatKg: number; ISp: number; ISh: number };
}) {
  if (!id) {
    return (
      <div className="text-sm flex flex-col gap-2" style={{ color: "var(--text-secondary)" }}>
        <p>
          <span className="font-medium" style={{ color: "var(--text-primary)" }}>
            Click an organ
          </span>{" "}
          to see its job and its live values at the selected time.
        </p>
        <p className="text-xs">
          Animated lines are fuel moving between organs. Thicker and faster means more flux.{" "}
          <span style={{ color: "var(--m-carb)" }}>■</span> glucose · <span style={{ color: "var(--m-fat)" }}>■</span> fatty acids ·{" "}
          <span style={{ color: "var(--m-ketone)" }}>■</span> ketones. Blue fill inside the liver and thighs shows how full glycogen stores are. Yellow tint
          on the liver shows liver fat. The orange halo around the gut grows with visceral fat.
        </p>
      </div>
    );
  }
  const o = ORGANS[id];
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>
        {o.name}
      </h3>
      <p className="text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
        {o.role}
      </p>
      <div className="rounded-md p-2" style={{ border: "1px solid var(--border)" }}>
        {liveRows(id, point, ctx).map(([k, v]) => (
          <Row key={k} k={k} v={v} />
        ))}
      </div>
      <div className="text-xs" style={{ color: "var(--text-secondary)" }}>
        <span className="font-medium" style={{ color: "var(--text-primary)" }}>
          Hormones:{" "}
        </span>
        {o.hormones.join(" · ")}
      </div>
      <div className="text-xs" style={{ color: "var(--text-secondary)" }}>
        <span className="font-medium" style={{ color: "var(--text-primary)" }}>
          Processes:{" "}
        </span>
        {o.processes.join(" · ")}
      </div>
      <div className="text-xs" style={{ color: "var(--text-muted)" }}>
        <span className="font-medium">Measurable? </span>
        {o.measurable}
      </div>
    </div>
  );
}
