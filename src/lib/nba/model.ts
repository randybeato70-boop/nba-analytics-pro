import type { Confidence, LogGame, Opportunity, PickSection } from "./types";
import { confidenceOf } from "./market";
import { clamp, mean, normCdf, round, std } from "./stats";

/** Ventaja de localía en puntos de margen (histórico NBA ≈ 2.5). */
export const HOME_ADV = 2.5;
/** Desviación típica del margen y del total de un partido NBA. */
export const MARGIN_SD = 12.5;
export const TOTAL_SD = 17;
/** Peso del modelo frente a la probabilidad implícita del mercado (sin margen). */
export const MODEL_WEIGHT = 0.6;

export interface TeamForm {
  id: string;
  abbr: string;
  name: string;
  n: number;
  offB: number; // puntos anotados ponderados (L5 40%, L10 30%, temporada 30%)
  defB: number; // puntos permitidos ponderados
  off5: number;
  def5: number;
  rec5: string;
  offRank: number;
  defRank: number; // 1 = mejor defensa
  lastDate?: string; // fecha del último partido disputado (para descanso)
}

export function blend(l5: number, l10: number, season: number) {
  return 0.4 * l5 + 0.3 * l10 + 0.3 * season;
}

export function buildForm(
  id: string,
  abbr: string,
  name: string,
  games: { pf: number; pa: number; date?: string }[], // más reciente primero
): Omit<TeamForm, "offRank" | "defRank"> | null {
  if (!games.length) return null;
  const pf = games.map((g) => g.pf);
  const pa = games.map((g) => g.pa);
  const f = (a: number[], k: number) => mean(a.slice(0, k));
  const wins = games.slice(0, 5).filter((g) => g.pf > g.pa).length;
  return {
    id, abbr, name, n: games.length,
    offB: blend(f(pf, 5), f(pf, 10), mean(pf)),
    defB: blend(f(pa, 5), f(pa, 10), mean(pa)),
    off5: f(pf, 5),
    def5: f(pa, 5),
    rec5: `${wins}-${Math.min(5, games.length) - wins}`,
    lastDate: games[0]?.date,
  };
}

/** Días de descanso entre el último partido registrado y el inicio del partido actual. */
export function restDays(lastDate: string | undefined, startTime: string): number | null {
  if (!lastDate) return null;
  const day = (s: string) => Date.parse(s.slice(0, 10)) / 86400000;
  const a = day(lastDate);
  const b = day(startTime);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.round(b - a));
}

export function predictGame(home: TeamForm, away: TeamForm) {
  const expHome = (home.offB + away.defB) / 2 + HOME_ADV / 2;
  const expAway = (away.offB + home.defB) / 2 - HOME_ADV / 2;
  const margin = expHome - expAway;
  const total = expHome + expAway;
  return { expHome, expAway, margin, total };
}

export const probHomeWin = (margin: number) => normCdf(margin / MARGIN_SD);
export const probHomeCover = (margin: number, homeSpread: number) =>
  normCdf((margin + homeSpread) / MARGIN_SD);
export const probOver = (total: number, line: number) =>
  1 - normCdf((line - total) / TOTAL_SD);

/** Prob. sin margen de la casa para el lado A de un mercado de 2 lados. */
export function noVig(oddsA: number | null, oddsB: number | null): number | null {
  if (!oddsA || !oddsB) return null;
  const a = 1 / oddsA;
  const b = 1 / oddsB;
  return a / (a + b);
}

export function shrink(modelP: number, marketP: number | null): number {
  const p = marketP === null ? modelP : MODEL_WEIGHT * modelP + (1 - MODEL_WEIGHT) * marketP;
  return clamp(p, 0.02, 0.98);
}

export type StatKey = "pts" | "reb" | "ast" | "tpm" | "pra";

export const statValue = (g: LogGame, stat: StatKey): number | null => {
  if (stat === "pra") {
    if (g.pts === null && g.reb === null && g.ast === null) return null;
    return (g.pts ?? 0) + (g.reb ?? 0) + (g.ast ?? 0);
  }
  return g[stat];
};

export interface PropEstimate {
  mu: number;
  sd: number;
  pOver: number;
  pUnder: number;
  l5: number;
  l10: number;
  season: number;
  hit10: number;
  n10: number;
  locAdj: number;
  oppFactor: number;
  minSeason: number;
  minL5: number;
  minAdj: number;
  restDays: number | null;
}

/** Proyección ponderada (L5 40%, L10 30%, temporada 30%), ajustada por localía, defensa rival y minutos. */
export function propModel(
  log: LogGame[],
  stat: StatKey,
  line: number,
  isHome: boolean,
  oppFactor: number,
  startTime?: string,
): PropEstimate | null {
  const played = log.filter((g) => (g.min ?? 0) > 0 && statValue(g, stat) !== null);
  if (played.length < 8) return null;
  const vals = played.map((g) => statValue(g, stat) as number);
  const mins = played.map((g) => g.min ?? 0);
  const l5 = mean(vals.slice(0, 5));
  const l10 = mean(vals.slice(0, 10));
  const season = mean(vals);
  const minL5 = mean(mins.slice(0, 5));
  const minSeason = mean(mins);
  // Ajuste suave por cambio real de minutos (L5 vs temporada), acotado a ±5%.
  const minAdj =
    minSeason > 0 ? clamp(0.5 + 0.5 * (minL5 / minSeason), 0.95, 1.05) : 1;
  const base = blend(l5, l10, season);
  const loc = played.filter((g) => g.home === isHome).map((g) => statValue(g, stat) as number);
  const locAdj =
    loc.length >= 5 ? clamp(0.5 * (mean(loc) - season), -0.08 * season, 0.08 * season) : 0;
  const defW = stat === "pts" || stat === "pra" ? 0.6 : 0.3;
  const mu = (base + locAdj) * (1 + defW * (oppFactor - 1)) * minAdj;
  // Desviación estándar empírica (mínimo razonable para evitar certezas falsas).
  const sd = Math.max(std(vals.slice(0, 20)), stat === "tpm" ? 0.4 : 0.15 * mu, 0.5);
  // Probabilidad normal de superar / no superar la línea (distribución Normal sobre la proyección ± SD).
  const z = (line - mu) / sd;
  const pNorm = 1 - normCdf(z);
  const last10 = vals.slice(0, 10);
  const hit10 = last10.filter((v) => v > line).length / last10.length;
  const pOver = clamp(0.7 * pNorm + 0.3 * hit10, 0.02, 0.98);
  return {
    mu, sd, pOver, pUnder: 1 - pOver,
    l5, l10, season, hit10, n10: last10.length,
    locAdj, oppFactor, minSeason, minL5, minAdj,
    restDays: startTime ? restDays(log[0]?.date, startTime) : null,
  };
}

export function riskOf(p: number, odds: number | null, edge: number | null): "bajo" | "medio" | "alto" {
  let r: "bajo" | "medio" | "alto" = p >= 75 ? "bajo" : p >= 62 ? "medio" : "alto";
  if (r === "bajo" && odds !== null && odds > 3.5) r = "medio";
  if (r === "bajo" && edge !== null && edge < -5) r = "medio";
  return r;
}

function sectionFor(kind: Opportunity["kind"], stat?: StatKey): PickSection {
  if (kind === "moneyline") return "ganador";
  if (kind === "spread") return "handicap";
  if (kind === "total") return "totales";
  if (stat === "reb") return "rebotes";
  if (stat === "ast") return "asistencias";
  if (stat === "tpm") return "triples";
  return "puntos";
}

export function makeOpp(
  base: Pick<
    Opportunity,
    "id" | "kind" | "market" | "pick" | "gameId" | "matchup" | "startTime" | "line" | "book" | "explanation"
  > & {
    player?: string;
    playerId?: string;
    teamSide?: "home" | "away";
    stat?: StatKey;
    marketProbability?: number | null;
    section?: PickSection;
    facts?: string[];
  },
  prob: number, // 0-1
  odds: number | null,
): Opportunity {
  const p = round(prob * 100, 1);
  const implied = odds ? round(100 / odds, 1) : null;
  const edge = odds ? round((prob * odds - 1) * 100, 1) : null;
  const confidence: Confidence = confidenceOf(p, edge);
  return {
    ...base,
    marketProbability: base.marketProbability ?? null,
    section: base.section ?? sectionFor(base.kind, base.stat),
    facts: base.facts ?? [],
    confidence,
    odds,
    hasRealOdds: odds !== null,
    probability: p,
    implied,
    fairOdds: round(1 / prob, 2),
    edge,
    value: edge !== null && edge > 0,
    risk: riskOf(p, odds, edge),
  };
}
