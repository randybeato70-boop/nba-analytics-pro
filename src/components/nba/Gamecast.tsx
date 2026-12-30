"use client";

import { useEffect, useMemo, useState } from "react";
import { IconBasketball, IconTrendUp, IconInfo } from "./icons";
import { TeamLogo, num } from "./ui";
import { asArray, safeFetchJson } from "./safeFetch";

type Coord = { x: number; y: number };

type Play = {
  id: string;
  text: string;
  clock: string;
  period: number;
  periodText: string;
  homeScore: number;
  awayScore: number;
  teamId?: string;
  teamAbbr?: string;
  teamLogo?: string;
  scoringPlay: boolean;
  scoreValue: number;
  shootingPlay: boolean;
  pointsAttempted: number | null;
  coordinate: Coord | null;
  typeText?: string;
};

type TeamMeta = { id: string; abbr: string; name: string; logo: string; homeAway: "home" | "away" };

type Leader = {
  teamId: string;
  teamAbbr: string;
  cat: "points" | "rebounds" | "assists" | string;
  name: string;
  athleteId: string;
  value: number;
};

type WinProbPoint = { playId: string; home: number };

type PlayPayload = {
  plays: Play[]; // orden cronológico (ESPN)
  winProb: WinProbPoint[];
  leaders: Leader[];
  home: TeamMeta | null;
  away: TeamMeta | null;
  status: "pre" | "in" | "post";
  statusText: string;
};

/** Estructura mínima de un pick guardado antes del partido (Fase 5). */
export interface PreGamePick {
  id: string;
  kind: "moneyline" | "spread" | "total" | "prop";
  market: string;
  pick: string;
  side: "home" | "away" | "over" | "under" | null;
  stat: string | null;
  line: number | null;
  odds: number;
  probability: number;
  result: "pending" | "won" | "lost" | "push";
}

function asNum(v: unknown): number | null {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function coordOf(c: any): Coord | null {
  if (!c || typeof c !== "object") return null;
  const x = asNum(c.x), y = asNum(c.y);
  // ESPN usa centinelas negativos gigantes cuando la coordenada no existe.
  if (x === null || y === null || Math.abs(x) > 100 || Math.abs(y) > 100) return null;
  return { x, y };
}

/** Traducción determinista del play-by-play de ESPN al español (sin inventar datos). */
const ES_RULES: [RegExp, string][] = [
  // Frases compuestas primero (sin perder el sentido al traducir)
  [/makes free throw (\d+) of (\d+)/gi, "anota tiro libre $1 de $2"],
  [/misses free throw (\d+) of (\d+)/gi, "falla tiro libre $1 de $2"],
  [/makes (\d+)[- ]foot three point/gi, "anota un triple de $1 pies"],
  [/misses (\d+)[- ]foot three point/gi, "falla un triple de $1 pies"],
  [/(anota|falla) un triple de (\d+) pies (?:paso atrás |en movimiento )?tiro en suspensión/gi, "$1 un triple de $2 pies"],
  [/(anota|falla) desde (\d+) pies en movimiento tiro en suspensión/gi, "$1 un tiro en movimiento de $2 pies"],
  [/makes (\d+)[- ]foot (?:driving |running |floating |bank |hook )?(layup|dunk|jumper|jump shot|jumpshot|hook shot|bank shot)/gi, "anota $2 de $1 pies"],
  [/misses (\d+)[- ]foot (?:driving |running |floating |bank |hook )?(layup|dunk|jumper|jump shot|jumpshot|hook shot|bank shot)/gi, "falla $2 de $1 pies"],
  [/makes (\d+)[- ]foot/gi, "anota desde $1 pies"],
  [/misses (\d+)[- ]foot/gi, "falla desde $1 pies"],
  [/\((\d+) points?\)/gi, "($1 puntos)"],
  [/\(([^)]+) assists?\)/gi, "(asistencia de $1)"],
  [/gains possession/gi, "gana la posesión"],
  [/steps out of bounds/gi, "sale fuera de banda"],
  [/out of bounds/gi, "fuera de banda"],
  [/free throw line jumper/gi, "tiro desde la línea de tiros libres"],
  [/technical free throw/gi, "tiro libre técnico"],
  [/makes free throws?/gi, "anota tiros libres"],
  [/misses free throws?/gi, "falla tiros libres"],
  [/free throw/gi, "tiro libre"],
  [/three point/gi, "triple"],
  [/defensive rebound/gi, "rebote defensivo"],
  [/offensive rebound/gi, "rebote ofensivo"],
  [/rebound/gi, "rebote"],
  [/bad pass/gi, "pase erróneo"],
  [/traveling/gi, "viaje"],
  [/lost ball/gi, "balón perdido"],
  [/turnover/gi, "pérdida"],
  [/steal/gi, "robo"],
  [/block/gi, "tapón"],
  [/shooting foul/gi, "falta de tiro"],
  [/personal foul/gi, "falta personal"],
  [/technical foul/gi, "falta técnica"],
  [/flagrant foul/gi, "falta flagrante"],
  [/offensive foul/gi, "falta ofensiva"],
  [/foul/gi, "falta"],
  [/timeout/gi, "tiempo muerto"],
  [/substitution/gi, "cambio de jugador"],
  [/enters the game/gi, "entra al partido"],
  [/leaves the game/gi, "sale del partido"],
  [/jumpball|jump ball/gi, "salto inicial"],
  [/layup/gi, "bandeja"],
  [/dunk/gi, "mate"],
  [/jumpshot|jump shot|jumper/gi, "tiro en suspensión"],
  [/step back/gi, "paso atrás"],
  [/pullup|pull-up/gi, "en movimiento"],
  [/floating/gi, "flotante"],
  [/driving/gi, "en penetración"],
  [/running/gi, "en carrera"],
  [/heave/gi, "tiro desesperado"],
  [/and-one/gi, "y uno"],
  [/vs\./gi, "contra"],
  [/makes/gi, "anota"],
  [/misses/gi, "falla"],
  [/assists/gi, "asiste"],
  [/scores/gi, "anota"],
  [/missed/gi, "fallado"],
  [/made/gi, "anotado"],
  [/ of ([23])/gi, " de $1"],
];

export function translatePlay(text: string): string {
  let out = String(text ?? "").trim();
  for (const [re, rep] of ES_RULES) out = out.replace(re, rep);
  return out.replace(/\s{2,}/g, " ").replace(/\s+([,.)])/g, "$1").trim();
}

function parsePlays(data: any): PlayPayload {
  const comp = data?.header?.competitions?.[0] ?? data?.competitions?.[0] ?? {};
  const competitors: any[] = comp?.competitors ?? [];
  const teams: TeamMeta[] = competitors.map((c: any) => ({
    id: String(c?.id ?? c?.team?.id ?? ""),
    abbr: String(c?.team?.abbreviation ?? ""),
    name: String(c?.team?.displayName ?? c?.team?.name ?? ""),
    logo: String(c?.team?.logo ?? ""),
    homeAway: c?.homeAway === "home" ? "home" : "away",
  }));
  const home = teams.find((t) => t.homeAway === "home") ?? null;
  const away = teams.find((t) => t.homeAway === "away") ?? null;
  const teamById = new Map(teams.map((t) => [t.id, t]));
  const rawPlays: any[] = Array.isArray(data?.plays) ? data.plays : [];
  const plays: Play[] = rawPlays.map((p: any, i: number) => {
    const teamId = p?.team?.id ? String(p.team.id) : undefined;
    const t = teamId ? teamById.get(teamId) : undefined;
    const scoreValue = asNum(p?.scoreValue ?? p?.pointsAttempted ?? 0) ?? 0;
    const periodNum = asNum(p?.period?.number ?? p?.period ?? 0) ?? 0;
    return {
      id: String(p?.id ?? p?.sequenceNumber ?? `${periodNum}-${i}`),
      text: String(p?.text ?? p?.shortText ?? ""),
      clock: String(p?.clock?.displayValue ?? p?.clock ?? ""),
      period: periodNum,
      periodText: periodNum > 4 ? `PR${periodNum - 4}` : `Q${periodNum || 1}`,
      homeScore: asNum(p?.homeScore) ?? 0,
      awayScore: asNum(p?.awayScore) ?? 0,
      teamId,
      teamAbbr: t?.abbr,
      teamLogo: t?.logo,
      scoringPlay: !!p?.scoringPlay || scoreValue > 0,
      scoreValue,
      shootingPlay: !!p?.shootingPlay,
      pointsAttempted: asNum(p?.pointsAttempted),
      coordinate: coordOf(p?.coordinate),
      typeText: String(p?.type?.text ?? ""),
    };
  }).filter((p) => p.text);

  const rawWp: any[] = Array.isArray(data?.winprobability) ? data.winprobability : [];
  const wp: WinProbPoint[] = rawWp
    .map((w) => ({
      playId: String(w?.playId ?? ""),
      home: asNum(w?.homeWinPercentage) ?? 0,
    }))
    .filter((w) => w.playId);

  const leaders: Leader[] = [];
  for (const g of Array.isArray(data?.leaders) ? data.leaders : []) {
    const teamId = String(g?.team?.id ?? "");
    const teamAbbr = String(g?.team?.abbreviation ?? "");
    for (const cat of asArray<any>(g?.leaders)) {
      const top = cat?.leaders?.[0];
      if (!top?.athlete?.id) continue;
      leaders.push({
        teamId, teamAbbr,
        cat: String(cat?.name ?? ""),
        name: String(top.athlete.displayName ?? top.athlete.fullName ?? ""),
        athleteId: String(top.athlete.id),
        value: asNum(top.value) ?? 0,
      });
    }
  }

  const st = comp?.status?.type?.state;
  return {
    plays, winProb: wp, leaders, home, away,
    status: st === "in" ? "in" : st === "post" ? "post" : "pre",
    statusText: String(comp?.status?.type?.shortDetail ?? comp?.status?.type?.detail ?? ""),
  };
}

interface RunInfo {
  current: { teamId?: string; teamAbbr?: string; for: number; against: number; baskets: number } | null;
  biggest: { teamAbbr: string; for: number; against: number } | null;
}

function computeRuns(plays: Play[]): RunInfo {
  // Cada cambio de equipo que anota inicia una nueva racha; los puntos del rival
  // se acumulan a todas las rachas abiertas, tal como en un box score de parciales.
  const runs: { teamId: string; teamAbbr: string; forPts: number; againstPts: number; baskets: number }[] = [];
  let active: { teamId: string; teamAbbr: string; forPts: number; againstPts: number; baskets: number } | null = null;
  for (const p of plays) {
    if (!p.scoringPlay || !p.teamId || !p.scoreValue) continue;
    if (!active || active.teamId !== p.teamId) {
      active = { teamId: p.teamId, teamAbbr: p.teamAbbr ?? "", forPts: 0, againstPts: 0, baskets: 0 };
      runs.push(active);
    }
    active.forPts += p.scoreValue;
    active.baskets++;
    for (const r of runs) if (r !== active) r.againstPts += p.scoreValue;
  }
  const last = runs[runs.length - 1];
  const top = [...runs].sort((a, b) => (b.forPts - b.againstPts) - (a.forPts - a.againstPts))[0];
  return {
    current: last ? { teamId: last.teamId, teamAbbr: last.teamAbbr, for: last.forPts, against: last.againstPts, baskets: last.baskets } : null,
    biggest: top ? { teamAbbr: top.teamAbbr, for: top.forPts, against: top.againstPts } : null,
  };
}

/* ───────────────────────── Cancha SVG (Fase 4) ───────────────────────── */

const COURT = { W: 300, H: 310, PADX: 15, PADY: 10, S: 5.4 };
const px = (x: number) => COURT.PADX + Math.max(0, Math.min(50, x)) * COURT.S;
const py = (y: number) => COURT.PADY + (50 - Math.max(0, Math.min(50, y))) * COURT.S;
const HOOP = { x: px(25), y: py(5.25) };

function ShotCourt({
  shots,
  latestShot,
  possession,
}: {
  shots: Play[];
  latestShot: Play | null;
  possession: string | null;
}) {
  const made = shots.filter((s) => s.scoringPlay).length;
  const threes = shots.filter((s) => (s.pointsAttempted ?? (s.scoreValue >= 3 ? 3 : 2)) === 3);
  const threeMade = threes.filter((s) => s.scoringPlay).length;
  const arcY = py(5.25 + Math.sqrt(Math.max(0, 23.75 ** 2 - 22 ** 2)));
  const baseY = py(0);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
        <span className="inline-flex items-center gap-1.5">
          <IconBasketball size={14} className="text-orange-400" />
          Mapa de tiros · <span className="tabular-nums font-semibold text-emerald-400">{made}</span>/{shots.length} anotados
          {" · "}3PT <span className="tabular-nums font-semibold text-emerald-400">{threeMade}</span>/{threes.length}
        </span>
        {possession && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-orange-500/12 px-2.5 py-1 font-semibold text-orange-300 ring-1 ring-orange-500/25">
            <span className="live-dot h-1.5 w-1.5 rounded-full bg-orange-400" /> Posesión · {possession}
          </span>
        )}
      </div>
      <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950/60 p-2">
        <svg viewBox={`0 0 ${COURT.W} ${COURT.H}`} className="mx-auto h-auto w-full max-w-[340px]" role="img" aria-label="Recreación de tiros sobre media cancha desde coordenadas ESPN">
          {/* Media cancha */}
          <rect x={px(0)} y={py(50)} width={50 * COURT.S} height={50 * COURT.S} fill="#0b1222" stroke="#334155" strokeWidth="1.5" />
          {/* Zona pintada */}
          <rect x={px(17)} y={py(19)} width={16 * COURT.S} height={19 * COURT.S} fill="#132039" stroke="#475569" strokeWidth="1.2" />
          {/* Círculo de tiros libres */}
          <circle cx={px(25)} cy={py(19)} r={6 * COURT.S} fill="none" stroke="#475569" strokeWidth="1.2" strokeDasharray="4 3" />
          {/* Arco de 3 puntos y líneas de esquina */}
          <path
            d={`M ${px(3)} ${baseY} L ${px(3)} ${arcY} A ${23.75 * COURT.S} ${23.75 * COURT.S} 0 0 1 ${px(47)} ${arcY} L ${px(47)} ${baseY}`}
            fill="none" stroke="#64748b" strokeWidth="1.4"
          />
          {/* Área restringida */}
          <path
            d={`M ${px(21)} ${baseY} A ${4 * COURT.S} ${4 * COURT.S} 0 0 1 ${px(29)} ${baseY}`}
            fill="none" stroke="#475569" strokeWidth="1.1"
          />
          {/* Aro */}
          <circle cx={HOOP.x} cy={HOOP.y} r={4.5} fill="none" stroke="#f97316" strokeWidth="2" />
          {/* Tiros registrados */}
          {shots.map((s) => s.coordinate && (
            <circle
              key={s.id}
              cx={px(s.coordinate.x)} cy={py(s.coordinate.y)} r="3.1"
              fill={s.scoringPlay ? "#10b981" : "#ef4444"}
              fillOpacity="0.85" stroke="#020617" strokeWidth="0.6"
            >
              <title>{`${s.teamAbbr ?? ""} · ${s.scoringPlay ? "Anotado" : "Fallado"} · ${translatePlay(s.text)} (${s.clock})`}</title>
            </circle>
          ))}
          {/* Último tiro: trayectoria animada hacia el aro + pulso */}
          {latestShot?.coordinate && (
            <g key={latestShot.id}>
              <path
                d={`M ${px(latestShot.coordinate.x)} ${py(latestShot.coordinate.y)} Q ${(px(latestShot.coordinate.x) + HOOP.x) / 2} ${Math.min(py(latestShot.coordinate.y), HOOP.y) - 26} ${HOOP.x} ${HOOP.y}`}
                fill="none" stroke={latestShot.scoringPlay ? "#34d399" : "#fb7185"} strokeWidth="2" strokeDasharray="5 4"
                className="shot-arc"
              />
              <circle cx={px(latestShot.coordinate.x)} cy={py(latestShot.coordinate.y)} r="7" fill="none" stroke={latestShot.scoringPlay ? "#34d399" : "#fb7185"} strokeWidth="1.5" className="shot-pulse" />
            </g>
          )}
          <text x={COURT.W / 2} y={COURT.H - 4} textAnchor="middle" fill="#64748b" fontSize="9">ESPN · coordenadas de tiro</text>
        </svg>
      </div>
      <div className="flex flex-wrap items-center gap-3 text-[10px] text-slate-500">
        <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-emerald-400" /> Anotado</span>
        <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-red-500" /> Fallado</span>
        <span>Media cancha · aro abajo</span>
      </div>
    </div>
  );
}

/* ───────────────────────── Gráfica de probabilidad ───────────────────────── */

function WinProbChart({ points, homeAbbr, awayAbbr }: { points: WinProbPoint[]; homeAbbr: string; awayAbbr: string }) {
  if (points.length < 2) {
    return <div className="rounded-xl border border-dashed border-slate-800 p-4 text-center text-xs text-slate-500">Sin curva de probabilidad disponible para este partido.</div>;
  }
  const step = Math.max(1, Math.floor(points.length / 90));
  const sample = points.filter((_, i) => i % step === 0 || i === points.length - 1);
  const W = 300, H = 96, P = 8;
  const x = (i: number) => P + (i * (W - 2 * P)) / Math.max(1, sample.length - 1);
  const y = (p: number) => H - P - p * (H - 2 * P);
  const d = sample.map((v, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(v.home).toFixed(1)}`).join(" ");
  const last = sample[sample.length - 1].home;
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <span className="text-slate-400">Probabilidad de victoria · jugada a jugada (ESPN)</span>
        <span className="font-semibold tabular-nums text-slate-200">
          {awayAbbr} {num((1 - last) * 100, 1)}% · {homeAbbr} <span className="text-orange-300">{num(last * 100, 1)}%</span>
        </span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-24 w-full" role="img" aria-label="Evolución de la probabilidad de victoria">
        <line x1={P} x2={W - P} y1={y(0.5)} y2={y(0.5)} stroke="#334155" strokeDasharray="3 3" strokeWidth="1" />
        <path d={`${d} L ${x(sample.length - 1)},${H - P} L ${x(0)},${H - P} Z`} fill="#f97316" fillOpacity="0.12" />
        <path d={d} fill="none" stroke="#f97316" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx={x(sample.length - 1)} cy={y(last)} r="3" fill="#f97316" />
      </svg>
      <div className="flex justify-between text-[10px] text-slate-500"><span>Inicio</span><span>50%</span><span>Actual</span></div>
    </div>
  );
}

/* ───────────────────────── Avance de picks pre-partido ───────────────────────── */

function pickProgress(p: PreGamePick, homeScore: number, awayScore: number, homeAbbr: string, awayAbbr: string): string | null {
  if (p.result !== "pending") return p.result === "won" ? "Resuelto: GANADO" : p.result === "lost" ? "Resuelto: PERDIDO" : "Resuelto: EMPATE";
  const sideScore = p.side === "home" ? homeScore : p.side === "away" ? awayScore : 0;
  const oppScore = p.side === "home" ? awayScore : p.side === "away" ? homeScore : 0;
  const margin = sideScore + (p.line ?? 0) - oppScore;
  if (p.kind === "moneyline" && p.side) {
    if (homeScore === awayScore) return "Empate en el marcador";
    return (p.side === "home" ? homeScore > awayScore : awayScore > homeScore)
      ? "Va ganando el equipo del pick" : "Va perdiendo el equipo del pick";
  }
  if (p.kind === "spread" && p.side) {
    return margin > 0 ? `Va cubriendo la línea (${margin > 0 ? "+" : ""}${margin})`
      : margin < 0 ? `No va cubriendo (${margin})` : "Exacto en la línea";
  }
  if (p.kind === "total") {
    const total = homeScore + awayScore;
    return `Total actual ${total} vs línea ${p.line}${total > (p.line ?? Infinity) ? " (ya pasó el Over)" : ""}`;
  }
  if (p.kind === "prop") return "Se resuelve con el box score final";
  void homeAbbr; void awayAbbr;
  return null;
}

export function Gamecast({
  gameId,
  isLive,
  preGamePicks = [],
  onPlayer,
}: {
  gameId: string;
  isLive: boolean;
  preGamePicks?: PreGamePick[];
  onPlayer?: (id: string) => void;
}) {
  const [data, setData] = useState<PlayPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<"all" | "scores" | "team">("all");
  const [teamFilter, setTeamFilter] = useState<string>("all");
  const [courtTeam, setCourtTeam] = useState<string>("all");

  useEffect(() => {
    let dead = false;
    let timer: ReturnType<typeof setInterval> | null = null;
    let inFlight = false;

    const load = async (silent = false) => {
      if (dead || inFlight) return;
      inFlight = true;
      if (!silent) setLoading(true);
      try {
        const res = await safeFetchJson<Record<string, unknown>>(
          `https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event=${encodeURIComponent(gameId)}`,
          undefined,
          10000,
        );
        if (dead) return;
        if (!res.ok) {
          if (!silent) setError(res.error);
        } else {
          setData(parsePlays(res.data));
          setError(null);
        }
      } catch {
        // safeFetchJson nunca lanza; se mantiene el guardia por robustez.
      } finally {
        inFlight = false;
        if (!dead && !silent) setLoading(false);
      }
    };

    void load(false);

    // Intervalo fijo de 13 s (nunca se reprograma a 0 ms cuando la pestaña está oculta:
    // eso provocaba un bucle infinito de timers en Safari/iOS y cerraba la pestaña).
    if (isLive) {
      timer = setInterval(() => {
        if (dead || document.hidden || inFlight) return;
        void load(true);
      }, 13000);
    }

    return () => {
      dead = true;
      if (timer) clearInterval(timer);
    };
  }, [gameId, isLive]);

  const teams = useMemo(() => {
    const arr: TeamMeta[] = [];
    if (data?.away) arr.push(data.away);
    if (data?.home) arr.push(data.home);
    return arr;
  }, [data]);

  const plays = useMemo(() => {
    const list = [...(data?.plays ?? [])].reverse();
    if (filter === "scores") return list.filter((p) => p.scoringPlay).slice(0, 25);
    if (filter === "team" && teamFilter !== "all") return list.filter((p) => p.teamId === teamFilter).slice(0, 25);
    return list.slice(0, 25);
  }, [data, filter, teamFilter]);

  const shots = useMemo(() => {
    const all = (data?.plays ?? []).filter((p) => p.shootingPlay && p.coordinate);
    return courtTeam === "all" ? all : all.filter((p) => p.teamId === courtTeam);
  }, [data, courtTeam]);

  const latestShot = shots[shots.length - 1] ?? null;
  const lastPlay = data?.plays[data.plays.length - 1] ?? null;
  // El último rebote (ofensivo o defensivo) determina con precisión la posesión actual.
  const lastRebound = [...(data?.plays ?? [])].reverse().find((p) => /rebound/i.test(p.text));
  const possession = (lastRebound ?? lastPlay)?.teamAbbr ?? null;
  const runs = useMemo(() => computeRuns(data?.plays ?? []), [data]);
  const score = data?.plays[data.plays.length - 1];
  const homeScore = score?.homeScore ?? 0;
  const awayScore = score?.awayScore ?? 0;

  const leaderRows = useMemo(() => {
    const cats: [string, string][] = [["points", "PTS"], ["rebounds", "REB"], ["assists", "AST"]];
    return cats.map(([cat, label]) => ({
      label,
      vals: (data?.leaders ?? []).filter((l) => l.cat === cat).map((l) => ({ ...l, label })),
    })).filter((g) => g.vals.length > 0);
  }, [data]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-bold text-slate-100">En vivo · Recreación jugada a jugada</h3>
            {isLive && <span className="rounded-full bg-red-500/15 px-2 py-0.5 text-[10px] font-bold text-red-300 ring-1 ring-red-500/30">EN VIVO</span>}
          </div>
          <p className="mt-0.5 text-[11px] text-slate-500">
            Play-by-play en español · actualización automática cada 13 s · datos reales de ESPN
          </p>
        </div>
        {data?.statusText && <span className="text-[11px] font-semibold tabular-nums text-slate-400">{data.statusText}</span>}
      </div>

      {/* Cancha SVG + mapa de tiros */}
      <section className="rounded-xl border border-slate-800/80 bg-slate-900/50 p-3 sm:p-4">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">Cancha y mapa de tiros</h4>
          <div className="inline-flex rounded-lg border border-slate-800 bg-slate-950/70 p-0.5">
            {[{ k: "all", l: "Todos" }, ...teams.map((t) => ({ k: t.id, l: t.abbr }))].map((o) => (
              <button
                key={o.k}
                type="button"
                onClick={() => setCourtTeam(o.k)}
                className={`rounded-md px-2.5 py-1 text-[11px] font-semibold ${courtTeam === o.k ? "bg-orange-500 text-slate-950" : "text-slate-300 hover:bg-slate-800"}`}
              >
                {o.l}
              </button>
            ))}
          </div>
        </div>
        <ShotCourt shots={shots} latestShot={latestShot} possession={possession} />
      </section>

      {/* Rachas, líderes y probabilidad */}
      <div className="grid gap-3 md:grid-cols-2">
        <section className="space-y-3 rounded-xl border border-slate-800/80 bg-slate-900/50 p-3 sm:p-4">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">Rachas y líderes</h4>
          <div className="space-y-1.5 text-xs">
            <div className="flex items-start gap-2 rounded-lg border border-slate-800/80 bg-slate-950/50 px-3 py-2">
              <IconTrendUp size={14} className="mt-0.5 shrink-0 text-orange-400" />
              <div>
                <div className="font-semibold text-slate-200">
                  Racha actual: {runs.current ? `${runs.current.teamAbbr} ${runs.current.for}–${runs.current.against}` : "sin datos"}
                </div>
                <div className="text-[11px] text-slate-500">
                  {runs.current ? `${runs.current.baskets} canastas consecutivas` : "Aún no hay anotaciones registradas"}
                  {runs.biggest && ` · Mayor parcial: ${runs.biggest.teamAbbr} ${runs.biggest.for}–${runs.biggest.against}`}
                </div>
              </div>
            </div>
            {leaderRows.length > 0 ? leaderRows.map((g) => (
              <div key={g.label} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-950/40 px-3 py-1.5">
                <span className="text-[10px] font-bold uppercase tracking-wide text-slate-500">{g.label}</span>
                {g.vals.map((v) => (
                  <span key={`${v.teamAbbr}-${v.cat}`} className="text-[11px] text-slate-300">
                    <b className="text-slate-100">{v.teamAbbr}</b>{" "}
                    {onPlayer ? (
                      <button type="button" onClick={() => onPlayer(v.athleteId)} className="hover:text-orange-400">{v.name}</button>
                    ) : v.name}{" "}
                    <span className="font-semibold tabular-nums text-orange-300">{num(v.value)}</span>
                  </span>
                ))}
              </div>
            )) : <div className="text-xs text-slate-500">Líderes no disponibles aún.</div>}
          </div>
        </section>

        <section className="rounded-xl border border-slate-800/80 bg-slate-900/50 p-3 sm:p-4">
          <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400">Probabilidad de victoria</h4>
          <WinProbChart points={data?.winProb ?? []} homeAbbr={data?.home?.abbr ?? "LOC"} awayAbbr={data?.away?.abbr ?? "VIS"} />
        </section>
      </div>

      {/* Avance de picks pre-partido (Fase 5 + Fase 4) */}
      {preGamePicks.length > 0 && (
        <section className="rounded-xl border border-orange-500/20 bg-orange-500/[0.04] p-3 sm:p-4">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-orange-300">Avance de picks pre-partido</h4>
            <span className="text-[10px] text-slate-500">seguimiento orientativo · resultado final al terminar</span>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {preGamePicks.slice(0, 5).map((p) => {
              const prog = pickProgress(p, homeScore, awayScore, data?.home?.abbr ?? "LOC", data?.away?.abbr ?? "VIS");
              return (
                <div key={p.id} className="rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-orange-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-orange-300">{p.market}</span>
                    <span className="font-semibold text-slate-100">{p.pick}</span>
                    <span className="ml-auto tabular-nums text-slate-400">cuota {num(p.odds, 2)}</span>
                  </div>
                  {prog && <div className="mt-1 text-[11px] text-emerald-300">{prog}</div>}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Filtros y play-by-play */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-lg border border-slate-800 bg-slate-950/70 p-1">
          {([
            ["all", "Todas"],
            ["scores", "Canastas"],
            ["team", "Por equipo"],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setFilter(id)}
              className={`rounded-md px-2.5 py-1.5 text-[11px] font-bold ${filter === id ? "bg-orange-500 text-slate-950" : "text-slate-300 hover:bg-slate-800"}`}
            >
              {label}
            </button>
          ))}
        </div>
        {filter === "team" && (
          <select
            value={teamFilter}
            onChange={(e) => setTeamFilter(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-slate-100"
          >
            <option value="all">Todos los equipos</option>
            {teams.map((t) => (
              <option key={t.id} value={t.id}>{t.abbr} · {t.name}</option>
            ))}
          </select>
        )}
      </div>

      {loading && !data ? (
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-6 text-center text-sm text-slate-400">Cargando jugadas…</div>
      ) : error && !data ? (
        <div className="flex items-start gap-2 rounded-xl border border-red-900/60 bg-red-950/30 p-4 text-sm text-red-300">
          <IconInfo size={16} className="mt-0.5 shrink-0 text-red-400" />
          <div><div className="font-semibold">No se pudo cargar la recreación</div><div className="mt-1 text-red-200/80">{error}</div></div>
        </div>
      ) : plays.length === 0 ? (
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-6 text-center text-sm text-slate-400">
          {filter === "scores" ? "No hay canastas registradas todavía." : "No hay jugadas disponibles todavía."}
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950/40">
          <ul className="divide-y divide-slate-800/80">
            {plays.map((p) => {
              const foul = /foul/i.test(p.typeText ?? "") || /falta/i.test(p.text);
              const scoreBadge = p.scoringPlay && p.scoreValue > 0;
              const accent = p.scoringPlay
                ? "border-l-emerald-400 bg-emerald-500/[0.06]"
                : foul
                  ? "border-l-amber-400 bg-amber-500/[0.05]"
                  : "border-l-transparent";
              return (
                <li key={p.id} className={`flex items-start gap-3 border-l-2 px-3 py-2.5 ${accent}`}>
                  <div className="w-14 shrink-0 pt-0.5 text-center">
                    <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500">{p.periodText}</div>
                    <div className="text-xs font-semibold tabular-nums text-slate-200">{p.clock || "—"}</div>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {p.teamLogo ? <TeamLogo src={p.teamLogo} size={18} alt={p.teamAbbr || ""} /> : null}
                      {p.teamAbbr && <span className="text-[10px] font-bold text-slate-400">{p.teamAbbr}</span>}
                      {scoreBadge && (
                        <span className={`rounded px-1.5 py-0.5 text-[9px] font-extrabold ${p.scoreValue >= 3 ? "bg-orange-500/20 text-orange-300 ring-1 ring-orange-500/40" : "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40"}`}>
                          +{p.scoreValue} {p.scoreValue === 1 ? "TL" : p.scoreValue === 3 ? "3PT" : "2PT"}
                        </span>
                      )}
                      {foul && <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-extrabold text-amber-300 ring-1 ring-amber-500/40">FALTA</span>}
                    </div>
                    <p className="mt-0.5 text-[13px] leading-relaxed text-slate-200" title={p.text}>{translatePlay(p.text)}</p>
                  </div>
                  <div className="shrink-0 pt-0.5 text-right">
                    <div className="text-[11px] font-bold tabular-nums text-slate-100">{data?.away?.abbr ?? "VIS"} {p.awayScore}</div>
                    <div className="text-[11px] font-bold tabular-nums text-slate-100">{data?.home?.abbr ?? "LOC"} {p.homeScore}</div>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      <p className="flex items-start gap-1.5 text-[10px] leading-relaxed text-slate-600">
        <IconInfo size={12} className="mt-0.5 shrink-0" />
        <span>Recreación jugada a jugada a partir de los datos oficiales del play-by-play y coordenadas de ESPN. No es una transmisión de video ni se inventan jugadas.</span>
      </p>
    </div>
  );
}
