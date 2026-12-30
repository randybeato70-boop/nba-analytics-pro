"use client";

import { useEffect, useMemo, useState } from "react";
import { TeamLogo } from "./ui";

type Play = {
  id: string;
  text: string;
  shortText?: string;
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
  typeText?: string;
  wallclock?: string;
};

type TeamMeta = { id: string; abbr: string; name: string; logo: string; homeAway: "home" | "away" };

type PlayPayload = {
  plays: Play[];
  home: TeamMeta | null;
  away: TeamMeta | null;
  status: "pre" | "in" | "post";
  statusText: string;
};

function asNum(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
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
    const typeText = String(p?.type?.text ?? p?.type?.type?.text ?? "");
    const shootingPlay = !!p?.shootingPlay;
    const scoreValue = asNum(p?.scoreValue ?? p?.pointsAttempted ?? 0);
    const scoringPlay = !!p?.scoringPlay || scoreValue > 0;
    const periodNum = asNum(p?.period?.number ?? p?.period ?? 0);
    return {
      id: String(p?.id ?? p?.sequenceNumber ?? `${periodNum}-${i}`),
      text: String(p?.text ?? p?.shortText ?? ""),
      shortText: p?.shortText ? String(p.shortText) : undefined,
      clock: String(p?.clock?.displayValue ?? p?.clock ?? ""),
      period: periodNum,
      periodText: periodNum > 4 ? `PR${periodNum - 4}` : `Q${periodNum || 1}`,
      homeScore: asNum(p?.homeScore),
      awayScore: asNum(p?.awayScore),
      teamId,
      teamAbbr: t?.abbr,
      teamLogo: t?.logo,
      scoringPlay,
      scoreValue,
      shootingPlay,
      typeText,
      wallclock: p?.wallclock ? String(p.wallclock) : undefined,
    };
  }).filter((p) => p.text);

  const st = comp?.status?.type?.state;
  const status: "pre" | "in" | "post" = st === "in" ? "in" : st === "post" ? "post" : "pre";
  const statusText = String(comp?.status?.type?.shortDetail ?? comp?.status?.type?.detail ?? "");
  return { plays, home, away, status, statusText };
}

function isImportantFoul(p: Play): boolean {
  const t = (p.typeText ?? "").toLowerCase();
  const text = p.text.toLowerCase();
  return t.includes("foul") || text.includes("foul") || text.includes("flagrant") || text.includes("technical");
}

export function Gamecast({
  gameId,
  isLive,
}: {
  gameId: string;
  isLive: boolean;
}) {
  const [data, setData] = useState<PlayPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<"all" | "scores" | "team">("all");
  const [teamFilter, setTeamFilter] = useState<string>("all");

  useEffect(() => {
    let dead = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const load = async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const res = await fetch(
          `https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event=${encodeURIComponent(gameId)}`,
          { cache: "no-store" },
        );
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        if (dead) return;
        setData(parsePlays(json));
        setError(null);
      } catch (e) {
        if (!dead && !silent) setError(e instanceof Error ? e.message : "No se pudo cargar el play-by-play");
      } finally {
        if (!dead && !silent) setLoading(false);
      }
    };

    void load(false);

    const schedule = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(async () => {
        if (dead || document.hidden) { schedule(); return; }
        // poll only while live-ish
        await load(true);
        schedule();
      }, 13000);
    };
    if (isLive) schedule();

    return () => {
      dead = true;
      if (timer) clearTimeout(timer);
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
    let filtered = list;
    if (filter === "scores") filtered = list.filter((p) => p.scoringPlay);
    if (filter === "team" && teamFilter !== "all") filtered = list.filter((p) => p.teamId === teamFilter);
    return filtered.slice(0, 25);
  }, [data, filter, teamFilter]);

  const stakeUrl = useMemo(() => {
    // Generic external link (no scraping/integration) as requested.
    return "https://stake.com/sports/basketball/usa/nba";
  }, []);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-bold text-slate-100">Play-by-play en tiempo real</h3>
          <p className="text-[11px] text-slate-500">
            Últimas 25 jugadas · actualización automática cada 12-15s {isLive ? "mientras el partido está EN VIVO" : "(partido no en vivo)"}.
          </p>
        </div>
        <a
          href={stakeUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-slate-300 hover:border-orange-500/50 hover:text-orange-300"
          title="Abrir NBA en Stake en otra pestaña (enlace externo)"
        >
          Abrir en Stake ↗
        </a>
      </div>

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
        {data?.statusText && <span className="ml-auto text-[11px] text-slate-500">{data.statusText}</span>}
      </div>

      {loading && !data ? (
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-6 text-center text-sm text-slate-400">Cargando jugadas…</div>
      ) : error && !data ? (
        <div className="rounded-xl border border-red-900/60 bg-red-950/30 p-4 text-sm text-red-300">⚠️ {error}</div>
      ) : plays.length === 0 ? (
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-6 text-center text-sm text-slate-400">
          {filter === "scores" ? "No hay canastas registradas todavía." : "No hay jugadas disponibles todavía."}
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950/40">
          <ul className="divide-y divide-slate-800/80">
            {plays.map((p) => {
              const foul = isImportantFoul(p);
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
                      {foul && (
                        <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-extrabold text-amber-300 ring-1 ring-amber-500/40">
                          FALTA
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-[13px] leading-relaxed text-slate-200">{p.text}</p>
                  </div>
                  <div className="shrink-0 pt-0.5 text-right">
                    <div className="text-[11px] font-bold tabular-nums text-slate-100">
                      {data?.away?.abbr ?? "VIS"} {p.awayScore}
                    </div>
                    <div className="text-[11px] font-bold tabular-nums text-slate-100">
                      {data?.home?.abbr ?? "LOC"} {p.homeScore}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
