import { NextResponse } from "next/server";
import { getGames, todayET } from "@/lib/nba/service";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const raw = url.searchParams.get("date") ?? "";
  const date = /^\d{8}$/.test(raw) ? raw : todayET();
  try {
    return NextResponse.json(await getGames(date));
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Error al obtener partidos" },
      { status: 502 },
    );
  }
}
