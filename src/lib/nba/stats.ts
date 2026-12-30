export function mean(a: number[]): number {
  return a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0;
}

export function median(a: number[]): number {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export function std(a: number[]): number {
  if (a.length < 2) return 0;
  const m = mean(a);
  return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1));
}

export function round(x: number, d = 1): number {
  const f = 10 ** d;
  return Math.round(x * f) / f;
}

/** Función de error (aprox. Abramowitz-Stegun 7.1.26). */
function erf(x: number): number {
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * ax);
  const y =
    1 -
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) *
      t +
      0.254829592) *
      t *
      Math.exp(-ax * ax);
  return sign * y;
}

export function normCdf(z: number): number {
  return 0.5 * (1 + erf(z / Math.SQRT2));
}

export function americanToDecimal(ml: number | null | undefined): number | null {
  if (ml === null || ml === undefined || Number.isNaN(ml) || ml === 0) return null;
  return round(ml > 0 ? 1 + ml / 100 : 1 + 100 / -ml, 3);
}

export function clamp(x: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, x));
}

export function normName(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\b(jr|sr|ii|iii|iv)\b\.?/g, "")
    .replace(/[^a-z ]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function num(v: unknown): number | null {
  if (v === null || v === undefined || v === "" || v === "--") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/** Tendencia: compara PTS+REB+AST de los últimos 5 contra el promedio de temporada. */
export function trendFromAverages(
  l5: number,
  season: number,
  recent: number[],
): { label: "caliente" | "frio" | "neutral"; pct: number; streak: number } {
  const pct = season > 0 ? ((l5 - season) / season) * 100 : 0;
  let streak = 0;
  if (recent.length) {
    const up = recent[0] >= season;
    for (const v of recent) {
      if (v >= season === up) streak += up ? 1 : -1;
      else break;
    }
  }
  const label = pct >= 8 ? "caliente" : pct <= -8 ? "frio" : "neutral";
  return { label, pct: round(pct, 1), streak };
}
