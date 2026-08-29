import { NextResponse } from "next/server";
import { getUsageOverview, getSkillUsage, type TimeRange } from "@/lib/claudeData";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const rangeParam = new URL(req.url).searchParams.get("range");
  const range: TimeRange = rangeParam === "7d" || rangeParam === "30d" ? rangeParam : "all";
  const [overview, skills] = await Promise.all([getUsageOverview(range), getSkillUsage(range)]);
  return NextResponse.json({ ...overview, skills });
}
