import { NextResponse } from "next/server";
import { getPickHistory } from "@/lib/nba/picks";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** Historial de picks pre-partido y resultados reales (Fase 5). */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const rawGame = (url.searchParams.get("gameId") ?? "").trim();
  const rawDate = (url.searchParams.get("date") ?? "").trim();
  const gameId = /^\d+$/.test(rawGame) ? rawGame : undefined;
  const date = /^\d{8}$/.test(rawDate) || /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
    ? rawDate.replace(/-/g, "")
    : undefined;
  try {
    return NextResponse.json(await getPickHistory({ gameId, date }));
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Error al cargar historial de picks" },
      { status: 502 },
    );
  }
}
