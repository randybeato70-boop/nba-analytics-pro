import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const res = await fetch("https://site.api.espn.com/apis/v2/sports/basketball/nba/standings", {
      cache: "no-store",
      headers: { "User-Agent": "Mozilla/5.0 NBA-Analytics-Pro" },
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    return NextResponse.json(data);
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Error al obtener standings" },
      { status: 502 },
    );
  }
}
