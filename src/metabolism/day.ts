/**
 * Fast (minutes → hours) metabolic model.
 *
 * A compartmental, feedback-driven model of one 24h day. It is NOT a
 * validated clinical model (e.g. Bergman minimal model, UVA/Padova); it uses
 * simplified relationships with illustrative parameters chosen so that the
 * outputs land in physiologically plausible ranges and respond in the right
 * direction to each input. See docs/metabolic-simulator.md.
 *
 * Structure:
 *   gut ──absorb──▶ portal ──first pass──▶ liver glycogen
 *                         └───────────────▶ plasma glucose ◀── hepatic output
 *   plasma glucose ──▶ brain (insulin-independent, ketone-sparing)
 *                  ──▶ muscle (insulin + contraction) ──▶ muscle glycogen ──▶ oxidation
 *   pancreas: insulin ↑ with glucose, incretins, amino acids; glucagon the mirror
 *   adipose: lipolysis → FFA, suppressed by insulin, stimulated by exercise/cortisol
 *   liver: FFA → ketones when insulin is low and glycogen is depleted
 */

import type { DayPoint, DayResult, DaySummary, FastState, Inputs, SlowState } from "./types";

/** Default integration step (minutes). Long-term runs use a coarser step for speed. */
export const DEFAULT_DT = 2;
const RECORD_MINUTES = 10;

export const GRAMS_ETHANOL_PER_DRINK = 14;

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

/** True when the given clock hour falls inside [start, start+len) on a 24h ring. */
function inWindow(hour: number, start: number, len: number): boolean {
  const rel = (((hour - start) % 24) + 24) % 24;
  return rel < len;
}

export function liverGlyCap(slow: SlowState): number {
  return 100 * clamp((slow.leanMassKg + slow.fatMassKg) / 80, 0.75, 1.3);
}

export function muscleGlyCap(slow: SlowState): number {
  return 7 * slow.leanMassKg * (0.85 + 0.35 * slow.fitness);
}

export function restingKcal(slow: SlowState, age: number): number {
  // Katch–McArdle on lean mass, a small fat-mass and age term, plus adaptive thermogenesis.
  return 370 + 21.6 * slow.leanMassKg + 3.5 * slow.fatMassKg - 2 * (age - 40) + slow.adaptiveThermo;
}

export function trainingSchedule(day: number, inputs: Inputs): { aerobic: boolean; resistance: boolean } {
  const d = ((day % 7) + 7) % 7;
  const spread = (n: number) => Math.floor(((d + 1) * n) / 7) > Math.floor((d * n) / 7);
  return { aerobic: spread(clamp(inputs.aerobicSessionsPerWeek, 0, 7)), resistance: spread(clamp(inputs.resistanceSessionsPerWeek, 0, 7)) };
}

export function mealTimes(inputs: Inputs): number[] {
  const n = Math.round(clamp(inputs.mealsPerDay, 1, 6));
  if (n === 1) return [inputs.firstMealHour];
  const gap = inputs.eatingWindowH / (n - 1);
  return Array.from({ length: n }, (_, i) => (inputs.firstMealHour + i * gap) % 24);
}

export function initialFast(slow: SlowState): FastState {
  return {
    glucose: 92,
    insulin: 7,
    glucagon: 65,
    ffa: 0.35,
    bhb: 0.08,
    liverGly: 0.75 * liverGlyCap(slow),
    muscleGly: 0.75 * muscleGlyCap(slow),
    gutCarb: 0,
    gutProtein: 0,
    gutFat: 0,
    alcohol: 0,
    aminoAcids: 0.2,
    ghrelin: 0.5,
    minutesSinceMeal: 300,
  };
}

export interface DayOptions {
  day: number;
  aerobic: boolean;
  resistance: boolean;
  /** Multiplier on planned macros (appetite-driven drift). */
  intakeScale: number;
  record: boolean;
  /** Integration step in minutes (must divide 10). Default 2. */
  dt?: number;
}

export function simulateDay(slow: SlowState, start: FastState, inputs: Inputs, opts: DayOptions): DayResult {
  const s: FastState = { ...start };
  const DT = opts.dt ?? DEFAULT_DT;
  const STEPS = (24 * 60) / DT;
  const RECORD_EVERY = RECORD_MINUTES / DT;
  const W = slow.fatMassKg + slow.leanMassKg;
  const FM = slow.fatMassKg;
  const Vd = 1.9 * W; // glucose distribution volume, dL
  const LGcap = liverGlyCap(slow);
  const MGcap = muscleGlyCap(slow);

  const sleepDebt = Math.max(0, 7.5 - inputs.sleepHours);
  const sleepStart = (inputs.wakeHour - inputs.sleepHours + 24) % 24;

  // Acute (24–48h) post-exercise sensitivity boost + chronic state.
  const exerciseBoost = 1 + 0.25 * clamp(slow.recentExercise, 0, 1.2);
  const sleepPenalty = 1 - 0.05 * Math.pow(sleepDebt, 1.3); // ~−20% after a night of ~4.5h
  // Glucose-sparing "physiological insulin resistance" of keto-adaptation:
  // muscle preferentially burns fat/ketones and takes up less glucose.
  const ketoSparing = 1 - 0.3 * slow.ketoAdapt;
  const ISp = slow.periphIS * exerciseBoost * sleepPenalty * ketoSparing;
  const ISh = slow.hepaticIS * sleepPenalty;
  const ISadipose = Math.sqrt(slow.periphIS);

  // Meals
  const meals = mealTimes(inputs);
  const scale = opts.intakeScale;
  const perMeal = {
    c: (inputs.carbsG * scale) / meals.length,
    p: (inputs.proteinG * scale) / meals.length,
    f: (inputs.fatG * scale) / meals.length,
  };
  const mealSteps = new Set(meals.map((h) => Math.round((h * 60) / DT) % STEPS));
  const lastMealStep = Math.round((meals[meals.length - 1] * 60) / DT) % STEPS;
  const drinksToday = (inputs.alcoholDrinksPerWeek / 7) * scale;
  const fructoseShare = 0.1 + 0.3 * (1 - inputs.carbQuality);

  // Exercise
  const exStart = inputs.exerciseHour;
  const aerobicLen = opts.aerobic ? inputs.aerobicMinutes / 60 : 0;
  const resistanceLen = opts.resistance ? 0.75 : 0;
  const exLenH = aerobicLen + resistanceLen;
  const aerobicMET = 2.5 + 9.5 * inputs.aerobicIntensity;
  const kcalPerMET = (3.5 * W) / 200; // kcal/min per MET

  // Energy
  const rmr = restingKcal(slow, inputs.age) / 1440;
  const wakingMinutes = (24 - inputs.sleepHours) * 60;
  const neatPerMin = (inputs.stepsPerDay * 0.0005 * W + 0.12 * rmr * 1440) / wakingMinutes;

  // Hunger modifiers that persist across the day
  // Leptin tracks fat mass; a fall relative to the starting point raises drive to eat.
  const leptinDeficit = Math.max(0, 1 - Math.pow(FM / slow.leptinRef, 0.8));

  // Accumulators
  const trace: DayPoint[] = [];
  let sumG = 0,
    sumG2 = 0,
    peakG = 0,
    minG = 1e9,
    sumI = 0,
    sumK = 0,
    peakK = 0,
    ketoSteps = 0,
    above140 = 0,
    carbOxG = 0,
    fatOxG = 0,
    protOxG = 0,
    ketOxKcal = 0,
    eeKcal = 0,
    hungerSum = 0,
    hungerN = 0,
    ketoneSatSum = 0,
    peakHunger = 0,
    rerMin = 2,
    rerMax = 0,
    fructoseOverflow = 0;
  let fastingG = s.glucose;
  let fastingI = s.insulin;
  const wakeStep = Math.round((inputs.wakeHour * 60) / DT) % STEPS;
  // Rolling baseline for "reactive dip" hunger: slow EMA of glucose.
  let gBaseline = s.glucose;
  const intakeKcal = (inputs.carbsG * 4 + inputs.proteinG * 4 + inputs.fatG * 9) * scale + drinksToday * GRAMS_ETHANOL_PER_DRINK * 7;

  for (let step = 0; step < STEPS; step++) {
    const hour = (step * DT) / 60;
    const asleep = inWindow(hour, sleepStart, inputs.sleepHours);
    const exercising = exLenH > 0 && inWindow(hour, exStart, exLenH);
    const inAerobic = exercising && inWindow(hour, exStart, aerobicLen);

    if (step === wakeStep) {
      fastingG = s.glucose;
      fastingI = s.insulin;
    }

    // ── Ingestion ───────────────────────────────────────────────────
    let eating = false;
    if (mealSteps.has(step)) {
      s.gutCarb += perMeal.c;
      s.gutProtein += perMeal.p;
      s.gutFat += perMeal.f;
      const mealKcal = perMeal.c * 4 + perMeal.p * 4 + perMeal.f * 9;
      // Ghrelin is suppressed in proportion to the meal (protein most).
      s.ghrelin *= clamp(1 - mealKcal / 900 - perMeal.p / 120, 0.15, 1);
      s.minutesSinceMeal = 0;
      eating = true;
    }
    if (step === lastMealStep && drinksToday > 0) s.alcohol += drinksToday * GRAMS_ETHANOL_PER_DRINK;

    // ── Circadian / stress hormones ─────────────────────────────────
    const dawn = Math.exp(-Math.pow(((((hour - inputs.wakeHour + 1) % 24) + 36) % 24) - 12, 2) / 4.5);
    const cortisol = 1 + 0.5 * dawn + 0.05 * inputs.stress + 0.06 * sleepDebt + (exercising ? 0.3 * inputs.aerobicIntensity : 0);

    // ── Gut absorption (g/min) ──────────────────────────────────────
    const fibreSlow = 0.6 + 0.9 * (1 - inputs.carbQuality);
    const kC = (0.03 * fibreSlow) / (1 + s.gutFat / 50 + s.gutProtein / 80);
    const carbAbs = s.gutCarb * kC;
    const protAbs = s.gutProtein * 0.012;
    const fatAbs = s.gutFat * 0.006;
    s.gutCarb -= carbAbs * DT;
    s.gutProtein -= protAbs * DT;
    s.gutFat -= fatAbs * DT;
    // GLP-1 / incretin index from nutrient flux in the gut
    const glp1 = clamp(carbAbs / 0.5 + protAbs / 0.4 + fatAbs / 0.2, 0, 3);
    const incretin = 1 + 0.45 * glp1;

    s.aminoAcids += ((protAbs / 0.25 + 0.15 - s.aminoAcids) / 30) * DT;

    // ── Insulin & glucagon (pancreas) ───────────────────────────────
    const compensation = Math.pow(1 / clamp(slow.periphIS, 0.15, 2), 0.6);
    const secretion = 0.045 * Math.pow(Math.max(0, s.glucose - 68), 1.4) * slow.betaCell * compensation * incretin * (1 + 0.5 * s.aminoAcids);
    const basalI = 3.5 * Math.pow(1 / clamp(ISh, 0.2, 2), 0.3);
    const insTarget = basalI + secretion;
    s.insulin += ((insTarget - s.insulin) / 12) * DT;

    const exIntensity = exercising ? (inAerobic ? inputs.aerobicIntensity : 0.55) : 0;
    const glucoseSignal = clamp(Math.pow(95 / s.glucose, 2), 0.5, 4);
    const glucTarget =
      20 + (55 * (1 + 1.2 * s.aminoAcids) * (1 + 0.9 * exIntensity) * Math.sqrt(cortisol) * glucoseSignal) / Math.pow(1 + s.insulin / 25, 0.5);
    s.glucagon += ((glucTarget - s.glucagon) / 8) * DT;

    // ── Liver ───────────────────────────────────────────────────────
    const lgFill = s.liverGly / LGcap;
    const insHep = s.insulin * ISh;
    const hepSuppression = 1 / (1 + Math.pow(insHep / 12, 1.3));
    const glucagonEffect = Math.pow(s.glucagon / 70, 0.6);
    const counterReg = 1 + 2 * Math.max(0, (75 - s.glucose) / 75);
    const exerciseHGO = exercising ? 1 + 1.2 * exIntensity : 1;
    const hgoDemand = 0.0021 * W * hepSuppression * glucagonEffect * Math.sqrt(cortisol) * counterReg * exerciseHGO;

    const gngMax = 0.0013 * W * (1 + 0.3 * s.aminoAcids);
    let gng = Math.min(gngMax, 0.0007 * W * glucagonEffect * Math.sqrt(cortisol) * (1 + 0.6 * s.aminoAcids) * (0.6 + 1.1 * (1 - lgFill)));
    gng = Math.min(gng, hgoDemand + 0.0004 * W); // some GNG continues even when fed
    const glycoMax = 0.0018 * s.liverGly;
    const glycogenolysis = clamp(hgoDemand - gng, 0, glycoMax);
    // If glycogen can't meet demand, GNG stretches toward its ceiling.
    const shortfall = Math.max(0, hgoDemand - gng - glycogenolysis);
    gng = Math.min(gngMax, gng + shortfall);
    const hgo = gng + glycogenolysis;

    // First-pass hepatic uptake of absorbed carbohydrate.
    const fructose = carbAbs * fructoseShare;
    const glucoseAbs = carbAbs - fructose;
    const insEffectHep = s.insulin / (s.insulin + 25);
    const liverRoom = clamp(1 - lgFill, 0, 1);
    const hepGlucoseUptake = glucoseAbs * (0.2 + 0.3 * insEffectHep) * liverRoom;
    const fructoseToGly = fructose * liverRoom;
    const fructoseExcess = fructose - fructoseToGly; // → DNL / lactate; tracked as liver-fat signal
    fructoseOverflow += fructoseExcess * DT;
    const glySynth = hepGlucoseUptake + fructoseToGly; // fructose excess is not stored as glycogen
    s.liverGly = clamp(s.liverGly + (glySynth - glycogenolysis) * DT, 0, LGcap);
    // Half of fructose overflow is released as glucose/lactate, half → DNL
    const raPlasma = glucoseAbs - hepGlucoseUptake + 0.5 * fructoseExcess;

    // ── Energy expenditure (kcal/min) ───────────────────────────────
    let ee = rmr * (asleep ? 0.92 : 1);
    if (!asleep) ee += neatPerMin;
    let exKcal = 0;
    if (exercising) exKcal = (inAerobic ? aerobicMET : 5) * kcalPerMET - rmr;
    ee += exKcal;
    const tef = protAbs * 4 * 0.25 + carbAbs * 4 * 0.07 + fatAbs * 9 * 0.02;
    ee += tef;

    // ── Ketones & fatty acids ───────────────────────────────────────
    const lipolyticDrive =
      Math.sqrt(cortisol) * (1 + 1.6 * exIntensity) * Math.pow(s.glucagon / 70, 0.25) * (1 + 0.15 * Math.min(s.minutesSinceMeal, 1440) / 720);
    const ffaBase = 0.3 + 0.012 * FM;
    const insAdipose = s.insulin * ISadipose;
    const ffaTarget = 0.04 + (ffaBase * lipolyticDrive) / (1 + Math.pow(insAdipose / 10, 2));
    s.ffa += ((ffaTarget - s.ffa) / 20) * DT;

    const alcoholBlock = s.alcohol > 0.5 ? 0.6 : 1;
    const ketoDrive = (1 / (1 + Math.pow(s.insulin / 8, 2))) * Math.pow(clamp(1 - lgFill, 0, 1), 0.8) * (1 + 0.4 * slow.ketoAdapt);
    const bhbTarget = clamp(0.04 + 3.6 * s.ffa * Math.pow(ketoDrive, 1.4) * alcoholBlock, 0, 6);
    const bhbTau = bhbTarget > s.bhb ? 90 : 45;
    s.bhb += ((bhbTarget - s.bhb) / bhbTau) * DT;

    // ── Glucose disposal (g/min) ────────────────────────────────────
    const brainKetoneFrac = 0.7 * (s.bhb / (s.bhb + 2.5));
    const brainEnergy = 0.34; // kcal/min ≈ 120 g glucose/day
    const brainGlucose = ((brainEnergy * (1 - brainKetoneFrac)) / 4) * clamp(s.glucose / 55, 0, 1);
    const otherIndep = 0.025 * (s.glucose / 90);
    const mgFill = s.muscleGly / MGcap;
    const insUptake = 0.0095 * ISp * s.insulin * (s.glucose / 90) * (1.1 - 0.4 * mgFill);

    // Fuel partitioning for non-brain expenditure
    const protOx = 0.8 * protAbs + 0.012; // g/min, includes basal endogenous turnover
    const alcOx = Math.min(s.alcohol / DT, 0.12);
    s.alcohol = Math.max(0, s.alcohol - alcOx * DT);
    const muscleKetoneKcal = 0.08 * s.bhb * (0.6 + 0.6 * slow.ketoAdapt);
    const remaining = Math.max(0.05, ee - brainEnergy - protOx * 4 - alcOx * 7 - muscleKetoneKcal);

    const insFrac = s.insulin / (s.insulin + 20);
    // Resting carb share rises with insulin and with how full glycogen stores are.
    const cfRest = clamp((0.05 + 0.75 * insFrac) * clamp(mgFill * 1.3, 0.2, 1.1) - 0.15 * slow.ketoAdapt, 0.03, 0.9);
    let cf = cfRest;
    let contractionUptake = 0;
    if (exercising && exKcal > 0) {
      const cfEx = clamp(0.15 + 0.9 * exIntensity * exIntensity - 0.2 * slow.ketoAdapt - 0.1 * slow.fitness, 0.05, 0.95) * clamp(mgFill * 2, 0.3, 1);
      cf = (cfRest * (remaining - exKcal) + cfEx * exKcal) / remaining;
      // Contraction pulls glucose in without insulin; it tapers as glucose falls
      // (muscle shifts to its own glycogen) so moderate exercise doesn't cause hypoglycaemia.
      contractionUptake = 0.15 * ((cfEx * exKcal) / 4) * clamp((s.glucose - 55) / 35, 0, 1.4);
    }
    cf = clamp(cf, 0.03, 0.97);
    let carbOxKcal = cf * remaining;

    // Muscle glycogen hub: in from blood, out to oxidation.
    const muscleUptake = insUptake + contractionUptake;
    let mg = s.muscleGly + (muscleUptake - carbOxKcal / 4) * DT;
    if (mg > MGcap) {
      // Full stores: surplus glucose is oxidised instead of fat (carbs displace fat).
      carbOxKcal += ((mg - MGcap) / DT) * 4;
      mg = MGcap;
    }
    if (mg < 0) {
      carbOxKcal += (mg / DT) * 4;
      mg = 0;
    }
    s.muscleGly = mg;
    carbOxKcal = Math.min(carbOxKcal, remaining);
    const fatOxKcal = Math.max(0, remaining - carbOxKcal);

    // ── Plasma glucose mass balance ─────────────────────────────────
    const renal = s.glucose > 180 ? 0.002 * (s.glucose - 180) : 0;
    const pool = (s.glucose * Vd) / 1000 + (raPlasma + hgo - brainGlucose - otherIndep - muscleUptake - renal) * DT;
    s.glucose = clamp((pool * 1000) / Vd, 40, 450);

    // ── Hunger (0–10) ───────────────────────────────────────────────
    s.minutesSinceMeal += DT;
    const ketoneSatiety = 1 - 0.4 * (s.bhb / (s.bhb + 1));
    const ghrelinTarget =
      (0.25 + 0.95 * (1 - Math.exp(-s.minutesSinceMeal / 240))) * ketoneSatiety * (1 + 0.07 * sleepDebt) * (1 + 0.6 * leptinDeficit) * (asleep ? 0.6 : 1);
    s.ghrelin += ((ghrelinTarget - s.ghrelin) / 60) * DT;
    const fibre = 1 + 0.6 * inputs.carbQuality;
    const fullness = (s.gutCarb * 4 * fibre + s.gutProtein * 4 * 2.2 + s.gutFat * 9 * 0.7) / 700;
    gBaseline += ((s.glucose - gBaseline) / 180) * DT;
    const dip = Math.max(0, (gBaseline - s.glucose - 8) / 12);
    const hunger = clamp(8 * (s.ghrelin - 0.55 * fullness - 0.1 * glp1) + 1.5 * dip + 0.15 * inputs.stress, 0, 10);

    // ── Accumulate ──────────────────────────────────────────────────
    const ketoneOxKcal = brainEnergy * brainKetoneFrac + muscleKetoneKcal;
    sumG += s.glucose;
    sumG2 += s.glucose * s.glucose;
    peakG = Math.max(peakG, s.glucose);
    minG = Math.min(minG, s.glucose);
    sumI += s.insulin;
    sumK += s.bhb;
    peakK = Math.max(peakK, s.bhb);
    if (s.bhb >= 0.5) ketoSteps++;
    if (s.glucose > 140) above140++;
    carbOxG += ((carbOxKcal + brainEnergy * (1 - brainKetoneFrac)) / 4) * DT;
    fatOxG += (fatOxKcal / 9) * DT;
    protOxG += protOx * DT;
    ketOxKcal += ketoneOxKcal * DT;
    eeKcal += ee * DT;
    if (!asleep) {
      hungerSum += hunger;
      ketoneSatSum += ketoneSatiety;
      hungerN++;
      peakHunger = Math.max(peakHunger, hunger);
    }
    const oxCarb = carbOxKcal + brainEnergy * (1 - brainKetoneFrac);
    const totalOx = oxCarb + fatOxKcal + ketoneOxKcal + protOx * 4 + alcOx * 7;
    const rer = (oxCarb * 1.0 + fatOxKcal * 0.71 + ketoneOxKcal * 0.8 + protOx * 4 * 0.82 + alcOx * 7 * 0.67) / totalOx;
    rerMin = Math.min(rerMin, rer);
    rerMax = Math.max(rerMax, rer);

    if (opts.record && step % RECORD_EVERY === 0) {
      trace.push({
        t: hour,
        glucose: s.glucose,
        insulin: s.insulin,
        glucagon: s.glucagon,
        ffa: s.ffa,
        bhb: s.bhb,
        liverGly: s.liverGly,
        muscleGly: s.muscleGly,
        carbOx: oxCarb,
        fatOx: fatOxKcal,
        ketoneOx: ketoneOxKcal,
        proteinOx: protOx * 4,
        alcoholOx: alcOx * 7,
        ee,
        rer,
        hunger: asleep ? null : hunger,
        gutAbsorb: carbAbs + protAbs + fatAbs,
        hepaticOutput: hgo,
        gluconeogenesis: gng,
        muscleUptake,
        brainGlucose,
        lipolysis: clamp(s.ffa / 1.2, 0, 1),
        ketogenesis: clamp(s.bhb / 2.5, 0, 1),
        glycogenSynthesisLiver: glySynth,
        asleep,
        eating: eating || s.minutesSinceMeal < 30,
        exercising,
        cortisol,
        glp1,
      });
    }
  }

  const n = STEPS;
  const mean = sumG / n;
  const summary: DaySummary = {
    meanGlucose: mean,
    sdGlucose: Math.sqrt(Math.max(0, sumG2 / n - mean * mean)),
    peakGlucose: peakG,
    minGlucose: minG,
    fastingGlucose: fastingG,
    fastingInsulin: fastingI,
    meanInsulin: sumI / n,
    meanBhb: sumK / n,
    peakBhb: peakK,
    hoursInKetosis: (ketoSteps * DT) / 60,
    hoursAbove140: (above140 * DT) / 60,
    carbOxG,
    fatOxG,
    proteinOxG: protOxG,
    ketoneOxKcal: ketOxKcal,
    expenditureKcal: eeKcal,
    intakeKcal,
    meanHunger: hungerN ? hungerSum / hungerN : 0,
    meanKetoneSatiety: hungerN ? ketoneSatSum / hungerN : 1,
    leptinDeficit,
    peakHunger,
    fatEatenG: inputs.fatG * scale,
    rerMin,
    rerMax,
    endLiverGly: s.liverGly,
    endMuscleGly: s.muscleGly,
    fructoseOverflowG: fructoseOverflow,
    training: opts.aerobic || opts.resistance,
  };

  return { end: s, summary, trace };
}
