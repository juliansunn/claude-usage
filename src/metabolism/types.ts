/**
 * Core types for the metabolic simulator.
 *
 * The engine is deliberately framework-free (no React imports) so the
 * physiological model can evolve, be unit-tested, or move to a worker /
 * server without touching the visualization layer.
 */

export type Sex = "male" | "female";

/** Everything a user can directly control. Units are noted per field. */
export interface Inputs {
  // ── Person (starting point) ─────────────────────────────────────────
  sex: Sex;
  age: number; // years
  heightCm: number;
  weightKg: number;
  bodyFatPct: number; // % of body weight
  /** Starting whole-body insulin sensitivity, 1.0 = typical healthy adult. */
  baselineInsulinSensitivity: number; // 0.25–1.5
  /** Starting cardiorespiratory fitness, 0–1 (unitless index). */
  baselineFitness: number;

  // ── Diet ────────────────────────────────────────────────────────────
  carbsG: number; // g/day
  proteinG: number; // g/day
  fatG: number; // g/day
  /** 0 = refined / sugary / liquid carbs, 1 = whole-food, high fibre. */
  carbQuality: number;
  /** 0 = mostly saturated fat, 1 = mostly unsaturated. */
  fatQuality: number;
  alcoholDrinksPerWeek: number; // 14 g ethanol each

  // ── Timing ──────────────────────────────────────────────────────────
  mealsPerDay: number; // 1–6
  eatingWindowH: number; // hours between first and last meal
  firstMealHour: number; // 0–24 clock hour

  // ── Movement ────────────────────────────────────────────────────────
  stepsPerDay: number;
  aerobicSessionsPerWeek: number;
  aerobicMinutes: number; // per session
  /** 0.3 = very easy, 0.6 = moderate / "zone 2-3", 0.9 = intervals. */
  aerobicIntensity: number;
  resistanceSessionsPerWeek: number;
  exerciseHour: number; // clock hour sessions start

  // ── Recovery ────────────────────────────────────────────────────────
  sleepHours: number;
  wakeHour: number;
  stress: number; // 0–10 perceived

  // ── Behaviour ───────────────────────────────────────────────────────
  /** When on, simulated hunger nudges actual intake away from the plan. */
  appetiteFeedback: boolean;
}

/** Slow-moving state that evolves over days → months. */
export interface SlowState {
  day: number;
  fatMassKg: number;
  leanMassKg: number;
  /** Muscle / peripheral insulin sensitivity (1 = typical healthy). */
  periphIS: number;
  /** Hepatic insulin sensitivity — governs fasting glucose output. */
  hepaticIS: number;
  liverFatPct: number;
  /** Share of fat mass stored viscerally. */
  vatFrac: number;
  fitness: number; // 0–1
  /** 0–1: how adapted fat/ketone oxidation machinery is to low carb. */
  ketoAdapt: number;
  /** 0–1.2: beta-cell secretory capacity. */
  betaCell: number;
  inflammation: number; // 0–1
  /** kcal/day offset to resting expenditure from metabolic adaptation. */
  adaptiveThermo: number;
  /** EMA of exercise load — drives the 24–48h post-exercise IS boost. */
  recentExercise: number;
  /** 7-day EMA of training load, feeds the fitness target. */
  trainingLoad: number;
  tg: number; // mg/dL
  hdl: number; // mg/dL
  ldl: number; // mg/dL
  /** ~3-month glycation-weighted mean glucose (mg/dL) → HbA1c. */
  a1cGlucose: number;
  /** Fat mass at plan start (kg) — the reference leptin is compared to. */
  leptinRef: number;
  /** Multiplier applied to planned intake (appetite-driven drift). */
  intakeScale: number;
  /** Glycogen at plan start, so weight can include glycogen-bound water. */
  glycogenRef: number;
}

/** Fast state that evolves minute by minute within a day. */
export interface FastState {
  glucose: number; // mg/dL plasma
  insulin: number; // µU/mL
  glucagon: number; // pg/mL
  ffa: number; // mmol/L free fatty acids
  bhb: number; // mmol/L beta-hydroxybutyrate
  liverGly: number; // g
  muscleGly: number; // g
  gutCarb: number; // g in gut awaiting absorption
  gutProtein: number;
  gutFat: number;
  alcohol: number; // g ethanol awaiting oxidation
  aminoAcids: number; // index, 0 ≈ fasting
  ghrelin: number; // index
  minutesSinceMeal: number;
}

/** One sample of the within-day simulation (recorded every 10 minutes). */
export interface DayPoint {
  t: number; // hours since midnight
  glucose: number;
  insulin: number;
  glucagon: number;
  ffa: number;
  bhb: number;
  liverGly: number;
  muscleGly: number;
  /** kcal/min by fuel */
  carbOx: number;
  fatOx: number;
  ketoneOx: number;
  proteinOx: number;
  alcoholOx: number;
  ee: number;
  rer: number;
  /** null while asleep (not reported). */
  hunger: number | null;
  // fluxes, g/min, for the body visualization
  gutAbsorb: number;
  hepaticOutput: number;
  gluconeogenesis: number;
  muscleUptake: number;
  brainGlucose: number;
  lipolysis: number; // normalised 0–1
  ketogenesis: number; // normalised 0–1
  glycogenSynthesisLiver: number;
  asleep: boolean;
  eating: boolean;
  exercising: boolean;
  cortisol: number;
  glp1: number;
}

export interface DaySummary {
  meanGlucose: number;
  sdGlucose: number;
  peakGlucose: number;
  minGlucose: number;
  fastingGlucose: number;
  fastingInsulin: number;
  meanInsulin: number;
  meanBhb: number;
  peakBhb: number;
  hoursInKetosis: number; // BHB ≥ 0.5 mM
  hoursAbove140: number;
  carbOxG: number;
  fatOxG: number;
  proteinOxG: number;
  ketoneOxKcal: number;
  expenditureKcal: number;
  intakeKcal: number;
  meanHunger: number; // waking hours, 0–10
  /** 1 = no effect; <1 means circulating ketones are blunting appetite. */
  meanKetoneSatiety: number;
  /** 0–1: leptin fall vs. starting fat mass. */
  leptinDeficit: number;
  peakHunger: number;
  fatEatenG: number;
  rerMin: number;
  rerMax: number;
  endLiverGly: number;
  endMuscleGly: number;
  fructoseOverflowG: number; // liver DNL proxy
  training: boolean;
}

export interface DayResult {
  end: FastState;
  summary: DaySummary;
  trace: DayPoint[];
}

/** Daily record of the long-term simulation. */
export interface LongPoint {
  day: number;
  weightKg: number;
  fatMassKg: number;
  leanMassKg: number;
  bodyFatPct: number;
  vatKg: number;
  liverFatPct: number;
  periphIS: number;
  hepaticIS: number;
  fastingGlucose: number;
  fastingInsulin: number;
  homaIR: number;
  hba1c: number;
  meanGlucose: number;
  glucoseSD: number;
  tg: number;
  hdl: number;
  ldl: number;
  apoB: number;
  alt: number;
  hsCRP: number;
  restingHR: number;
  fitness: number;
  ketoAdapt: number;
  meanBhb: number;
  meanHunger: number;
  plannedKcal: number;
  actualKcal: number;
  /** Appetite-driven intake drift vs plan, % (positive = eating more). */
  intakeDriftPct: number;
  expenditureKcal: number;
  fatOxG: number;
  fatEatenG: number;
}

/**
 * Responder profile. The same lifestyle produces different trajectories in
 * different people; running a low / typical / high responder set gives an
 * honest "plausible range" rather than a single falsely-precise line.
 */
export interface ResponderParams {
  name: "low" | "typical" | "high";
  /** Scales how strongly IS moves toward its lifestyle-driven target. */
  isGain: number;
  /** Scales metabolic adaptation (adaptive thermogenesis). */
  adaptationGain: number;
  /** Scales how much hunger changes actual intake. */
  appetiteGain: number;
  /** Scales liver-fat and visceral-fat responsiveness. */
  ectopicGain: number;
}

export interface Snapshot {
  day: number;
  slow: SlowState;
  fast: FastState;
}

export interface LongResult {
  points: LongPoint[];
  snapshots: Snapshot[];
}

export interface LongRange {
  typical: LongResult;
  low: LongPoint[];
  high: LongPoint[];
}
