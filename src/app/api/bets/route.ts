import { NextResponse } from "next/server";
import { getBets, getGameBets, todayET } from "@/lib/nba/service";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function GET(req: Request) {
  const url = new URL(req.url);
  const raw = url.searchParams.get("date") ?? "";
  const date = /^\d{8}$/.test(raw) ? raw : todayET();
  const gameId = url.searchParams.get("gameId");
  try {
    if (gameId) {
      if (!/^\d+$/.test(gameId)) {
        return NextResponse.json({ error: "gameId inválido" }, { status: 400 });
      }
      return NextResponse.json({ gameId, items: await getGameBets(gameId, date) });
    }
    return NextResponse.json(await getBets(date));
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Error al calcular probabilidades" },
      { status: 502 },
    );
  }
}
