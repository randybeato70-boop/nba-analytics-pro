import { NextResponse } from "next/server";
import { getStatus } from "@/lib/nba/service";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return NextResponse.json(await getStatus());
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "error" },
      { status: 500 },
    );
  }
}
