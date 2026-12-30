"use client";

import type { Game, Opportunity } from "@/lib/nba/types";
import { IconChevronDown, IconClock } from "./icons";

export const num = (v: number | null | undefined, d = 0) =>
  v === null || v === undefined || Number.isNaN(v) ? "–" : Number(v).toFixed(d);
export const pct = (v: number | null | undefined) =>
  v === null || v === undefined ? "–" : Number(v).toFixed(1);
export const sign = (v: number | null | undefined) =>
  v === null || v === undefined ? "–" : v > 0 ? `+${v}` : String(v);

export function etToday(offsetDays = 0): string {
  const d = new Date(Date.now() + offsetDays * 86400000);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(d);
  const g = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${g("year")}${g("month")}${g("day")}`;
}

export function shiftDate(yyyymmdd: string, days: number): string {
  const d = new Date(Date.UTC(+yyyymmdd.slice(0, 4), +yyyymmdd.slice(4, 6) - 1, +yyyymmdd.slice(6, 8)));
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10).replace(/-/g, "");
}

export const toInput = (s: string) => `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
export const fromInput = (s: string) => s.replace(/-/g, "");

export function prettyDate(s: string): string {
  const d = new Date(Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8), 12));
  const raw = d.toLocaleDateString("es-ES", {
    weekday: "long", day: "numeric", month: "long", timeZone: "UTC",
  });
  return raw.replace(/^([a-záéíóúñü])/u, (m) => m.toUpperCase());
}

export const localTime = (iso: string) =>
  new Date(iso).toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit" });
export const clockTime = (iso: string) =>
  new Date(iso).toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit", second: "2-digit" });

export function StatusBadge({ g }: { g: Pick<Game, "status" | "statusText" | "startTime"> }) {
  if (g.status === "in") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-red-500/12 px-2.5 py-1 text-[11px] font-semibold text-red-300 ring-1 ring-red-500/25">
        <span className="live-dot h-1.5 w-1.5 rounded-full bg-red-400" />
        EN VIVO · <span className="tabular-nums">{g.statusText}</span>
      </span>
    );
  }
  if (g.status === "post") {
    return <span className="rounded-full bg-slate-800/80 px-2.5 py-1 text-[11px] font-semibold text-slate-300 ring-1 ring-slate-700/60">FINAL</span>;
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-500/10 px-2.5 py-1 text-[11px] font-semibold text-sky-200 ring-1 ring-sky-500/20">
      <IconClock size={12} />
      <span className="tabular-nums">{localTime(g.startTime)}</span>
    </span>
  );
}

export function timeAgo(iso: string | null | undefined): string {
  if (!iso) return "…";
  const diff = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diff < 5) return "ahora";
  if (diff < 60) return `hace ${diff} s`;
  const m = Math.floor(diff / 60);
  if (m < 60) return `hace ${m} min`;
  const h = Math.floor(m / 60);
  return `hace ${h} h`;
}

export function FlashNum({
  value,
  flash,
  decimals = 0,
  className = "",
}: {
  value: number | null | undefined;
  flash?: boolean;
  decimals?: number;
  className?: string;
}) {
  return (
    <span className={`${flash ? "flash-green " : ""}${className}`}>
      {num(value, decimals)}
    </span>
  );
}

export function TeamLogo({ src, size = 36, alt = "" }: { src?: string; size?: number; alt?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src || ""}
      alt={alt}
      width={size}
      height={size}
      loading="lazy"
      style={{ width: size, height: size }}
      className="shrink-0 object-contain"
      onError={(e) => { e.currentTarget.style.visibility = "hidden"; }}
    />
  );
}

export const KIND_LABEL: Record<Opportunity["kind"], string> = {
  moneyline: "Moneyline",
  spread: "Spread",
  total: "Total",
  prop: "Prop jugador",
};

export const RISK_STYLE: Record<Opportunity["risk"], [string, string]> = {
  bajo: ["Riesgo BAJO", "bg-emerald-500/15 text-emerald-400 border-emerald-500/40"],
  medio: ["Riesgo MEDIO", "bg-amber-500/15 text-amber-400 border-amber-500/40"],
  alto: ["Riesgo ALTO", "bg-red-500/15 text-red-400 border-red-500/40"],
};

export function ringColor(p: number) {
  return p >= 80 ? "#10b981" : p >= 70 ? "#84cc16" : p >= 60 ? "#f59e0b" : "#f97316";
}

export function BetCard({
  o,
  compact = false,
  onPlayer,
}: {
  o: Opportunity;
  compact?: boolean;
  onPlayer?: (id: string) => void;
}) {
  const r = RISK_STYLE[o.risk];
  const oddsChip = o.hasRealOdds ? (
    <>
      <span className="rounded-md bg-slate-800 px-2 py-1 text-sm font-bold text-white">Cuota {num(o.odds, 2)}</span>
      <span className="text-[11px] text-slate-500">implícita {num(o.implied, 1)}%</span>
    </>
  ) : (
    <>
      <span className="rounded-md bg-slate-800 px-2 py-1 text-xs font-semibold text-slate-300" title="Sin cuota de casa: cuota justa del modelo">
        Cuota justa {num(o.fairOdds, 2)}
      </span>
      <span className="text-[11px] text-slate-500">sin cuota real</span>
    </>
  );
  const edge = o.edge === null ? null : (
    <span className={`rounded-md px-2 py-1 text-xs font-bold ${o.value ? "bg-emerald-500/15 text-emerald-400" : "bg-slate-800 text-slate-400"}`}>
      {o.value ? "VALOR " : "EV "}
      {sign(o.edge)}%
    </span>
  );

  return (
    <article className="card-enter rounded-2xl border border-slate-800 bg-slate-900/70 p-3.5 transition hover:border-orange-500/40 sm:p-4">
      <div className="flex gap-3">
        <div
          className="ring shrink-0"
          style={{ ["--p" as string]: o.probability, ["--c" as string]: ringColor(o.probability) }}
        >
          <span className="tabular-nums">{num(o.probability, 0)}%</span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-slate-400">
              {KIND_LABEL[o.kind]}
            </span>
            {!compact && (
              <span className="text-[11px] text-slate-500">{o.matchup} · {localTime(o.startTime)}</span>
            )}
          </div>
          <div className="mt-1 text-[15px] font-bold leading-snug text-slate-100">
            {o.playerId && onPlayer ? (
              <button type="button" onClick={() => onPlayer(o.playerId!)} className="text-left hover:text-orange-400">
                {o.pick}
              </button>
            ) : o.pick}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {oddsChip}
            {edge}
            <span className={`rounded-md border px-2 py-1 text-[11px] font-bold ${r[1]}`}>{r[0]}</span>
          </div>
        </div>
      </div>
      <details className="mt-3 group">
        <summary className="flex items-center justify-between text-xs font-semibold text-orange-400">
          <span>¿Por qué? · Probabilidad <span className="tabular-nums">{num(o.probability, 1)}%</span></span>
          <span className="text-slate-500 transition-transform group-open:rotate-180"><IconChevronDown size={14} /></span>
        </summary>
        <div className="details-body mt-2">
          <p className="text-xs leading-relaxed text-slate-400">{o.explanation}</p>
          <p className="mt-1.5 text-[11px] text-slate-600">Fuente de cuota: {o.book || "modelo"}</p>
        </div>
      </details>
    </article>
  );
}
