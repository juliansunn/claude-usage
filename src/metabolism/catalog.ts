/**
 * Educational content: what each organ does, and — critically — how each
 * variable could actually be known in the real world.
 */

export type Measurability =
  | "wearable" // continuous or wearable device
  | "home" // intermittent at-home measurement
  | "lab" // periodic laboratory test
  | "imaging" // DEXA / MRI / ultrasound
  | "derived" // calculated from measured values
  | "simulated"; // internal model state, not directly measurable in daily life

export const MEASURABILITY_LABEL: Record<Measurability, string> = {
  wearable: "Wearable",
  home: "At-home",
  lab: "Lab test",
  imaging: "Imaging",
  derived: "Calculated",
  simulated: "Model only",
};

export const MEASURABILITY_HELP: Record<Measurability, string> = {
  wearable: "Measured continuously by a wearable (CGM, HR strap, watch).",
  home: "Measured intermittently at home (scale, BP cuff, ketone meter).",
  lab: "Requires a periodic blood test.",
  imaging: "Requires imaging such as DEXA, MRI or ultrasound elastography.",
  derived: "Calculated from other measurements (e.g. HOMA-IR from fasting glucose × insulin).",
  simulated: "An internal model variable. Can't be measured in everyday life — only estimated, or assessed with specialist research tests.",
};

export interface MetricInfo {
  label: string;
  unit: string;
  measure: Measurability;
  how: string;
  /** Rough reference range for orientation — not a clinical threshold. */
  ref?: string;
}

export const METRICS: Record<string, MetricInfo> = {
  glucose: { label: "Blood glucose", unit: "mg/dL", measure: "wearable", how: "CGM (interstitial, ~5–15 min lag) or finger-stick.", ref: "70–140 typical day" },
  insulin: { label: "Insulin", unit: "µU/mL", measure: "lab", how: "Only fasting insulin is routinely measurable (lab). Post-meal curves need research testing.", ref: "fasting 2–10" },
  glucagon: { label: "Glucagon", unit: "pg/mL", measure: "simulated", how: "Research assays only; not part of routine care." },
  ffa: { label: "Free fatty acids", unit: "mmol/L", measure: "simulated", how: "Research/lab assay; not routinely ordered.", ref: "0.1–0.8" },
  bhb: { label: "Ketones (BHB)", unit: "mmol/L", measure: "home", how: "Finger-stick blood ketone meter; continuous ketone monitors are emerging.", ref: "≥0.5 nutritional ketosis" },
  liverGly: { label: "Liver glycogen", unit: "g", measure: "simulated", how: "Only by research ¹³C-MRS." },
  muscleGly: { label: "Muscle glycogen", unit: "g", measure: "simulated", how: "Muscle biopsy or research ¹³C-MRS." },
  fatOx: { label: "Fat oxidation", unit: "kcal/min", measure: "simulated", how: "Estimated with indirect calorimetry (metabolic cart / RER)." },
  hunger: { label: "Hunger", unit: "0–10", measure: "home", how: "Subjective self-report (visual analogue scale). Not the same thing as intake." },
  weight: { label: "Body weight", unit: "kg", measure: "home", how: "Scale. Includes water and glycogen, which swing by 1–3 kg." },
  fatMass: { label: "Fat mass", unit: "kg", measure: "imaging", how: "DEXA best; BIA scales are rough estimates." },
  leanMass: { label: "Lean mass", unit: "kg", measure: "imaging", how: "DEXA." },
  vat: { label: "Visceral fat", unit: "kg", measure: "imaging", how: "DEXA VAT estimate or MRI; waist circumference is a proxy.", ref: "<1 kg lower risk" },
  liverFat: { label: "Liver fat", unit: "%", measure: "imaging", how: "MRI-PDFF (gold standard) or FibroScan CAP. ALT is a weak proxy.", ref: "<5% normal" },
  periphIS: { label: "Muscle insulin sensitivity", unit: "×", measure: "simulated", how: "Clamp studies or OGTT-derived indices (Matsuda). CGM alone can't measure it.", ref: "1.0 ≈ typical healthy" },
  hepaticIS: { label: "Liver insulin sensitivity", unit: "×", measure: "simulated", how: "Reflected in fasting glucose & HOMA-IR; directly only with tracer studies." },
  fastingGlucose: { label: "Fasting glucose", unit: "mg/dL", measure: "lab", how: "Lab or CGM overnight value.", ref: "<100 normal" },
  fastingInsulin: { label: "Fasting insulin", unit: "µU/mL", measure: "lab", how: "Lab test.", ref: "2–10" },
  homaIR: { label: "HOMA-IR", unit: "", measure: "derived", how: "Fasting glucose × fasting insulin / 405.", ref: "<1.5 favourable" },
  hba1c: { label: "HbA1c", unit: "%", measure: "lab", how: "Lab; reflects ~3 months of average glucose.", ref: "<5.7 normal" },
  glucoseSD: { label: "Glucose variability (SD)", unit: "mg/dL", measure: "wearable", how: "From CGM data.", ref: "<20" },
  tg: { label: "Triglycerides", unit: "mg/dL", measure: "lab", how: "Lipid panel.", ref: "<150; <100 optimal" },
  hdl: { label: "HDL-C", unit: "mg/dL", measure: "lab", how: "Lipid panel.", ref: ">40 M / >50 F" },
  ldl: { label: "LDL-C", unit: "mg/dL", measure: "lab", how: "Lipid panel.", ref: "<100" },
  apoB: { label: "ApoB", unit: "mg/dL", measure: "lab", how: "Lab; better marker of atherogenic particle number than LDL-C.", ref: "<90" },
  alt: { label: "ALT", unit: "U/L", measure: "lab", how: "Liver enzyme; weakly tracks liver fat.", ref: "<33" },
  hsCRP: { label: "hs-CRP", unit: "mg/L", measure: "lab", how: "Inflammation marker.", ref: "<1 low risk" },
  restingHR: { label: "Resting HR", unit: "bpm", measure: "wearable", how: "Watch / chest strap.", ref: "lower = fitter" },
  fitness: { label: "Fitness index", unit: "0–1", measure: "simulated", how: "Real-world proxy: VO₂max test or watch estimate." },
};

export interface OrganInfo {
  id: OrganId;
  name: string;
  role: string;
  processes: string[];
  hormones: string[];
  measurable: string;
}

export type OrganId = "brain" | "pancreas" | "liver" | "muscle" | "adipose" | "gut";

export const ORGANS: Record<OrganId, OrganInfo> = {
  brain: {
    id: "brain",
    name: "Brain",
    role: "Uses ~20% of resting energy, about 120 g of glucose a day. It can't burn fatty acids directly, but as ketones rise it can cover up to ~60% of its needs with them. The hypothalamus combines leptin, ghrelin, GLP-1, insulin and glucose signals into hunger.",
    processes: ["Glucose oxidation (insulin-independent)", "Ketone oxidation when BHB is elevated", "Appetite regulation (hypothalamus)"],
    hormones: ["Ghrelin ↑ hunger", "Leptin ↓ hunger (long-term)", "GLP-1 / PYY ↓ hunger (meal)", "Cortisol"],
    measurable: "Hunger can only be self-reported. Brain fuel use needs PET imaging.",
  },
  pancreas: {
    id: "pancreas",
    name: "Pancreas",
    role: "Beta cells release insulin as glucose rises, amplified by gut incretins (GLP-1, GIP) and amino acids. Alpha cells release glucagon when glucose falls, and after protein. The insulin-to-glucagon ratio is the main switch between storing fuel and releasing it.",
    processes: ["Insulin secretion (glucose × incretins × amino acids)", "Glucagon secretion (low glucose, protein, exercise)", "Compensatory hyperinsulinaemia in insulin resistance"],
    hormones: ["Insulin", "Glucagon", "GLP-1 (from gut) amplifies insulin"],
    measurable: "Fasting insulin and C-peptide (lab). Glucagon is research-only.",
  },
  liver: {
    id: "liver",
    name: "Liver",
    role: "The body's glucose buffer. It stores ~100 g of glycogen after meals and releases glucose between them, by glycogen breakdown and then gluconeogenesis. When insulin is low and glycogen is depleted it turns fatty acids into ketones. Excess fructose, alcohol and energy surplus build liver fat, which makes the liver resistant to insulin's 'stop' signal.",
    processes: ["Glycogen storage & glycogenolysis", "Gluconeogenesis (from amino acids, lactate, glycerol)", "Ketogenesis (FFA → BHB)", "De novo lipogenesis → liver fat"],
    hormones: ["Insulin ↓ glucose output", "Glucagon ↑ glucose output & ketogenesis", "Cortisol ↑ gluconeogenesis"],
    measurable: "Liver fat: MRI-PDFF or FibroScan. ALT is a rough proxy. Glycogen: research only.",
  },
  muscle: {
    id: "muscle",
    name: "Skeletal muscle",
    role: "The largest glucose sink after meals (insulin → GLUT4), and the largest glycogen store (~300–500 g). Contraction pulls glucose in without insulin, which is why exercise lowers glucose and improves insulin sensitivity for 24–48 h. Muscle shifts toward carbohydrate as intensity rises (the 'crossover' concept).",
    processes: ["Insulin-mediated glucose uptake", "Contraction-mediated uptake (insulin-independent)", "Glycogen storage & use", "Fat & ketone oxidation"],
    hormones: ["Insulin", "Adrenaline (exercise)"],
    measurable: "Insulin sensitivity needs clamp/OGTT. Fitness: VO₂max. Mass: DEXA.",
  },
  adipose: {
    id: "adipose",
    name: "Adipose tissue",
    role: "Long-term energy store, holding tens of thousands of kcal. Lipolysis releases fatty acids and is very sensitive to insulin: small rises in insulin shut it down. Visceral fat (around the organs) is more metabolically active and inflammatory than subcutaneous fat. It drains straight to the liver and is linked to insulin resistance.",
    processes: ["Triglyceride storage", "Lipolysis → free fatty acids", "Leptin secretion (∝ fat mass)", "Inflammatory signalling (visceral)"],
    hormones: ["Insulin ↓ lipolysis", "Adrenaline / cortisol ↑ lipolysis", "Leptin (secreted)"],
    measurable: "DEXA / MRI for fat mass and visceral fat; waist circumference as a proxy.",
  },
  gut: {
    id: "gut",
    name: "Gut",
    role: "Digests and absorbs nutrients. Fibre, fat and protein slow carbohydrate absorption and blunt glucose spikes. Gut cells release incretins (GLP-1, GIP) that boost insulin, slow stomach emptying and signal fullness. The stomach releases ghrelin when empty.",
    processes: ["Carbohydrate, protein and fat absorption", "Incretin (GLP-1/GIP) release", "Ghrelin secretion (empty stomach)"],
    hormones: ["GLP-1", "GIP", "PYY", "Ghrelin"],
    measurable: "Indirectly via CGM curves after meals; hormones research-only.",
  },
};

/** Concepts the brief explicitly wants the tool to teach. */
export const DISTINCTIONS: { title: string; body: string }[] = [
  {
    title: "Ketosis is a fuel state, not a health score",
    body: "Nutritional ketosis (≈0.5–3 mM BHB) means the liver is making ketones because insulin is low and glycogen is depleted. Many people are metabolically healthy without it. Insulin-resistant people can be in ketosis. Metabolic flexibility is the ability to switch fuels when needed, not to stay in any one state.",
  },
  {
    title: "Nutritional ketosis ≠ diabetic ketoacidosis",
    body: "Diabetic ketoacidosis (DKA) involves ketones typically >10 mM together with very high glucose and acidosis, caused by a near-absence of insulin. In nutritional ketosis insulin is still present and caps ketone production. This model does not simulate DKA.",
  },
  {
    title: "Fat oxidation ≠ body-fat loss",
    body: "Low-carb diets raise the fat you burn, and they also raise the fat you eat. Body fat only falls when fat oxidised over time exceeds fat stored. The day view compares 'fat burned' with 'fat eaten' for exactly this reason.",
  },
  {
    title: "Glucose regulation ≠ insulin sensitivity",
    body: "Normal glucose can hide insulin resistance if the pancreas compensates with more insulin. Fasting insulin and HOMA-IR reveal what glucose alone can't. On the other hand, keto-adapted people can show higher post-meal glucose after a carb load ('physiological insulin resistance'). That reflects glucose sparing, not disease.",
  },
  {
    title: "Hunger ≠ intake ≠ outcome",
    body: "Time-restricted eating can raise hunger before meals yet lower total intake. Ketones and protein may blunt appetite. The model keeps subjective hunger, actual intake and metabolic outcome separate. You can switch the behavioural feedback off to see the purely physiological effect.",
  },
  {
    title: "Early weight change is mostly water",
    body: "Each gram of glycogen holds roughly 3 g of water. Cutting carbs drains glycogen and can drop 1–3 kg in the first week before much fat has changed. The long-term weight curve includes this effect.",
  },
  {
    title: "Trajectories, not predictions",
    body: "The shaded band shows a low-to-high responder range. Real people vary more than this, and the model's relationships are simplified, so treat the curves as directions and rough magnitudes.",
  },
];
