/* eslint-disable @typescript-eslint/no-explicit-any */
import { cached, setValue } from "./cache";
import { getJson } from "./http";
import type { GameOdds } from "./types";
import { round } from "./stats";

const BASE = "https://api.the-odds-api.com/v4/sports/basketball_nba";

export const oddsKey = () => (process.env.ODDS_API_KEY ?? "").trim();
export const oddsEnabled = () => oddsKey().length > 0;
const REGIONS = process.env.ODDS_REGIONS ?? "us";
const FEATURED_TTL = Number(process.env.ODDS_TTL_MINUTES ?? 30) * 60;
const PROPS_TTL = Number(process.env.ODDS_PROPS_TTL_MINUTES ?? 120) * 60;
export const propsEnabled = () =>
  oddsEnabled() && (process.env.ODDS_PROPS_ENABLED ?? "true") !== "false";

async function oddsGet(path: string, params: Record<string, string>) {
  const qs = new URLSearchParams({
    apiKey: oddsKey(),
    regions: REGIONS,
    oddsFormat: "decimal",
    ...params,
  });
  const { data, headers } = await getJson(`${BASE}${path}?${qs}`, {}, 0);
  await setValue("meta:oddsQuota", {
    remaining: headers.get("x-requests-remaining"),
    used: headers.get("x-requests-used"),
    at: new Date().toISOString(),
  });
  return data;
}

export interface OddsApiGame {
  eventId: string;
  home: string;
  away: string;
  commence: string;
  odds: GameOdds;
}

function mostCommon(vals: number[]): number | null {
  const c = new Map<number, number>();
  for (const v of vals) c.set(v, (c.get(v) ?? 0) + 1);
  let best: number | null = null;
  let n = 0;
  for (const [v, k] of c) if (k > n) { best = v; n = k; }
  return best;
}

function parseEvent(ev: any): OddsApiGame {
  const books: any[] = ev.bookmakers ?? [];
  const bestH2h: Record<string, { p: number; b: string }> = {};
  const spreadPts: number[] = [];
  const totalPts: number[] = [];
  for (const b of books) {
    for (const m of b.markets ?? []) {
      if (m.key === "h2h") {
        for (const o of m.outcomes) {
          if (!bestH2h[o.name] || o.price > bestH2h[o.name].p) bestH2h[o.name] = { p: o.price, b: b.title };
        }
      }
      if (m.key === "spreads") {
        const o = m.outcomes.find((x: any) => x.name === ev.home_team);
        if (o) spreadPts.push(o.point);
      }
      if (m.key === "totals") {
        const o = m.outcomes.find((x: any) => x.name === "Over");
        if (o) totalPts.push(o.point);
      }
    }
  }
  const spreadLine = mostCommon(spreadPts);
  const totalLine = mostCommon(totalPts);
  let sHome: { p: number; b: string } | null = null;
  let sAway: { p: number; b: string } | null = null;
  let tOver: { p: number; b: string } | null = null;
  let tUnder: { p: number; b: string } | null = null;
  for (const b of books) {
    for (const m of b.markets ?? []) {
      if (m.key === "spreads" && spreadLine !== null) {
        for (const o of m.outcomes) {
          if (o.name === ev.home_team && o.point === spreadLine && (!sHome || o.price > sHome.p)) sHome = { p: o.price, b: b.title };
          if (o.name === ev.away_team && o.point === -spreadLine && (!sAway || o.price > sAway.p)) sAway = { p: o.price, b: b.title };
        }
      }
      if (m.key === "totals" && totalLine !== null) {
        for (const o of m.outcomes) {
          if (o.name === "Over" && o.point === totalLine && (!tOver || o.price > tOver.p)) tOver = { p: o.price, b: b.title };
          if (o.name === "Under" && o.point === totalLine && (!tUnder || o.price > tUnder.p)) tUnder = { p: o.price, b: b.title };
        }
      }
    }
  }
  const bookNames = [...new Set([bestH2h[ev.home_team]?.b, sHome?.b, tOver?.b].filter(Boolean))];
  return {
    eventId: ev.id,
    home: ev.home_team,
    away: ev.away_team,
    commence: ev.commence_time,
    odds: {
      source: "the-odds-api",
      book: bookNames.length ? `Mejor precio (${bookNames.slice(0, 2).join(", ")})` : "Mejor precio",
      eventId: ev.id,
      moneyline: {
        home: bestH2h[ev.home_team] ? round(bestH2h[ev.home_team].p, 3) : null,
        away: bestH2h[ev.away_team] ? round(bestH2h[ev.away_team].p, 3) : null,
      },
      spread: spreadLine === null ? null : {
        home: spreadLine,
        homePrice: sHome?.p ?? null,
        awayPrice: sAway?.p ?? null,
      },
      total: totalLine === null ? null : { line: totalLine, over: tOver?.p ?? null, under: tUnder?.p ?? null },
      updatedAt: new Date().toISOString(),
    },
  };
}

/** Moneyline + spread + totales de todos los partidos próximos (1 petición por 3 mercados). */
export async function getFeaturedOdds(force = false): Promise<OddsApiGame[]> {
  if (!oddsEnabled()) return [];
  try {
    return await cached<OddsApiGame[]>(
      "oddsapi:featured",
      FEATURED_TTL,
      async () => {
        const data = await oddsGet("/odds", { markets: "h2h,spreads,totals" });
        return (data as any[]).map(parseEvent);
      },
      { force },
    );
  } catch (e) {
    console.error("[odds] featured error", e);
    return [];
  }
}

export interface PropLine {
  player: string;
  market: "points" | "rebounds" | "assists";
  line: number;
  over: number | null;
  under: number | null;
  book: string;
}

const MKT: Record<string, PropLine["market"]> = {
  player_points: "points",
  player_rebounds: "rebounds",
  player_assists: "assists",
};

/** Props de jugador de un evento (3 créditos por evento y región). */
export async function getPlayerProps(eventId: string, force = false): Promise<PropLine[]> {
  if (!propsEnabled()) return [];
  try {
    return await cached<PropLine[]>(
      `oddsapi:props:${eventId}`,
      PROPS_TTL,
      async () => {
        const data = await oddsGet(`/events/${eventId}/odds`, {
          markets: "player_points,player_rebounds,player_assists",
        });
        const tmp: { player: string; market: PropLine["market"]; point: number; side: string; price: number; book: string }[] = [];
        for (const b of data.bookmakers ?? []) {
          for (const m of b.markets ?? []) {
            const market = MKT[m.key];
            if (!market) continue;
            for (const o of m.outcomes ?? []) {
              if (o.point === undefined) continue;
              tmp.push({ player: o.description, market, point: o.point, side: o.name, price: o.price, book: b.title });
            }
          }
        }
        // Línea principal por jugador/mercado = la más repetida; mejor precio en esa línea.
        const groups = new Map<string, typeof tmp>();
        for (const t of tmp) {
          const k = `${t.player}|${t.market}`;
          groups.set(k, [...(groups.get(k) ?? []), t]);
        }
        const out: PropLine[] = [];
        for (const [, arr] of groups) {
          const line = mostCommon(arr.map((a) => a.point));
          if (line === null) continue;
          const same = arr.filter((a) => a.point === line);
          const over = same.filter((a) => a.side === "Over").sort((a, b) => b.price - a.price)[0];
          const under = same.filter((a) => a.side === "Under").sort((a, b) => b.price - a.price)[0];
          out.push({
            player: arr[0].player,
            market: arr[0].market,
            line,
            over: over?.price ?? null,
            under: under?.price ?? null,
            book: (over ?? under)?.book ?? "",
          });
        }
        return out;
      },
      { force },
    );
  } catch (e) {
    console.error("[odds] props error", e);
    return [];
  }
}
