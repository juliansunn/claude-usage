/**
 * Slow (days → years) metabolic model.
 *
 * Each simulated day runs the full minute-level day model with the current
 * slow state, then uses that day's summary (energy balance, mean glucose,
 * ketones, hunger…) to nudge the slow state. Slow variables relax toward
 * lifestyle-driven "targets" with physiologically motivated time constants
 * (glycogen: hours-days, liver fat: weeks, insulin sensitivity: weeks,
 * fitness: ~6 weeks, HbA1c: ~3 months, beta-cell function: years).
 *
 * Body composition uses an energy-balance model with Forbes-style
 * partitioning of weight change between fat and lean tissue, modified by
 * protein intake and resistance training.
 */

import { GRAMS_ETHANOL_PER_DRINK, initialFast, liverGlyCap, muscleGlyCap, simulateDay, trainingSchedule } from "./day";
import type { FastState, Inputs, LongPoint, LongRange, LongResult, ResponderParams, SlowState, Snapshot } from "./types";

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const relax = (cur: number, target: number, tauDays: number) => cur + (target - cur) / tauDays;

/** Coarser integration step for multi-month runs (keeps the UI responsive). */
const LONG_TERM_DT = 5;

const KCAL_PER_KG_FAT = 9400;
const KCAL_PER_KG_LEAN = 1800; // lean tissue incl. water

export const RESPONDERS: Record<ResponderParams["name"], ResponderParams> = {
  low: { name: "low", isGain: 0.6, adaptationGain: 1.5, appetiteGain: 1.5, ectopicGain: 0.65 },
  typical: { name: "typical", isGain: 1, adaptationGain: 1, appetiteGain: 1, ectopicGain: 1 },
  high: { name: "high", isGain: 1.35, adaptationGain: 0.6, appetiteGain: 0.6, ectopicGain: 1.3 },
};

/** A reference "habitual mixed diet", used only to estimate starting labs. */
const HABITUAL = { carbsG: 270, carbQuality: 0.35, fatG: 90, fatQuality: 0.4, alcohol: 3 };

const baseVat = (sex: Inputs["sex"]) => (sex === "male" ? 0.075 : 0.048);

/**
 * Multiplicative lifestyle/physiology factor on insulin sensitivity. IS is
 * modelled relative to the person's own starting value: target = start ×
 * (factor now / factor at start). Unchanged habits → no drift.
 */
function isFactor(vat: number, fitness: number, sleepDebt: number, stress: number, inflammation: number, surplusNorm: number): number {
  return (
    Math.exp(-0.28 * Math.max(0, vat - 0.9)) *
    (0.75 + 0.45 * fitness) *
    (1 - 0.04 * Math.pow(sleepDebt, 1.2)) *
    (1 - 0.015 * stress) *
    (1 - 0.25 * inflammation) *
    (1 - 0.12 * Math.max(0, surplusNorm)) *
    (1 + 0.06 * Math.max(0, -surplusNorm))
  );
}

export function vatKg(slow: SlowState): number {
  return slow.fatMassKg * slow.vatFrac;
}

function satFatG(fatG: number, fatQuality: number): number {
  return fatG * (0.5 - 0.3 * fatQuality); // 50% sat fat at quality 0 → 20% at 1
}

function tgTarget(carbsG: number, carbQuality: number, alcohol: number, periphIS: number, liverFat: number, fitness: number, surplus: number): number {
  return clamp(
    52 + 0.3 * carbsG * (1 - 0.45 * carbQuality) * Math.pow(1 / clamp(periphIS, 0.2, 2), 0.8) + 4 * liverFat + 3 * alcohol - 15 * fitness + 0.04 * surplus,
    45,
    600,
  );
}

function hdlTarget(sex: Inputs["sex"], tg: number, fitness: number, vat: number, alcohol: number, carbsG: number): number {
  const base = sex === "female" ? 62 : 50;
  return clamp(base - 0.06 * (tg - 100) + 9 * fitness - 3 * Math.max(0, vat - 1) + 0.6 * alcohol + 0.02 * (150 - carbsG), 20, 110);
}

function ldlTarget(fatG: number, fatQuality: number, carbsG: number, fatMass: number): number {
  // Saturated fat raises LDL-C; very-low-carb diets raise it further in some people.
  const sat = satFatG(fatG, fatQuality);
  const lowCarbEffect = carbsG < 60 ? 0.25 * (60 - carbsG) : 0;
  return clamp(70 + 1.1 * sat + lowCarbEffect + 0.3 * fatMass, 40, 300);
}

export function initialSlow(inputs: Inputs): SlowState {
  const fm = (inputs.weightKg * inputs.bodyFatPct) / 100;
  const lm = inputs.weightKg - fm;
  const is = inputs.baselineInsulinSensitivity;
  const baseVatFrac = baseVat(inputs.sex);
  const vatFrac = baseVatFrac * (1 + 0.6 * clamp(1 - is, -0.5, 0.8));
  const vat = fm * vatFrac;
  const liverFat = clamp(1.5 + 3 * Math.max(0, vat - 1) + 14 * Math.max(0, 0.9 - is), 1, 30);
  const tg = tgTarget(HABITUAL.carbsG, HABITUAL.carbQuality, HABITUAL.alcohol, is, liverFat, inputs.baselineFitness, 0);
  const hdl = hdlTarget(inputs.sex, tg, inputs.baselineFitness, vat, HABITUAL.alcohol, HABITUAL.carbsG);
  const ldl = ldlTarget(HABITUAL.fatG, HABITUAL.fatQuality, HABITUAL.carbsG, fm);
  const slow: SlowState = {
    day: 0,
    fatMassKg: fm,
    leanMassKg: lm,
    periphIS: is,
    hepaticIS: clamp(is * (1 - 0.02 * (liverFat - 3)), 0.15, 1.6),
    liverFatPct: liverFat,
    vatFrac,
    fitness: inputs.baselineFitness,
    ketoAdapt: 0,
    betaCell: clamp(1.05 - 0.15 * Math.max(0, 0.5 - is) - 0.004 * Math.max(0, inputs.age - 40), 0.5, 1.1),
    inflammation: clamp(0.1 + 0.2 * Math.max(0, vat - 1), 0, 1),
    adaptiveThermo: 0,
    recentExercise: 0,
    trainingLoad: inputs.baselineFitness * 250,
    tg,
    hdl,
    ldl,
    a1cGlucose: 0, // set after first day
    leptinRef: fm,
    intakeScale: 1,
    glycogenRef: 0,
  };
  slow.glycogenRef = 0.75 * (liverGlyCap(slow) + muscleGlyCap(slow));
  return slow;
}

function hba1cFromGlucose(meanG: number): number {
  // ADAG relationship: eAG(mg/dL) = 28.7 × A1c − 46.7
  return (meanG + 46.7) / 28.7;
}

export interface SimulateOptions {
  days: number;
  responder?: ResponderParams;
  captureDays?: number[];
}

export function simulateLongTerm(inputs: Inputs, options: SimulateOptions): LongResult {
  const R = options.responder ?? RESPONDERS.typical;
  const slow = initialSlow(inputs);
  let fast: FastState = initialFast(slow);
  const capture = new Set(options.captureDays ?? []);
  const points: LongPoint[] = [];
  const snapshots: Snapshot[] = [];

  const plannedKcal =
    inputs.carbsG * 4 + inputs.proteinG * 4 + inputs.fatG * 9 + (inputs.alcoholDrinksPerWeek / 7) * GRAMS_ETHANOL_PER_DRINK * 7;
  const sleepDebt = Math.max(0, 7.5 - inputs.sleepHours);
  const appetiteSleepDebt = Math.max(0, 7 - inputs.sleepHours);
  const alcohol = inputs.alcoholDrinksPerWeek;
  const leanStart = slow.leanMassKg;
  let surplusEma = 0;
  // Reference habits for "unchanged lifestyle": 7h sleep, moderate stress, energy balance.
  const factor0 = isFactor(vatKg(slow), slow.fitness, 0.5, 5, slow.inflammation, 0);
  const startPeriph = slow.periphIS;
  const startHep = slow.hepaticIS;
  const startLiverFat = slow.liverFatPct;
  const proteinShare = (inputs.proteinG * 4) / Math.max(1, plannedKcal);
  const windowEffect =
    clamp(0.006 * (inputs.eatingWindowH - 12), -0.05, 0.03) + 0.008 * (Math.round(clamp(inputs.mealsPerDay, 1, 6)) - 3);

  for (let day = 0; day < options.days; day++) {
    if (capture.has(day)) snapshots.push({ day, slow: { ...slow }, fast: { ...fast } });

    const sched = trainingSchedule(day, inputs);
    const { end, summary } = simulateDay(slow, fast, inputs, {
      day,
      aerobic: sched.aerobic,
      resistance: sched.resistance,
      intakeScale: slow.intakeScale,
      record: false,
      dt: LONG_TERM_DT,
    });
    fast = end;
    if (day === 0) slow.a1cGlucose = summary.meanGlucose + 4;

    const W = slow.fatMassKg + slow.leanMassKg;
    const balance = summary.intakeKcal - summary.expenditureKcal;
    surplusEma = relax(surplusEma, balance, 7);
    const surplusNorm = clamp(surplusEma / 800, -1, 1);
    const vat = vatKg(slow);

    // ── Body composition (Forbes partition, modified) ───────────────
    const proteinPerKg = (inputs.proteinG * slow.intakeScale) / W;
    const rt = inputs.resistanceSessionsPerWeek;
    let pLean = 10.4 / (10.4 + slow.fatMassKg);
    if (balance < 0) {
      pLean *= (proteinPerKg >= 1.6 ? 0.55 : proteinPerKg < 0.8 ? 1.4 : 1) * (rt >= 2 ? 0.6 : 1);
    } else {
      pLean *= (rt >= 2 ? 1.8 : 0.8) * (proteinPerKg >= 1.6 ? 1.2 : 1);
    }
    pLean = clamp(pLean, 0.03, 0.7);
    const dMass = balance / (KCAL_PER_KG_FAT * (1 - pLean) + KCAL_PER_KG_LEAN * pLean);
    slow.fatMassKg = Math.max(2, slow.fatMassKg + dMass * (1 - pLean));
    slow.leanMassKg += dMass * pLean;
    // Recomposition with resistance training + adequate protein, diminishing returns.
    if (rt >= 1 && proteinPerKg >= 1.2) {
      const gained = slow.leanMassKg - leanStart;
      const recomp = 0.0025 * Math.min(rt, 4) * clamp(1 - gained / 6, 0, 1) * (proteinPerKg >= 1.6 ? 1 : 0.6);
      slow.leanMassKg += recomp;
      slow.fatMassKg = Math.max(2, slow.fatMassKg - (recomp * KCAL_PER_KG_LEAN) / KCAL_PER_KG_FAT);
    }

    // ── Metabolic adaptation ────────────────────────────────────────
    slow.adaptiveThermo = relax(slow.adaptiveThermo, clamp(0.12 * R.adaptationGain * surplusEma, -300, 250), 21);

    // ── Training adaptations ────────────────────────────────────────
    const aerobicLoad = sched.aerobic ? inputs.aerobicMinutes * (0.5 + inputs.aerobicIntensity * 1.2) : 0;
    const rtLoad = sched.resistance ? 25 : 0;
    const stepLoad = (inputs.stepsPerDay / 10000) * 15;
    const dailyLoad = aerobicLoad + rtLoad * 0.5 + stepLoad;
    slow.trainingLoad = relax(slow.trainingLoad, dailyLoad * 7, 7);
    const fitnessTarget = clamp(0.1 + 0.85 * Math.pow(slow.trainingLoad / 450, 0.6), 0.05, 1);
    slow.fitness = relax(slow.fitness, fitnessTarget, 42);
    slow.recentExercise = relax(slow.recentExercise, (aerobicLoad + rtLoad) / 50, 1.5);

    // ── Keto-adaptation (fat-oxidation machinery) ───────────────────
    const ketoTarget = clamp((summary.meanBhb - 0.3) / 0.8, 0, 1);
    slow.ketoAdapt = relax(slow.ketoAdapt, ketoTarget, ketoTarget > slow.ketoAdapt ? 10 : 7);

    // ── Inflammation ────────────────────────────────────────────────
    const inflamTarget = clamp(0.08 + 0.18 * Math.max(0, vat - 0.8) + 0.06 * sleepDebt + 0.025 * inputs.stress + 0.012 * alcohol - 0.12 * slow.fitness, 0, 1);
    slow.inflammation = relax(slow.inflammation, inflamTarget, 30);

    // ── Ectopic fat ─────────────────────────────────────────────────
    const refinedCarbs = inputs.carbsG * slow.intakeScale * (1 - inputs.carbQuality);
    const liverFatTarget = clamp(
      1.2 +
        R.ectopicGain *
          (2.5 * Math.max(0, vat - 0.8) +
            0.012 * refinedCarbs / clamp(slow.periphIS, 0.25, 2) +
            0.08 * summary.fructoseOverflowG +
            0.3 * alcohol +
            7 * surplusNorm),
      0.5,
      40,
    );
    // Liver fat responds fast to energy deficit (weeks), slower to surplus.
    slow.liverFatPct = relax(slow.liverFatPct, liverFatTarget, liverFatTarget < slow.liverFatPct ? 35 : 45);

    const baseVatFrac = baseVat(inputs.sex);
    const vatFracTarget =
      baseVatFrac *
      clamp(1 + R.ectopicGain * (0.03 * inputs.stress + 0.012 * alcohol + 0.05 * sleepDebt - 0.35 * slow.fitness + 0.5 * (1 - slow.periphIS)), 0.5, 1.8);
    slow.vatFrac = relax(slow.vatFrac, vatFracTarget, 90);

    // ── Insulin sensitivity ─────────────────────────────────────────
    const factor = isFactor(vat, slow.fitness, sleepDebt, inputs.stress, slow.inflammation, surplusNorm);
    const rel = Math.pow(factor / factor0, R.isGain);
    const periphTarget = clamp(startPeriph * rel, 0.12, 1.6);
    slow.periphIS = relax(slow.periphIS, periphTarget, 28);
    // Hepatic IS additionally tracks liver fat (strongest single driver).
    const hepTarget = clamp(startHep * rel * Math.exp(-0.035 * (slow.liverFatPct - startLiverFat)), 0.1, 1.6);
    slow.hepaticIS = relax(slow.hepaticIS, hepTarget, 14);

    // ── Beta-cell function (years) ──────────────────────────────────
    if (summary.meanGlucose > 115) slow.betaCell -= (0.00035 * (summary.meanGlucose - 115)) / 20 + 0.0001 * Math.max(0, slow.liverFatPct - 10) / 10;
    else slow.betaCell += 0.00025 * Math.max(0, 1 - slow.betaCell);
    slow.betaCell = clamp(slow.betaCell, 0.35, 1.15);

    // ── Lipids & glycation ──────────────────────────────────────────
    const carbsEaten = inputs.carbsG * slow.intakeScale;
    slow.tg = relax(slow.tg, tgTarget(carbsEaten, inputs.carbQuality, alcohol, slow.periphIS, slow.liverFatPct, slow.fitness, surplusEma), 14);
    slow.hdl = relax(slow.hdl, hdlTarget(inputs.sex, slow.tg, slow.fitness, vat, alcohol, carbsEaten), 35);
    slow.ldl = relax(slow.ldl, ldlTarget(inputs.fatG * slow.intakeScale, inputs.fatQuality, carbsEaten, slow.fatMassKg), 28);
    slow.a1cGlucose = relax(slow.a1cGlucose, summary.meanGlucose + 4, 50);

    // ── Appetite → intake (behavioural feedback) ────────────────────
    // Actual intake drifts from the plan via homeostatic appetite signals,
    // NOT via momentary hunger peaks (time-restricted eating can raise
    // pre-meal hunger yet lower total intake). Effect sizes are modest and
    // deliberately conservative; see docs.
    let driftTarget = 1;
    if (inputs.appetiteFeedback) {
      driftTarget =
        1 +
        R.appetiteGain *
          (0.35 * (summary.meanKetoneSatiety - 1) +
            0.025 * appetiteSleepDebt +
            0.45 * summary.leptinDeficit -
            0.3 * Math.max(0, Math.pow(slow.fatMassKg / slow.leptinRef, 0.8) - 1) +
            0.12 * Math.max(0, -surplusNorm) -
            0.08 * Math.max(0, surplusNorm) -
            0.5 * (proteinShare - 0.15) +
            0.006 * (inputs.stress - 5) +
            windowEffect);
      driftTarget = clamp(driftTarget, 0.8, 1.4);
    }
    slow.intakeScale = relax(slow.intakeScale, driftTarget, 5);

    slow.day = day + 1;

    // ── Record ──────────────────────────────────────────────────────
    const glycogenNow = end.liverGly + end.muscleGly;
    const waterKg = ((glycogenNow - slow.glycogenRef) * 4) / 1000; // ~3 g water per g glycogen
    const weight = slow.fatMassKg + slow.leanMassKg + waterKg;
    const vatNow = vatKg(slow);
    points.push({
      day: day + 1,
      weightKg: weight,
      fatMassKg: slow.fatMassKg,
      leanMassKg: slow.leanMassKg,
      bodyFatPct: (100 * slow.fatMassKg) / weight,
      vatKg: vatNow,
      liverFatPct: slow.liverFatPct,
      periphIS: slow.periphIS,
      hepaticIS: slow.hepaticIS,
      fastingGlucose: summary.fastingGlucose,
      fastingInsulin: summary.fastingInsulin,
      homaIR: (summary.fastingGlucose * summary.fastingInsulin) / 405,
      hba1c: hba1cFromGlucose(slow.a1cGlucose),
      meanGlucose: summary.meanGlucose,
      glucoseSD: summary.sdGlucose,
      tg: slow.tg,
      hdl: slow.hdl,
      ldl: slow.ldl,
      apoB: 0.6 * slow.ldl + 0.08 * slow.tg + 8,
      alt: 14 + 1.6 * slow.liverFatPct,
      hsCRP: 0.4 + 5 * slow.inflammation,
      restingHR: clamp(78 - 22 * slow.fitness + 0.8 * inputs.stress + 1.2 * sleepDebt + 0.15 * (slow.fatMassKg - 15), 42, 95),
      fitness: slow.fitness,
      ketoAdapt: slow.ketoAdapt,
      meanBhb: summary.meanBhb,
      meanHunger: summary.meanHunger,
      plannedKcal,
      actualKcal: summary.intakeKcal,
      intakeDriftPct: (slow.intakeScale - 1) * 100,
      expenditureKcal: summary.expenditureKcal,
      fatOxG: summary.fatOxG,
      fatEatenG: summary.fatEatenG,
    });
  }

  return { points, snapshots };
}

export function simulateRange(inputs: Inputs, days: number, captureDays: number[]): LongRange {
  const typical = simulateLongTerm(inputs, { days, responder: RESPONDERS.typical, captureDays });
  const low = simulateLongTerm(inputs, { days, responder: RESPONDERS.low }).points;
  const high = simulateLongTerm(inputs, { days, responder: RESPONDERS.high }).points;
  return { typical, low, high };
}

/** Rough maintenance estimate for the control panel (kcal/day). */
export function estimateMaintenance(inputs: Inputs): number {
  const slow = initialSlow(inputs);
  const W = inputs.weightKg;
  const rmr = 370 + 21.6 * slow.leanMassKg + 3.5 * slow.fatMassKg - 2 * (inputs.age - 40);
  const neat = inputs.stepsPerDay * 0.0005 * W + 0.12 * rmr;
  const aerobic = ((inputs.aerobicSessionsPerWeek * inputs.aerobicMinutes) / 7) * ((2.5 + 9.5 * inputs.aerobicIntensity) * 3.5 * W / 200 - rmr / 1440);
  const resistance = ((inputs.resistanceSessionsPerWeek * 45) / 7) * (5 * 3.5 * W / 200 - rmr / 1440);
  return (rmr * (inputs.sleepHours * 0.92 + (24 - inputs.sleepHours)) / 24 + neat + aerobic + resistance) * 1.08;
}
