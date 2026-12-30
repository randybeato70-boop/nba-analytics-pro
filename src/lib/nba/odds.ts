/* eslint-disable @typescript-eslint/no-explicit-any */
import { cached, setValue } from "./cache";
import { getJson } from "./http";
import type { BookOdds, GameOdds, PropMarket } from "./types";
import { consensusOnLine } from "./market";
import { median, round } from "./stats";

const BASE = "https://api.the-odds-api.com/v4/sports/basketball_nba";

export const oddsKey = () => (process.env.ODDS_API_KEY ?? "").trim();
export const oddsEnabled = () => oddsKey().length > 0;
const REGIONS = process.env.ODDS_REGIONS ?? "us";
/** Caché más larga para proteger la cuota gratuita (solo se consulta al expirar). */
const FEATURED_TTL = Number(process.env.ODDS_TTL_MINUTES ?? 45) * 60;
const PROPS_TTL = Number(process.env.ODDS_PROPS_TTL_MINUTES ?? 180) * 60;
const PROP_MARKETS = (
  process.env.ODDS_PROP_MARKETS ??
  "player_points,player_rebounds,player_assists,player_threes,player_points_rebounds_assists"
)
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean)
  .join(",");
export const propsEnabled = () =>
  oddsEnabled() && (process.env.ODDS_PROPS_ENABLED ?? "true") !== "false";

/** Casas confiables priorizadas al mostrar comparativas (sin inventar datos). */
export const TRUSTED_BOOKS = [
  "DraftKings",
  "FanDuel",
  "BetMGM",
  "Caesars",
  "Pinnacle",
  "PointsBet",
  "Bally Bet",
  "ESPN BET",
  "BetRivers",
];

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

/** Comparativa por casa en la línea de consenso (mismo número que se muestra en la app). */
function booksFromEvent(ev: any, spreadLine: number | null, totalLine: number | null): BookOdds[] {
  const out: BookOdds[] = [];
  for (const b of ev.bookmakers ?? []) {
    const moneyline = { home: null as number | null, away: null as number | null };
    let spread: BookOdds["spread"] = null;
    let total: BookOdds["total"] = null;
    for (const m of b.markets ?? []) {
      if (m.key === "h2h") {
        for (const o of m.outcomes ?? []) {
          if (o.name === ev.home_team) moneyline.home = o.price;
          if (o.name === ev.away_team) moneyline.away = o.price;
        }
      }
      if (m.key === "spreads" && spreadLine !== null) {
        const home = (m.outcomes ?? []).find((o: any) => o.name === ev.home_team && o.point === spreadLine);
        const away = (m.outcomes ?? []).find((o: any) => o.name === ev.away_team && o.point === -spreadLine);
        if (home || away) {
          spread = {
            home: spreadLine,
            homePrice: home?.price ?? null,
            awayPrice: away?.price ?? null,
          };
        }
      }
      if (m.key === "totals" && totalLine !== null) {
        const over = (m.outcomes ?? []).find((o: any) => o.name === "Over" && o.point === totalLine);
        const under = (m.outcomes ?? []).find((o: any) => o.name === "Under" && o.point === totalLine);
        if (over || under) {
          total = { line: totalLine, over: over?.price ?? null, under: under?.price ?? null };
        }
      }
    }
    if (!moneyline.home && !moneyline.away && !spread && !total) continue;
    out.push({ book: b.title, moneyline, spread, total });
  }
  out.sort((a, b) => {
    const ia = TRUSTED_BOOKS.indexOf(a.book);
    const ib = TRUSTED_BOOKS.indexOf(b.book);
    return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib) || a.book.localeCompare(b.book);
  });
  return out.slice(0, 10);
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
  const spreadLine = median(spreadPts);
  const totalLine = median(totalPts);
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
      books: booksFromEvent(ev, spreadLine, totalLine),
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
  market: PropMarket;
  line: number;
  over: number | null;
  under: number | null;
  /** % sin vig del Over y del Under en la línea de consenso (mediana de casas). */
  devigOver: number | null;
  devigUnder: number | null;
  book: string;
}

const MKT: Record<string, PropMarket> = {
  player_points: "points",
  player_rebounds: "rebounds",
  player_assists: "assists",
  player_threes: "threes",
  player_points_rebounds_assists: "pra",
};

/** Props de jugador de un evento (PTS/REB/AST/3PM/PRA), cacheados para proteger la cuota. */
export async function getPlayerProps(eventId: string, force = false): Promise<PropLine[]> {
  if (!propsEnabled()) return [];
  try {
    return await cached<PropLine[]>(
      `oddsapi:props:${eventId}`,
      PROPS_TTL,
      async () => {
        let data: any;
        try {
          ({ data } = await oddsGet(`/events/${eventId}/odds`, { markets: PROP_MARKETS }));
        } catch (e) {
          // Si algún mercado opcional (p. ej. 3PM/PRA) no está disponible, reintenta con los 3 básicos.
          console.warn("[odds] reintentando props básicos", e instanceof Error ? e.message : e);
          ({ data } = await oddsGet(`/events/${eventId}/odds`, {
            markets: "player_points,player_rebounds,player_assists",
          }));
        }
        const tmp: { player: string; market: PropMarket; point: number; side: string; price: number; book: string }[] = [];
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
          // Consenso por casa: mejor precio de cada lado + probabilidad sin vig (mediana).
          const byBook = new Map<string, { over: number | null; under: number | null }>();
          for (const a of same) {
            const row = byBook.get(a.book) ?? { over: null, under: null };
            if (a.side === "Over") row.over = a.price;
            if (a.side === "Under") row.under = a.price;
            byBook.set(a.book, row);
          }
          const cons = consensusOnLine(
            [...byBook.entries()].map(([book, r]) => ({ book, line, over: r.over, under: r.under })),
          );
          if (!cons) continue;
          out.push({
            player: arr[0].player,
            market: arr[0].market,
            line: cons.line,
            over: cons.bestOver?.price ?? null,
            under: cons.bestUnder?.price ?? null,
            devigOver: cons.devig?.over ?? null,
            devigUnder: cons.devig?.under ?? null,
            book: cons.bestOver?.book ?? cons.bestUnder?.book ?? "",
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
