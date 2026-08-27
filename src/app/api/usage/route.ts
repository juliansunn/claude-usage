import { NextResponse } from "next/server";
import { getUsageOverview } from "@/lib/claudeData";

export const dynamic = "force-dynamic";

export async function GET() {
  const overview = await getUsageOverview();
  return NextResponse.json(overview);
}
