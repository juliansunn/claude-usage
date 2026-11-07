"use client";

import type { OrganId } from "@/metabolism/catalog";
import type { DayPoint } from "@/metabolism/types";

const CX = 160;
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

interface Props {
  point: DayPoint;
  liverGlyCap: number;
  muscleGlyCap: number;
  vatKg: number;
  liverFatPct: number;
  bodyFatPct: number;
  selected: OrganId | null;
  onSelect: (id: OrganId) => void;
}

function Flow({ d, flux, color, label }: { d: string; flux: number; color: string; label: string }) {
  const f = clamp(flux, 0, 1.5);
  if (f < 0.03) return <path d={d} fill="none" stroke={color} strokeOpacity={0.12} strokeWidth={1.5} />;
  const duration = clamp(2.4 / (f + 0.1), 0.35, 8);
  return (
    <path
      d={d}
      fill="none"
      stroke={color}
      strokeLinecap="round"
      strokeWidth={1.5 + 3.5 * clamp(f, 0, 1)}
      strokeOpacity={0.35 + 0.6 * clamp(f, 0, 1)}
      className="m-flow"
      style={{ animationDuration: `${duration}s` }}
    >
      <title>{label}</title>
    </path>
  );
}

function OrganGroup({
  id,
  label,
  selected,
  onSelect,
  children,
}: {
  id: OrganId;
  label: string;
  selected: OrganId | null;
  onSelect: (id: OrganId) => void;
  children: React.ReactNode;
}) {
  const isSel = selected === id;
  return (
    <g
      role="button"
      tabIndex={0}
      aria-label={`${label}: show details`}
      aria-pressed={isSel}
      onClick={() => onSelect(id)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect(id);
        }
      }}
      style={{ cursor: "pointer", outline: "none" }}
      stroke={isSel ? "var(--text-primary)" : "var(--m-body-stroke)"}
      strokeWidth={isSel ? 2 : 1}
    >
      {children}
    </g>
  );
}

const fmtClock = (t: number) => {
  const h = Math.floor(t) % 24;
  const m = Math.round((t - Math.floor(t)) * 60) % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
};

export function BodyMap({ point: p, liverGlyCap, muscleGlyCap, vatKg, liverFatPct, bodyFatPct, selected, onSelect }: Props) {
  // Body shape responds to body-fat %, visceral blob to VAT.
  const waist = clamp(38 + 1.1 * (bodyFatPct - 12), 36, 78);
  const hip = clamp(46 + 0.7 * (bodyFatPct - 12), 44, 72);
  const torso = `M 95 110 Q ${CX} 98 225 110 L 230 165 Q ${CX + waist + 8} 235 ${CX + waist} 300 Q ${CX + hip} 325 ${CX + hip} 345 L ${CX - hip} 345 Q ${CX - hip} 325 ${CX - waist} 300 Q ${CX - waist - 8} 235 90 165 Z`;
  const leftArm = "M 95 112 Q 70 120 68 165 L 60 300 Q 58 318 70 320 Q 82 318 82 300 L 92 180 Z";
  const rightArm = "M 225 112 Q 250 120 252 165 L 260 300 Q 262 318 250 320 Q 238 318 238 300 L 228 180 Z";
  const leftLeg = `M ${CX - hip + 2} 340 L ${CX - 6} 340 L ${CX - 12} 540 Q ${CX - 28} 550 ${CX - 44} 540 L ${CX - hip} 365 Z`;
  const rightLeg = `M ${CX + hip - 2} 340 L ${CX + 6} 340 L ${CX + 12} 540 Q ${CX + 28} 550 ${CX + 44} 540 L ${CX + hip} 365 Z`;

  const lgFill = clamp(p.liverGly / liverGlyCap, 0, 1);
  const mgFill = clamp(p.muscleGly / muscleGlyCap, 0, 1);
  const vatScale = clamp(vatKg, 0.2, 7);
  const liverFatTint = clamp(liverFatPct / 25, 0, 0.85);

  const status = p.asleep ? "Asleep" : p.exercising ? "Exercising" : p.eating ? "Eating / absorbing" : "Awake, between meals";

  return (
    <svg viewBox="0 0 320 560" className="w-full h-auto max-h-[620px]" role="group" aria-label="Interactive body map of metabolic organs and fuel flows">
      <defs>
        <clipPath id="clip-liver">
          <rect x="95" y={160 + 50 * (1 - lgFill)} width="80" height="60" />
        </clipPath>
        <clipPath id="clip-thighs">
          <rect x="100" y={360 + 100 * (1 - mgFill)} width="120" height="110" />
        </clipPath>
      </defs>

      {/* ── Silhouette ───────────────────────────────────────── */}
      <g fill="var(--m-body)" stroke="var(--m-body-stroke)" strokeWidth={1} pointerEvents="none">
        <path d={leftLeg} />
        <path d={rightLeg} />
        <path d={leftArm} />
        <path d={rightArm} />
        <path d={torso} />
        <rect x={CX - 12} y={88} width={24} height={24} rx={6} />
        <circle cx={CX} cy={56} r={36} />
      </g>

      {/* ── Muscle (arms + thighs), glycogen fill level ───────── */}
      <OrganGroup id="muscle" label="Skeletal muscle" selected={selected} onSelect={onSelect}>
        <ellipse cx={78} cy={195} rx={9} ry={40} fill="var(--m-organ)" />
        <ellipse cx={242} cy={195} rx={9} ry={40} fill="var(--m-organ)" />
        <ellipse cx={CX - 26} cy={415} rx={17} ry={52} fill="var(--m-organ)" />
        <ellipse cx={CX + 26} cy={415} rx={17} ry={52} fill="var(--m-organ)" />
        <g clipPath="url(#clip-thighs)" stroke="none">
          <ellipse cx={CX - 26} cy={415} rx={16} ry={51} fill="var(--m-carb)" fillOpacity={0.45} />
          <ellipse cx={CX + 26} cy={415} rx={16} ry={51} fill="var(--m-carb)" fillOpacity={0.45} />
        </g>
        {p.exercising && (
          <>
            <ellipse cx={CX - 26} cy={415} rx={20} ry={56} fill="none" stroke="var(--m-fat)" strokeWidth={2} strokeDasharray="3 4" />
            <ellipse cx={CX + 26} cy={415} rx={20} ry={56} fill="none" stroke="var(--m-fat)" strokeWidth={2} strokeDasharray="3 4" />
          </>
        )}
      </OrganGroup>

      {/* ── Adipose: visceral blob around gut + subcutaneous flank ─ */}
      <OrganGroup id="adipose" label="Adipose tissue" selected={selected} onSelect={onSelect}>
        <ellipse cx={CX} cy={262} rx={34 + 7 * vatScale} ry={24 + 4 * vatScale} fill="var(--m-fat)" fillOpacity={0.22} />
        <path
          d={`M ${CX + waist - 6} 250 Q ${CX + waist + 4} 285 ${CX + waist - 4} 320`}
          fill="none"
          stroke="var(--m-fat)"
          strokeOpacity={0.5}
          strokeWidth={4 + bodyFatPct / 8}
          strokeLinecap="round"
        />
      </OrganGroup>

      {/* ── Gut ───────────────────────────────────────────────── */}
      <OrganGroup id="gut" label="Gut" selected={selected} onSelect={onSelect}>
        <ellipse cx={192} cy={192} rx={18} ry={13} transform="rotate(-20 192 192)" fill="var(--m-organ)" />
        <rect x={CX - 34} y={242} width={68} height={42} rx={18} fill="var(--m-organ)" />
        <path d={`M ${CX - 24} 252 q 12 10 24 0 t 24 0 M ${CX - 24} 266 q 12 10 24 0 t 24 0`} fill="none" strokeWidth={1.2} />
        {p.gutAbsorb > 0.05 && <circle cx={CX} cy={263} r={4 + 6 * clamp(p.gutAbsorb / 0.8, 0, 1)} fill="var(--m-carb)" fillOpacity={0.5} stroke="none" />}
      </OrganGroup>

      {/* ── Pancreas ──────────────────────────────────────────── */}
      <OrganGroup id="pancreas" label="Pancreas" selected={selected} onSelect={onSelect}>
        <ellipse cx={170} cy={218} rx={26} ry={6} fill="var(--m-organ)" />
      </OrganGroup>

      {/* ── Liver with glycogen fill and fat tint ─────────────── */}
      <OrganGroup id="liver" label="Liver" selected={selected} onSelect={onSelect}>
        <path id="liver-shape" d="M 100 172 Q 125 158 168 168 Q 172 186 150 202 Q 120 212 102 198 Q 93 185 100 172 Z" fill="var(--m-organ)" />
        <path d="M 100 172 Q 125 158 168 168 Q 172 186 150 202 Q 120 212 102 198 Q 93 185 100 172 Z" fill="var(--m-protein)" fillOpacity={liverFatTint} stroke="none" />
        <g clipPath="url(#clip-liver)" stroke="none">
          <path d="M 100 172 Q 125 158 168 168 Q 172 186 150 202 Q 120 212 102 198 Q 93 185 100 172 Z" fill="var(--m-carb)" fillOpacity={0.45} />
        </g>
      </OrganGroup>

      {/* ── Brain ─────────────────────────────────────────────── */}
      <OrganGroup id="brain" label="Brain" selected={selected} onSelect={onSelect}>
        <ellipse cx={CX} cy={50} rx={25} ry={19} fill="var(--m-organ)" />
        <path d={`M ${CX} 33 L ${CX} 67 M ${CX - 14} 42 q 6 6 0 12 M ${CX + 14} 42 q -6 6 0 12`} fill="none" strokeWidth={1} />
      </OrganGroup>

      {/* ── Fuel flows (drawn on top) ─────────────────────────── */}
      <g pointerEvents="none">
        <Flow d={`M ${CX - 4} 242 C 145 228 140 214 136 204`} flux={p.gutAbsorb / 0.7} color="var(--m-carb)" label="Absorbed nutrients → liver (portal vein)" />
        <Flow d="M 152 172 C 158 160 164 152 170 150" flux={p.hepaticOutput / 0.22} color="var(--m-carb)" label="Liver glucose output → blood" />
        <Flow d="M 176 120 C 176 102 170 86 166 70" flux={p.brainGlucose / 0.085} color="var(--m-carb)" label="Glucose → brain" />
        <Flow d="M 112 170 C 100 130 128 96 148 68" flux={p.bhb / 1.5} color="var(--m-ketone)" label="Ketones → brain & muscle" />
        <Flow d="M 162 140 C 130 142 104 152 82 172" flux={p.muscleUptake / 0.5} color="var(--m-carb)" label="Glucose → arm muscle" />
        <Flow d="M 190 140 C 212 142 228 152 240 172" flux={p.muscleUptake / 0.5} color="var(--m-carb)" label="Glucose → arm muscle" />
        <Flow d="M 168 152 C 120 230 128 320 134 368" flux={p.muscleUptake / 0.5} color="var(--m-carb)" label="Glucose → leg muscle" />
        <Flow d="M 184 152 C 220 230 194 320 186 368" flux={p.muscleUptake / 0.5} color="var(--m-carb)" label="Glucose → leg muscle" />
        <Flow d={`M ${CX + 36} 262 C 186 236 170 210 150 200`} flux={p.lipolysis} color="var(--m-fat)" label="Fatty acids → liver" />
        <Flow d={`M ${CX + 30} 282 C 196 320 192 345 188 372`} flux={p.lipolysis} color="var(--m-fat)" label="Fatty acids → muscle" />
      </g>

      {/* ── Blood pool (heart) with live glucose ─────────────── */}
      <g pointerEvents="none">
        <circle cx={176} cy={136} r={17} fill="var(--surface-1)" stroke="var(--m-carb)" strokeWidth={2} />
        <text x={176} y={135} textAnchor="middle" fontSize={11} fontWeight={600} fill="var(--text-primary)">
          {Math.round(p.glucose)}
        </text>
        <text x={176} y={145} textAnchor="middle" fontSize={6.5} fill="var(--text-muted)">
          mg/dL
        </text>
      </g>

      {/* ── Labels ────────────────────────────────────────────── */}
      <g fontSize={9} fill="var(--text-secondary)" pointerEvents="none">
        <text x={CX + 42} y={30}>Brain</text>
        <text x={4} y={160}>Liver</text>
        <line x1={28} y1={158} x2={98} y2={178} stroke="var(--baseline)" />
        <text x={262} y={214}>Pancreas</text>
        <line x1={260} y1={212} x2={197} y2={218} stroke="var(--baseline)" />
        <text x={262} y={190}>Stomach / gut</text>
        <line x1={260} y1={188} x2={210} y2={190} stroke="var(--baseline)" />
        <text x={262} y={268}>Visceral fat</text>
        <line x1={260} y1={266} x2={CX + 40} y2={262} stroke="var(--baseline)" />
        <text x={4} y={420}>Muscle</text>
        <line x1={36} y1={418} x2={CX - 44} y2={415} stroke="var(--baseline)" />
        <text x={200} y={136} fontSize={8}>Blood</text>
      </g>

      {/* ── Hormone readouts ─────────────────────────────────── */}
      <g fontSize={8.5} pointerEvents="none">
        <text x={262} y={228} fill="var(--text-muted)">
          insulin <tspan fill="var(--text-primary)" fontWeight={600}>{p.insulin.toFixed(0)}</tspan>
        </text>
        <text x={262} y={239} fill="var(--text-muted)">
          glucagon <tspan fill="var(--text-primary)" fontWeight={600}>{p.glucagon.toFixed(0)}</tspan>
        </text>
        <text x={4} y={174} fill="var(--text-muted)">
          glycogen <tspan fill="var(--text-primary)" fontWeight={600}>{Math.round(p.liverGly)} g</tspan>
        </text>
        <text x={4} y={185} fill="var(--text-muted)">
          fat <tspan fill="var(--text-primary)" fontWeight={600}>{liverFatPct.toFixed(1)}%</tspan>
        </text>
        <text x={4} y={432} fill="var(--text-muted)">
          glycogen <tspan fill="var(--text-primary)" fontWeight={600}>{Math.round(p.muscleGly)} g</tspan>
        </text>
        <text x={262} y={280} fill="var(--text-muted)">
          VAT <tspan fill="var(--text-primary)" fontWeight={600}>{vatKg.toFixed(1)} kg</tspan>
        </text>
        <text x={CX + 42} y={42} fill="var(--text-muted)">
          ketones <tspan fill="var(--text-primary)" fontWeight={600}>{p.bhb.toFixed(2)}</tspan>
        </text>
      </g>

      {/* ── Clock & state ────────────────────────────────────── */}
      <g pointerEvents="none">
        <text x={4} y={20} fontSize={16} fontWeight={600} fill="var(--text-primary)" className="tabular-nums">
          {fmtClock(p.t)}
        </text>
        <text x={4} y={34} fontSize={9} fill="var(--text-secondary)">
          {status}
        </text>
      </g>
    </svg>
  );
}
