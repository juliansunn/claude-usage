import type { Inputs } from "./types";

/** Default person: someone with room to improve, so changes are visible. */
export const DEFAULT_PERSON: Pick<
  Inputs,
  "sex" | "age" | "heightCm" | "weightKg" | "bodyFatPct" | "baselineInsulinSensitivity" | "baselineFitness"
> = {
  sex: "male",
  age: 42,
  heightCm: 178,
  weightKg: 92,
  bodyFatPct: 30,
  baselineInsulinSensitivity: 0.6,
  baselineFitness: 0.3,
};

type Lifestyle = Omit<Inputs, keyof typeof DEFAULT_PERSON>;

export interface Preset {
  id: string;
  name: string;
  short: string;
  description: string;
  lifestyle: Lifestyle;
}

const base: Lifestyle = {
  carbsG: 280,
  proteinG: 90,
  fatG: 105,
  carbQuality: 0.3,
  fatQuality: 0.35,
  alcoholDrinksPerWeek: 5,
  mealsPerDay: 3,
  eatingWindowH: 13,
  firstMealHour: 7.5,
  stepsPerDay: 5000,
  aerobicSessionsPerWeek: 0,
  aerobicMinutes: 30,
  aerobicIntensity: 0.6,
  resistanceSessionsPerWeek: 0,
  exerciseHour: 17.5,
  sleepHours: 6.5,
  wakeHour: 7,
  stress: 6,
  appetiteFeedback: true,
};

export const PRESETS: Preset[] = [
  {
    id: "typical",
    name: "Typical Western",
    short: "Typical",
    description: "Refined-carb-heavy mixed diet slightly above maintenance, little structured exercise, slightly short sleep.",
    lifestyle: base,
  },
  {
    id: "A",
    name: "A · Sedentary, poor sleep, surplus",
    short: "A · Sedentary",
    description: "~350 kcal/day surplus, frequent snacking, ~3.5k steps, 5.5h sleep, high stress.",
    lifestyle: {
      ...base,
      carbsG: 320,
      proteinG: 80,
      fatG: 115,
      carbQuality: 0.2,
      fatQuality: 0.3,
      alcoholDrinksPerWeek: 8,
      mealsPerDay: 5,
      eatingWindowH: 15,
      firstMealHour: 7,
      stepsPerDay: 3500,
      sleepHours: 5.5,
      stress: 7.5,
    },
  },
  {
    id: "B",
    name: "B · Aerobic, good sleep, balanced",
    short: "B · Aerobic",
    description: "Whole-food balanced diet ~300 kcal below maintenance, 4×40 min moderate cardio, 7.5h sleep.",
    lifestyle: {
      ...base,
      carbsG: 320,
      proteinG: 130,
      fatG: 85,
      carbQuality: 0.75,
      fatQuality: 0.7,
      alcoholDrinksPerWeek: 2,
      mealsPerDay: 3,
      eatingWindowH: 11,
      firstMealHour: 7.5,
      stepsPerDay: 8000,
      aerobicSessionsPerWeek: 4,
      aerobicMinutes: 40,
      aerobicIntensity: 0.6,
      sleepHours: 7.5,
      stress: 4,
    },
  },
  {
    id: "C",
    name: "C · Ketogenic",
    short: "C · Keto",
    description: "~30 g carbs, high fat, adequate protein, planned ~300 kcal below maintenance; ketone-driven appetite effects may lower intake further.",
    lifestyle: {
      ...base,
      carbsG: 30,
      proteinG: 125,
      fatG: 190,
      carbQuality: 0.8,
      fatQuality: 0.5,
      alcoholDrinksPerWeek: 1,
      mealsPerDay: 2,
      eatingWindowH: 8,
      firstMealHour: 11,
      stepsPerDay: 7000,
      aerobicSessionsPerWeek: 2,
      aerobicMinutes: 30,
      aerobicIntensity: 0.5,
      resistanceSessionsPerWeek: 1,
      sleepHours: 7.5,
      stress: 4,
    },
  },
  {
    id: "D",
    name: "D · High protein + lifting",
    short: "D · Lifting",
    description: "Moderate carbs, high protein, 3× resistance + 2× cardio, ~250 kcal below maintenance.",
    lifestyle: {
      ...base,
      carbsG: 290,
      proteinG: 175,
      fatG: 85,
      carbQuality: 0.75,
      fatQuality: 0.7,
      alcoholDrinksPerWeek: 2,
      mealsPerDay: 3,
      eatingWindowH: 10,
      firstMealHour: 8,
      stepsPerDay: 9000,
      aerobicSessionsPerWeek: 2,
      aerobicMinutes: 30,
      aerobicIntensity: 0.7,
      resistanceSessionsPerWeek: 3,
      sleepHours: 7.5,
      stress: 4,
    },
  },
  {
    id: "if",
    name: "16:8 time-restricted eating",
    short: "16:8 fasting",
    description: "Same food as 'Typical' compressed into an 8-hour window, two meals.",
    lifestyle: {
      ...base,
      mealsPerDay: 2,
      eatingWindowH: 7,
      firstMealHour: 12,
    },
  },
];

export function presetInputs(id: string, person = DEFAULT_PERSON): Inputs {
  const p = PRESETS.find((x) => x.id === id) ?? PRESETS[0];
  return { ...person, ...p.lifestyle };
}
