import { sql } from "drizzle-orm";
import { db } from "@/db";
import { cached } from "./cache";
import { fetchScoreboard, fetchSummary } from "./espn";
import { selectTopPicks } from "./market";
import type { Game, Opportunity } from "./types";

export type PickResult = "pending" | "won" | "lost" | "push";

export interface StoredPick {
  id: string;
  gameId: string;
  gameDate: string;
  matchup: string;
  startTime: string;
  createdAt: string;
  kind: Opportunity["kind"];
  market: string;
  pick: string;
  side: "home" | "away" | "over" | "under" | null;
  stat: string | null;
  line: number | null;
  odds: number;
  probability: number;
  implied: number | null;
  edge: number | null;
  confidence: string | null;
  result: PickResult;
  actual: number | null;
  settledAt: string | null;
}

export interface PickStats {
  total: number;
  settled: number;
  won: number;
  lost: number;
  push: number;
  pending: number;
  /** % real de aciertos sobre picks resueltos (sin empates). */
  hitRate: number | null;
  /** Beneficio en unidades (cuota decimal: +odds-1 por acierto, -1 por fallo). */
  units: number;
  roiPct: number | null;
}

let ready: Promise<void> | null = null;

function ensureTable(): Promise<void> {
  if (!ready) {
    ready = db
      .execute(sql`
        CREATE TABLE IF NOT EXISTS pick_history (
          id text PRIMARY KEY,
          game_id text NOT NULL,
          game_date text NOT NULL,
          matchup text NOT NULL,
          start_time text NOT NULL,
          created_at timestamptz NOT NULL DEFAULT now(),
          kind text NOT NULL,
          market text NOT NULL,
          pick text NOT NULL,
          side text,
          stat text,
          line real,
          odds real NOT NULL,
          probability real NOT NULL,
          implied real,
          edge real,
          confidence text,
          result text NOT NULL DEFAULT 'pending',
          actual real,
          settled_at timestamptz
        )
      `)
      .then(async () => {
        await db.execute(sql`CREATE INDEX IF NOT EXISTS pick_history_date_idx ON pick_history (game_date DESC)`);
        await db.execute(sql`CREATE INDEX IF NOT EXISTS pick_history_result_idx ON pick_history (result)`);
      })
      .catch((e) => {
        ready = null;
        throw e;
      });
  }
  return ready;
}

function sideOf(o: Opportunity): StoredPick["side"] {
  if (o.kind === "total" || o.kind === "prop") {
    return /m[áa]s de/i.test(o.pick) ? "over" : "under";
  }
  if (o.teamSide) return o.teamSide;
  if (o.kind === "moneyline" && /gana/i.test(o.pick)) {
    const m = o.pick.match(/^(.+?)\s+gana/i);
    if (m) {
      const name = m[1].toLowerCase();
      if (name.includes("pistons") || /det\b/.test(name)) return o.matchup.includes("DET") ? "away" : "home";
    }
  }
  return null;
}

function etDate(iso: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date(iso));
  const g = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${g("year")}${g("month")}${g("day")}`;
}

/** Guarda los picks pre-partido con cuota real y EV > 0 (sin duplicados). */
export async function recordPicks(game: Game, items: Opportunity[]): Promise<number> {
  const top = selectTopPicks(items, 5);
  if (!top.length) return 0;
  await ensureTable();
  const gameDate = etDate(game.startTime);
  const existing = await db.execute(sql`SELECT id FROM pick_history WHERE game_id = ${game.id}`);
  const have = new Set((existing.rows as any[]).map((r) => String(r.id)));
  let saved = 0;
  for (const o of top) {
    const id = `${game.id}:${o.id}`;
    if (have.has(id)) continue;
    try {
      const r = await db.execute(sql`
        INSERT INTO pick_history
          (id, game_id, game_date, matchup, start_time, kind, market, pick, side, stat, line, odds, probability, implied, edge, confidence)
        VALUES
          (${id}, ${game.id}, ${gameDate}, ${o.matchup}, ${o.startTime},
           ${o.kind}, ${o.market}, ${o.pick}, ${sideOf(o)}, ${o.stat ?? null}, ${o.line},
           ${o.odds}, ${o.probability}, ${o.implied}, ${o.edge}, ${o.confidence})
        ON CONFLICT (id) DO NOTHING
      `);
      if ((r.rowCount ?? 0) > 0) saved++;
    } catch (e) {
      console.error("[picks] no se pudo guardar pick", e instanceof Error ? e.message : e);
    }
  }
  return saved;
}

const rowsToPicks = (rows: any[]): StoredPick[] =>
  rows.map((r) => ({
    id: String(r.id),
    gameId: String(r.game_id),
    gameDate: String(r.game_date),
    matchup: String(r.matchup),
    startTime: String(r.start_time),
    createdAt: String(r.created_at),
    kind: r.kind as Opportunity["kind"],
    market: String(r.market),
    pick: String(r.pick),
    side: r.side as StoredPick["side"],
    stat: r.stat ? String(r.stat) : null,
    line: r.line === null || r.line === undefined ? null : Number(r.line),
    odds: Number(r.odds),
    probability: Number(r.probability),
    implied: r.implied === null ? null : Number(r.implied),
    edge: r.edge === null ? null : Number(r.edge),
    confidence: r.confidence ? String(r.confidence) : null,
    result: (r.result ?? "pending") as PickResult,
    actual: r.actual === null || r.actual === undefined ? null : Number(r.actual),
    settledAt: r.settled_at ? String(r.settled_at) : null,
  }));

export async function getPendingPicks(limit = 40): Promise<StoredPick[]> {
  await ensureTable();
  const r = await db.execute(sql`
    SELECT * FROM pick_history WHERE result = 'pending' ORDER BY start_time ASC LIMIT ${limit}
  `);
  return rowsToPicks(r.rows as any[]);
}

async function settleOne(p: StoredPick, result: PickResult, actual: number | null) {
  await db.execute(sql`
    UPDATE pick_history SET result = ${result}, actual = ${actual}, settled_at = now() WHERE id = ${p.id}
  `);
}

const PROP_STAT: Record<string, "pts" | "reb" | "ast" | "tpm" | "pra"> = {
  pts: "pts", reb: "reb", ast: "ast", tpm: "tpm", pra: "pra",
};

/** Resuelve picks pendientes usando marcadores finales y box score de ESPN (solo datos reales). */
export async function settlePendingPicks(): Promise<number> {
  const pending = await getPendingPicks();
  if (!pending.length) return 0;
  const byGame = new Map<string, StoredPick[]>();
  for (const p of pending) {
    const arr = byGame.get(p.gameId) ?? [];
    arr.push(p);
    byGame.set(p.gameId, arr);
  }
  let done = 0;
  for (const [gameId, picks] of byGame.entries()) {
    const gameDate = picks[0].gameDate.replace(/-/g, "").replace(/^(\d{4})(\d{2})(\d{2})$/, "$1$2$3");
    try {
      const board = await cached(`picks:board:${gameDate}`, 300, () => fetchScoreboard(gameDate));
      const g = board.find((x) => x.id === gameId);
      if (!g || g.status !== "post" || g.home.score === null || g.away.score === null) continue;
      const hs = g.home.score, as = g.away.score;
      let playerStats: Map<string, Record<string, number | null>> | null = null;
      if (picks.some((p) => p.kind === "prop")) {
        try {
          const s = await cached(`picks:summary:${gameId}`, 3600, () => fetchSummary(gameId));
          playerStats = new Map();
          for (const bt of s.box.teams) {
            for (const pl of bt.players) {
              playerStats.set(pl.id, {
                pts: pl.pts, reb: pl.reb, ast: pl.ast, tpm: pl.tpm,
                pra: pl.pts === null || pl.reb === null || pl.ast === null
                  ? null : pl.pts + pl.reb + pl.ast,
              });
            }
          }
        } catch { playerStats = null; }
      }
      for (const p of picks) {
        let result: PickResult = "pending";
        let actual: number | null = null;
        if (p.kind === "moneyline") {
          const winner = hs > as ? "home" : as > hs ? "away" : null;
          if (winner) {
            result = winner === p.side ? "won" : "lost";
            actual = hs > as ? hs - as : as - hs;
          }
        } else if (p.kind === "spread" && p.line !== null && p.side) {
          const teamScore = p.side === "home" ? hs : as;
          const oppScore = p.side === "home" ? as : hs;
          const margin = teamScore + p.line - oppScore;
          actual = margin;
          result = margin > 0 ? "won" : margin < 0 ? "lost" : "push";
        } else if (p.kind === "total" && p.line !== null) {
          const total = hs + as;
          actual = total;
          result = total > p.line
            ? (p.side === "over" ? "won" : "lost")
            : total < p.line
              ? (p.side === "under" ? "won" : "lost")
              : "push";
        } else if (p.kind === "prop" && p.stat && p.line !== null && playerStats) {
          // El id del pick incluye el playerId real de ESPN; se cruza con el box score final.
          const playerId = p.id.split(":")[1];
          const stats = playerStats.get(playerId);
          const key = PROP_STAT[p.stat];
          const val = stats?.[key];
          if (typeof val === "number") {
            const over = p.side === "over";
            actual = val;
            result = val > p.line ? (over ? "won" : "lost") : val < p.line ? (over ? "lost" : "won") : "push";
          } else {
            result = "push"; // sin dato real del jugador (DNP): no se cuenta como acierto ni fallo
          }
        }
        if (result !== "pending") {
          await settleOne(p, result, actual);
          done++;
        }
      }
    } catch (e) {
      console.error("[picks] error al resolver", gameId, e instanceof Error ? e.message : e);
    }
  }
  return done;
}

/** Resolución acelerada por ventana temporal (máximo una vez cada 3 min). */
export async function settlePendingPicksThrottled(): Promise<number> {
  const bucket = Math.floor(Date.now() / 180000);
  try {
    return await cached(`picks:settle:${bucket}`, 3600, () => settlePendingPicks());
  } catch (e) {
    console.error("[picks] settle throttle error", e instanceof Error ? e.message : e);
    return 0;
  }
}

export async function getPickHistory(opts: { gameId?: string; date?: string; limit?: number } = {}) {
  await ensureTable();
  await settlePendingPicksThrottled();
  const limit = Math.min(Math.max(opts.limit ?? 100, 1), 300);
  const conds = [
    opts.gameId ? sql`game_id = ${opts.gameId}` : null,
    opts.date ? sql`game_date = ${opts.date}` : null,
  ].filter((c): c is ReturnType<typeof sql> => c !== null);
  const where = conds.length ? sql`WHERE ${sql.join(conds, sql` AND `)}` : sql``;
  const r = await db.execute(sql`
    SELECT * FROM pick_history ${where} ORDER BY start_time DESC, id ASC LIMIT ${limit}
  `);
  const items = rowsToPicks(r.rows as any[]);

  const s = await db.execute(sql`
    SELECT
      count(*)::int AS total,
      count(*) FILTER (WHERE result = 'won')::int AS won,
      count(*) FILTER (WHERE result = 'lost')::int AS lost,
      count(*) FILTER (WHERE result = 'push')::int AS push,
      count(*) FILTER (WHERE result = 'pending')::int AS pending,
      coalesce(sum(CASE WHEN result = 'won' THEN odds - 1 WHEN result = 'lost' THEN -1 ELSE 0 END), 0)::float AS units,
      coalesce(sum(CASE WHEN result IN ('won','lost') THEN 1 ELSE 0 END), 0)::int AS settled
    FROM pick_history
  `);
  const row = (s.rows[0] ?? {}) as any;
  const won = Number(row.won ?? 0), lost = Number(row.lost ?? 0), settled = Number(row.settled ?? 0);
  const units = Number(row.units ?? 0);
  const stats: PickStats = {
    total: Number(row.total ?? 0),
    settled,
    won,
    lost,
    push: Number(row.push ?? 0),
    pending: Number(row.pending ?? 0),
    hitRate: won + lost > 0 ? Math.round((won / (won + lost)) * 1000) / 10 : null,
    units: Math.round(units * 100) / 100,
    roiPct: settled > 0 ? Math.round((units / settled) * 1000) / 10 : null,
  };
  return { items, stats };
}

/** Picks guardados antes del inicio de un partido (para seguir su avance en vivo). */
export async function getPreGamePicks(gameId: string): Promise<StoredPick[]> {
  const { items } = await getPickHistory({ gameId, limit: 10 });
  return items;
}
