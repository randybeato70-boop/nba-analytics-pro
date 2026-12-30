"use client";

import { useEffect, useMemo, useState } from "react";
import type {
  AvailabilityStatus,
  BookOdds,
  BoxTeam,
  GameDetail,
  Opportunity,
  PlayerLine,
} from "@/lib/nba/types";
import { selectTopPicks, winProbabilities } from "@/lib/nba/market";
import { BetCard, CollapsibleSection, FilterEmpty, FlashNum, TeamLogo, num, pct, sign, StatusBadge, localTime } from "./ui";
import { Gamecast, type PreGamePick } from "./Gamecast";
import { IconArrowLeft, IconInfo } from "./icons";

export type GameTab = "away" | "home" | "bets" | "live";

function availabilityBadge(p: PlayerLine) {
  const status: AvailabilityStatus | undefined =
    p.availability ?? (p.dnp ? "dnp" : undefined);
  if (!status) return null;
  const map: Record<AvailabilityStatus, [string, string]> = {
    out: ["OUT", "bg-red-500/20 text-red-300 ring-red-500/40"],
    doubtful: ["DOUBTFUL", "bg-orange-500/20 text-orange-300 ring-orange-500/40"],
    questionable: ["Q", "bg-amber-500/20 text-amber-300 ring-amber-500/40"],
    probable: ["PROB", "bg-sky-500/15 text-sky-300 ring-sky-500/30"],
    active: ["ACT", "bg-emerald-500/15 text-emerald-300 ring-emerald-500/30"],
    dnp: ["DNP", "bg-slate-700/60 text-slate-300 ring-slate-600"],
  };
  const [label, cls] = map[status];
  // Muestra solo string seguro; nunca el objeto lesión completo (evita error React #31).
  const safeInjuryTitle = typeof p.injuryDetail === "string" ? p.injuryDetail : (typeof p.reason === "string" ? p.reason : label);
  return (
    <span title={safeInjuryTitle} className={`ml-1.5 inline-block rounded px-1 py-0.5 text-[9px] font-bold ring-1 ${cls}`}>
      {label}
    </span>
  );
}

const isUnavailable = (p: PlayerLine) =>
  p.dnp || p.availability === "out" || p.availability === "doubtful" || p.availability === "dnp";

function PlayerTable({
  bt,
  gameId,
  pre,
  hideOut,
  flashes,
  onPlayer,
}: {
  bt: BoxTeam;
  gameId: string;
  pre: boolean;
  hideOut: boolean;
  flashes: Set<string>;
  onPlayer: (id: string) => void;
}) {
  const active = bt.players.filter((p) => !isUnavailable(p));
  const out = bt.players.filter(isUnavailable);
  const avg = pre && bt.players.some((p) => p.seasonAvg);
  const flash = (id: string, key: string) => flashes.has(`p:${gameId}:${id}:${key}`);

  const head = avg
    ? ["Jugador", "PTS", "REB", "AST", "3PM", "TOV", "MIN"]
    : ["Jugador", "MIN", "PTS", "REB", "AST", "3PM", "TOV", "STL", "BLK", "FG", "3P%", "+/-"];

  const cell = (p: PlayerLine, key: string) => {
    const k = flash(p.id, key);
    if (avg) {
      const v = p.seasonAvg?.[key as "pts" | "reb" | "ast" | "tpm" | "tov" | "min"];
      return <FlashNum value={v ?? null} flash={k} decimals={1} className="text-slate-200" />;
    }
    switch (key) {
      case "fg":
        return <span className={k ? "flash-green" : ""}>{num(p.fgm)}-{num(p.fga)}</span>;
      case "tpPct":
        return <FlashNum value={p.tpPct} flash={k} decimals={1} className="text-slate-300" />;
      case "pm":
        return (
          <FlashNum
            value={p.pm}
            flash={k}
            className={p.pm && p.pm > 0 ? "text-emerald-400" : p.pm && p.pm < 0 ? "text-red-400" : "text-slate-300"}
          />
        );
      default:
        return (
          <FlashNum
            value={p[key as keyof PlayerLine] as number | null}
            flash={k}
            className={key === "pts" ? "font-bold text-white" : "text-slate-300"}
          />
        );
    }
  };

  const cols = avg
    ? (["pts", "reb", "ast", "tpm", "tov", "min"] as const)
    : (["min", "pts", "reb", "ast", "tpm", "tov", "stl", "blk", "fg", "tpPct", "pm"] as const);

  return (
    <div className="space-y-3">
      <div className="scroll-x rounded-xl border border-slate-800 bg-slate-900">
        <table className="stat-table w-full">
          <thead>
            <tr>
              <th>Jugador</th>
              {head.slice(1).map((h) => <th key={h}>{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {active.length ? active.map((p) => (
              <tr key={p.id}>
                <td>
                  <button
                    type="button"
                    onClick={() => onPlayer(p.id)}
                    className={`flex w-full items-center gap-1.5 text-left hover:text-orange-400 ${!p.dnp && p.pts !== null && p.pts >= 25 ? "text-orange-300 font-semibold" : "text-slate-100"}`}
                  >
                    <span className="truncate">{p.name}</span>
                    <span className="shrink-0 text-[10px] text-slate-500">
                      {p.pos}{p.starter ? " · T" : ""}
                    </span>
                    {availabilityBadge(p)}
                  </button>
                  {p.injuryDetail && <div className="text-[10px] text-amber-400/80">{p.injuryDetail}</div>}
                </td>
                {cols.map((key) => <td key={key}>{cell(p, key)}</td>)}
              </tr>
            )) : (
              <tr><td colSpan={head.length} className="py-6 text-center text-xs text-slate-500">
                {pre ? "Plantilla no disponible todavía." : "Sin jugadores activos reportados."}
              </td></tr>
            )}
          </tbody>
          {!pre && active.length > 0 && (
            <tfoot>
              <tr>
                <td>Equipo</td>
                {cols.map((key) => {
                  let v: string | number = "";
                  if (key === "fg") v = `${num(bt.totals.fgm)}-${num(bt.totals.fga)}`;
                  else if (key === "tpPct") v = pct(bt.totals.tpPct);
                  else if (key === "pm" || key === "min") v = "–";
                  else v = num(bt.totals[key as keyof typeof bt.totals] as number | null);
                  return <td key={key}>{v}</td>;
                })}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      {avg && <p className="text-[11px] text-slate-600">Promedios de temporada actualizados previo al partido. Los stats en vivo aparecerán al comenzar.</p>}

      {out.length > 0 && (
        <div className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-3">
          <div className="text-xs font-bold uppercase tracking-wide text-amber-300">
            Lesionados / Out / Doubtful · {out.length}
          </div>
          {!hideOut && (
            <ul className="mt-2 space-y-1.5">
              {out.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
                  <button type="button" onClick={() => onPlayer(p.id)} className="font-semibold hover:text-orange-400">{p.name}</button>
                  {availabilityBadge(p)}
                  {p.reason || p.injuryDetail ? <span className="text-slate-500">· {p.reason || p.injuryDetail}</span> : null}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function LineScore({ d }: { d: GameDetail }) {
  const ordered = [...d.teams].sort((a, b) => (a.homeAway === "away" ? -1 : 1) - (b.homeAway === "away" ? -1 : 1));
  const maxP = Math.max(4, ...ordered.map((t) => (t.team.linescores ?? []).length));
  return (
    <div className="scroll-x rounded-lg border border-slate-800/80">
      <table className="stat-table w-full max-w-md" style={{ minWidth: 260 }}>
        <thead>
          <tr>
            <th style={{ minWidth: 56 }}></th>
            {Array.from({ length: maxP }, (_, i) => <th key={i}>{i < 4 ? `Q${i + 1}` : `OT${i - 3}`}</th>)}
            <th>T</th>
          </tr>
        </thead>
        <tbody>
          {ordered.map((t) => (
            <tr key={t.team.id}>
              <td className="font-bold">{t.team.abbr}</td>
              {Array.from({ length: maxP }, (_, i) => <td key={i}>{(t.team.linescores ?? [])[i] ?? "–"}</td>)}
              <td className="font-extrabold text-white">{num(t.team.score)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function BookTable({ books, awayAbbr, homeAbbr, source }: {
  books: BookOdds[] | undefined;
  awayAbbr: string;
  homeAbbr: string;
  source: string;
}) {
  const list = books ?? [];
  if (!list.length) return null;
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h4 className="text-sm font-bold text-slate-100">Comparativa de casas</h4>
        <span className="text-[11px] text-slate-500">
          {source === "the-odds-api" ? "The Odds API · precios por casa" : "ESPN / DraftKings (configura ODDS_API_KEY para más casas)"}
        </span>
      </div>

      {/* Mobile: tarjetas apiladas (nada se corta) */}
      <div className="mt-3 grid gap-2 sm:hidden">
        {list.map((b) => (
          <div key={b.book} className="rounded-lg border border-slate-800 bg-slate-950/50 p-3">
            <div className="mb-2 text-sm font-semibold text-slate-100">{b.book}</div>
            <div className="grid grid-cols-2 gap-x-3 gap-y-2 text-[11px]">
              <div>
                <div className="text-slate-500">ML {awayAbbr}</div>
                <div className="font-semibold tabular-nums text-slate-200">{num(b.moneyline.away, 2)}</div>
              </div>
              <div>
                <div className="text-slate-500">ML {homeAbbr}</div>
                <div className="font-semibold tabular-nums text-slate-200">{num(b.moneyline.home, 2)}</div>
              </div>
              <div>
                <div className="text-slate-500">Spread {homeAbbr}</div>
                <div className="font-semibold tabular-nums text-slate-200">
                  {b.spread ? `${sign(b.spread.home)} (${num(b.spread.homePrice, 2)} / ${num(b.spread.awayPrice, 2)})` : "–"}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Total</div>
                <div className="font-semibold tabular-nums text-slate-200">
                  {b.total ? `${b.total.line} (O ${num(b.total.over, 2)} / U ${num(b.total.under, 2)})` : "–"}
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Desktop/tablet: tabla con scroll horizontal */}
      <div className="scroll-x mt-2 hidden rounded-lg border border-slate-800 sm:block">
        <table className="stat-table w-full" style={{ minWidth: 560 }}>
          <thead>
            <tr>
              <th>Casa</th>
              <th>ML {awayAbbr}</th>
              <th>ML {homeAbbr}</th>
              <th>Spread {homeAbbr}</th>
              <th>Total</th>
            </tr>
          </thead>
          <tbody>
            {list.map((b) => (
              <tr key={b.book}>
                <td className="font-semibold text-slate-200">{b.book}</td>
                <td>{num(b.moneyline.away, 2)}</td>
                <td>{num(b.moneyline.home, 2)}</td>
                <td>
                  {b.spread ? `${sign(b.spread.home)} (${num(b.spread.homePrice, 2)} / ${num(b.spread.awayPrice, 2)})` : "–"}
                </td>
                <td>
                  {b.total ? `${b.total.line} (O ${num(b.total.over, 2)} / U ${num(b.total.under, 2)})` : "–"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

interface ManualRef {
  house: "Stake" | "Otra";
  market: string;
  player: string;
  line: string;
  odds: string;
}
const EMPTY_REF: ManualRef = { house: "Stake", market: "points", player: "", line: "", odds: "" };
const MARKETS = [
  ["points", "Puntos (PTS)"], ["rebounds", "Rebotes (REB)"], ["assists", "Asistencias (AST)"],
  ["threes", "3PM"], ["pra", "PRA"], ["spread", "Spread"], ["total", "Total"],
];

function ManualReference({ d, onPlayer }: { d: GameDetail; onPlayer: (id: string) => void }) {
  const key = `nba:manual:${d.game.id}`;
  const [ref, setRef] = useState<ManualRef>(() => {
    try {
      const raw = localStorage.getItem(key);
      const parsed = raw ? JSON.parse(raw) : null;
      const house = parsed?.house === "Stake" || parsed?.house === "Otra" ? parsed.house : "Stake";
      return { ...EMPTY_REF, ...(parsed ?? {}), house };
    } catch { return EMPTY_REF; }
  });
  useEffect(() => {
    try { localStorage.setItem(key, JSON.stringify(ref)); } catch { /* Safari privado */ }
  }, [key, ref]);

  const manualLine = parseFloat(ref.line.replace(",", "."));
  const manualOdds = parseFloat(ref.odds.replace(",", "."));
  const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();

  const match = useMemo((): Opportunity | undefined => {
    const bets = d.bets;
    if (["spread", "total"].includes(ref.market)) {
      return bets.find((b) => b.kind === ref.market);
    }
    const stat = ref.market === "threes" ? "tpm" : ref.market === "pra" ? "pra" : ref.market === "rebounds" ? "reb" : ref.market === "assists" ? "ast" : "pts";
    const q = norm(ref.player);
    const props = bets.filter((b) => b.kind === "prop" && b.stat === stat);
    if (q) {
      const exact = props.find((b) => norm(b.player ?? "").includes(q) || q.includes(norm(b.player ?? "")));
      if (exact) return exact;
    }
    return props.sort((a, b) => b.probability - a.probability)[0];
  }, [d.bets, ref.market, ref.player]);

  const lineDiff = match && Number.isFinite(manualLine) && match.line !== null ? manualLine - match.line : null;
  const ev = match && Number.isFinite(manualOdds) && manualOdds > 1 ? (match.probability / 100) * manualOdds - 1 : null;
  const implied = Number.isFinite(manualOdds) && manualOdds > 1 ? 100 / manualOdds : null;

  const set = <K extends keyof ManualRef>(k: K, v: ManualRef[K]) => setRef((r) => ({ ...r, [k]: v }));

  return (
    <div className="rounded-xl border border-sky-500/25 bg-sky-500/5 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-bold text-slate-100">Referencia manual · {ref.house}</h4>
        <span className="text-[11px] text-slate-500">opcional · comparación local</span>
      </div>
      <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
        Introduce la línea que ves en <b>Stake</b> u otra casa para compararla con el modelo y las cuotas disponibles. No se consulta ni se hace scraping de ninguna casa externa.
      </p>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
        <label className="text-[11px] text-slate-400">
          Casa de referencia
          <select value={ref.house} onChange={(e) => set("house", e.target.value as ManualRef["house"])} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-2 text-xs text-slate-100">
            <option>Stake</option><option>Otra</option>
          </select>
        </label>
        <label className="text-[11px] text-slate-400">
          Mercado
          <select value={ref.market} onChange={(e) => set("market", e.target.value)} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-2 text-xs text-slate-100">
            {MARKETS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
        <label className="text-[11px] text-slate-400">
          Línea vista
          <input inputMode="decimal" value={ref.line} onChange={(e) => set("line", e.target.value)} placeholder="22.5" className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-2 text-xs text-slate-100" />
        </label>
        <label className="text-[11px] text-slate-400">
          Cuota decimal (opc.)
          <input inputMode="decimal" value={ref.odds} onChange={(e) => set("odds", e.target.value)} placeholder="1.90" className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-2 text-xs text-slate-100" />
        </label>
        <label className="col-span-2 text-[11px] text-slate-400 sm:col-span-1">
          Jugador (props)
          <input value={ref.player} onChange={(e) => set("player", e.target.value)} placeholder="Nombre" className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-2 text-xs text-slate-100" />
        </label>
      </div>
      {match && (
        <div className="mt-3 rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-bold text-slate-200">Referencia del modelo:</span>
            {match.playerId ? (
              <button type="button" onClick={() => onPlayer(match.playerId!)} className="font-semibold text-orange-400 hover:underline">{match.pick}</button>
            ) : <span className="font-semibold text-orange-400">{match.pick}</span>}
            <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[11px] font-bold text-white">{num(match.probability, 1)}%</span>
            {match.line !== null && <span className="text-slate-400">Línea base {match.line}</span>}
            {match.hasRealOdds && <span className="text-slate-400">Mejor cuota {num(match.odds, 2)} ({match.book})</span>}
          </div>
          <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-slate-400">
            {lineDiff !== null && (
              <span>Diferencia de línea vs {ref.house}: <b className={Math.abs(lineDiff) < 0.01 ? "text-slate-200" : "text-sky-300"}>{sign(lineDiff)}</b></span>
            )}
            {implied !== null && <span>Implicita {num(implied, 1)}%</span>}
            {ev !== null && (
              <span>EV con tu cuota: <b className={ev > 0 ? "text-emerald-400" : "text-red-400"}>{sign(Math.round(ev * 1000) / 10)}%</b></span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

type PropCat = "pts" | "ast" | "reb" | "tpm" | "pra";
const PROP_CATS: { key: PropCat; label: string }[] = [
  { key: "pts", label: "Puntos" },
  { key: "ast", label: "Asistencias" },
  { key: "reb", label: "Rebotes" },
  { key: "tpm", label: "Triples" },
  { key: "pra", label: "PRA" },
];

function BetsSection({ d, onPlayer }: { d: GameDetail; onPlayer: (id: string) => void }) {
  // Fase 3: solo mercados con cuota real; las referencias sin cuota nunca generan apuestas.
  const real = (o: Opportunity) => o.hasRealOdds && o.odds !== null && o.odds > 1;
  const gameBets = d.bets.filter((b) => b.kind !== "prop" && real(b));
  const props = d.bets.filter((b) => b.kind === "prop" && real(b));
  const refProps = d.bets.filter((b) => b.kind === "prop" && !real(b));
  const away = d.teams.find((t) => t.homeAway === "away");
  const home = d.teams.find((t) => t.homeAway === "home");
  const [onlyValue, setOnlyValue] = useState(false);
  const [highProb, setHighProb] = useState(false);
  const [cat, setCat] = useState<PropCat>("pts");
  const visible = (arr: Opportunity[]) => arr.filter((b) => (!onlyValue || b.value) && (!highProb || b.probability >= 90));

  const statusById = new Map<string, string | undefined>();
  for (const bt of d.teams) for (const p of bt.players) statusById.set(p.id, p.availability ?? (p.dnp ? "dnp" : undefined));
  const isOutish = (id?: string) => {
    const s = statusById.get(id ?? "");
    return s === "out" || s === "doubtful" || s === "dnp";
  };

  const activeProps = props.filter((p) => !isOutish(p.playerId));
  const catProps = visible(activeProps.filter((p) => p.stat === cat));

  const grouped = (side: "away" | "home") => {
    const list = catProps.filter((p) => p.teamSide === side);
    const byPlayer = new Map<string, Opportunity[]>();
    for (const o of list) {
      const k = o.playerId ?? o.player ?? o.id;
      const arr = byPlayer.get(k) ?? [];
      arr.push(o);
      byPlayer.set(k, arr);
    }
    return [...byPlayer.entries()]
      .map(([k, arr]) => ({ key: k, playerId: arr[0].playerId, name: arr[0].player ?? "Jugador", items: arr.sort((a, b) => b.probability - a.probability) }))
      .sort((a, b) => (b.items[0]?.probability ?? 0) - (a.items[0]?.probability ?? 0));
  };

  const awayGroups = grouped("away");
  const homeGroups = grouped("home");
  const otherProps = catProps.filter((p) => !p.teamSide);
  const visGameBets = visible(gameBets);
  const filterReasons = [
    ...(highProb ? ["Filtro «Alta prob. +90%» activo: solo líneas con probabilidad estimada ≥ 90%."] : []),
    ...(onlyValue ? ["Filtro «Solo valor (EV+)» activo: se ocultan líneas sin ventaja esperada positiva."] : []),
    "También se ocultan los jugadores reportados como Out / Doubtful.",
  ];
  const resetFilters = () => { setHighProb(false); setOnlyValue(false); };

  return (
    <div className="tab-enter space-y-4">
      <div className="rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2.5 text-xs text-slate-400">
        <b className="text-slate-200">{gameBets.length + props.length}</b> líneas con cuota real ·
        solo se muestran mercados con datos verificables · tendencias L5 / L10 / temporada
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-slate-800/80 bg-slate-950/50 px-3 py-2">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Filtros</span>
        <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-300">
          <input type="checkbox" checked={highProb} onChange={(e) => setHighProb(e.target.checked)} className="accent-orange-500" />
          Alta prob. +90%
        </label>
        <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-300">
          <input type="checkbox" checked={onlyValue} onChange={(e) => setOnlyValue(e.target.checked)} className="accent-orange-500" />
          Solo valor (EV+)
        </label>
        {(highProb || onlyValue) && (
          <button type="button" onClick={resetFilters} className="text-[11px] font-semibold text-orange-400 hover:underline">
            Quitar filtros
          </button>
        )}
      </div>

      {gameBets.length + props.length === 0 && (
        <FilterEmpty
          title="Sin mercados con cuota real para este partido"
          reasons={[
            d.game.status !== "pre"
              ? "Las recomendaciones automáticas solo se generan antes del inicio del partido."
              : "ESPN publica cuotas de partido (ML / Spread / Total), pero las cuotas de props requieren configurar ODDS_API_KEY.",
            "No se inventan cuotas ni porcentajes para mercados sin datos reales.",
          ]}
        />
      )}

      {/* Fase 3: secciones plegables por mercado */}
      <CollapsibleSection
        title="Mercados del partido"
        subtitle="Ganador · Hándicap · Total (cuotas reales)"
        count={visGameBets.length}
        defaultOpen={gameBets.length > 0}
      >
        {visGameBets.length > 0 ? (
          <div className="grid gap-3 md:grid-cols-2">{visGameBets.map((o) => <BetCard key={o.id} o={o} compact onPlayer={onPlayer} />)}</div>
        ) : gameBets.length > 0 ? (
          <FilterEmpty title="Sin mercados del partido con los filtros actuales" reasons={filterReasons} onReset={resetFilters} />
        ) : (
          <p className="text-xs text-slate-500">No hay cuotas reales de partido disponibles; este bloque permanece oculto sin generar líneas inventadas.</p>
        )}
      </CollapsibleSection>

      <CollapsibleSection
        title="Props por jugador"
        subtitle="Puntos · Asistencias · Rebotes · Triples · PRA (cuotas reales)"
        count={catProps.length}
        defaultOpen={props.length > 0}
      >
        {props.length > 0 ? (
          <div className="space-y-3">
            <div className="scroll-x no-scrollbar -mx-1 px-1">
              <div className="inline-flex min-w-full gap-1.5 rounded-xl border border-slate-800 bg-slate-950/70 p-1">
                {PROP_CATS.map((c) => {
                  const n = visible(activeProps.filter((p) => p.stat === c.key)).length;
                  return (
                    <button
                      key={c.key}
                      type="button"
                      onClick={() => setCat(c.key)}
                      className={`flex-1 whitespace-nowrap rounded-lg px-3 py-2 text-xs font-bold ${cat === c.key ? "bg-orange-500 text-slate-950" : "text-slate-300 hover:bg-slate-800"}`}
                    >
                      {c.label} <span className={cat === c.key ? "text-slate-900/70" : "text-slate-500"}>({n})</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {catProps.length === 0 && activeProps.length > 0 ? (
              <FilterEmpty
                title={`Sin líneas de ${PROP_CATS.find((c) => c.key === cat)?.label.toLowerCase()} con los filtros actuales`}
                reasons={filterReasons}
                onReset={resetFilters}
              />
            ) : (
              <>
                {([["away", away, awayGroups], ["home", home, homeGroups]] as const).map(([side, team, groups]) => (
                  <CollapsibleSection
                    key={side}
                    title={`${side === "away" ? "Visitante" : "Local"} · ${team?.team.abbr ?? ""}`}
                    count={groups.length}
                    defaultOpen
                  >
                    {groups.length === 0 ? (
                      <FilterEmpty
                        title={`Sin props activas para ${PROP_CATS.find((c) => c.key === cat)?.label.toLowerCase()}`}
                        reasons={[
                          ...filterReasons,
                          "Puede que las cuotas de props de este equipo aún no estén publicadas.",
                        ]}
                        onReset={highProb || onlyValue ? resetFilters : undefined}
                      />
                    ) : (
                      <div className="grid gap-3 md:grid-cols-2">
                        {groups.map((g) => (
                          <div key={g.key} className="space-y-2">
                            <div className="flex items-center justify-between gap-2 px-1">
                              <button type="button" onClick={() => g.playerId && onPlayer(g.playerId)} className="truncate text-sm font-semibold text-slate-100 hover:text-orange-400">
                                {g.name}
                              </button>
                              <span className="shrink-0 text-[10px] text-slate-500">{g.items.length} línea{g.items.length === 1 ? "" : "s"}</span>
                            </div>
                            {g.items.map((o) => <BetCard key={o.id} o={o} compact onPlayer={onPlayer} />)}
                          </div>
                        ))}
                      </div>
                    )}
                  </CollapsibleSection>
                ))}
                {otherProps.length > 0 && (
                  <div>
                    <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">Otras líneas</h4>
                    <div className="grid gap-3 md:grid-cols-2">{otherProps.map((o) => <BetCard key={o.id} o={o} compact onPlayer={onPlayer} />)}</div>
                  </div>
                )}
              </>
            )}
          </div>
        ) : (
          <p className="text-xs text-slate-500">
            No hay cuotas reales de props disponibles. La estimación del modelo puede consultarse en la referencia manual, pero nunca se muestra como apuesta ni se inventa una cuota.
          </p>
        )}
      </CollapsibleSection>

      {refProps.length > 0 && (
        <CollapsibleSection
          title="Referencia sin cuota (solo informativa)"
          subtitle="Estimaciones del modelo · no generan picks ni % de aciertos"
          count={refProps.length}
        >
          <p className="mb-3 text-[11px] text-slate-500">
            Estas líneas no tienen cuota real verificada. Se muestran únicamente como referencia del modelo hasta que se configure <code className="text-slate-300">ODDS_API_KEY</code>.
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            {refProps.slice(0, 12).map((o) => (
              <div key={o.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/50 px-3 py-2 text-xs">
                <span className="min-w-0 truncate text-slate-300">{o.player ?? o.pick}</span>
                <span className="shrink-0 tabular-nums text-slate-500">
                  {o.stat?.toUpperCase() ?? o.market} · {o.line ?? "–"} · est. {num(o.probability, 1)}%
                </span>
              </div>
            ))}
          </div>
          {refProps.length > 12 && <p className="mt-2 text-[11px] text-slate-600">+{refProps.length - 12} referencias más sin cuota real.</p>}
        </CollapsibleSection>
      )}

      <CollapsibleSection title="Comparativa de casas y referencia manual" subtitle="Precios por casa · comparación local opcional">
        <div className="space-y-4">
          <BookTable books={d.odds?.books} awayAbbr={away?.team.abbr ?? "V"} homeAbbr={home?.team.abbr ?? "L"} source={d.oddsSource} />
          <ManualReference d={d} onPlayer={onPlayer} />
        </div>
      </CollapsibleSection>
    </div>
  );
}

export function GameDetailView({
  d,
  tab,
  onTab,
  hideOut,
  onHideOut,
  flashes,
  onPlayer,
  onBack,
  preGamePicks = [],
}: {
  d: GameDetail;
  tab: GameTab;
  onTab: (t: GameTab) => void;
  hideOut: boolean;
  onHideOut: (v: boolean) => void;
  flashes: Set<string>;
  onPlayer: (id: string) => void;
  onBack: () => void;
  preGamePicks?: PreGamePick[];
}) {
  const away = d.teams.find((t) => t.homeAway === "away");
  const home = d.teams.find((t) => t.homeAway === "home");
  const scoreFlash = (side: string) => flashes.has(`score:${d.game.id}:${side}`);
  const statusTxt = d.game.status === "in"
    ? <span className="font-medium text-slate-400">{d.game.statusText}</span>
    : d.game.status === "post"
      ? <span className="font-medium text-slate-400">Final</span>
      : <span className="font-medium text-slate-400">{localTime(d.game.startTime)} (hora local)</span>;
  const [onlyHighProbPicks, setOnlyHighProbPicks] = useState(false);
  const win = winProbabilities(d.odds);
  const topPicks = selectTopPicks(d.bets, 5, onlyHighProbPicks);

  return (
    <div className="view-enter space-y-4">
      <button type="button" onClick={onBack} className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-400 hover:text-orange-400"><IconArrowLeft size={15} /> Partidos</button>

      <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
          <StatusBadge g={{ status: d.game.status, statusText: d.game.statusText, startTime: d.game.startTime }} />
          <span className="min-w-0 truncate text-slate-500">{statusTxt}{d.game.venue ? ` · ${d.game.venue}` : ""}</span>
        </div>
        <div className="mt-3 grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-center">
          {[away, home].map((bt, i) => bt && (
            <div key={bt.homeAway} className="contents">
              {i === 1 && <div className="text-lg text-slate-600">@</div>}
              <div className="min-w-0">
                <TeamLogo src={bt.team.logo} size={56} alt={bt.team.name} />
                <div className="mt-1 truncate text-xs font-semibold text-slate-200 sm:text-base">{bt.team.name}</div>
                <div className="text-3xl font-extrabold tabular-nums text-white sm:text-5xl">
                  {d.game.status === "pre" ? "–" : <FlashNum value={bt.team.score} flash={scoreFlash(bt.homeAway)} />}
                </div>
                <div className="text-[11px] text-slate-500">{bt.team.record}</div>
              </div>
            </div>
          ))}
        </div>
        {d.game.status !== "pre" && <div className="mt-4 flex justify-center"><LineScore d={d} /></div>}
        {win && d.game.status === "pre" && (
          <div className="mt-3">
            <div className="flex h-1.5 overflow-hidden rounded-full bg-slate-800">
              <div className="bg-sky-400/70" style={{ width: `${win.away}%` }} />
              <div className="bg-orange-400/80" style={{ width: `${win.home}%` }} />
            </div>
            <div className="mt-1.5 flex justify-between text-[11px] text-slate-400">
              <span className="tabular-nums">{away?.team.abbr} {num(win.away, 1)}%</span>
              <span className="text-slate-500">Prob. de victoria sin margen · {win.book}</span>
              <span className="tabular-nums">{home?.team.abbr} {num(win.home, 1)}%</span>
            </div>
          </div>
        )}
        {d.odds && d.game.status === "pre" && (
          <div className="mt-3 rounded-lg bg-slate-800/40 px-3 py-2 text-[11px] text-slate-400">
            Líneas ({d.odds.book}):{" "}
            {d.odds.spread && `Spread ${home?.team.abbr} ${sign(d.odds.spread.home)} · `}
            {d.odds.total && `Total ${d.odds.total.line} · `}
            ML {away?.team.abbr} {num(d.odds.moneyline.away, 2)} / {home?.team.abbr} {num(d.odds.moneyline.home, 2)}
          </div>
        )}
      </div>

      {/* Picks del partido (solo valor real: estimada > implícita) */}
      {d.game.status === "pre" && (
        <section className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-200">Picks del partido</h2>
            <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-800/80 bg-slate-900/60 px-2.5 py-1.5 text-[11px] text-slate-300">
              <input type="checkbox" checked={onlyHighProbPicks} onChange={(e) => setOnlyHighProbPicks(e.target.checked)} className="accent-orange-500" />
              Solo alta prob. (≥90%)
            </label>
          </div>
          <div className="text-[11px] text-slate-500">máx. 5 · ordenados por mayor probabilidad estimada, desempate por EV · solo cuotas reales con EV &gt; 0</div>
          {topPicks.length > 0 ? (
            <div className="space-y-2.5">
              {topPicks.map((o) => <BetCard key={o.id} o={o} onPlayer={onPlayer} />)}
            </div>
          ) : (
            <div className="flex items-start gap-2 rounded-xl border border-slate-800/80 bg-slate-900/50 p-4 text-xs text-slate-400">
              <IconInfo size={15} className="mt-0.5 shrink-0 text-slate-400" />
              <div>
                <div className="font-medium text-slate-200">Sin pick recomendado</div>
                <div className="mt-1">
                  {!d.odds
                    ? "No hay cuotas reales disponibles para este partido; no se inventan cuotas ni porcentajes."
                    : onlyHighProbPicks && selectTopPicks(d.bets, 5).length > 0
                      ? "No hay picks con probabilidad estimada ≥90% y EV > 0. Desactiva el filtro para ver todos los de EV > 0."
                      : "Ninguna probabilidad estimada supera la implícita de las cuotas disponibles (sin ventaja esperada positiva)."}
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Pestañas: Box score / Apuestas / En vivo */}
      <div className="scroll-x no-scrollbar -mx-1 px-1">
        <div role="tablist" className="inline-flex min-w-full gap-1 rounded-xl border border-slate-800/80 bg-slate-900/70 p-1">
          {[
            { id: "box" as const, label: "Box score" },
            { id: "bets" as const, label: `Apuestas${d.bets.length ? ` (${d.bets.length})` : ""}` },
            ...(d.game.status === "in" ? [{ id: "live" as const, label: "En vivo" }] : []),
          ].map((tItem) => {
            const active = tItem.id === "box" ? (tab === "away" || tab === "home") : tab === tItem.id;
            return (
              <button
                key={tItem.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onTab(tItem.id === "box" ? (tab === "home" ? "home" : "away") : tItem.id)}
                className={`min-w-[108px] flex-1 whitespace-nowrap rounded-lg px-3 py-2.5 text-[13px] font-medium transition ${active ? "bg-orange-500 text-slate-950 shadow-sm" : "text-slate-300 hover:bg-slate-800/80"}`}
              >
                {tItem.label}
              </button>
            );
          })}
        </div>
      </div>

      {tab === "live" && d.game.status === "in" && (
        <div className="tab-enter rounded-2xl border border-slate-800/80 bg-slate-900/60 p-3 sm:p-4">
          <Gamecast gameId={d.game.id} isLive={d.game.status === "in"} preGamePicks={preGamePicks} onPlayer={onPlayer} />
        </div>
      )}

      {(tab === "away" || tab === "home") && (
        <div className="tab-enter space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-lg border border-slate-800/80 bg-slate-950/60 p-1">
              <button
                type="button"
                onClick={() => onTab("away")}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${tab === "away" ? "bg-slate-800 text-slate-100" : "text-slate-400 hover:text-slate-200"}`}
              >
                Visitante · {away?.team.abbr ?? ""}
              </button>
              <button
                type="button"
                onClick={() => onTab("home")}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${tab === "home" ? "bg-slate-800 text-slate-100" : "text-slate-400 hover:text-slate-200"}`}
              >
                Local · {home?.team.abbr ?? ""}
              </button>
            </div>
            <label className="flex items-center gap-2 text-[11px] text-slate-400">
              <input type="checkbox" checked={hideOut} onChange={(e) => onHideOut(e.target.checked)} className="accent-orange-500" />
              Ocultar lesionados / Out / Doubtful
            </label>
          </div>
          <h2 className="text-sm font-semibold text-slate-200">
            {tab === "away" ? "Equipo visitante" : "Equipo local"} · <span className="text-slate-400">{tab === "away" ? away?.team.name : home?.team.name}</span>
          </h2>
          {tab === "away" && away && (
            <PlayerTable bt={away} gameId={d.game.id} pre={d.game.status === "pre"} hideOut={hideOut} flashes={flashes} onPlayer={onPlayer} />
          )}
          {tab === "home" && home && (
            <PlayerTable bt={home} gameId={d.game.id} pre={d.game.status === "pre"} hideOut={hideOut} flashes={flashes} onPlayer={onPlayer} />
          )}
          <p className="mt-2 text-[11px] text-slate-600">
            Toca un jugador para ver historial, promedios y tendencia. Lesionados / Out / Doubtful se excluyen del equipo activo y se muestran por separado si los reporta ESPN.
          </p>
        </div>
      )}

      {tab === "bets" && <BetsSection d={d} onPlayer={onPlayer} />}
    </div>
  );
}
