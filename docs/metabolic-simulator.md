# Metabolic Health Simulator: design notes

Route: `/metabolism` · Engine: `src/metabolism/` · UI: `src/components/metabolism/`

An interactive educational tool. Users change diet, meal timing, exercise, sleep and stress, then see two things: how fuels and hormones move inside a single day, and how those days compound into body composition, liver fat, insulin sensitivity and lab markers over months.

**Not a diagnostic or predictive medical tool.** Every relationship is simplified, and the parameters are illustrative. They are chosen so outputs fall in physiologically plausible ranges and move in the right direction, not fitted to individual data.

---

## 1. Minimum credible components

The test for keeping a component: would removing it make the model *teach something wrong*?

| Layer | Component | Why it's needed |
|---|---|---|
| Fuel pools | Plasma glucose, liver glycogen, muscle glycogen, gut contents (carb/protein/fat), alcohol | Glycogen is the hidden buffer that explains why low-carb effects take days, and why early weight loss is water |
| Fuel pools | Free fatty acids (FFA), β-hydroxybutyrate (BHB) | Needed to show fat mobilisation, ketosis and metabolic flexibility |
| Hormones | Insulin, glucagon | The storage ↔ mobilisation switch; the insulin : glucagon ratio drives hepatic output and ketogenesis |
| Hormones | Incretin (GLP-1) index, cortisol (circadian + stress + sleep debt), ghrelin, leptin | Meal-driven insulin amplification, the dawn phenomenon, the stress/sleep effects, appetite |
| Organs | Liver (glycogen, gluconeogenesis, ketogenesis, fat), muscle (insulin + contraction uptake), brain (fixed glucose need, ketone sparing), adipose (lipolysis, visceral share), pancreas, gut | The body map is the mental model |
| Slow state | Fat mass, lean mass, visceral-fat share, liver fat, **peripheral vs hepatic** insulin sensitivity, fitness, keto-adaptation, beta-cell function, inflammation, adaptive thermogenesis | Needed for weeks → years. Splitting peripheral from hepatic IS separates *post-meal* glucose from *fasting* glucose |
| Behaviour | Intake drift from appetite signals | The difference between a diet's physiology and its sustainability |

Left out on purpose for the MVP: amino-acid/protein-turnover detail, lactate/Cori cycle, separate GIP, thyroid, sex hormones, menstrual cycle, gut microbiome, fibre types, the fructose/glucose transporter split beyond a single "fructose share", and DKA (explicitly out of scope).

## 2. Relationships and feedback loops

Two coupled timescales:

**Fast model** (`day.ts`), Euler integration, 2-min step (5-min for long runs):

```
gut ──absorb (slowed by fat, protein, fibre)──▶ portal
portal ──first pass (∝ insulin × glycogen room)──▶ liver glycogen
portal ──remainder──▶ plasma glucose ◀── hepatic output = glycogenolysis + gluconeogenesis
                                              ▲ glucagon, cortisol, low glucose
                                              ▼ insulin × hepatic IS
plasma glucose ──▶ brain   (≈0.34 kcal/min, ketones replace up to ~60%)
               ──▶ muscle  (insulin × peripheral IS  +  contraction) ──▶ muscle glycogen ──▶ carb oxidation
pancreas: insulin ∝ (G−68)^1.4 × beta-cell × incretin × amino acids × compensation(1/IS)
          glucagon ∝ amino acids × exercise × (95/G)² ÷ insulin
adipose:  FFA ∝ fat mass × lipolytic drive (cortisol, exercise, fasting) ÷ (1 + (insulin×√IS / 10)²)
liver:    BHB_ss ∝ FFA × [low insulin × depleted glycogen × keto-adaptation]^1.4
fuel mix: carb share of non-brain expenditure ↑ insulin, ↑ glycogen fill, ↑ exercise intensity²
          (crossover concept), ↓ keto-adaptation; full glycogen spills to carb oxidation
hunger:   ghrelin(time since meal, sleep debt, leptin fall, ketones) − fullness(protein > carb > fat) − GLP-1 + reactive dip
```

Key loops captured:
- **Glucose ⇄ insulin** negative feedback, with *compensatory hyperinsulinaemia*: lower IS gives more insulin, so glucose looks near-normal while insulin rises. Teaches "glucose regulation ≠ insulin sensitivity".
- **Insulin ⊣ lipolysis ⊣ ketogenesis**: small insulin rises shut down FFA release, so ketosis needs both low insulin and depleted liver glycogen.
- **Glycogen as buffer**: liver glycogen depletes over ~1–3 days of very low carb, which gates ketogenesis. This produces the realistic multi-day ramp into ketosis.
- **Exercise**: contraction uptake (insulin-independent), higher hepatic output, more glucagon and lipolysis, plus a 24–48 h insulin-sensitivity boost (`recentExercise`).
- **Keto-adaptation**: more fat and ketone oxidation, and glucose sparing ("physiological insulin resistance"), so post-carb glucose looks worse even though nothing pathological changed.

**Slow model** (`longterm.ts`). Each simulated day runs the full fast model and uses that day's summary to update slow state. Each slow variable relaxes toward a target with a time constant:

| Variable | Target driven by | τ (days) |
|---|---|---|
| Fat / lean mass | Energy balance, Forbes partition modified by protein (g/kg) and resistance training, plus slow recomposition | — (daily) |
| Adaptive thermogenesis | Smoothed energy balance | 21 |
| Liver fat | Visceral fat, refined carbs ÷ IS, fructose overflow, alcohol, surplus | 35 (↓) / 45 (↑) |
| Visceral-fat share | Stress, alcohol, sleep debt, fitness, IS | 90 |
| Peripheral IS | start × (lifestyle factor / factor at start)^gain; factor = f(VAT, fitness, sleep, stress, inflammation, energy balance) | 28 |
| Hepatic IS | As above × exp(−0.035 × Δliver fat) | 14 |
| Fitness | 7-day training load | 42 |
| Keto-adaptation | Mean BHB | 10 (↑) / 7 (↓) |
| TG / HDL / LDL | Carbs × IS, liver fat, alcohol, fitness / TG, fitness, VAT / saturated fat, very-low-carb effect | 14 / 35 / 28 |
| HbA1c | Mean glucose (ADAG: eAG = 28.7·A1c − 46.7) | 50 |
| Beta-cell function | Chronic mean glucose > 115, liver fat | years |

IS is modelled **relative to the person's own starting value**. With unchanged habits it doesn't drift, which avoids the common simulator failure where the baseline "decays" on its own.

## 3. Controlled vs calculated

- **User-controlled** (the `Inputs` type): macros (g), carb and fat quality, alcohol, meals/day, eating window, first meal time, steps, cardio sessions/duration/intensity, resistance sessions, training time, sleep, wake time, stress, an appetite-feedback toggle. Starting point: sex, age, weight, body-fat %, starting insulin sensitivity, starting fitness.
- **Calculated by the model**: everything else. Calories are *derived* from macros, not set separately, so the two can't contradict each other. Insulin sensitivity is a *starting trait* plus a *state the model evolves*. Users don't drag it directly mid-run, because it is an outcome of lifestyle, not a lever.

Each displayed variable carries a **measurability badge** (`catalog.ts`): Wearable (CGM, HR), At-home (scale, ketone meter, hunger self-report), Lab test, Imaging (DEXA, MRI-PDFF), Calculated (HOMA-IR), Model only (glycogen, glucagon, IS, fat oxidation). For example, the UI states plainly that CGM shows glucose but cannot measure insulin sensitivity.

## 4. Multi-timescale simulation without false precision

- **One mechanism, many horizons.** The same minute-level model runs for every day of a 2-year horizon (~260k steps per run, ~100–150 ms). There is no separate "long-term formula" that could contradict the day view. The day view at "Month 3" uses the long-term state at day 90.
- **Responder band.** Every long-term run is repeated with *low* and *high* responder parameter sets (insulin-sensitivity gain, adaptation, appetite compensation, ectopic-fat responsiveness). The UI shows a shaded range rather than a single line, and the report card shows end values with a range.
- **Relaxation dynamics rather than extrapolation.** Slow variables approach targets asymptotically with stated time constants, so curves saturate rather than running away.
- **Behaviour is separated and switchable.** The appetite → intake drift can be turned off to show physiology under perfect adherence.
- **Language.** "Trajectories, not predictions", reference ranges labelled "for orientation", and a visible not-medical disclaimer.

Known simplifications to be honest about: hepatic/peripheral IS dynamics are phenomenological; lipid models are directional; the visceral-fat share is crude; there is no sex-hormone or menopause effect; ketone kinetics are tuned to land in published ranges (≈0.5–1.5 mM within a week of ~30 g/day carbs) rather than derived.

## 5. Visual experience

1. **Body map** (SVG): organs are clickable. Animated flows show glucose (blue), fatty acids (orange) and ketones (aqua), with thickness and speed scaled to flux. Glycogen appears as a blue fill level in the liver and thighs, liver fat as a yellow tint, visceral fat as an orange halo that grows. Body shape widens with body-fat %. Blood glucose sits live in the "heart". Play/scrub through the day. The organ panel explains the organ's job, its live values, the hormones acting on it, and how you'd measure it.
2. **Minutes to hours**: synced small-multiple charts (glucose, insulin, glucagon, fuel-mix stack, glycogen, BHB, FFA, hunger, RER), with sleep, meal and exercise bands and a shared time cursor. Each chart has one axis, with no dual axes.
3. **Weeks to years**: tabbed small multiples (body composition, insulin & glucose, lipids & inflammation, appetite & energy) with responder bands and an optional pinned comparison scenario. A lab-style report card shows start vs end, measurability badges and better/worse markers.
4. **Insights**: generated from the current run (e.g. "high fat burning ≠ fat loss: burned 161 g, ate 190 g"), plus a fixed panel of the core distinctions.

## 6. MVP scope (what's built) and next steps

Built: everything above, plus six presets (Typical; A Sedentary; B Aerobic; C Keto; D High-protein + lifting; 16:8 TRE), scenario pinning, a snapshot-day selector (Day 1 → Year 2), a training/rest day toggle, and a Web Worker so slider drags don't block the UI.

Good next steps, roughly in order:
1. **Validation pass**: compare day curves with published mean CGM/insulin responses (mixed meals, OGTT) and long-term curves with trial outcomes (e.g. DiRECT, Hall's carb-vs-fat ward studies, DPP). Store those as regression fixtures.
2. **Unit tests** for the engine: monotonic responses (more carbs → higher peak glucose; lower IS → higher fasting insulin; deficit → fat loss).
3. **Meal builder**: individual meals with timing and composition instead of an even split; post-meal walks; an OGTT "test" button.
4. **Personal calibration**: import CGM / weight / lab data and fit a handful of parameters (IS, beta-cell, absorption rate) per person, with uncertainty.
5. **More physiology**: lactate/Cori cycle, a separate GIP, menstrual cycle, menopause, medications (metformin, GLP-1 RAs) as clearly labelled what-ifs.
6. **Shareable scenarios** via URL state.
7. **Move to its own repo/app**: the engine has no React dependency and the UI is self-contained, so lifting it out is a copy of three directories.
