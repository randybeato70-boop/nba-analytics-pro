import { NextResponse } from "next/server";
import { getBets, getGames, markRefresh, todayET } from "@/lib/nba/service";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** Fuerza una actualización manual (ignora la caché de partidos y apuestas del día). */
export async function POST() {
  try {
    const date = todayET();
    const games = await getGames(date, true);
    const bets = await getBets(date, true);
    await markRefresh({
      games: games.games.length,
      live: games.games.filter((g) => g.status === "in").length,
      opportunities: bets.items.length,
      manual: true,
    });
    return NextResponse.json({ ok: true, games: games.games.length, opportunities: bets.items.length });
  } catch (e) {
    return NextResponse.json(
      { ok: false, error: e instanceof Error ? e.message : "error" },
      { status: 502 },
    );
  }
}
