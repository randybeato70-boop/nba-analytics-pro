"use client";

import type { ReactNode } from "react";
import type { Game, Opportunity } from "@/lib/nba/types";
import { IconAlert, IconChevronDown, IconClock, IconInfo } from "./icons";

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

export const CONFIDENCE_STYLE: Record<Opportunity["confidence"], string> = {
  alta: "bg-emerald-500/12 text-emerald-300 ring-emerald-500/25",
  media: "bg-amber-500/12 text-amber-300 ring-amber-500/25",
  baja: "bg-slate-700/40 text-slate-300 ring-slate-600/50",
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
  const edge = o.edge === null ? null : (
    <span className={`rounded-md px-2 py-1 text-xs font-bold ${o.value ? "bg-emerald-500/15 text-emerald-400" : "bg-slate-800 text-slate-400"}`}>
      {o.value ? "VALOR " : "EV "}
      {sign(o.edge)}%
    </span>
  );

  return (
    <article className="card-enter rounded-2xl border border-slate-800/80 bg-slate-900/60 p-3.5 transition hover:border-orange-500/40 sm:p-4">
      <div className="flex gap-3">
        <div
          className="ring shrink-0"
          style={{ ["--p" as string]: o.probability, ["--c" as string]: ringColor(o.probability) }}
        >
          <span className="tabular-nums">{num(o.probability, 0)}%</span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="rounded bg-slate-800/90 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
              {o.market}
            </span>
            {o.line !== null && (
              <span className="rounded bg-slate-800/90 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-slate-300">
                Línea {o.line}
              </span>
            )}
            <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ring-1 ${CONFIDENCE_STYLE[o.confidence]}`}>
              Confianza {o.confidence}
            </span>
            {!compact && (
              <span className="text-[11px] text-slate-500">{o.matchup} · {localTime(o.startTime)}</span>
            )}
          </div>
          <div className="mt-1 text-[15px] font-semibold leading-snug text-slate-100">
            {o.playerId && onPlayer ? (
              <button type="button" onClick={() => onPlayer(o.playerId!)} className="text-left hover:text-orange-400">
                {o.pick}
              </button>
            ) : o.pick}
          </div>
          <div className="mt-2 grid grid-cols-2 gap-1.5 text-[11px] sm:grid-cols-4">
            <div className="rounded-lg border border-slate-800/80 bg-slate-950/50 px-2 py-1.5">
              <div className="text-slate-500">Cuota</div>
              <div className="font-semibold tabular-nums text-slate-100">{o.hasRealOdds ? num(o.odds, 2) : `justa ${num(o.fairOdds, 2)}`}</div>
            </div>
            <div className="rounded-lg border border-slate-800/80 bg-slate-950/50 px-2 py-1.5">
              <div className="text-slate-500">% estimado</div>
              <div className="font-semibold tabular-nums text-orange-300">{num(o.probability, 1)}%</div>
            </div>
            <div className="rounded-lg border border-slate-800/80 bg-slate-950/50 px-2 py-1.5">
              <div className="text-slate-500">% implícito</div>
              <div className="font-semibold tabular-nums text-slate-200">{num(o.implied, 1)}%</div>
              {o.marketProbability !== null && (
                <div className="text-[10px] tabular-nums text-slate-500">sin vig {num(o.marketProbability, 1)}%</div>
              )}
            </div>
            <div className="rounded-lg border border-slate-800/80 bg-slate-950/50 px-2 py-1.5">
              <div className="text-slate-500">Ventaja (EV)</div>
              <div className={`font-semibold tabular-nums ${o.value ? "text-emerald-400" : "text-slate-400"}`}>
                {o.edge === null ? "—" : `${o.edge > 0 ? "+" : ""}${num(o.edge, 1)}%`}
              </div>
            </div>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {edge}
            <span className={`rounded-md border px-2 py-1 text-[11px] font-semibold ${r[1]}`}>{r[0]}</span>
            {!o.hasRealOdds && <span className="text-[11px] text-slate-500">sin cuota real</span>}
          </div>
        </div>
      </div>
      <details className="mt-3 group">
        <summary className="flex items-center justify-between text-xs font-semibold text-orange-400">
          <span>¿Por qué? · Probabilidad estimada <span className="tabular-nums">{num(o.probability, 1)}%</span></span>
          <span className="text-slate-500 transition-transform group-open:rotate-180"><IconChevronDown size={14} /></span>
        </summary>
        <div className="details-body mt-2 space-y-2">
          {o.facts && o.facts.length > 0 && (
            <ul className="space-y-1 text-xs leading-relaxed text-slate-300">
              {o.facts.map((f, i) => <li key={i} className="flex gap-2"><span className="text-orange-400">·</span><span>{f}</span></li>)}
            </ul>
          )}
          <p className="text-xs leading-relaxed text-slate-400">{o.explanation}</p>
          <p className="text-[11px] text-slate-600">Fuente de cuota: {o.book || "modelo"}</p>
        </div>
      </details>
    </article>
  );
}

/** Sección plegable reutilizable (Fase 3): cabecera clara, contador y chevron sin emojis. */
export function CollapsibleSection({
  title,
  subtitle,
  count,
  defaultOpen = false,
  children,
}: {
  title: string;
  subtitle?: string;
  count?: number;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  return (
    <details open={defaultOpen} className="group rounded-2xl border border-slate-800/80 bg-slate-900/50">
      <summary className="flex min-h-[48px] cursor-pointer list-none items-center justify-between gap-2 px-3.5 py-3 sm:px-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h3 className="truncate text-sm font-semibold text-slate-100">{title}</h3>
            {count !== undefined && (
              <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] font-semibold tabular-nums text-slate-300">
                {count}
              </span>
            )}
          </div>
          {subtitle && <p className="mt-0.5 truncate text-[11px] text-slate-500">{subtitle}</p>}
        </div>
        <IconChevronDown size={16} className="shrink-0 text-slate-500 transition-transform group-open:rotate-180" />
      </summary>
      <div className="details-body border-t border-slate-800/80 p-3 sm:p-4">{children}</div>
    </details>
  );
}

/** Estado vacío causado por filtros: explica la causa y permite limpiarlos. */
export function FilterEmpty({
  title = "No hay líneas con los filtros actuales",
  reasons,
  onReset,
  resetLabel = "Quitar filtros",
}: {
  title?: string;
  reasons: string[];
  onReset?: () => void;
  resetLabel?: string;
}) {
  return (
    <div className="flex items-start gap-2 rounded-xl border border-slate-800/80 bg-slate-900/50 p-4 text-xs text-slate-400">
      <IconInfo size={15} className="mt-0.5 shrink-0 text-slate-400" />
      <div className="min-w-0 flex-1">
        <div className="font-medium text-slate-200">{title}</div>
        <ul className="mt-1 space-y-1">
          {reasons.map((r, i) => <li key={i}>· {r}</li>)}
        </ul>
        {onReset && (
          <button type="button" onClick={onReset} className="mt-2.5 rounded-lg bg-orange-500/15 px-3 py-1.5 text-[11px] font-semibold text-orange-300 ring-1 ring-orange-500/25 hover:bg-orange-500/20">
            {resetLabel}
          </button>
        )}
      </div>
    </div>
  );
}

/** Banner de error consistente y sin emojis. */
export function ErrorBanner({ message, className = "" }: { message: string; className?: string }) {
  return (
    <div className={`flex items-start gap-2 rounded-xl border border-red-900/60 bg-red-950/40 p-4 text-sm text-red-300 ${className}`}>
      <IconAlert size={16} className="mt-0.5 shrink-0 text-red-400" />
      <span>{message}</span>
    </div>
  );
}
