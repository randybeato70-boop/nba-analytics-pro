import type { Confidence, GameOdds, GameWinProb, Opportunity } from "./types";
import { median, round } from "./stats";

/** Probabilidad implícita de una cuota decimal (con margen de la casa). */
export const impliedProb = (odds: number | null): number | null =>
  odds && odds > 1 ? round((1 / odds) * 100, 1) : null;

/** Probabilidad de cada lado de un mercado de 2 resultados, eliminando el margen (vig) casa por casa. */
export function devigPair(oddsA: number | null, oddsB: number | null): [number, number] | null {
  if (!oddsA || !oddsB || oddsA <= 1 || oddsB <= 1) return null;
  const a = 1 / oddsA;
  const b = 1 / oddsB;
  return [a / (a + b), b / (a + b)];
}

export interface PriceOnLine {
  book: string;
  price: number;
}

export interface LineConsensus {
  line: number;
  /** Mejor precio real de cada lado en la línea de consenso. */
  bestOver: PriceOnLine | null;
  bestUnder: PriceOnLine | null;
  /** Probabilidad sin vig del lado Over, mediana de las casas que cotizan ambos lados. */
  devig: { over: number; under: number; books: number } | null;
}

/** Mediana de líneas + mejores precios por lado + probabilidades sin vig. */
export function consensusOnLine(
  rows: { book: string; line: number; over: number | null; under: number | null }[],
): LineConsensus | null {
  if (!rows.length) return null;
  const line = median(rows.map((r) => r.line));
  const same = rows.filter((r) => Math.abs(r.line - line) < 0.001);
  if (!same.length) return null;
  let bestOver: PriceOnLine | null = null;
  let bestUnder: PriceOnLine | null = null;
  const pOverBooks: number[] = [];
  for (const r of same) {
    if (r.over && r.over > 1 && (!bestOver || r.over > bestOver.price)) {
      bestOver = { book: r.book, price: r.over };
    }
    if (r.under && r.under > 1 && (!bestUnder || r.under > bestUnder.price)) {
      bestUnder = { book: r.book, price: r.under };
    }
    const d = devigPair(r.over, r.under);
    if (d) pOverBooks.push(d[0]);
  }
  const devig = pOverBooks.length
    ? {
        over: round(median(pOverBooks) * 100, 1),
        under: round(median(pOverBooks.map((p) => 1 - p)) * 100, 1),
        books: pOverBooks.length,
      }
    : null;
  return { line, bestOver, bestUnder, devig };
}

/** % de victoria de local y visitante según cuotas reales, sin margen de la casa. */
export function winProbabilities(o: GameOdds | null): GameWinProb | null {
  if (!o) return null;
  const books = o.books?.length ? o.books : [{ book: o.book, moneyline: o.moneyline }];
  const pairs: { book: string; p: number }[] = [];
  for (const b of books) {
    const d = devigPair(b.moneyline.home, b.moneyline.away);
    if (d) pairs.push({ book: b.book, p: d[0] * 100 });
  }
  if (!pairs.length) return null;
  const home = round(median(pairs.map((x) => x.p)), 1);
  const best = pairs.find((x) => Math.abs(x.p - home) < 0.05) ?? pairs[0];
  return {
    home,
    away: round(100 - home, 1),
    book: best.book,
    source: o.source === "the-odds-api" ? "the-odds-api" : "espn",
  };
}

/** EV en % de una cuota respecto a una probabilidad estimada (0-100). */
export function evPct(probability: number, odds: number | null): number | null {
  if (!odds || odds <= 1) return null;
  return round(((probability / 100) * odds - 1) * 100, 1);
}

/** Confianza derivada de la ventaja esperada y la probabilidad estimada (sin inflar). */
export function confidenceOf(probability: number, edge: number | null): Confidence {
  if (edge !== null && edge >= 6 && probability >= 65) return "alta";
  if (edge !== null && edge >= 2) return "media";
  return "baja";
}

/**
 * Picks con valor real: solo cuotas reales donde la probabilidad estimada
 * supera la implícita de la cuota (EV > 0). Ordenados por ventaja esperada.
 */
export function selectTopPicks(items: Opportunity[], max = 5, highProbOnly = false): Opportunity[] {
  return items
    .filter(
      (o) =>
        o.hasRealOdds &&
        o.odds !== null &&
        o.implied !== null &&
        o.probability > o.implied &&
        o.edge !== null &&
        o.edge > 0 &&
        (!highProbOnly || o.probability >= 90),
    )
    .sort((a, b) => b.probability - a.probability || (b.edge ?? 0) - (a.edge ?? 0))
    .slice(0, max);
}
