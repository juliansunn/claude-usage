# Claude Code Usage Dashboard

A local dashboard for tracking [Claude Code](https://claude.com/claude-code) usage. It reads session transcripts straight from `~/.claude/projects` on your machine — nothing is uploaded anywhere — and shows what those sessions would have cost via the pay-as-you-go Claude API, broken down per session and per turn.

Useful if you're on a flat-rate plan (Pro/Max/Team/Enterprise) and want a sense of the API-equivalent value of your usage.

## Features

- **Overview dashboard** — total API-equivalent cost, cost by day, cost by model, cost by project, and a sortable list of all sessions.
- **Per-session detail** — token mix per turn (input / output / cache write / cache read, each on a log scale since cache tokens routinely run 100–1000x larger than the others), a cumulative cost line across the session, and a full turn-by-turn table including thinking-token counts.
- **Accurate pricing** — covers Opus 5, Sonnet 5 (including its introductory rate window), Haiku 4.5, and legacy Claude 3.x models, with prompt-cache write (1.25x/2x for 5-minute/1-hour TTL) and cache-read (0.1x) multipliers applied automatically. Unrecognized future models fall back to a labeled estimate instead of erroring.

## Running it

```bash
npm install
npm run dev
```

Then open [http://localhost:3000](http://localhost:3000).

The app reads directly from `~/.claude/projects/**/*.jsonl` on the machine it runs on — to see usage from another machine (e.g. a work laptop on an Enterprise account), run it there instead.

## How it works

Claude Code writes one JSONL transcript file per session under `~/.claude/projects/<encoded-project-path>/<session-id>.jsonl`. Each assistant turn's `usage` block (input/output/cache tokens) is parsed, deduplicated (a single API turn can span multiple JSONL lines for thinking/text/tool-use blocks), and priced using the model + timestamp to account for pricing changes over time.

No data leaves your machine — this is a Next.js app that reads the local filesystem server-side; there's no external API, analytics, or telemetry.

## Stack

Next.js (App Router, TypeScript), Tailwind CSS, [Recharts](https://recharts.org/).

## Metabolism simulator (`/metabolism`)

A separate, self-contained educational prototype also lives in this app: an interactive metabolic simulator. Adjust macros, meal timing, exercise, sleep and stress. Watch glucose, insulin, glycogen, fatty acids and ketones flow through a clickable body map over a day, then see how those days compound into body composition, liver fat, insulin sensitivity and lab markers over weeks to years, with a low/high-responder range.

- Engine (framework-free TypeScript): `src/metabolism/`
- UI: `src/components/metabolism/`, route `src/app/metabolism/`
- Design notes and modelling assumptions: [`docs/metabolic-simulator.md`](docs/metabolic-simulator.md)

It is an educational model with illustrative parameters, not a medical or diagnostic tool.
