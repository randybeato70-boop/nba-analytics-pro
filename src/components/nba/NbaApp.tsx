"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Game, GameDetail, Opportunity } from "@/lib/nba/types";
import { GameDetailView, type GameTab } from "./GameDetailView";
import type { PreGamePick } from "./Gamecast";
import { PlayerView, type PlayerPayload } from "./PlayerView";
import {
  BetCard,
  clockTime,
  CollapsibleSection,
  ErrorBanner,
  etToday,
  FilterEmpty,
  FlashNum,
  fromInput,
  num,
  prettyDate,
  shiftDate,
  sign,
  StatusBadge,
  TeamLogo,
  timeAgo,
  toInput,
} from "./ui";
import { selectTopPicks, winProbabilities } from "@/lib/nba/market";
import { asArray, safeFetchJson } from "./safeFetch";
import {
  IconMenu,
  IconX,
  IconRefresh,
  IconCalendar,
  IconCalendarNext,
  IconTarget,
  IconBarChart,
  IconFlame,
  IconLive,
  IconSettings,
  IconChevronLeft,
  IconChevronRight,
  IconArrowLeft,
  IconAlert,
  IconInfo,
  IconClock,
  IconHistory,
} from "./icons";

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

type Section = "today" | "tomorrow" | "bets" | "standings" | "leaders" | "live" | "history";

interface PickHistoryItem extends PreGamePick {
  gameId: string;
  gameDate: string;
  createdAt: string;
  implied: number | null;
  edge: number | null;
  confidence: string | null;
  actual: number | null;
  settledAt: string | null;
}
interface PickHistoryStats {
  total: number;
  settled: number;
  won: number;
  lost: number;
  push: number;
  pending: number;
  hitRate: number | null;
  units: number;
  roiPct: number | null;
}
interface PickHistoryPayload {
  items: PickHistoryItem[];
  stats: PickHistoryStats;
}

function parseRoute(): Route {
  const h = location.hash || "#/";
  let m: RegExpMatchArray | null;
  if ((m = h.match(/^#\/game\/(\d+)/))) return { kind: "game", id: m[1] };
  if ((m = h.match(/^#\/player\/(\d+)/))) return { kind: "player", id: m[1] };
  if (/^#\/settings/.test(h)) return { kind: "settings" };
  return { kind: "games" };
}

async function api<T>(path: string, opts?: RequestInit): Promise<T> {
  const res = await safeFetchJson<Record<string, unknown>>(path, opts);
  if (!res.ok) throw new Error(res.error);
  return res.data as T;
}

const TRACKED_PLAYER_STATS = ["min", "pts", "reb", "ast", "stl", "blk", "tov", "fgm", "fga", "tpm", "tpa", "pm"] as const;

function gameCard(
  g: Game,
  flashes: Set<string>,
  onOpen: () => void,
  onPlayer: (id: string) => void,
  highProbOnly = false,
) {
  const hs = g.home.score, as = g.away.score;
  const final = g.status === "post";
  const hw = final && hs !== null && as !== null && hs > as;
  const aw = final && hs !== null && as !== null && as > hs;
  const o = g.odds;
  const win = winProbabilities(o);
  const best = selectTopPicks(g.bestPick ? [g.bestPick] : [], 1, highProbOnly)[0] ?? null;
  const pts = g.leaders.filter((l) => l.cat === "points").sort((a, b) => b.value - a.value);
  return (
    <article className="card-enter rounded-2xl border border-slate-800/80 bg-slate-900/60 p-3.5 transition duration-200 hover:border-orange-500/50 hover:bg-slate-900 sm:p-4">
      <button type="button" onClick={onOpen} className="block w-full text-left">
        <div className="mb-2 flex items-center justify-between gap-2">
          <StatusBadge g={g} />
          <span className="min-w-0 truncate text-[11px] text-slate-500">{g.venue}</span>
        </div>
        {[g.away, g.home].map((t, i) => (
          <div key={t.id} className="flex items-center gap-2.5 py-1">
            <TeamLogo src={t.logo} size={34} alt={t.abbr} />
            <div className="min-w-0 flex-1">
              <div className={`truncate text-sm ${(i === 0 ? aw : hw) ? "font-semibold text-white" : "text-slate-200"}`}>{t.name}</div>
              <div className="text-[11px] text-slate-500">
                {t.record}
                {win && g.status === "pre" && (
                  <span className="ml-2 font-semibold tabular-nums text-orange-300">
                    {num(i === 0 ? win.away : win.home, 1)}%
                  </span>
                )}
              </div>
            </div>
            <div className={`text-2xl font-bold tabular-nums ${(i === 0 ? aw : hw) ? "text-white" : "text-slate-400"}`}>
              {g.status === "pre" ? "" : <FlashNum value={t.score} flash={flashes.has(`score:${g.id}:${i === 0 ? "away" : "home"}`)} />}
            </div>
          </div>
        ))}
        {win && g.status === "pre" && (
          <div className="mt-2">
            <div className="flex h-1 overflow-hidden rounded-full bg-slate-800">
              <div className="bg-sky-400/70" style={{ width: `${win.away}%` }} />
              <div className="bg-orange-400/80" style={{ width: `${win.home}%` }} />
            </div>
            <div className="mt-1 text-[10px] text-slate-500">
              Prob. de victoria sin margen ({win.book}) · {g.away.abbr} <span className="tabular-nums text-slate-300">{num(win.away, 1)}%</span> / {g.home.abbr} <span className="tabular-nums text-slate-300">{num(win.home, 1)}%</span>
            </div>
          </div>
        )}
      </button>
      {g.status === "pre" && (
        <div className="mt-2.5 rounded-xl border border-slate-800/80 bg-slate-950/50 px-3 py-2 text-[11px]">
          {best ? (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="font-semibold text-orange-400">Mejor pick</span>
              <span className="text-slate-200">{best.pick}</span>
              <span className="rounded bg-orange-500/12 px-1.5 py-0.5 font-semibold tabular-nums text-orange-300 ring-1 ring-orange-500/20">{num(best.probability, 1)}%</span>
              <span className="tabular-nums text-slate-400">cuota {num(best.odds, 2)}</span>
              <span className="ml-auto tabular-nums text-emerald-400">EV +{num(best.edge, 1)}%</span>
            </div>
          ) : (
            <div className="text-slate-500">
              Sin pick recomendado {!o
                ? "(sin cuotas reales disponibles)"
                : highProbOnly && g.bestPick
                  ? `(ningún pick con EV > 0 alcanza ≥90%; mejor disponible ${num(g.bestPick.probability, 1)}%)`
                  : "(ningún mercado supera la cuota sin valor positivo)"}
            </div>
          )}
        </div>
      )}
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
            <span>ML <b className="tabular-nums text-slate-300">{g.away.abbr} {num(o.moneyline.away, 2)}</b> / <b className="tabular-nums text-slate-300">{g.home.abbr} {num(o.moneyline.home, 2)}</b></span>
          )}
          {o.spread && <span>Spread <b className="tabular-nums text-slate-300">{g.home.abbr} {sign(o.spread.home)}</b></span>}
          {o.total && <span>Total <b className="tabular-nums text-slate-300">{o.total.line}</b></span>}
          <span className="ml-auto truncate text-slate-600">{o.book}</span>
        </div>
      )}
      <button type="button" onClick={onOpen} className="mt-2.5 text-xs font-semibold text-orange-400 hover:underline">
        Ver equipo, box score y apuestas →
      </button>
    </article>
  );
}

function SideDrawer({
  open,
  onClose,
  section,
  setSection,
  liveCount,
}: {
  open: boolean;
  onClose: () => void;
  section: Section;
  setSection: (s: Section) => void;
  liveCount: number;
}) {
  const items: { id: Section; icon: React.ReactNode; label: string; hint?: string }[] = [
    { id: "today", icon: <IconCalendar size={18} />, label: "Juegos de Hoy", hint: "Partidos del día actual" },
    { id: "tomorrow", icon: <IconCalendarNext size={18} />, label: "Juegos de Mañana", hint: "Partidos del día siguiente" },
    { id: "bets", icon: <IconTarget size={18} />, label: "Apuestas y Props", hint: "Agrupadas por partido" },
    { id: "standings", icon: <IconBarChart size={18} />, label: "Tabla de Posiciones", hint: "Este y Oeste" },
    { id: "leaders", icon: <IconFlame size={18} />, label: "Líderes / Tendencias", hint: "Filtro de alta prob. +90%" },
    { id: "live", icon: <IconLive size={18} />, label: "En Vivo", hint: liveCount > 0 ? `${liveCount} en juego` : "Gamecast rápido" },
    { id: "history", icon: <IconHistory size={18} />, label: "Historial de Picks", hint: "Ganados, perdidos y % real" },
  ];
  return (
    <>
      <div
        className={`fixed inset-0 z-40 bg-slate-950/60 backdrop-blur-[2px] transition-opacity duration-200 ${open ? "opacity-100" : "pointer-events-none opacity-0"}`}
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        className={`fixed left-0 top-0 z-50 flex h-full w-[292px] max-w-[86vw] flex-col border-r border-slate-800/80 bg-slate-950/98 shadow-2xl transition-transform duration-200 ${open ? "translate-x-0" : "-translate-x-full"}`}
        aria-label="Navegación"
      >
        <div className="flex items-center justify-between border-b border-slate-800/80 px-4 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-500/12 text-orange-400 ring-1 ring-orange-500/20">
              <IconTarget size={18} />
            </div>
            <div>
              <div className="text-sm font-semibold tracking-tight text-slate-100">NBA Analytics Pro</div>
              <div className="text-[11px] text-slate-500">Navegación</div>
            </div>
          </div>
          <button type="button" onClick={onClose} className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800" aria-label="Cerrar menú">
            <IconX size={16} />
          </button>
        </div>
        <nav className="flex-1 overflow-y-auto p-3">
          {items.map((it) => {
            const active = section === it.id;
            return (
              <button
                key={it.id}
                type="button"
                onClick={() => { setSection(it.id); onClose(); }}
                className={`mb-1 flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left transition ${active ? "bg-orange-500/10 text-orange-200 ring-1 ring-orange-500/25" : "text-slate-200 hover:bg-slate-900/80"}`}
              >
                <span className={`flex h-9 w-9 items-center justify-center rounded-lg ${active ? "bg-orange-500/15 text-orange-300" : "bg-slate-900 text-slate-400"}`}>{it.icon}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[14px] font-medium">{it.label}</span>
                  {it.hint && <span className="block truncate text-[11px] text-slate-500">{it.hint}</span>}
                </span>
                {it.id === "live" && liveCount > 0 && (
                  <span className="rounded-full bg-red-500/15 px-2 py-0.5 text-[10px] font-semibold tabular-nums text-red-300 ring-1 ring-red-500/20">{liveCount}</span>
                )}
              </button>
            );
          })}
        </nav>
        <div className="border-t border-slate-800/80 px-4 py-3 text-[11px] leading-relaxed text-slate-500">
          Datos: ESPN y Odds API. Uso informativo.
        </div>
      </aside>
    </>
  );
}

type StandingRow = { name: string; abbr: string; logo: string; w: number; l: number; pct: number; gb: string; seed: number; streak: string };

async function fetchStandings(): Promise<{ east: StandingRow[]; west: StandingRow[] }> {
  const res = await safeFetchJson<{ children?: unknown[] }>("/api/standings");
  if (!res.ok) throw new Error(res.error);
  const groups = asArray<any>(res.data?.children);
  const parseGroup = (g: any): StandingRow[] => {
    const entries = g?.standings?.entries ?? [];
    return entries.map((e: any, i: number) => {
      const stats = new Map((e?.stats ?? []).map((s: any) => [s.name ?? s.abbreviation, s]));
      const get = (...keys: string[]) => {
        for (const k of keys) { const v: any = stats.get(k); if (v?.value !== undefined) return Number(v.value); if (v?.displayValue !== undefined) return Number(v.displayValue); }
        return 0;
      };
      const getStr = (...keys: string[]) => {
        for (const k of keys) { const v: any = stats.get(k); if (v?.displayValue) return String(v.displayValue); }
        return "—";
      };
      return {
        name: String(e?.team?.displayName ?? e?.team?.name ?? ""),
        abbr: String(e?.team?.abbreviation ?? ""),
        logo: String(e?.team?.logos?.[0]?.href ?? (e?.team?.abbreviation ? `https://a.espncdn.com/i/teamlogos/nba/500/${String(e.team.abbreviation).toLowerCase()}.png` : "")),
        w: get("wins", "W"),
        l: get("losses", "L"),
        pct: get("winPercent", "PCT", "percentage"),
        gb: getStr("gamesBehind", "GB"),
        seed: get("playoffSeed", "seed") || i + 1,
        streak: getStr("streak", "STRK"),
      };
    }).sort((a: StandingRow, b: StandingRow) => (a.seed || 99) - (b.seed || 99) || b.pct - a.pct);
  };
  const eastRaw = groups.find((g: any) => /east/i.test(g?.name ?? g?.abbreviation ?? ""));
  const westRaw = groups.find((g: any) => /west/i.test(g?.name ?? g?.abbreviation ?? ""));
  return { east: eastRaw ? parseGroup(eastRaw) : [], west: westRaw ? parseGroup(westRaw) : [] };
}

function StandingsTable({ rows, title }: { rows: StandingRow[]; title: string }) {
  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-3 sm:p-4">
      <h3 className="mb-3 text-sm font-bold uppercase tracking-wider text-slate-300">{title}</h3>
      <div className="scroll-x rounded-lg border border-slate-800">
        <table className="stat-table w-full" style={{ minWidth: 420 }}>
          <thead>
            <tr>
              <th>#</th>
              <th>Equipo</th>
              <th>V</th>
              <th>D</th>
              <th>%</th>
              <th>GB</th>
              <th>Racha</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.abbr} className={r.seed <= 6 ? "" : r.seed <= 10 ? "opacity-95" : "opacity-80"}>
                <td className="tabular-nums text-slate-500">{r.seed || "–"}</td>
                <td>
                  <div className="flex items-center gap-2">
                    {r.logo ? <TeamLogo src={r.logo} size={20} alt={r.abbr} /> : null}
                    <span className="font-semibold text-slate-100">{r.abbr}</span>
                    <span className="hidden text-slate-500 sm:inline">{r.name}</span>
                  </div>
                </td>
                <td className="tabular-nums text-slate-200">{r.w}</td>
                <td className="tabular-nums text-slate-200">{r.l}</td>
                <td className="tabular-nums text-slate-200">{r.pct ? r.pct.toFixed(3).replace(/^0/, "") : "—"}</td>
                <td className="tabular-nums text-slate-400">{r.gb}</td>
                <td className="tabular-nums text-slate-400">{r.streak}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-[10px] text-slate-600">Top 6: playoffs directos · 7-10: play-in (referencia visual).</p>
    </div>
  );
}

export default function NbaApp() {
  const [route, setRoute] = useState<Route>({ kind: "games" });
  const [section, setSection] = useState<Section>("today");
  const [drawerOpen, setDrawerOpen] = useState(false);

  const [todayDate, setTodayDate] = useState<string>(() => etToday());
  const tomorrowDate = useMemo(() => shiftDate(todayDate, 1), [todayDate]);
  const activeDate = section === "tomorrow" ? tomorrowDate : todayDate;

  const [games, setGames] = useState<Game[] | null>(null);
  const [gamesAt, setGamesAt] = useState<string | null>(null);
  const [gamesError, setGamesError] = useState<string | null>(null);
  const [gamesLoading, setGamesLoading] = useState(true);

  // tomorrow/secondary list cache for bets/leaders sections
  const [tomorrowGames, setTomorrowGames] = useState<Game[] | null>(null);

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

  // standings
  const [standings, setStandings] = useState<{ east: StandingRow[]; west: StandingRow[] } | null>(null);
  const [standingsError, setStandingsError] = useState<string | null>(null);
  const [standingsLoading, setStandingsLoading] = useState(false);

  // bets/leaders data (from today's games detail-less? we use /api/bets?date=)
  const [bets, setBets] = useState<Opportunity[] | null>(null);
  const [betsLoading, setBetsLoading] = useState(false);
  const [betsError, setBetsError] = useState<string | null>(null);
  const [betsDate, setBetsDate] = useState<string>(() => etToday());
  const [betCat, setBetCat] = useState<"pts" | "ast" | "reb" | "tpm" | "pra" | "game">("pts");
  const [onlyHighProb, setOnlyHighProb] = useState(false);
  const [onlyHighProbPicks, setOnlyHighProbPicks] = useState(false);
  const [onlyValue, setOnlyValue] = useState(false);
  const [onlyRealOdds, setOnlyRealOdds] = useState(false);

  // Fase 5: historial de picks pre-partido y resultados reales
  const [pickHistory, setPickHistory] = useState<PickHistoryPayload | null>(null);
  const [picksLoading, setPicksLoading] = useState(false);
  const [picksError, setPicksError] = useState<string | null>(null);
  const [historyResFilter, setHistoryResFilter] = useState<"all" | "pending" | "won" | "lost">("all");

  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevScores = useRef<Map<string, { home: number | null; away: number | null }>>(new Map());
  const prevPlayerStats = useRef<Map<string, number | null>>(new Map());
  const pollerInFlight = useRef(false);

  // Limpieza del temporizador de parpadeos al desmontar (evita setState tras unmount).
  useEffect(() => () => {
    if (flashTimer.current) clearTimeout(flashTimer.current);
  }, []);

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

  const fetchGamesForDate = useCallback(async (d: string, silent = false, force = false) => {
    if (!silent) setGamesLoading(true);
    try {
      const data = await api<GamesPayload>(`/api/games?date=${d}${force ? "&refresh=1" : ""}`);
      if (!Array.isArray(data?.games)) throw new Error("Respuesta de partidos no válida");
      const gamesList = asArray<Game>(data.games);
      const changed: string[] = [];
      for (const g of gamesList) {
        const prev = prevScores.current.get(g.id);
        if (prev) {
          if (prev.home !== g.home.score) changed.push(`score:${g.id}:home`);
          if (prev.away !== g.away.score) changed.push(`score:${g.id}:away`);
        }
        prevScores.current.set(g.id, { home: g.home.score, away: g.away.score });
      }
      // games = today's games (used for live badges/section)
      if (d === todayDate) {
        setGames(gamesList);
        setGamesAt(data.updatedAt);
      }
      if (d === tomorrowDate) {
        setTomorrowGames(gamesList);
        if (section === "tomorrow") setGamesAt(data.updatedAt);
      }
      setGamesError(null);
      if (silent) addFlashes(changed);
      return gamesList;
    } catch (e) {
      if (!silent) setGamesError(e instanceof Error ? e.message : "Error al cargar partidos");
      return null;
    } finally {
      if (!silent) setGamesLoading(false);
    }
  }, [addFlashes, section, todayDate, tomorrowDate]);

  const refreshDetail = useCallback(async (id: string, silent = false, force = false) => {
    if (!silent) setDetailLoading(true);
    try {
      const d = await api<GameDetail>(`/api/games/${id}${force ? "?refresh=1" : ""}`);
      if (!Array.isArray(d?.teams) || !d?.game) throw new Error("Respuesta de partido no válida");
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
    try { setStatus(await api<StatusPayload>("/api/status")); } catch { /* ignore */ }
  }, []);

  const loadStandings = useCallback(async () => {
    setStandingsLoading(true);
    try {
      setStandings(await fetchStandings());
      setStandingsError(null);
    } catch (e) {
      setStandingsError(e instanceof Error ? e.message : "No se pudieron cargar standings");
    } finally { setStandingsLoading(false); }
  }, []);

  const loadBets = useCallback(async (d: string) => {
    setBetsLoading(true);
    try {
      const data = await api<{ items?: Opportunity[] }>(`/api/bets?date=${d}`);
      setBets(asArray<Opportunity>(data?.items));
      setBetsError(null);
    } catch (e) {
      setBetsError(e instanceof Error ? e.message : "Error al cargar apuestas");
    } finally { setBetsLoading(false); }
  }, []);

  const loadPickHistory = useCallback(async (gameId?: string) => {
    setPicksLoading(true);
    try {
      const data = await api<PickHistoryPayload>(`/api/picks${gameId ? `?gameId=${gameId}` : ""}`);
      if (!Array.isArray(data?.items) || !data?.stats) throw new Error("Respuesta de historial no válida");
      setPickHistory(data);
      setPicksError(null);
      return data;
    } catch (e) {
      setPicksError(e instanceof Error ? e.message : "Error al cargar historial de picks");
      return null;
    } finally { setPicksLoading(false); }
  }, []);

  const navigate = useCallback((hash: string) => {
    window.history.pushState(null, "", hash);
    setRoute(parseRoute());
  }, []);

  useEffect(() => {
    const onHash = () => setRoute(parseRoute());
    window.addEventListener("hashchange", onHash);
    window.addEventListener("popstate", onHash);
    return () => { window.removeEventListener("hashchange", onHash); window.removeEventListener("popstate", onHash); };
  }, []);

  useEffect(() => {
    let dead = false;
    const id = setInterval(() => { if (!document.hidden) void loadStatus(); }, 120000);
    queueMicrotask(() => { if (!dead) void loadStatus(); });
    return () => { dead = true; clearInterval(id); };
  }, [loadStatus]);

  // Referencia estable para el polling: evita recrear el intervalo en cada respuesta
  // (antes cada setGames/setDetail reiniciaba el timer y podía acumular peticiones).
  const pollState = useRef({
    route, section, games, detail, todayDate, tomorrowDate,
    fetchGamesForDate, refreshDetail,
  });
  useEffect(() => {
    pollState.current = {
      route, section, games, detail, todayDate, tomorrowDate,
      fetchGamesForDate, refreshDetail,
    };
  });

  // initial / section data loading
  useEffect(() => {
    if (route.kind !== "games") return;
    let dead = false;
    queueMicrotask(() => {
      if (dead) return;
      if (section === "today") { void fetchGamesForDate(todayDate); }
      else if (section === "tomorrow") { void fetchGamesForDate(tomorrowDate); }
      else if (section === "live") { void fetchGamesForDate(todayDate); }
      else if (section === "standings") { if (!standings) void loadStandings(); void fetchGamesForDate(todayDate, true); }
      else if (section === "bets" || section === "leaders") {
        void fetchGamesForDate(todayDate, true);
        void loadBets(betsDate);
      }
      else if (section === "history") { void loadPickHistory(); }
    });
    return () => { dead = true; };
  }, [route.kind, section, todayDate, tomorrowDate, betsDate, fetchGamesForDate, loadStandings, loadBets, loadPickHistory, standings]);

  // detail / player route loads
  useEffect(() => {
    const kind = route.kind;
    const id = route.kind === "game" || route.kind === "player" ? route.id : "";
    let dead = false;
    queueMicrotask(() => {
      if (dead) return;
      if (kind === "game") void refreshDetail(id);
      else if (kind === "player") {
        setPlayerLoading(true); setPlayerError(null);
        void api<PlayerPayload>(`/api/players/${id}`)
          .then((p) => {
            if (!dead && p?.player) setPlayer(p);
            else if (!dead) setPlayerError("Datos de jugador no disponibles");
          })
          .catch((e) => { if (!dead) setPlayerError(e instanceof Error ? e.message : "Error al cargar jugador"); })
          .finally(() => { if (!dead) setPlayerLoading(false); });
      }
    });
    return () => { dead = true; };
  }, [route, refreshDetail]);

  // Picks pre-partido del partido abierto (para seguimiento en vivo, Fase 5)
  useEffect(() => {
    if (route.kind !== "game") return;
    let dead = false;
    queueMicrotask(() => { if (!dead) void loadPickHistory(route.id); });
    return () => { dead = true; };
  }, [route, loadPickHistory]);

  // Un único intervalo de polling, sin recrearse y con protección contra solapamientos.
  useEffect(() => {
    let dead = false;
    const id = setInterval(() => {
      if (dead || document.hidden || pollerInFlight.current) return;
      const s = pollState.current;
      const liveInList = s.games?.some((g) => g.status === "in") ?? false;
      const needGames = s.route.kind === "games" && (s.section === "today" || s.section === "live") && liveInList;
      const needDetail = s.route.kind === "game" && (s.detail?.game.status === "in" || liveInList);
      if (!needGames && !needDetail) return;
      pollerInFlight.current = true;
      void (async () => {
        try {
          if (needGames) await s.fetchGamesForDate(s.todayDate, true);
          if (needDetail && s.route.kind === "game") await s.refreshDetail(s.route.id, true);
        } catch { /* ya manejado por cada loader */ }
        finally { pollerInFlight.current = false; }
      })();
    }, 20000);
    return () => { dead = true; clearInterval(id); };
  }, []);

  const liveGames = useMemo(() => asArray<Game>(games).filter((g) => g.status === "in"), [games]);
  const isLive = route.kind === "game" ? detail?.game.status === "in" || liveGames.some((g) => g.id === route.id) : liveGames.length > 0;
  const lastUpdate = route.kind === "game" ? detailAt : gamesAt;

  const onManualRefresh = async () => {
    setRefreshing(true);
    try {
      await api("/api/refresh", { method: "POST" });
      if (route.kind === "game") await refreshDetail(route.id, false, true);
      else if (route.kind === "games") {
        if (section === "tomorrow") await fetchGamesForDate(tomorrowDate, false, true);
        else await fetchGamesForDate(todayDate, false, true);
        if (section === "bets" || section === "leaders") await loadBets(betsDate);
        if (section === "standings") await loadStandings();
      }
      await loadStatus();
    } catch { /* ignore */ }
    finally { setRefreshing(false); }
  };

  const goGame = (id: string) => { setTab("away"); navigate(`#/game/${id}`); };
  const goPlayer = (id: string) => { navigate(`#/player/${id}`); };
  const goGames = (s: Section = "today") => { setSection(s); navigate("#/"); };
  const goSettings = () => { navigate("#/settings"); };

  // When selecting a section from drawer while on a detail route, go home.
  const selectSection = (s: Section) => {
    setSection(s);
    if (route.kind !== "games") navigate("#/");
  };

  const today = todayDate;
  const titleBySection: Record<Section, string> = {
    today: "Juegos de Hoy",
    tomorrow: "Juegos de Mañana",
    bets: "Apuestas y Props",
    standings: "Tabla de Posiciones",
    leaders: "Líderes / Tendencias",
    live: "En Vivo",
    history: "Historial de Picks",
  };

  // ---------- RENDER SECTIONS ----------
  const renderGamesList = (list: Game[] | null, loading: boolean, error: string | null, dateStr: string, emptyMsg: string) => {
    const groups = list ? {
      live: list.filter((g) => g.status === "in"),
      pre: list.filter((g) => g.status === "pre"),
      post: list.filter((g) => g.status === "post"),
    } : null;
    return (
      <div className="space-y-4">
        <div className="grid gap-2 sm:flex sm:flex-wrap sm:items-end sm:justify-between">
          <div className="min-w-0">
            <h2 className="text-lg font-extrabold text-slate-100 sm:text-xl">{titleBySection[section]}</h2>
            <p className="text-xs capitalize text-slate-500">{prettyDate(dateStr)}</p>
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            {section === "today" && (
              <div className="flex min-w-0 items-center gap-2">
                <button type="button" aria-label="Día anterior" onClick={() => { const d = shiftDate(todayDate, -1); setTodayDate(d); setBetsDate(d); }} className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-700/80 bg-slate-900/80 text-slate-200 hover:bg-slate-800"><IconChevronLeft size={16} /></button>
                <input
                  type="date"
                  aria-label="Fecha"
                  value={toInput(todayDate)}
                  onChange={(e) => { if (e.target.value) { const d = fromInput(e.target.value); setTodayDate(d); setBetsDate(d); } }}
                  className="min-w-0 rounded-xl border border-slate-700/80 bg-slate-900/80 px-2 py-2 text-sm text-slate-100"
                />
                <button type="button" aria-label="Día siguiente" onClick={() => { const d = shiftDate(todayDate, 1); setTodayDate(d); setBetsDate(d); }} className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-700/80 bg-slate-900/80 text-slate-200 hover:bg-slate-800"><IconChevronRight size={16} /></button>
                {todayDate !== (status?.today ?? etToday()) && (
                  <button type="button" onClick={() => { const d = status?.today ?? etToday(); setTodayDate(d); setBetsDate(d); }} className="shrink-0 rounded-xl bg-orange-500 px-3 py-2 text-sm font-semibold text-slate-950 hover:bg-orange-400">Hoy</button>
                )}
              </div>
            )}
            <label className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-800/80 bg-slate-900/60 px-3 py-2 text-[11px] text-slate-300 sm:w-auto">
              <input type="checkbox" checked={onlyHighProbPicks} onChange={(e) => setOnlyHighProbPicks(e.target.checked)} className="accent-orange-500" />
              Solo alta prob. (≥90%)
            </label>
          </div>
        </div>

        {loading && !list ? (
          <div className="py-16 text-center text-slate-400"><div className="mx-auto mb-3 h-8 w-8 animate-spin rounded-full border-2 border-slate-700 border-t-orange-500" />Cargando partidos…</div>
        ) : error ? (
          <ErrorBanner message={error} />
        ) : groups && groups.live.length + groups.pre.length + groups.post.length === 0 ? (
          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-8 text-center text-slate-400">{emptyMsg}</div>
        ) : groups && (
          <div className="space-y-5">
            {([
              ["En vivo", groups.live],
              ["Por jugar", groups.pre],
              ["Finalizados", groups.post],
            ] as [string, Game[]][]).map(([title, arr]) => arr.length ? (
              <section key={title}>
                <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400">{title} <span className="text-slate-600">({arr.length})</span></h3>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {arr.map((g, i) => (
                    <div key={g.id} style={{ animationDelay: `${Math.min(i * 35, 210)}ms` }}>
                      {gameCard(g, flashes, () => goGame(g.id), goPlayer, onlyHighProbPicks)}
                    </div>
                  ))}
                </div>
              </section>
            ) : null)}
          </div>
        )}
        <p className="text-[11px] text-slate-600">Actualizado {gamesAt ? clockTime(gamesAt) : "…"} · polling automático cada 20 s si hay partidos en vivo.</p>
      </div>
    );
  };

  const renderLiveSection = () => {
    const list = (games ?? []).filter((g) => g.status === "in");
    return (
      <div className="space-y-4">
        <div>
          <h2 className="text-lg font-extrabold text-slate-100 sm:text-xl">En Vivo</h2>
          <p className="text-xs text-slate-500">Acceso rápido a partidos en juego y su Gamecast.</p>
        </div>
        {gamesLoading && !games ? (
          <div className="py-16 text-center text-slate-400"><div className="mx-auto mb-3 h-8 w-8 animate-spin rounded-full border-2 border-slate-700 border-t-orange-500" />Cargando partidos…</div>
        ) : list.length === 0 ? (
          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-8 text-center">
            <div className="text-sm text-slate-300">No hay partidos en vivo ahora mismo.</div>
            <div className="mt-2 text-xs text-slate-500">Cuando empiece un juego, aparecerá aquí con acceso directo al Gamecast.</div>
            <button type="button" onClick={() => selectSection("today")} className="mt-4 rounded-lg bg-orange-500 px-3 py-2 text-sm font-bold text-slate-950 hover:bg-orange-400">Ver juegos de hoy</button>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {list.map((g) => (
              <div key={g.id} className="rounded-2xl border border-red-500/25 bg-slate-900/70 p-3.5">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <StatusBadge g={g} />
                  <span className="truncate text-[11px] text-slate-500">{g.venue}</span>
                </div>
                <div className="space-y-1">
                  {[g.away, g.home].map((t) => (
                    <div key={t.id} className="flex items-center gap-2">
                      <TeamLogo src={t.logo} size={26} alt={t.abbr} />
                      <span className="min-w-0 flex-1 truncate text-sm text-slate-200">{t.abbr}</span>
                      <span className="text-xl font-extrabold tabular-nums text-white">{t.score ?? "–"}</span>
                    </div>
                  ))}
                </div>
                <button type="button" onClick={() => { goGame(g.id); setTab("live"); }} className="mt-3 w-full rounded-lg bg-red-500/15 px-3 py-2 text-sm font-bold text-red-300 ring-1 ring-red-500/30 hover:bg-red-500/20">
                  Abrir Gamecast en vivo →
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  const renderStandingsSection = () => (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-extrabold text-slate-100 sm:text-xl">Tabla de Posiciones</h2>
        <p className="text-xs text-slate-500">Conferencia Este y Oeste (fuente ESPN).</p>
      </div>
      {standingsLoading && !standings ? (
        <div className="py-16 text-center text-slate-400"><div className="mx-auto mb-3 h-8 w-8 animate-spin rounded-full border-2 border-slate-700 border-t-orange-500" />Cargando tabla…</div>
      ) : standingsError ? (
        <ErrorBanner message={standingsError} />
      ) : standings ? (
        <div className="grid gap-4 xl:grid-cols-2">
          <StandingsTable title="Este" rows={standings.east} />
          <StandingsTable title="Oeste" rows={standings.west} />
        </div>
      ) : null}
    </div>
  );

  const renderBetsSection = (leadersMode: boolean) => {
    // Fase 3: toggle "Solo cuota real" (OFF por defecto = todas las líneas visibles).
    // Cuando el toggle está activado, solo mostramos las que tienen cuota real verificada.
    const realOdds = (o: Opportunity) => o.hasRealOdds && o.odds !== null && o.odds > 1;
    // Por defecto mostramos todas las líneas traídas del API.
    // Las que no tienen cuota real se muestran etiquetadas como "Proyección / Sin cuota API".
    const source = (bets ?? []).filter((o) => {
      if (onlyHighProb && o.probability < 90) return false;
      if (onlyValue && !o.value) return false;
      if (onlyRealOdds && !realOdds(o)) return false;
      if (betCat === "game") return o.kind !== "prop";
      return o.kind === "prop" && o.stat === betCat;
    });

    const byMatchup = new Map<string, Opportunity[]>();
    for (const o of source) {
      const k = o.matchup || o.gameId;
      const arr = byMatchup.get(k) ?? [];
      arr.push(o);
      byMatchup.set(k, arr);
    }
    const matchups = [...byMatchup.entries()].map(([k, items]) => ({
      key: k,
      matchup: k,
      startTime: items[0]?.startTime,
      gameId: items[0]?.gameId,
      items: items.sort((a, b) => b.probability - a.probability),
    })).sort((a, b) => (b.items[0]?.probability ?? 0) - (a.items[0]?.probability ?? 0));

    const cats: { key: typeof betCat; label: string }[] = [
      { key: "pts", label: "Puntos" },
      { key: "ast", label: "Asistencias" },
      { key: "reb", label: "Rebotes" },
      { key: "tpm", label: "Triples" },
      { key: "pra", label: "PRA" },
      { key: "game", label: "Partido" },
    ];
    const resetFilters = () => { setOnlyHighProb(false); setOnlyValue(false); };
    const catLabel = cats.find((c) => c.key === betCat)?.label ?? betCat.toUpperCase();

    return (
      <div className="space-y-4">
        <div className="grid gap-2 sm:flex sm:flex-wrap sm:items-end sm:justify-between">
          <div className="min-w-0">
            <h2 className="text-lg font-extrabold text-slate-100 sm:text-xl">{leadersMode ? "Líderes / Tendencias" : "Apuestas y Props"}</h2>
            <p className="text-xs text-slate-500">
              {leadersMode ? "Jugadores/mercados con alta probabilidad (+90%) y tendencias destacadas." : "Apuestas y Props · todas las líneas visibles; activar «Solo cuota real» para filtrar solo las verificables."}
            </p>
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <input
              type="date"
              aria-label="Fecha"
              value={toInput(betsDate)}
              onChange={(e) => { if (e.target.value) setBetsDate(fromInput(e.target.value)); }}
              className="min-w-0 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-2 text-sm text-slate-100"
            />
            <button type="button" onClick={() => void loadBets(betsDate)} className="shrink-0 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm hover:bg-slate-800">Cargar</button>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 space-y-3">
          <div className="scroll-x no-scrollbar -mx-1 px-1">
            <div className="inline-flex min-w-full gap-1.5 rounded-xl border border-slate-800 bg-slate-950/70 p-1">
              {cats.map((c) => (
                <button key={c.key} type="button" onClick={() => setBetCat(c.key)} className={`flex-1 whitespace-nowrap rounded-lg px-3 py-2 text-xs font-bold ${betCat === c.key ? "bg-orange-500 text-slate-950" : "text-slate-300 hover:bg-slate-800"}`}>
                  {c.label}
                </button>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-300">
              <input type="checkbox" checked={onlyHighProb} onChange={(e) => setOnlyHighProb(e.target.checked)} className="accent-orange-500" />
              Alta prob. +90%
            </label>
            <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-300">
              <input type="checkbox" checked={onlyValue} onChange={(e) => setOnlyValue(e.target.checked)} className="accent-orange-500" />
              Solo valor (EV+)
            </label>
            <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-300">
              <input type="checkbox" checked={onlyRealOdds} onChange={(e) => setOnlyRealOdds(e.target.checked)} className="accent-orange-500" />
              Solo cuota real
            </label>
            {(onlyHighProb || onlyValue || onlyRealOdds) && (
              <button type="button" onClick={resetFilters} className="text-[11px] font-semibold text-orange-400 hover:underline">Quitar filtros</button>
            )}
            <span className="ml-auto text-[11px] text-slate-500">{source.length} líneas {onlyRealOdds ? "con cuota real" : "total"}</span>
          </div>
        </div>

        {betsLoading && !bets ? (
          <div className="py-16 text-center text-slate-400"><div className="mx-auto mb-3 h-8 w-8 animate-spin rounded-full border-2 border-slate-700 border-t-orange-500" />Cargando apuestas…</div>
        ) : betsError ? (
          <ErrorBanner message={`No se pudieron cargar las apuestas: ${betsError}`} />
        ) : matchups.length === 0 ? (
          <FilterEmpty
            title="No hay líneas reales para mostrar"
            reasons={[
              ...(betsError ? [`Error de API: ${betsError}`] : []),
              ...((bets ?? []).length === 0
                ? [
                    ...((games ?? []).length === 0 ? ["No hay juegos cargados para la fecha seleccionada."] : []),
                    !status?.oddsKeyConfigured
                      ? "ODDS_API_KEY no está configurada: ESPN aporta cuotas de partido (ML/Spread/Total), pero no cuotas de props; no se inventan líneas ni porcentajes."
                      : "No se generaron líneas con cuota real para esta fecha (puede no haber partidos por jugar o mercados aún sin publicar).",
                  ]
                : [
                    `Hay ${(bets ?? []).length} líneas sin cuota real o filtradas: solo se muestran mercados con cuota verificable.`,
                    `Categoría seleccionada: ${catLabel}.`,
                    ...(onlyHighProb ? ["El filtro «Alta prob. +90%» está activo."] : []),
                    ...(onlyValue ? ["El filtro «Solo valor (EV+)» está activo."] : []),
                  ]),
            ]}
            onReset={onlyHighProb || onlyValue ? resetFilters : undefined}
          />
        ) : (
          <div className="space-y-3">
            {matchups.map((m, idx) => {
              const byPlayer = new Map<string, Opportunity[]>();
              for (const o of m.items) {
                const k = o.kind === "prop" ? (o.playerId ?? o.player ?? o.id) : `__game__${o.id}`;
                const arr = byPlayer.get(k) ?? [];
                arr.push(o);
                byPlayer.set(k, arr);
              }
              const playerGroups = [...byPlayer.entries()].map(([k, items]) => ({
                key: k,
                isProp: items[0].kind === "prop",
                name: items[0].player ?? items[0].pick,
                playerId: items[0].playerId,
                items,
              })).sort((a, b) => (b.items[0]?.probability ?? 0) - (a.items[0]?.probability ?? 0));

              return (
                <CollapsibleSection
                  key={m.key}
                  title={m.matchup}
                  subtitle={m.startTime ? new Date(m.startTime).toLocaleString("es") : undefined}
                  count={m.items.length}
                  defaultOpen={idx < 2}
                >
                  {m.gameId && (
                    <button type="button" onClick={() => goGame(m.gameId)} className="mb-3 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-slate-300 hover:border-orange-500/50 hover:text-orange-300">
                      Ver partido →
                    </button>
                  )}
                  <div className="grid gap-3 md:grid-cols-2">
                    {playerGroups.map((pg) => (
                      <div key={pg.key} className="space-y-2">
                        {pg.isProp && (
                          <div className="flex items-center justify-between gap-2 px-1">
                            <button type="button" onClick={() => pg.playerId && goPlayer(pg.playerId)} className="truncate text-sm font-semibold text-slate-100 hover:text-orange-400">
                              {pg.name}
                            </button>
                            <span className="text-[10px] text-slate-500">{pg.items[0]?.stat?.toUpperCase() ?? "PROP"}</span>
                          </div>
                        )}
                        {pg.items.map((o) => <BetCard key={o.id} o={o} compact onPlayer={goPlayer} />)}
                      </div>
                    ))}
                  </div>
                </CollapsibleSection>
              );
            })}
          </div>
        )}
        <p className="text-[11px] text-slate-600">Solo se listan mercados con cuota real verificable (cacheados para proteger la cuota de la API). Las líneas sin cuota se agrupan como referencia dentro de cada partido.</p>
      </div>
    );
  };

  const renderHistorySection = () => {
    const st = pickHistory?.stats;
    const items = pickHistory?.items ?? [];
    const resFilter = historyResFilter;
    const setResFilter = setHistoryResFilter;
    const shown = items.filter((p) => resFilter === "all" || p.result === resFilter);
    const byDate = new Map<string, PickHistoryItem[]>();
    for (const p of shown) {
      const arr = byDate.get(p.gameDate) ?? [];
      arr.push(p);
      byDate.set(p.gameDate, arr);
    }
    const badge: Record<string, string> = {
      won: "bg-emerald-500/15 text-emerald-300 ring-emerald-500/30",
      lost: "bg-red-500/15 text-red-300 ring-red-500/30",
      push: "bg-slate-700/60 text-slate-300 ring-slate-600",
      pending: "bg-amber-500/15 text-amber-300 ring-amber-500/30",
    };
    const label: Record<string, string> = { won: "GANADO", lost: "PERDIDO", push: "EMPATE", pending: "PENDIENTE" };

    return (
      <div className="space-y-4">
        <div className="grid gap-2 sm:flex sm:flex-wrap sm:items-end sm:justify-between">
          <div className="min-w-0">
            <h2 className="text-lg font-extrabold text-slate-100 sm:text-xl">Historial de Picks</h2>
            <p className="text-xs text-slate-500">Picks pre-partido guardados con cuota real · resultados y % de aciertos calculados con marcadores/box score finales de ESPN.</p>
          </div>
          <button type="button" onClick={() => void loadPickHistory()} className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800">
            <IconRefresh size={14} className={picksLoading ? "animate-spin" : ""} /> Actualizar
          </button>
        </div>

        {picksError ? (
          <ErrorBanner message={`No se pudo cargar el historial: ${picksError}`} />
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
              {([
                ["Picks", st?.total ?? 0, "text-slate-100"],
                ["Ganados", st?.won ?? 0, "text-emerald-400"],
                ["Perdidos", st?.lost ?? 0, "text-red-400"],
                ["Pendientes", st?.pending ?? 0, "text-amber-300"],
                ["% aciertos", st?.hitRate === null || st?.hitRate === undefined ? "—" : `${num(st.hitRate, 1)}%`, "text-orange-300"],
                ["Unidades", st ? `${sign(st.units)} u.` : "—", (st?.units ?? 0) >= 0 ? "text-emerald-400" : "text-red-400"],
              ] as [string, string | number, string][]).map(([l, v, c]) => (
                <div key={l} className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">{l}</div>
                  <div className={`mt-1 text-lg font-extrabold tabular-nums ${c}`}>{v}</div>
                </div>
              ))}
            </div>
            <p className="text-[11px] text-slate-600">
              {st?.hitRate === null || st?.hitRate === undefined
                ? "Sin picks resueltos todavía: el porcentaje real se calcula únicamente con resultados finales verificados (no se estima ni se inventa)."
                : `${st.settled} picks resueltos (ganados + perdidos, sin empates) · ROI ${st.roiPct === null ? "—" : `${sign(st.roiPct)}%`} a cuota decimal.`}
            </p>

            <div className="scroll-x no-scrollbar -mx-1 px-1">
              <div className="inline-flex min-w-full gap-1.5 rounded-xl border border-slate-800 bg-slate-950/70 p-1">
                {([
                  ["all", "Todos"], ["pending", "Pendientes"], ["won", "Ganados"], ["lost", "Perdidos"],
                ] as const).map(([k, l]) => (
                  <button key={k} type="button" onClick={() => setResFilter(k)} className={`min-w-[84px] flex-1 whitespace-nowrap rounded-lg px-3 py-2 text-xs font-bold ${resFilter === k ? "bg-orange-500 text-slate-950" : "text-slate-300 hover:bg-slate-800"}`}>
                    {l}
                  </button>
                ))}
              </div>
            </div>

            {picksLoading && !pickHistory ? (
              <div className="py-12 text-center text-slate-400"><div className="mx-auto mb-3 h-8 w-8 animate-spin rounded-full border-2 border-slate-700 border-t-orange-500" />Cargando historial…</div>
            ) : shown.length === 0 ? (
              <FilterEmpty
                title={items.length === 0 ? "Aún no hay picks guardados" : `No hay picks ${label[resFilter]?.toLowerCase() ?? ""}`}
                reasons={items.length === 0
                  ? [
                      "Los picks se guardan automáticamente antes de cada partido cuando existen cuotas reales con ventaja esperada positiva (EV > 0).",
                      !status?.oddsKeyConfigured
                        ? "Sin ODDS_API_KEY, ESPN aporta cuotas de partido (ML/Spread/Total); las props quedan en modo referencia y no generan picks."
                        : "Vuelve cuando haya partidos por jugar con cuotas disponibles.",
                    ]
                  : ["Prueba con otro filtro de resultado para ver el resto del historial."]}
                onReset={resFilter !== "all" ? () => setResFilter("all") : undefined}
                resetLabel="Ver todos"
              />
            ) : (
              <div className="space-y-3">
                {[...byDate.entries()].map(([date, rows]) => (
                  <CollapsibleSection key={date} title={prettyDate(date)} count={rows.length} defaultOpen>
                    <div className="space-y-2">
                      {rows.map((p) => (
                        <div key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-lg border border-slate-800 bg-slate-950/50 px-3 py-2 text-xs">
                          <span className={`rounded px-1.5 py-0.5 text-[10px] font-extrabold ring-1 ${badge[p.result] ?? badge.pending}`}>{label[p.result] ?? "PENDIENTE"}</span>
                          <span className="min-w-0 flex-1 text-slate-200"><b className="text-slate-400">{p.gameDate}</b> · {p.pick}</span>
                          <span className="tabular-nums text-slate-400">cuota {num(p.odds, 2)} · est. {num(p.probability, 1)}%</span>
                          {p.actual !== null && <span className="tabular-nums text-slate-300">real: {num(p.actual, 1)}</span>}
                          {p.gameId && (
                            <button type="button" onClick={() => goGame(p.gameId)} className="text-[11px] font-semibold text-orange-400 hover:underline">Partido →</button>
                          )}
                        </div>
                      ))}
                    </div>
                  </CollapsibleSection>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    );
  };

  // ---------- MAIN RENDER ----------
  const activeSectionLabel = route.kind === "games" ? titleBySection[section] : route.kind === "settings" ? "Cuotas y casas" : "Detalle";

  return (
    <div className="min-h-screen text-slate-100">
      <SideDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        section={section}
        setSection={selectSection}
        liveCount={liveGames.length}
      />

      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-slate-950/92 backdrop-blur-xl">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-2 px-3 sm:px-4">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-800 bg-slate-900/80 text-slate-100 hover:bg-slate-800"
            aria-label="Abrir menú"
            aria-expanded={drawerOpen}
          >
            <IconMenu size={19} />
          </button>

          <div className="min-w-0 flex-1 text-center">
            <button type="button" onClick={() => goGames("today")} className="inline-flex max-w-full items-center justify-center gap-2">
              <span className="truncate text-[15px] font-semibold tracking-tight text-slate-100 sm:text-lg">
                NBA <span className="text-orange-400">Analytics</span> Pro
              </span>
            </button>
            <div className="truncate text-[10px] font-medium tracking-wide text-slate-500 sm:text-[11px]">{activeSectionLabel}</div>
          </div>

          <button
            type="button"
            onClick={onManualRefresh}
            disabled={refreshing}
            aria-label="Actualizar"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-slate-700/80 bg-slate-900/80 text-slate-200 hover:bg-slate-800 disabled:opacity-50"
            title="Actualizar"
          >
            <IconRefresh size={17} className={refreshing ? "animate-spin" : ""} />
          </button>
        </div>

        <div className="mx-auto flex max-w-6xl items-center gap-3 px-3 pb-2.5 text-[11px] text-slate-500 sm:px-4">
          <span className="inline-flex items-center gap-1.5">
            {isLive ? <span className="live-dot h-1.5 w-1.5 rounded-full bg-emerald-400" /> : <IconClock size={12} className="text-slate-500" />}
            <span className="tabular-nums">{isLive ? `En vivo · actualizado ${timeAgo(lastUpdate)}` : `Actualizado ${timeAgo(lastUpdate)}`}</span>
          </span>
          <span className="ml-auto hidden truncate sm:inline">
            Cuotas: <b className={status?.oddsKeyConfigured ? "text-emerald-400" : "text-amber-400"}>{status?.oddsSource ?? "…"}</b>
          </span>
          <button type="button" onClick={goSettings} className="ml-auto inline-flex items-center gap-1 text-slate-400 hover:text-orange-400 sm:ml-0" aria-label="Ajustes">
            <IconSettings size={14} />
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-3 pb-28 pt-4 sm:px-4 sm:pb-10">
        {route.kind === "games" && (
          <div key={`section-${section}-${activeDate}-${betsDate}`} className="view-enter">
            {section === "today" && renderGamesList(games, gamesLoading, gamesError, todayDate, "No hay partidos NBA programados para esta fecha.")}
            {section === "tomorrow" && renderGamesList(tomorrowGames, gamesLoading && !tomorrowGames, gamesError, tomorrowDate, "No hay partidos NBA programados para mañana.")}
            {section === "live" && renderLiveSection()}
            {section === "standings" && renderStandingsSection()}
            {section === "bets" && renderBetsSection(false)}
            {section === "leaders" && renderBetsSection(true)}
            {section === "history" && renderHistorySection()}
          </div>
        )}

        {route.kind === "game" && (
          <div key={route.id}>
            {detailLoading && !detail ? (
              <div className="py-16 text-center text-slate-400"><div className="mx-auto mb-3 h-8 w-8 animate-spin rounded-full border-2 border-slate-700 border-t-orange-500" />Cargando partido…</div>
            ) : detailError ? (
              <>
                <button type="button" onClick={() => goGames("today")} className="text-sm text-slate-400 hover:text-orange-400">← Partidos</button>
                <ErrorBanner message={detailError} className="mt-3" />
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
                onBack={() => goGames("today")}
                preGamePicks={pickHistory?.items ?? []}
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
                <ErrorBanner message={playerError} className="mt-3" />
              </>
            ) : player ? <PlayerView d={player} onBack={() => history.back()} /> : null}
          </div>
        )}

        {route.kind === "settings" && (
          <div key="settings" className="view-enter space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h1 className="flex items-center gap-2 text-xl font-semibold text-slate-100"><IconSettings size={20} className="text-orange-400" /> Cuotas y casas de apuestas</h1>
              <button type="button" onClick={() => goGames("today")} className="inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-orange-400"><IconArrowLeft size={15} /> Partidos</button>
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
              <p><b className="text-slate-200">Referencia manual:</b> dentro de cada partido, en la pestaña <i>Apuestas y Props</i>, puedes introducir manualmente la línea y cuota que ves en Stake u otra casa para compararla con el modelo y las mejores cuotas disponibles. No se usan endpoints falsos ni scrapers.</p>
              <p><b className="text-slate-200">Todas las recomendaciones</b> están organizadas dentro de su partido: líneas PTS, REB, AST, 3PM y PRA con probabilidad, cuota, EV y tendencias L5 / L10 / temporada. Los mercados sin cuota real se ocultan o se muestran solo como referencia informativa.</p>
              <p><b className="text-slate-200">Historial de Picks:</b> los picks pre-partido con cuota real y EV &gt; 0 se guardan para calcular ganados, perdidos y % real de aciertos con resultados finales verificados de ESPN.</p>
            </div>
          </div>
        )}

        <footer className="mt-10 rounded-xl border border-slate-800/80 bg-slate-900/40 px-4 py-3 text-[11px] leading-relaxed text-slate-500">
          <div className="flex items-start gap-2">
            <span className="mt-0.5 text-slate-400"><IconInfo size={14} /></span>
            <p>
              <strong className="font-semibold text-slate-300">Aviso:</strong> las probabilidades son estimaciones estadísticas con fines informativos. Ningún modelo garantiza resultados.
              Apuesta solo si eres mayor de edad, con responsabilidad y nunca más de lo que puedas permitirte perder.
            </p>
          </div>
        </footer>
      </main>

      {/* Mobile bottom quick nav */}
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-800/80 bg-slate-950/95 px-2 pb-[max(env(safe-area-inset-bottom),8px)] pt-2 backdrop-blur lg:hidden">
        <div className="mx-auto grid max-w-lg grid-cols-4 gap-1">
          {([
            { id: "today" as const, label: "Hoy", icon: <IconCalendar size={18} /> },
            { id: "bets" as const, label: "Props", icon: <IconTarget size={18} /> },
            { id: "history" as const, label: "Historial", icon: <IconHistory size={18} /> },
            { id: "live" as const, label: "En vivo", icon: <IconLive size={18} /> },
          ]).map(({ id, label, icon }) => {
            const active = route.kind === "games" && section === id;
            return (
              <button key={id} type="button" onClick={() => selectSection(id)} className={`rounded-xl px-2 py-2 text-center transition ${active ? "bg-orange-500/10 text-orange-300" : "text-slate-400 hover:bg-slate-900"}`}>
                <div className="mx-auto flex h-5 w-5 items-center justify-center">{icon}</div>
                <div className="mt-1 text-[10px] font-medium">{label}</div>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
