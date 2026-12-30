import { cached, cacheCount, getValue, setValue } from "./cache";
import {
  fetchGameLog,
  fetchPlayerInfo,
  fetchRoster,
  fetchScoreboard,
  fetchSummary,
  fetchTeamIds,
  fetchTeamResults,
  parseAvailability,
  type PlayerInfo,
  type SummaryParsed,
} from "./espn";
import { pool } from "./http";
import {
  consensusOnLine,
  selectTopPicks,
  winProbabilities,
} from "./market";
import {
  HOME_ADV,
  blend,
  buildForm,
  makeOpp,
  noVig,
  predictGame,
  probHomeCover,
  probHomeWin,
  probOver,
  propModel,
  restDays,
  shrink,
  statValue,
  type StatKey,
  type TeamForm,
} from "./model";
import {
  getFeaturedOdds,
  getPlayerProps,
  oddsEnabled,
  propsEnabled,
  type PropLine,
} from "./odds";
import { recordPicks } from "./picks";
import { mean, normName, round, trendFromAverages } from "./stats";
import type {
  BoxScore,
  Game,
  GameDetail,
  InjuryReport,
  LogGame,
  Opportunity,
  PlayerLine,
} from "./types";

/* ───────────────────────── utilidades ───────────────────────── */

export function todayET(offsetDays = 0): string {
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

const lastWord = (s: string) => normName(s).split(" ").pop() ?? "";

/* ───────────────────────── resumen / box score ───────────────────────── */

export async function getSummary(id: string, force = false): Promise<SummaryParsed> {
  return cached<SummaryParsed>(
    `summary:${id}`,
    (v) => (v.box.game.status === "in" ? 20 : v.box.game.status === "pre" ? 1200 : 86400),
    () => fetchSummary(id),
    { force },
  );
}

export async function getBoxScore(id: string): Promise<BoxScore> {
  return (await getSummary(id)).box;
}

/* ───────────────────────── partidos del día ───────────────────────── */

export interface GamesPayload {
  date: string;
  updatedAt: string;
  oddsSource: "the-odds-api" | "espn";
  games: Game[];
}

async function attachOdds(games: Game[]) {
  const featured = await getFeaturedOdds();
  for (const g of games) {
    if (g.status !== "pre") continue;
    const hit = featured.find(
      (f) => lastWord(f.home) === lastWord(g.home.name) && lastWord(f.away) === lastWord(g.away.name),
    );
    if (hit) {
      g.odds = hit.odds;
      continue;
    }
    try {
      g.odds = (await getSummary(g.id)).odds;
    } catch {
      g.odds = null;
    }
  }
  // Mejor pick con valor real de cada partido (mercados de juego, sin inventar cuotas).
  try {
    const league = await getLeague();
    await pool(games.filter((g) => g.status === "pre"), 6, async (g) => {
      try {
        const items = await gameMarketOpportunities(g, league);
        g.bestPick = selectTopPicks(items, 1)[0] ?? null;
      } catch {
        g.bestPick = null;
      }
    });
  } catch (e) {
    console.error("[games] no se pudo calcular mejor pick", e);
  }
}

export async function getGames(date: string, force = false): Promise<GamesPayload> {
  return cached<GamesPayload>(
    `games:${date}`,
    (v) =>
      v.games.some((g) => g.status === "in")
        ? 20
        : v.games.some((g) => g.status === "pre")
          ? 120
          : date >= todayET(-1)
            ? 300
            : 21600,
    async () => {
      const games = await fetchScoreboard(date);
      await attachOdds(games);
      return {
        date,
        updatedAt: new Date().toISOString(),
        oddsSource: oddsEnabled() ? "the-odds-api" : "espn",
        games,
      };
    },
    { force },
  );
}

/* ───────────────────────── jugadores ───────────────────────── */

const getPlayerLog = (id: string, force = false) =>
  cached<LogGame[]>(`plog:${id}`, 1800, () => fetchGameLog(id), { force });

const getPlayerInfo = (id: string) =>
  cached<PlayerInfo>(`pinfo:${id}`, 86400, () => fetchPlayerInfo(id));

function averages(games: LogGame[]) {
  const g = games.filter((x) => (x.min ?? 0) > 0);
  const m = (k: keyof LogGame) => {
    const v = g.map((x) => x[k]).filter((x): x is number => typeof x === "number");
    return v.length ? round(mean(v), 1) : null;
  };
  const sum = (k: keyof LogGame) =>
    g.reduce((a, x) => a + (typeof x[k] === "number" ? (x[k] as number) : 0), 0);
  const pct = (a: number, b: number) => (b ? round((a / b) * 100, 1) : null);
  return {
    n: g.length,
    min: m("min"), pts: m("pts"), reb: m("reb"), ast: m("ast"),
    stl: m("stl"), blk: m("blk"), tov: m("tov"), tpm: m("tpm"),
    fgPct: pct(sum("fgm"), sum("fga")),
    tpPct: pct(sum("tpm"), sum("tpa")),
    ftPct: pct(sum("ftm"), sum("fta")),
    pm: m("pm"),
  };
}

export async function getPlayer(id: string) {
  const [info, log] = await Promise.all([getPlayerInfo(id), getPlayerLog(id)]);
  const played = log.filter((g) => (g.min ?? 0) > 0);

  // +/- no viene en el game log: se toma del box score de los últimos 10 partidos.
  const last10 = played.slice(0, 10);
  await pool(last10, 5, async (g) => {
    const box = (await getSummary(g.eventId)).box;
    for (const t of box.teams) {
      const p = t.players.find((x) => x.id === id);
      if (p) g.pm = p.pm;
    }
  });

  const pra = (g: LogGame) => (g.pts ?? 0) + (g.reb ?? 0) + (g.ast ?? 0);
  const seasonPra = mean(played.map(pra));
  const l5Pra = mean(played.slice(0, 5).map(pra));
  const trend = trendFromAverages(l5Pra, seasonPra, played.slice(0, 10).map(pra));
  const season = averages(played);
  const l5 = averages(played.slice(0, 5));
  const l10 = averages(played.slice(0, 10));
  return {
    player: info,
    season,
    l5,
    l10,
    trend: { ...trend, metric: "PTS+REB+AST", season: round(seasonPra, 1), l5: round(l5Pra, 1) },
    games: played,
    chart: [...played.slice(0, 15)].reverse().map((g) => ({
      date: g.date, opp: g.opp, home: g.home, pts: g.pts, reb: g.reb, ast: g.ast,
    })),
  };
}

/* ───────────────────────── equipos / liga ───────────────────────── */

interface League {
  teams: Record<string, TeamForm>;
  avgPts: number;
}

export async function getLeague(force = false): Promise<League> {
  return cached<League>(
    "league:forms",
    7200,
    async () => {
      const ids = await cached<string[]>("teams:ids", 86400, fetchTeamIds);
      const res = await pool(ids, 8, (id) => fetchTeamResults(id));
      const base: Omit<TeamForm, "offRank" | "defRank">[] = [];
      for (const r of res) {
        if (r.status !== "fulfilled") continue;
        const f = buildForm(r.value.id, r.value.abbr, r.value.name, r.value.games);
        if (f) base.push(f);
      }
      const byOff = [...base].sort((a, b) => b.offB - a.offB).map((t) => t.id);
      const byDef = [...base].sort((a, b) => a.defB - b.defB).map((t) => t.id);
      const teams: Record<string, TeamForm> = {};
      for (const t of base) {
        teams[t.id] = { ...t, offRank: byOff.indexOf(t.id) + 1, defRank: byDef.indexOf(t.id) + 1 };
      }
      return { teams, avgPts: mean(base.map((t) => t.offB)) || 114 };
    },
    { force },
  );
}

/* ───────────────────────── oportunidades de apuesta ───────────────────────── */

const MARKET_LABEL: Record<StatKey, string> = {
  pts: "Puntos",
  reb: "Rebotes",
  ast: "Asistencias",
  tpm: "3PM",
  pra: "PRA",
};
const MARKET_STAT: Record<PropLine["market"], StatKey> = {
  points: "pts",
  rebounds: "reb",
  assists: "ast",
  threes: "tpm",
  pra: "pra",
};
const MARKET_ORDER: PropLine["market"][] = ["points", "rebounds", "assists", "threes", "pra"];
const MIN_AVG: Record<StatKey, number> = { pts: 10, reb: 4, ast: 3, tpm: 1, pra: 15 };
const fmtOdds = (o: number | null) => (o ? o.toFixed(2) : "—");
const rankTxt = (r: number) => `${r}º de 30`;

function valueText(edge: number | null, odds: number | null, implied: number | null) {
  if (odds === null || edge === null) {
    return "Sin cuota real disponible: se muestra la cuota justa del modelo como referencia.";
  }
  return edge > 0
    ? `La cuota ${odds.toFixed(2)} implica ${implied}% y el modelo estima más → valor esperado +${edge}%.`
    : `La cuota ${odds.toFixed(2)} implica ${implied}%: no hay valor frente a la casa (EV ${edge}%).`;
}

interface PropCandidate {
  playerId: string;
  name: string;
  teamId: string;
  stat: StatKey;
  line: number;
  over: number | null;
  under: number | null;
  devigOver: number | null;
  devigUnder: number | null;
  book: string;
}

const restFact = (label: string, days: number | null) =>
  days === null ? `Descanso de ${label}: sin dato` : `Descanso de ${label}: ${days} ${days === 1 ? "día" : "días"}`;

/** Mercados del partido (ganador, hándicap y total) con cuotas reales y probabilidades sin vig. */
async function gameMarketOpportunities(g: Game, league: League): Promise<Opportunity[]> {
  const out: Opportunity[] = [];
  const home = league.teams[g.home.id];
  const away = league.teams[g.away.id];
  if (!home || !away) return out;
  const pred = predictGame(home, away);
  const matchup = `${g.away.abbr} @ ${g.home.abbr}`;
  const o = g.odds;
  const book = o ? o.book : "—";
  const common = { gameId: g.id, matchup, startTime: g.startTime };
  const win = winProbabilities(o);
  const restHome = restDays(home.lastDate, g.startTime);
  const restAway = restDays(away.lastDate, g.startTime);
  const teamFacts = [
    `Últimos 5: ${g.home.abbr} ${home.rec5} · ${g.away.abbr} ${away.rec5}`,
    `Promedio de temporada: ${g.home.abbr} ${round(home.offB)} anota / ${round(home.defB)} permite · ${g.away.abbr} ${round(away.offB)} anota / ${round(away.defB)} permite`,
    `Defensa rival: ${g.home.abbr} ${rankTxt(home.defRank)} · ${g.away.abbr} ${rankTxt(away.defRank)}`,
    `Localía: ${g.home.abbr} en casa (ventaja histórica +${HOME_ADV} pts de margen)`,
    restFact(g.home.abbr, restHome),
    restFact(g.away.abbr, restAway),
  ];

  // Moneyline: % de victoria sin margen de la casa.
  const pHomeModel = probHomeWin(pred.margin);
  const pHome = shrink(pHomeModel, win ? win.home / 100 : null);
  const homeFav = pHome >= 0.5;
  const side = homeFav ? g.home : g.away;
  const opp = homeFav ? away : home;
  const sideOdds = o ? (homeFav ? o.moneyline.home : o.moneyline.away) : null;
  const pSide = homeFav ? pHome : 1 - pHome;
  const mlOpp = makeOpp(
    {
      id: `${g.id}:ml`, kind: "moneyline", market: "Ganador (Moneyline)", pick: `${side.name} gana`,
      line: null, book: win?.book ?? book, teamSide: homeFav ? "home" : "away", ...common,
      marketProbability: win ? (homeFav ? win.home : win.away) : null,
      facts: teamFacts,
      explanation: "",
    },
    pSide,
    sideOdds,
  );
  mlOpp.explanation = `Puntos esperados: ${g.home.abbr} ${round(pred.expHome)} – ${g.away.abbr} ${round(pred.expAway)} (ataque propio y defensa rival ponderados L5/L10/temporada, localía +1.25). Defensa de ${opp.abbr}: ${rankTxt(opp.defRank)} (permite ${round(opp.defB)}). ${valueText(mlOpp.edge, sideOdds, mlOpp.implied)}`;
  if (o && (o.moneyline.home || o.moneyline.away)) out.push(mlOpp);

  // Hándicap (spread): mejor precio y vig eliminado sobre la línea de consenso.
  if (o?.spread) {
    const s = o.spread;
    const rows = (o.books?.length ? o.books : [{ book: o.book, spread: s }])
      .filter((b) => b.spread && Math.abs(b.spread.home - s.home) < 0.001)
      .map((b) => ({
        book: b.book, line: b.spread!.home,
        over: b.spread!.homePrice, under: b.spread!.awayPrice,
      }));
    const cons = consensusOnLine(rows);
    const pCoverModel = probHomeCover(pred.margin, s.home);
    const pCoverMkt = cons?.devig ? cons.devig.over / 100 : noVig(s.homePrice, s.awayPrice);
    const pCover = shrink(pCoverModel, pCoverMkt);
    const homeSide = pCover >= 0.5;
    const line = homeSide ? s.home : -s.home;
    const team = homeSide ? g.home : g.away;
    const price = homeSide ? cons?.bestOver?.price ?? s.homePrice : cons?.bestUnder?.price ?? s.awayPrice;
    const priceBook = homeSide ? cons?.bestOver?.book ?? book : cons?.bestUnder?.book ?? book;
    const p = homeSide ? pCover : 1 - pCover;
    const marketP = cons?.devig ? (homeSide ? cons.devig.over : cons.devig.under) : null;
    const opp2 = makeOpp(
      {
        id: `${g.id}:spread`, kind: "spread", market: "Hándicap (Spread)",
        pick: `${team.abbr} ${line > 0 ? "+" : ""}${line}`, line, book: priceBook,
        teamSide: homeSide ? "home" : "away", ...common,
        marketProbability: marketP,
        facts: teamFacts,
        explanation: "",
      },
      p,
      price ?? null,
    );
    opp2.explanation = `Margen esperado del modelo: ${g.home.abbr} ${pred.margin >= 0 ? "+" : ""}${round(pred.margin)} vs línea ${s.home > 0 ? "+" : ""}${s.home}. ${teamFacts[0]}. ${teamFacts[2]}. ${valueText(opp2.edge, price ?? null, opp2.implied)}`;
    out.push(opp2);
  }

  // Total de puntos: mejor precio y vig eliminado sobre la línea de consenso.
  if (o?.total) {
    const t = o.total;
    const rows = (o.books?.length ? o.books : [{ book: o.book, total: t }])
      .filter((b) => b.total && Math.abs(b.total.line - t.line) < 0.001)
      .map((b) => ({
        book: b.book, line: b.total!.line,
        over: b.total!.over, under: b.total!.under,
      }));
    const cons = consensusOnLine(rows);
    const pOverModel = probOver(pred.total, t.line);
    const pOverMkt = cons?.devig ? cons.devig.over / 100 : noVig(t.over, t.under);
    const pOv = shrink(pOverModel, pOverMkt);
    const over = pOv >= 0.5;
    const price = over ? cons?.bestOver?.price ?? t.over : cons?.bestUnder?.price ?? t.under;
    const priceBook = over ? cons?.bestOver?.book ?? book : cons?.bestUnder?.book ?? book;
    const p = over ? pOv : 1 - pOv;
    const marketP = cons?.devig ? (over ? cons.devig.over : cons.devig.under) : null;
    const opp3 = makeOpp(
      {
        id: `${g.id}:total`, kind: "total", market: "Total de puntos",
        pick: `${over ? "Más de" : "Menos de"} ${t.line}`, line: t.line, book: priceBook, ...common,
        marketProbability: marketP,
        facts: [
          ...teamFacts,
          `Ritmo L5: ${g.home.abbr} ${round(home.off5)} PPJ · ${g.away.abbr} ${round(away.off5)} PPJ`,
        ],
        explanation: "",
      },
      p,
      price ?? null,
    );
    opp3.explanation = `Total proyectado ${round(pred.total)} vs línea ${t.line}. Ritmo ofensivo: ${g.home.abbr} ${round(home.off5)} PPJ y ${g.away.abbr} ${round(away.off5)} PPJ en los últimos 5; defensas ${rankTxt(home.defRank)} (${g.home.abbr}) y ${rankTxt(away.defRank)} (${g.away.abbr}). ${valueText(opp3.edge, price ?? null, opp3.implied)}`;
    out.push(opp3);
  }

  return out;
}

async function gameBets(g: Game, league: League): Promise<Opportunity[]> {
  const out = await gameMarketOpportunities(g, league);
  const home = league.teams[g.home.id];
  const away = league.teams[g.away.id];
  if (!home || !away) return out;
  const matchup = `${g.away.abbr} @ ${g.home.abbr}`;
  const common = { gameId: g.id, matchup, startTime: g.startTime };
  const cands: PropCandidate[] = [];
  const realProps = propsEnabled() && g.odds?.source === "the-odds-api" && g.odds.eventId;

  if (realProps) {
    const props = await getPlayerProps(g.odds!.eventId!);
    const rosters = await Promise.all(
      [g.home.id, g.away.id].map(async (tid) => ({
        tid,
        list: await cached(`roster:${tid}`, 86400, () => fetchRoster(tid)),
      })),
    );
    const byName = new Map<string, { id: string; tid: string }>();
    for (const r of rosters) for (const p of r.list) byName.set(normName(p.name), { id: p.id, tid: r.tid });
    const top = [...props]
      .filter((p) => p.market === "points")
      .sort((a, b) => b.line - a.line)
      .slice(0, 12)
      .map((p) => normName(p.player));
    for (const p of props) {
      const key = normName(p.player);
      if (!top.includes(key)) continue;
      const hit = byName.get(key);
      if (!hit) continue;
      cands.push({
        playerId: hit.id, name: p.player, teamId: hit.tid, stat: MARKET_STAT[p.market],
        line: p.line, over: p.over, under: p.under,
        devigOver: p.devigOver ?? null, devigUnder: p.devigUnder ?? null,
        book: p.book,
      });
    }
  } else {
    const seen = new Set<string>();
    for (const l of g.leaders) {
      if (seen.has(l.athleteId)) continue;
      seen.add(l.athleteId);
      for (const stat of ["pts", "reb", "ast", "tpm", "pra"] as StatKey[]) {
        cands.push({
          playerId: l.athleteId, name: l.name, teamId: l.teamId, stat,
          line: NaN, over: null, under: null, devigOver: null, devigUnder: null,
          book: "Línea de referencia",
        });
      }
    }
  }

  // Lesiones reportadas por ESPN (solo datos reales del summary).
  let injuryByPlayer = new Map<string, InjuryReport>();
  try {
    const inj = (await getSummary(g.id)).box.injuries ?? [];
    injuryByPlayer = new Map(inj.map((i) => [i.playerId, i]));
  } catch { /* sin reporte de lesiones */ }

  const propRes = await pool(cands, 6, async (c) => {
    const log = await getPlayerLog(c.playerId);
    const played = log.filter((x) => (x.min ?? 0) > 0);
    if (played.length < 8) return null;
    let line = c.line;
    if (Number.isNaN(line)) {
      const avg = mean(played.map((x) => statValue(x, c.stat) ?? 0));
      if (avg < MIN_AVG[c.stat]) return null;
      line = Math.floor(avg) + 0.5;
    }
    const isHome = c.teamId === g.home.id;
    const oppTeam = isHome ? away : home;
    const factor = oppTeam.defB / league.avgPts;
    const est = propModel(log, c.stat, line, isHome, factor, g.startTime);
    if (!est) return null;
    const pOver = shrink(est.pOver, c.devigOver !== null ? c.devigOver / 100 : null);
    const isOver = pOver >= 0.5;
    const price = isOver ? c.over : c.under;
    const p = isOver ? pOver : 1 - pOver;
    const marketP = isOver ? c.devigOver : c.devigUnder;
    const label = MARKET_LABEL[c.stat];
    const inj = injuryByPlayer.get(c.playerId);
    const facts = [
      `${c.name}: últimos 5 ${round(est.l5)}, últimos 10 ${round(est.l10)}, temporada ${round(est.season)} (${label.toLowerCase()})`,
      `Proyección ponderada ${round(est.mu)} ± ${round(est.sd)} DE → P(Over ${line}) ${round(est.pOver * 100, 1)}% / P(Under) ${round(est.pUnder * 100, 1)}% (Normal)`,
      `Acertó el Over en ${Math.round(est.hit10 * est.n10)}/${est.n10} de sus últimos ${est.n10} partidos`,
      `Minutos: L5 ${round(est.minL5)} vs temporada ${round(est.minSeason)} (ajuste ${est.minAdj >= 1 ? "+" : ""}${round((est.minAdj - 1) * 100)}%)`,
      `${isHome ? "Juega de local" : "Juega de visitante"} (ajuste ${est.locAdj >= 0 ? "+" : ""}${round(est.locAdj)})`,
      `Defensa rival ${oppTeam.abbr}: ${rankTxt(oppTeam.defRank)} (permite ${round(oppTeam.defB)} PPJ, factor ${round(factor, 2)})`,
    ];
    if (est.restDays !== null) facts.push(`Descanso del jugador: ${est.restDays} ${est.restDays === 1 ? "día" : "días"}`);
    if (inj) facts.push(`Estado de lesión reportado: ${inj.status}${inj.detail ? ` (${inj.detail})` : ""}`);

    const opp4 = makeOpp(
      {
        id: `${g.id}:${c.playerId}:${c.stat}`, kind: "prop", market: `${label} del jugador`,
        pick: `${c.name} ${isOver ? "Más de" : "Menos de"} ${line} ${label.toLowerCase()}`,
        line, book: c.book, ...common, player: c.name, playerId: c.playerId,
        teamSide: isHome ? "home" : "away", stat: c.stat,
        marketProbability: marketP,
        facts,
        explanation: "",
      },
      p,
      price,
    );
    opp4.explanation = `${facts.join(". ")}. ${valueText(opp4.edge, price, opp4.implied)}`;
    return opp4;
  });
  for (const r of propRes) if (r.status === "fulfilled" && r.value) out.push(r.value);
  return out;
}

export interface BetsPayload {
  date: string;
  generatedAt: string;
  oddsSource: "the-odds-api" | "espn";
  propsMode: "real" | "referencia";
  gamesConsidered: number;
  items: Opportunity[];
}

export async function getBets(date: string, force = false): Promise<BetsPayload> {
  return cached<BetsPayload>(
    `bets:${date}`,
    600,
    async () => {
      const { games } = await getGames(date, force);
      const pre = games.filter((g) => g.status === "pre");
      const league = await getLeague(force);
      const items: Opportunity[] = [];
      for (const g of pre) {
        try {
          const gItems = await gameBets(g, league);
          items.push(...gItems);
          // Fase 5: guarda picks pre-partido con cuota real y EV > 0 para historial y seguimiento en vivo.
          await recordPicks(g, gItems);
        } catch (e) {
          console.error("[bets] error en", g.id, e);
        }
      }
      items.sort((a, b) => b.probability - a.probability);
      return {
        date,
        generatedAt: new Date().toISOString(),
        oddsSource: oddsEnabled() ? "the-odds-api" : "espn",
        propsMode: propsEnabled() ? "real" : "referencia",
        gamesConsidered: pre.length,
        items,
      };
    },
    { force },
  );
}

/** Apuestas y props de un único partido (nunca mezcla otros juegos). */
export async function getGameBets(gameId: string, date?: string, force = false): Promise<Opportunity[]> {
  const d = date ?? dateFromIso(await gameStartDate(gameId));
  return cached<Opportunity[]>(
    `gbets:${gameId}`,
    (v) => (v.length ? 600 : 300),
    async () => {
      const { games } = await getGames(d);
      const g = games.find((x) => x.id === gameId);
      if (!g || g.status !== "pre") return [];
      const league = await getLeague();
      try {
        const items = await gameBets(g, league);
        await recordPicks(g, items);
        return items.sort((a, b) => b.probability - a.probability);
      } catch (e) {
        console.error("[bets] error en", g.id, e);
        return [];
      }
    },
    { force },
  );
}

async function gameStartDate(gameId: string): Promise<string> {
  try {
    return (await getSummary(gameId)).box.game.startTime;
  } catch {
    return new Date().toISOString();
  }
}

function dateFromIso(iso: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(iso));
  const g = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${g("year")}${g("month")}${g("day")}`;
}

function logAverages(log: LogGame[]) {
  const played = log.filter((g) => (g.min ?? 0) > 0);
  const avg = (games: LogGame[]) => {
    const m = (k: "pts" | "reb" | "ast" | "tpm" | "tov" | "min") => {
      const vals = games.map((g) => g[k]).filter((x): x is number => typeof x === "number");
      return vals.length ? round(mean(vals), 1) : null;
    };
    return { pts: m("pts"), reb: m("reb"), ast: m("ast"), tpm: m("tpm"), tov: m("tov"), min: m("min") };
  };
  return { season: avg(played), l10: avg(played.slice(0, 10)), l5: avg(played.slice(0, 5)) };
}

/** Añade estado de lesión y promedios actualizados a los jugadores (especialmente antes del partido). */
async function enrichPlayers(box: BoxScore, injuries: InjuryReport[]): Promise<void> {
  const injMap = new Map(injuries.map((i) => [`${i.teamId}:${i.playerId}`, i]));
  for (const bt of box.teams) {
    for (const p of bt.players) {
      const inj = injMap.get(`${bt.team.id}:${p.id}`);
      if (inj) {
        p.availability = inj.status;
        p.injuryDetail = inj.detail || p.injuryDetail;
      }
    }
  }
  if (box.game.status !== "pre") return;
  // Antes del partido el box score suele venir vacío: se completa con roster + promedios.
  for (const bt of box.teams) {
    if (bt.players.length) continue;
    let roster: import("./espn").RosterPlayer[] = [];
    try {
      roster = await cached(`roster:${bt.team.id}`, 86400, () => fetchRoster(bt.team.id));
    } catch {
      continue;
    }
    const computed = await pool(roster.slice(0, 16), 8, async (r) => {
      try {
        const log = await getPlayerLog(r.id);
        return { id: r.id, ...logAverages(log) };
      } catch {
        return { id: r.id, season: {}, l10: {}, l5: {} };
      }
    });
    const byId = new Map(
      computed
        .filter((r): r is PromiseFulfilledResult<{ id: string; season: any; l10: any; l5: any }> => r.status === "fulfilled")
        .map((r) => [r.value.id, r.value]),
    );
    bt.players = roster.map((r): PlayerLine => {
      const inj = injMap.get(`${bt.team.id}:${r.id}`);
      const c = byId.get(r.id);
      const status = inj?.status ?? parseAvailability(r.injuryStatus) ?? "active";
      const out = status === "out" || status === "doubtful";
      return {
        id: r.id,
        name: r.name,
        pos: r.pos,
        jersey: r.jersey,
        headshot: r.headshot,
        starter: false,
        dnp: out,
        reason: inj?.detail ?? "",
        availability: status,
        injuryDetail: inj?.detail,
        seasonAvg: c?.season,
        l10Avg: c?.l10,
        l5Avg: c?.l5,
        min: null, pts: null, reb: null, ast: null, stl: null, blk: null, tov: null,
        fgm: null, fga: null, fgPct: null, tpm: null, tpa: null, tpPct: null,
        ftm: null, fta: null, ftPct: null, oreb: null, dreb: null, pf: null, pm: null,
      };
    }).sort((a, b) => Number(a.dnp) - Number(b.dnp) || (b.seasonAvg?.pts ?? 0) - (a.seasonAvg?.pts ?? 0));
  }
}

/** Detalle completo de un partido: marcador, jugadores por equipo, lesiones y apuestas de ese juego. */
export async function getGameDetail(id: string, force = false): Promise<GameDetail> {
  return cached<GameDetail>(
    `detail:${id}`,
    (v) => (v.game.status === "in" ? 20 : v.game.status === "pre" ? 120 : 3600),
    async () => {
      const summary = await getSummary(id, force);
      const box: BoxScore = { ...summary.box, odds: summary.box.odds ?? summary.odds };
      const injuries: InjuryReport[] = box.injuries ?? [];
      await enrichPlayers(box, injuries);
      const date = dateFromIso(box.game.startTime);
      const bets = box.game.status === "pre" ? await getGameBets(id, date) : [];
      return {
        ...box,
        injuries,
        updatedAt: new Date().toISOString(),
        bets,
        propsMode: propsEnabled() ? "real" : "referencia",
        oddsSource: oddsEnabled() ? "the-odds-api" : "espn",
      };
    },
    { force },
  );
}

/* ───────────────────────── estado / scheduler ───────────────────────── */

export async function markRefresh(info: Record<string, unknown>) {
  await setValue("meta:lastRefresh", { ...info, at: new Date().toISOString() });
}

export async function getStatus() {
  return {
    oddsKeyConfigured: oddsEnabled(),
    oddsSource: oddsEnabled() ? "The Odds API" : "ESPN (DraftKings) — sin ODDS_API_KEY",
    propsMode: propsEnabled() ? "cuotas reales (The Odds API)" : "líneas de referencia del modelo",
    quota: await getValue("meta:oddsQuota"),
    lastRefresh: await getValue("meta:lastRefresh"),
    cacheEntries: await cacheCount(),
    today: todayET(),
    blendWeights: { last5: 0.4, last10: 0.3, season: 0.3 },
  };
}

export { blend };
