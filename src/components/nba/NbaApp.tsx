"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Game, GameDetail } from "@/lib/nba/types";
import { GameDetailView, type GameTab } from "./GameDetailView";
import { PlayerView, type PlayerPayload } from "./PlayerView";
import {
  clockTime,
  etToday,
  FlashNum,
  fromInput,
  num,
  prettyDate,
  shiftDate,
  sign,
  StatusBadge,
  TeamLogo,
  toInput,
} from "./ui";

interface GamesPayload {
  date: string;
  updatedAt: string;
  oddsSource: "the-odds-api" | "espn";
  games: Game[];
}
interface StatusPayload {
  oddsKeyConfigured: boolean;
  oddsSource: string;
  propsMode: string;
  quota: { remaining?: string | null; used?: string | null; at?: string } | null;
  lastRefresh: { at?: string; games?: number; live?: number; opportunities?: number } | null;
  cacheEntries: number;
  today: string;
  blendWeights: { last5: number; last10: number; season: number };
}

type Route =
  | { kind: "games" }
  | { kind: "game"; id: string }
  | { kind: "player"; id: string }
  | { kind: "settings" };

function parseRoute(): Route {
  const h = location.hash || "#/";
  let m: RegExpMatchArray | null;
  if ((m = h.match(/^#\/game\/(\d+)/))) return { kind: "game", id: m[1] };
  if ((m = h.match(/^#\/player\/(\d+)/))) return { kind: "player", id: m[1] };
  if (/^#\/settings/.test(h)) return { kind: "settings" };
  return { kind: "games" };
}

async function api<T>(path: string, opts?: RequestInit): Promise<T> {
  const r = await fetch(path, { cache: "no-store", ...opts });
  let j: Record<string, unknown> = {};
  try { j = (await r.json()) as Record<string, unknown>; } catch { /* sin cuerpo */ }
  if (!r.ok) throw new Error(String(j.error || j.detail || `Error ${r.status}`));
  return j as T;
}

const TRACKED_PLAYER_STATS = ["min", "pts", "reb", "ast", "stl", "blk", "tov", "fgm", "fga", "tpm", "tpa", "pm"] as const;

function gameCard(g: Game, flashes: Set<string>, onOpen: () => void, onPlayer: (id: string) => void) {
  const hs = g.home.score, as = g.away.score;
  const final = g.status === "post";
  const hw = final && hs !== null && as !== null && hs > as;
  const aw = final && hs !== null && as !== null && as > hs;
  const o = g.odds;
  const pts = g.leaders.filter((l) => l.cat === "points").sort((a, b) => b.value - a.value);
  return (
    <article className="card-enter rounded-2xl border border-slate-800 bg-slate-900/70 p-3.5 transition duration-200 hover:border-orange-500/50 hover:bg-slate-900 sm:p-4">
      <button type="button" onClick={onOpen} className="block w-full text-left">
        <div className="mb-2 flex items-center justify-between gap-2">
          <StatusBadge g={g} />
          <span className="min-w-0 truncate text-[11px] text-slate-500">{g.venue}</span>
        </div>
        {[g.away, g.home].map((t, i) => (
          <div key={t.id} className="flex items-center gap-2.5 py-1">
            <TeamLogo src={t.logo} size={34} alt={t.abbr} />
            <div className="min-w-0 flex-1">
              <div className={`truncate text-sm ${(i === 0 ? aw : hw) ? "font-bold text-white" : "text-slate-200"}`}>{t.name}</div>
              <div className="text-[11px] text-slate-500">{t.record}</div>
            </div>
            <div className={`text-2xl font-extrabold tabular-nums ${(i === 0 ? aw : hw) ? "text-white" : "text-slate-400"}`}>
              {g.status === "pre" ? "" : <FlashNum value={t.score} flash={flashes.has(`score:${g.id}:${i === 0 ? "away" : "home"}`)} />}
            </div>
          </div>
        ))}
      </button>
      {pts.length > 0 && (
        <div className="mt-2 text-[11px] text-slate-500">
          Líderes: {pts.slice(0, 3).map((l, i) => (
            <span key={l.athleteId}>
              {i > 0 && " · "}
              <button type="button" onClick={() => onPlayer(l.athleteId)} className="text-slate-300 hover:text-orange-400">
                {l.name}
              </button>{" "}
              {l.value} pts
            </span>
          ))}
        </div>
      )}
      {o && g.status === "pre" && (
        <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 border-t border-slate-800 pt-2 text-[11px] text-slate-500">
          {(o.moneyline.home || o.moneyline.away) && (
            <span>ML <b className="text-slate-300">{g.away.abbr} {num(o.moneyline.away, 2)}</b> / <b className="text-slate-300">{g.home.abbr} {num(o.moneyline.home, 2)}</b></span>
          )}
          {o.spread && <span>Spread <b className="text-slate-300">{g.home.abbr} {sign(o.spread.home)}</b></span>}
          {o.total && <span>Total <b className="text-slate-300">{o.total.line}</b></span>}
          <span className="ml-auto truncate text-slate-600">{o.book}</span>
        </div>
      )}
      <button type="button" onClick={onOpen} className="mt-2.5 text-xs font-semibold text-orange-400 hover:underline">
        Ver equipo, box score y apuestas →
      </button>
    </article>
  );
}

export default function NbaApp() {
  const [route, setRoute] = useState<Route>({ kind: "games" });
  const [date, setDate] = useState<string>(() => etToday());
  const [games, setGames] = useState<Game[] | null>(null);
  const [gamesAt, setGamesAt] = useState<string | null>(null);
  const [gamesError, setGamesError] = useState<string | null>(null);
  const [gamesLoading, setGamesLoading] = useState(true);

  const [detail, setDetail] = useState<GameDetail | null>(null);
  const [detailAt, setDetailAt] = useState<string | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [tab, setTab] = useState<GameTab>("away");
  const [hideOut, setHideOut] = useState(true);

  const [player, setPlayer] = useState<PlayerPayload | null>(null);
  const [playerError, setPlayerError] = useState<string | null>(null);
  const [playerLoading, setPlayerLoading] = useState(false);

  const [status, setStatus] = useState<StatusPayload | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [flashes, setFlashes] = useState<Set<string>>(new Set());

  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevScores = useRef<Map<string, { home: number | null; away: number | null }>>(new Map());
  const prevPlayerStats = useRef<Map<string, number | null>>(new Map());

  const addFlashes = useCallback((keys: string[]) => {
    if (!keys.length) return;
    setFlashes((old) => {
      const next = new Set(old);
      for (const k of keys) next.add(k);
      return next;
    });
    if (flashTimer.current) clearTimeout(flashTimer.current);
    flashTimer.current = setTimeout(() => setFlashes(new Set()), 1600);
  }, []);

  const refreshGames = useCallback(async (silent = false, force = false) => {
    if (!silent) setGamesLoading(true);
    try {
      const d = await api<GamesPayload>(`/api/games?date=${date}${force ? "&refresh=1" : ""}`);
      const changed: string[] = [];
      for (const g of d.games) {
        const prev = prevScores.current.get(g.id);
        if (prev) {
          if (prev.home !== g.home.score) changed.push(`score:${g.id}:home`);
          if (prev.away !== g.away.score) changed.push(`score:${g.id}:away`);
        }
        prevScores.current.set(g.id, { home: g.home.score, away: g.away.score });
      }
      setGames(d.games);
      setGamesAt(d.updatedAt);
      setGamesError(null);
      if (silent) addFlashes(changed);
    } catch (e) {
      if (!silent) setGamesError(e instanceof Error ? e.message : "Error al cargar partidos");
    } finally {
      if (!silent) setGamesLoading(false);
    }
  }, [date, addFlashes]);

  const refreshDetail = useCallback(async (id: string, silent = false, force = false) => {
    if (!silent) setDetailLoading(true);
    try {
      const d = await api<GameDetail>(`/api/games/${id}${force ? "?refresh=1" : ""}`);
      const changed: string[] = [];
      if (silent) {
        for (const bt of d.teams) {
          for (const p of bt.players) {
            for (const k of TRACKED_PLAYER_STATS) {
              const key = `p:${id}:${p.id}:${k}`;
              const val = (p[k as keyof typeof p] as number | null | undefined) ?? null;
              const prev = prevPlayerStats.current.get(key);
              if (prev !== undefined && prev !== val) changed.push(key);
              prevPlayerStats.current.set(key, val);
            }
          }
        }
      } else {
        for (const bt of d.teams) {
          for (const p of bt.players) {
            for (const k of TRACKED_PLAYER_STATS) {
              const key = `p:${id}:${p.id}:${k}`;
              prevPlayerStats.current.set(key, (p[k as keyof typeof p] as number | null | undefined) ?? null);
            }
          }
        }
      }
      setDetail(d);
      setDetailAt(d.updatedAt ?? new Date().toISOString());
      setDetailError(null);
      if (silent) addFlashes(changed);
    } catch (e) {
      if (!silent) setDetailError(e instanceof Error ? e.message : "Error al cargar partido");
    } finally {
      if (!silent) setDetailLoading(false);
    }
  }, [addFlashes]);

  const loadStatus = useCallback(async () => {
    try {
      const s = await api<StatusPayload>("/api/status");
      setStatus(s);
    } catch { /* no bloquear la UI */ }
  }, []);

  const navigate = useCallback((hash: string) => {
    window.history.pushState(null, "", hash);
    setRoute(parseRoute());
  }, []);

  useEffect(() => {
    const onHash = () => setRoute(parseRoute());
    window.addEventListener("hashchange", onHash);
    window.addEventListener("popstate", onHash);
    return () => {
      window.removeEventListener("hashchange", onHash);
      window.removeEventListener("popstate", onHash);
    };
  }, []);

  useEffect(() => {
    const id = setInterval(() => { void loadStatus(); }, 120000);
    queueMicrotask(() => { void loadStatus(); });
    return () => clearInterval(id);
  }, [loadStatus]);

  // Carga por ruta (silenciosa en polling: no recarga la página ni pierde scroll/pestaña)
  useEffect(() => {
    const kind = route.kind;
    const id = route.kind === "game" || route.kind === "player" ? route.id : "";
    queueMicrotask(() => {
      if (kind === "games") void refreshGames();
      else if (kind === "game") void refreshDetail(id);
      else if (kind === "player") {
        setPlayerLoading(true); setPlayerError(null);
        api<PlayerPayload>(`/api/players/${id}`)
          .then(setPlayer)
          .catch((e) => setPlayerError(e instanceof Error ? e.message : "Error al cargar jugador"))
          .finally(() => setPlayerLoading(false));
      }
    });
  }, [route, date, refreshGames, refreshDetail]);

  // Polling en segundo plano cada 20 s cuando hay partidos EN VIVO
  useEffect(() => {
    const tick = async () => {
      if (document.hidden) return;
      const liveInList = games?.some((g) => g.status === "in") ?? false;
      if (route.kind === "games" && liveInList) await refreshGames(true);
      if (route.kind === "game" && (detail?.game.status === "in" || liveInList)) {
        await refreshDetail(route.id, true);
      }
    };
    const id = setInterval(tick, 20000);
    return () => clearInterval(id);
  }, [route, games, detail, refreshGames, refreshDetail]);

  const isLive = route.kind === "game"
    ? detail?.game.status === "in" || (games?.find((g) => g.id === route.id)?.status === "in")
    : games?.some((g) => g.status === "in");

  const lastUpdate = route.kind === "game" ? detailAt : gamesAt;
  const onManualRefresh = async () => {
    setRefreshing(true);
    try {
      await api("/api/refresh", { method: "POST" });
      if (route.kind === "game") await refreshDetail(route.id, false, true);
      else if (route.kind === "games") await refreshGames(false, true);
      await loadStatus();
    } catch { /* se refleja en el estado */ }
    finally { setRefreshing(false); }
  };

  const goGame = (id: string) => { setTab("away"); navigate(`#/game/${id}`); };
  const goPlayer = (id: string) => { navigate(`#/player/${id}`); };
  const goGames = () => { navigate("#/"); };
  const goSettings = () => { navigate("#/settings"); };

  const setNewDate = (d: string) => {
    setDate(d);
    prevScores.current.clear();
    if (route.kind !== "games") navigate("#/");
  };

  const dateNav = (
    <div className="mb-4 flex flex-wrap items-center gap-2">
      <button type="button" aria-label="Día anterior" onClick={() => setNewDate(shiftDate(date, -1))} className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm hover:bg-slate-800">←</button>
      <input
        type="date"
        aria-label="Fecha"
        value={toInput(date)}
        onChange={(e) => { if (e.target.value) setNewDate(fromInput(e.target.value)); }}
        className="rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-2 text-sm text-slate-100"
      />
      <button type="button" aria-label="Día siguiente" onClick={() => setNewDate(shiftDate(date, 1))} className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm hover:bg-slate-800">→</button>
      {date !== (status?.today ?? etToday()) && (
        <button type="button" onClick={() => setNewDate(status?.today ?? etToday())} className="rounded-xl bg-orange-500 px-3 py-2 text-sm font-bold text-slate-950 hover:bg-orange-400">Hoy</button>
      )}
      <span className="ml-1 text-sm capitalize text-slate-400">{prettyDate(date)}</span>
    </div>
  );

  const liveGroups = games ? {
    live: games.filter((g) => g.status === "in"),
    pre: games.filter((g) => g.status === "pre"),
    post: games.filter((g) => g.status === "post"),
  } : null;

  return (
    <div className="min-h-screen text-slate-100">
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-slate-950/90 backdrop-blur-lg">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-2 px-3 sm:px-4">
          <button type="button" onClick={goGames} className="flex min-w-0 items-center gap-2 text-base font-extrabold tracking-tight sm:text-lg">
            <span className="text-2xl">🏀</span>
            <span className="truncate">NBA <span className="text-orange-500">Analytics</span> Pro</span>
          </button>
          <nav className="ml-auto hidden items-center gap-1 text-sm sm:flex">
            <button type="button" onClick={goGames} className={`rounded-lg px-3 py-1.5 ${route.kind === "games" || route.kind === "game" || route.kind === "player" ? "bg-orange-500/15 text-orange-400" : "text-slate-300 hover:bg-slate-800"}`}>📅 Partidos</button>
            <button type="button" onClick={goSettings} className={`rounded-lg px-3 py-1.5 ${route.kind === "settings" ? "bg-orange-500/15 text-orange-400" : "text-slate-300 hover:bg-slate-800"}`}>⚙️ Cuotas</button>
          </nav>
          <button
            type="button"
            onClick={onManualRefresh}
            disabled={refreshing}
            className="rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-slate-300 hover:bg-slate-800 disabled:opacity-50 sm:ml-2"
          >
            {refreshing ? "…" : "↻ Actualizar"}
          </button>
        </div>
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-1 px-3 pb-2 text-[11px] text-slate-500 sm:px-4">
          {isLive ? (
            <span className="inline-flex items-center gap-1.5 font-medium text-emerald-400/90">
              <span className="live-dot h-1.5 w-1.5 rounded-full bg-emerald-400" />
              En vivo · última actualización {lastUpdate ? clockTime(lastUpdate) : "…"}
            </span>
          ) : (
            <span>Última actualización {lastUpdate ? clockTime(lastUpdate) : "…"}</span>
          )}
          <span className="hidden sm:inline">Cuotas: <b className={status?.oddsKeyConfigured ? "text-emerald-400" : "text-amber-400"}>{status?.oddsSource ?? "…"}</b></span>
          {status?.quota?.remaining && <span className="hidden sm:inline">créditos: {status.quota.remaining}</span>}
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-3 pb-28 pt-4 sm:px-4 sm:pb-10">
        {route.kind === "games" && (
          <div key={`games-${date}`} className="view-enter">
            {dateNav}
            {gamesLoading && !games ? (
              <div className="py-16 text-center text-slate-400"><div className="mx-auto mb-3 h-8 w-8 animate-spin rounded-full border-2 border-slate-700 border-t-orange-500" />Cargando partidos…</div>
            ) : gamesError ? (
              <div className="rounded-xl border border-red-900/60 bg-red-950/40 p-4 text-sm text-red-300">⚠️ {gamesError}</div>
            ) : liveGroups && liveGroups.live.length + liveGroups.pre.length + liveGroups.post.length === 0 ? (
              <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-8 text-center text-slate-400">No hay partidos NBA programados para esta fecha.</div>
            ) : liveGroups && (
              <div className="space-y-5">
                {([
                  ["En vivo", liveGroups.live],
                  ["Por jugar", liveGroups.pre],
                  ["Finalizados", liveGroups.post],
                ] as [string, Game[]][]).map(([title, arr]) => arr.length ? (
                  <section key={title}>
                    <h2 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400">{title} <span className="text-slate-600">({arr.length})</span></h2>
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      {arr.map((g, i) => (
                        <div key={g.id} style={{ animationDelay: `${Math.min(i * 35, 210)}ms` }}>
                          {gameCard(g, flashes, () => goGame(g.id), goPlayer)}
                        </div>
                      ))}
                    </div>
                  </section>
                ) : null)}
              </div>
            )}
            <p className="mt-6 text-[11px] text-slate-600">Actualizado {gamesAt ? clockTime(gamesAt) : "…"} · polling automático cada 20 s si hay partidos en vivo.</p>
          </div>
        )}

        {route.kind === "game" && (
          <div key={route.id}>
            {detailLoading && !detail ? (
              <div className="py-16 text-center text-slate-400"><div className="mx-auto mb-3 h-8 w-8 animate-spin rounded-full border-2 border-slate-700 border-t-orange-500" />Cargando partido…</div>
            ) : detailError ? (
              <>
                <button type="button" onClick={goGames} className="text-sm text-slate-400 hover:text-orange-400">← Partidos</button>
                <div className="mt-3 rounded-xl border border-red-900/60 bg-red-950/40 p-4 text-sm text-red-300">⚠️ {detailError}</div>
              </>
            ) : detail ? (
              <GameDetailView
                d={detail}
                tab={tab}
                onTab={setTab}
                hideOut={hideOut}
                onHideOut={setHideOut}
                flashes={flashes}
                onPlayer={goPlayer}
                onBack={goGames}
              />
            ) : null}
          </div>
        )}

        {route.kind === "player" && (
          <div key={route.id}>
            {playerLoading ? (
              <div className="py-16 text-center text-slate-400"><div className="mx-auto mb-3 h-8 w-8 animate-spin rounded-full border-2 border-slate-700 border-t-orange-500" />Cargando jugador…</div>
            ) : playerError ? (
              <>
                <button type="button" onClick={() => history.back()} className="text-sm text-slate-400 hover:text-orange-400">← Volver</button>
                <div className="mt-3 rounded-xl border border-red-900/60 bg-red-950/40 p-4 text-sm text-red-300">⚠️ {playerError}</div>
              </>
            ) : player ? <PlayerView d={player} onBack={() => history.back()} /> : null}
          </div>
        )}

        {route.kind === "settings" && (
          <div key="settings" className="view-enter space-y-4">
            <div className="flex items-center justify-between">
              <h1 className="text-xl font-extrabold">⚙️ Cuotas y casas de apuestas</h1>
              <button type="button" onClick={goGames} className="text-sm text-slate-400 hover:text-orange-400">← Partidos</button>
            </div>
            <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 text-sm text-slate-300 space-y-2">
              <div><b>Fuente principal:</b> {status?.oddsSource ?? "…"}</div>
              <div><b>Props:</b> {status?.propsMode ?? "…"}</div>
              <div><b>Créditos restantes (The Odds API):</b> {status?.quota?.remaining ?? "—"}</div>
              <div><b>Última actualización automática:</b> {status?.lastRefresh?.at ? clockTime(status.lastRefresh.at) : "pendiente"}</div>
              <div><b>Entradas en caché:</b> {status?.cacheEntries ?? "—"} · las cuotas se cachean para proteger la cuota gratuita.</div>
            </div>
            <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 text-xs leading-relaxed text-slate-400 space-y-2">
              <p><b className="text-slate-200">Comparativa de casas:</b> con <code className="text-orange-300">ODDS_API_KEY</code> se comparan DraftKings, FanDuel, BetMGM, Caesars, Pinnacle y otras casas soportadas por The Odds API. Sin clave, la app usa el respaldo gratuito de ESPN (DraftKings) y nunca falla.</p>
              <p><b className="text-slate-200">Stake / Raza.do:</b> dentro de cada partido, en la pestaña <i>Apuestas y Props</i>, puedes introducir manualmente la línea y cuota que ves en Stake o Raza.do para compararla con el modelo y las mejores cuotas disponibles. No se usan endpoints falsos ni scrapers.</p>
              <p><b className="text-slate-200">Todas las recomendaciones</b> están organizadas dentro de su partido (pestaña <i>Apuestas y Props</i>): líneas PTS, REB, AST, 3PM y PRA con probabilidad, cuota, EV y tendencias L5 / L10 / temporada.</p>
            </div>
          </div>
        )}

        <footer className="mt-8 text-xs text-slate-500">
          ⚠️ <strong className="text-slate-400">Aviso:</strong> las probabilidades son estimaciones estadísticas con fines informativos. Ningún modelo garantiza resultados.
          Apuesta solo si eres mayor de edad, con responsabilidad y nunca más de lo que puedas permitirte perder.
        </footer>
      </main>

      {/* Navegación inferior móvil (iPhone / Safari) */}
      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-2 border-t border-slate-800 bg-slate-950/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-lg sm:hidden">
        <button type="button" onClick={goGames} className={`py-3 text-center text-xs font-semibold ${route.kind !== "settings" ? "text-orange-400" : "text-slate-400"}`}>📅 Partidos</button>
        <button type="button" onClick={goSettings} className={`py-3 text-center text-xs font-semibold ${route.kind === "settings" ? "text-orange-400" : "text-slate-400"}`}>⚙️ Cuotas</button>
      </nav>
    </div>
  );
}
