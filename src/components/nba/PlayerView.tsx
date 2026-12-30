"use client";

import type { LogGame } from "@/lib/nba/types";
import { num, pct, sign } from "./ui";

export interface AvgRow {
  n?: number;
  min: number | null;
  pts: number | null;
  reb: number | null;
  ast: number | null;
  stl: number | null;
  blk: number | null;
  tov: number | null;
  tpm: number | null;
  fgPct: number | null;
  tpPct: number | null;
  ftPct: number | null;
  pm: number | null;
}

export interface PlayerPayload {
  player: {
    id: string;
    name: string;
    pos: string;
    jersey: string;
    headshot: string;
    teamId: string;
    teamAbbr: string;
    teamName: string;
    teamLogo: string;
  };
  season: AvgRow;
  l5: AvgRow;
  l10: AvgRow;
  trend: { label: "caliente" | "frio" | "neutral"; pct: number; streak: number; metric: string; season: number; l5: number };
  games: LogGame[];
  chart: { date: string; opp: string; home: boolean; pts: number | null; reb: number | null; ast: number | null }[];
}

function TrendIcon({ label }: { label: PlayerPayload["trend"]["label"] }) {
  if (label === "caliente") return <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="22 7 13.5 15.5 8.5 10.5 2 17"/><polyline points="16 7 22 7 22 13"/></svg>;
  if (label === "frio") return <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="22 17 13.5 8.5 8.5 13.5 2 7"/><polyline points="16 17 22 17 22 11"/></svg>;
  return <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14"/></svg>;
}

function trendBadge(t: PlayerPayload["trend"]) {
  if (t.label === "caliente") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/12 px-3 py-1 text-sm font-semibold text-emerald-400 ring-1 ring-emerald-500/20">
        <TrendIcon label={t.label} /> Racha positiva <span className="font-medium tabular-nums">({sign(t.pct)}% vs temporada)</span>
      </span>
    );
  }
  if (t.label === "frio") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-red-500/12 px-3 py-1 text-sm font-semibold text-red-400 ring-1 ring-red-500/20">
        <TrendIcon label={t.label} /> Racha negativa <span className="font-medium tabular-nums">({sign(t.pct)}% vs temporada)</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-700/30 px-3 py-1 text-sm font-semibold text-slate-300 ring-1 ring-slate-700/50">
      <TrendIcon label={t.label} /> Estable <span className="font-medium tabular-nums">({sign(t.pct)}%)</span>
    </span>
  );
}

function avgCard(title: string, a: AvgRow, base?: AvgRow) {
  // TOV: menos pérdidas = mejora → verde cuando baja, rojo cuando sube.
  const stat = (key: keyof AvgRow, label: string, d = 1) => {
    const cur = a[key];
    const ref = base?.[key];
    const diff = base && base !== a && typeof cur === "number" && typeof ref === "number" ? cur - ref : null;
    const significant = diff !== null && Math.abs(diff) >= 0.05;
    const lowerIsBetter = key === "tov";
    const good = significant ? (lowerIsBetter ? (diff as number) < 0 : (diff as number) > 0) : false;
    return (
      <div className="min-w-0">
        <div className="text-[10px] uppercase tracking-wide text-slate-500">{label}</div>
        <div className="text-base font-bold tabular-nums text-slate-100 sm:text-lg">
          {typeof cur === "number" ? num(cur, d) : "–"}
          {significant && (
            <span
              title={lowerIsBetter ? "Menos pérdidas = mejora" : "Más es mejor"}
              className={`ml-1 text-[10px] font-extrabold ${good ? "text-emerald-400" : "text-red-400"}`}
            >
              {(diff as number) > 0 ? "▲" : "▼"}
            </span>
          )}
        </div>
      </div>
    );
  };
  return (
    <div className="card-enter rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
      <div className="mb-3 flex items-baseline justify-between">
        <h3 className="font-semibold text-slate-200">{title}</h3>
        <span className="text-xs text-slate-500">{a.n ?? 0} PJ</span>
      </div>
      <div className="grid grid-cols-4 gap-x-2 gap-y-3">
        {stat("pts", "PTS")}{stat("reb", "REB")}{stat("ast", "AST")}{stat("min", "MIN")}
        {stat("stl", "STL")}{stat("blk", "BLK")}{stat("tov", "TOV")}{stat("tpm", "3PM")}
        {stat("fgPct", "FG%", 1)}{stat("tpPct", "3P%", 1)}{stat("ftPct", "FT%", 1)}{stat("pm", "+/-", 1)}
      </div>
    </div>
  );
}

function TrendChart({ d }: { d: PlayerPayload["chart"] }) {
  if (!d.length) return <div className="py-8 text-center text-xs text-slate-500">Sin partidos para graficar.</div>;
  const W = 620, H = 190, PAD = 24;
  const max = Math.max(10, ...d.flatMap((g) => [g.pts ?? 0, g.reb ?? 0, g.ast ?? 0])) * 1.1;
  const x = (i: number) => PAD + (i * (W - 2 * PAD)) / Math.max(1, d.length - 1);
  const y = (v: number) => H - PAD - (v / max) * (H - 2 * PAD);
  const line = (key: "pts" | "reb" | "ast") =>
    d.map((g, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(g[key] ?? 0).toFixed(1)}`).join(" ");
  const sets = [
    { key: "pts" as const, label: "PTS", color: "#f97316" },
    { key: "reb" as const, label: "REB", color: "#38bdf8" },
    { key: "ast" as const, label: "AST", color: "#a3e635" },
  ];
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-52 w-full" role="img" aria-label="Evolución de puntos, rebotes y asistencias">
        {[0, 0.25, 0.5, 0.75, 1].map((f) => (
          <line key={f} x1={PAD} x2={W - PAD} y1={y(max * f)} y2={y(max * f)} stroke="#1e293b" strokeWidth="1" />
        ))}
        {sets.map((s) => (
          <polyline key={s.key} fill="none" stroke={s.color} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" points={line(s.key)} />
        ))}
        {d.map((g, i) => (
          <circle key={`${g.date}-${i}`} cx={x(i)} cy={y(g.pts ?? 0)} r="2.8" fill="#f97316" />
        ))}
      </svg>
      <div className="mt-1 flex flex-wrap items-center justify-center gap-4 text-[11px] text-slate-400">
        {sets.map((s) => (
          <span key={s.key} className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full" style={{ background: s.color }} /> {s.label}
          </span>
        ))}
        <span className="text-slate-600">{d[d.length - 1].opp} → {d[0].opp}</span>
      </div>
    </div>
  );
}

export function PlayerView({ d, onBack }: { d: PlayerPayload; onBack: () => void }) {
  const p = d.player;
  const form = [...d.games.slice(0, 10)].reverse().map((g) => {
    const pra = (g.pts || 0) + (g.reb || 0) + (g.ast || 0);
    const up = pra >= d.trend.season;
    return (
      <div
        key={g.eventId}
        title={`${g.opp}: ${pra} PRA`}
        className="h-8 w-3 rounded-sm"
        style={{
          background: up ? "#10b981" : "#ef4444",
          opacity: 0.35 + Math.min(0.65, Math.abs(pra - d.trend.season) / 20),
        }}
      />
    );
  });

  const head = ["Fecha", "Rival", "Res.", "MIN", "PTS", "REB", "AST", "STL", "BLK", "TOV", "FG", "FG%", "3P", "3P%", "FT", "FT%", "+/-"];
  const seasonPts = d.season.pts ?? 0;

  return (
    <div className="view-enter space-y-4">
      <button type="button" onClick={onBack} className="text-sm font-medium text-slate-400 hover:text-orange-400">← Volver</button>
      <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={p.headshot}
          alt={p.name}
          onError={(e) => { e.currentTarget.style.visibility = "hidden"; }}
          className="h-20 w-20 shrink-0 rounded-full bg-slate-800 object-cover object-top"
        />
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-extrabold sm:text-2xl">{p.name}</h1>
          <div className="flex items-center gap-2 text-sm text-slate-400">
            {p.teamLogo && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={p.teamLogo} alt="" className="h-5 w-5 object-contain" />
            )}
            {p.teamName} · {p.pos} {p.jersey ? `· #${p.jersey}` : ""}
          </div>
          <div className="mt-2">{trendBadge(d.trend)}</div>
        </div>
        <div className="w-full sm:w-auto">
          <div className="mb-1 text-[10px] uppercase text-slate-500">
            Últimos 10 (PRA vs prom. {num(d.trend.season, 1)})
          </div>
          <div className="flex items-end gap-1">{form}</div>
          <div className="mt-1 text-[11px] text-slate-500">
            Prom. L5: <b className="text-slate-300">{num(d.trend.l5, 1)}</b> · racha{" "}
            {d.trend.streak > 0
              ? `${d.trend.streak} juegos sobre el promedio`
              : d.trend.streak < 0
                ? `${-d.trend.streak} juegos bajo el promedio`
                : "—"}
          </div>
        </div>
      </div>

      <div className="grid gap-3 lg:grid-cols-3">
        {avgCard("Temporada", d.season)}
        {avgCard("Últimos 10", d.l10, d.season)}
        {avgCard("Últimos 5", d.l5, d.season)}
      </div>

      <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
        <h3 className="mb-2 font-semibold">Evolución últimos {d.chart.length} partidos</h3>
        <TrendChart d={d.chart} />
      </div>

      <div>
        <h3 className="mb-2 font-semibold">
          Historial completo de partidos{" "}
          <span className="text-xs font-normal text-slate-500">(verde = por encima de su promedio de puntos)</span>
        </h3>
        <div className="scroll-x rounded-xl border border-slate-800 bg-slate-900">
          <table className="stat-table w-full">
            <thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
            <tbody>
              {d.games.map((g) => {
                const dt = new Date(g.date).toLocaleDateString("es", { day: "2-digit", month: "short" });
                return (
                  <tr key={g.eventId}>
                    <td>{dt}</td>
                    <td>{g.home ? "vs" : "@"} {g.opp}</td>
                    <td>
                      {g.result === "W" ? <span className="text-emerald-400">V</span> : g.result === "L" ? <span className="text-red-400">D</span> : ""}{" "}
                      <span className="text-xs text-slate-500">{g.score}</span>
                    </td>
                    <td>{num(g.min)}</td>
                    <td className={`font-bold ${(g.pts ?? 0) >= seasonPts ? "text-emerald-400" : "text-slate-200"}`}>{num(g.pts)}</td>
                    <td>{num(g.reb)}</td><td>{num(g.ast)}</td><td>{num(g.stl)}</td><td>{num(g.blk)}</td><td>{num(g.tov)}</td>
                    <td>{num(g.fgm)}-{num(g.fga)}</td><td>{pct(g.fgPct)}</td>
                    <td>{num(g.tpm)}-{num(g.tpa)}</td><td>{pct(g.tpPct)}</td>
                    <td>{num(g.ftm)}-{num(g.fta)}</td><td>{pct(g.ftPct)}</td>
                    <td className={g.pm && g.pm > 0 ? "text-emerald-400" : g.pm && g.pm < 0 ? "text-red-400" : ""}>
                      {g.pm === null || g.pm === undefined ? "–" : sign(g.pm)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-[11px] text-slate-600">El +/- se obtiene del box score y está disponible para los últimos 10 partidos.</p>
      </div>
    </div>
  );
}
