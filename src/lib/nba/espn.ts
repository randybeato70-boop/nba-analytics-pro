/* eslint-disable @typescript-eslint/no-explicit-any */
import { getJson } from "./http";
import { americanToDecimal, num } from "./stats";
import type {
  BoxScore,
  BoxTeam,
  Game,
  GameOdds,
  AvailabilityStatus,
  BookOdds,
  InjuryReport,
  Leader,
  LogGame,
  PlayerLine,
  Status,
  TeamLite,
} from "./types";

const SITE = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba";
const WEB = "https://site.web.api.espn.com/apis/common/v3/sports/basketball/nba";

export const logoUrl = (abbr: string) =>
  `https://a.espncdn.com/i/teamlogos/nba/500/${abbr.toLowerCase()}.png`;

function teamLite(c: any): TeamLite {
  const t = c.team ?? {};
  const rec = Array.isArray(c.records)
    ? c.records.find((r: any) => r.type === "total")?.summary
    : Array.isArray(c.record)
      ? c.record.find((r: any) => r.type === "total")?.summary
      : "";
  return {
    id: String(t.id ?? c.id),
    abbr: t.abbreviation ?? "",
    name: t.displayName ?? t.name ?? "",
    logo: logoUrl(t.abbreviation ?? "nba"),
    score: c.score !== undefined && c.score !== "" ? num(c.score?.displayValue ?? c.score) : null,
    record: rec ?? "",
    linescores: Array.isArray(c.linescores)
      ? c.linescores.map((l: any) => Number(l.displayValue ?? l.value ?? 0))
      : [],
  };
}

export async function fetchScoreboard(date: string): Promise<Game[]> {
  const { data } = await getJson(`${SITE}/scoreboard?dates=${date}&limit=50`);
  return (data.events ?? []).map((e: any): Game => {
    const comp = e.competitions[0];
    const home = comp.competitors.find((c: any) => c.homeAway === "home");
    const away = comp.competitors.find((c: any) => c.homeAway === "away");
    const st = e.status ?? comp.status;
    const leaders: Leader[] = [];
    for (const c of comp.competitors) {
      for (const cat of c.leaders ?? []) {
        const l = cat.leaders?.[0];
        if (l?.athlete?.id) {
          leaders.push({
            teamId: String(c.team?.id ?? c.id),
            cat: cat.name,
            athleteId: String(l.athlete.id),
            name: l.athlete.displayName ?? l.athlete.fullName,
            value: Number(l.value ?? 0),
          });
        }
      }
    }
    return {
      id: String(e.id),
      startTime: e.date,
      status: st.type.state as Status,
      statusText: st.type.shortDetail ?? st.type.detail ?? "",
      clock: st.displayClock ?? "",
      period: st.period ?? 0,
      home: teamLite(home),
      away: teamLite(away),
      venue: comp.venue?.fullName ?? "",
      leaders,
      odds: null,
    };
  });
}

function bookFromPickcenter(o: any): BookOdds | null {
  const home = o.homeTeamOdds ?? {};
  const away = o.awayTeamOdds ?? {};
  const spreadHome = num(o.spread);
  const total = num(o.overUnder);
  const moneyline = {
    home: americanToDecimal(home.moneyLine),
    away: americanToDecimal(away.moneyLine),
  };
  const spread =
    spreadHome === null
      ? null
      : {
          home: spreadHome,
          homePrice: americanToDecimal(home.spreadOdds),
          awayPrice: americanToDecimal(away.spreadOdds),
        };
  const tot =
    total === null
      ? null
      : {
          line: total,
          over: americanToDecimal(o.overOdds),
          under: americanToDecimal(o.underOdds),
        };
  if (!moneyline.home && !moneyline.away && !spread && !tot) return null;
  return {
    book: o.provider?.name ?? "ESPN BET",
    moneyline,
    spread,
    total: tot,
  };
}

function parseOddsFromPickcenter(pc: any): GameOdds | null {
  const list: any[] = Array.isArray(pc) ? pc : pc ? [pc] : [];
  const books = list
    .filter((x: any) => x.spread !== undefined || x.homeTeamOdds)
    .map(bookFromPickcenter)
    .filter((x: BookOdds | null): x is BookOdds => x !== null);
  if (!books.length) return null;
  const o = list.find((x: any) => x.spread !== undefined || x.homeTeamOdds);
  return {
    source: "espn",
    eventId: undefined,
    ...books[0],
    books,
    updatedAt: new Date().toISOString(),
  };
}

/** Normaliza textos de disponibilidad de ESPN (Out, Doubtful, Questionable…). */
export function parseAvailability(raw: unknown): AvailabilityStatus | undefined {
  const s = String(raw ?? "").toLowerCase().trim();
  if (!s) return undefined;
  if (/\b(out|injured reserve|ir|suspended)\b/.test(s)) return "out";
  if (/\bdoubtful\b/.test(s)) return "doubtful";
  if (/\bquestionable\b|\bgtd\b|\bgame ?time decision\b/.test(s)) return "questionable";
  if (/\bprobable\b/.test(s)) return "probable";
  if (/\b(active|playing|available)\b/.test(s)) return "active";
  if (/\bdnp\b|did not play/.test(s)) return "dnp";
  return undefined;
}

/** Extrae el reporte de lesiones del summary de ESPN (s.injuries). */
export function parseInjuries(data: any): InjuryReport[] {
  const groups: any[] = Array.isArray(data?.injuries) ? data.injuries : [];
  const out: InjuryReport[] = [];
  const seen = new Set<string>();
  for (const g of groups) {
    const teamId = String(g?.team?.id ?? g?.teamId ?? "");
    const entries: any[] = Array.isArray(g?.injuries)
      ? g.injuries
      : Array.isArray(g?.athletes)
        ? g.athletes
        : [];
    for (const e of entries) {
      const a = e?.athlete ?? e;
      const playerId = String(a?.id ?? e?.id ?? "");
      if (!playerId || seen.has(`${teamId}:${playerId}`)) continue;
      const rawStatus = e?.status ?? e?.injuryStatus ?? e?.type ?? "";
      const status =
        parseAvailability(rawStatus) ??
        (e?.details ? parseAvailability(e.details) : undefined) ??
        "questionable";
      if (status === "active" || status === "probable") continue;
      seen.add(`${teamId}:${playerId}`);
      out.push({
        teamId,
        playerId,
        name: a?.displayName ?? a?.fullName ?? "",
        status,
        detail: e?.details ?? e?.description ?? e?.injury?.details ?? "",
      });
    }
  }
  return out;
}

const KEYMAP = {
  min: "minutes",
  pts: "points",
  reb: "rebounds",
  ast: "assists",
  tov: "turnovers",
  stl: "steals",
  blk: "blocks",
  oreb: "offensiveRebounds",
  dreb: "defensiveRebounds",
  pf: "fouls",
  pm: "plusMinus",
} as const;

function split(s: string | undefined): [number | null, number | null] {
  if (!s || !s.includes("-")) return [null, null];
  const [a, b] = s.split("-");
  return [num(a), num(b)];
}
const pct = (m: number | null, a: number | null) =>
  m === null || a === null ? null : a === 0 ? 0 : Math.round((m / a) * 1000) / 10;

function emptyLine(): Omit<PlayerLine, "id" | "name" | "pos" | "jersey" | "headshot" | "starter" | "dnp" | "reason"> {
  return {
    min: null, pts: null, reb: null, ast: null, stl: null, blk: null, tov: null,
    fgm: null, fga: null, fgPct: null, tpm: null, tpa: null, tpPct: null,
    ftm: null, fta: null, ftPct: null, oreb: null, dreb: null, pf: null, pm: null,
  };
}

export interface SummaryParsed {
  box: BoxScore;
  odds: GameOdds | null;
}

export async function fetchSummary(eventId: string): Promise<SummaryParsed> {
  const { data: s } = await getJson(`${SITE}/summary?event=${eventId}`);
  const comp = s.header?.competitions?.[0] ?? {};
  const state: Status = comp.status?.type?.state ?? "pre";
  const headerTeams: Record<string, { c: any; lite: TeamLite }> = {};
  for (const c of comp.competitors ?? []) {
    headerTeams[String(c.team.id)] = { c, lite: teamLite(c) };
  }

  const injuries = parseInjuries(s);
  const injByPlayer = new Map(injuries.map((i) => [`${i.teamId}:${i.playerId}`, i]));
  const teams: BoxTeam[] = [];
  for (const tp of s.boxscore?.players ?? []) {
    const tid = String(tp.team.id);
    const h = headerTeams[tid];
    const lite: TeamLite = h?.lite ?? {
      id: tid, abbr: tp.team.abbreviation, name: tp.team.displayName,
      logo: logoUrl(tp.team.abbreviation), score: null, record: "",
    };
    const block = tp.statistics?.[0];
    const keys: string[] = block?.keys ?? [];
    const players: PlayerLine[] = (block?.athletes ?? []).map((a: any) => {
      const get = (k: string) => {
        const i = keys.indexOf(k);
        return i >= 0 ? a.stats?.[i] : undefined;
      };
      const [fgm, fga] = split(get("fieldGoalsMade-fieldGoalsAttempted"));
      const [tpm, tpa] = split(get("threePointFieldGoalsMade-threePointFieldGoalsAttempted"));
      const [ftm, fta] = split(get("freeThrowsMade-freeThrowsAttempted"));
      const dnp = !!a.didNotPlay || !a.stats?.length;
      const playerId = String(a.athlete.id);
      const inj = injByPlayer.get(`${tid}:${playerId}`);
      const reason = a.reason ?? inj?.detail ?? "";
      const base = emptyLine();
      const line: PlayerLine = {
        id: playerId,
        name: a.athlete.displayName,
        pos: a.athlete.position?.abbreviation ?? "",
        jersey: a.athlete.jersey ?? "",
        headshot: a.athlete.headshot?.href ?? "",
        starter: !!a.starter,
        dnp,
        reason,
        availability: inj?.status ?? (dnp ? parseAvailability(reason) ?? "dnp" : undefined),
        injuryDetail: inj?.detail || (dnp && reason && !/dnp/i.test(reason) ? reason : undefined),
        ...base,
      };
      if (!dnp) {
        line.min = num(get(KEYMAP.min));
        line.pts = num(get(KEYMAP.pts));
        line.reb = num(get(KEYMAP.reb));
        line.ast = num(get(KEYMAP.ast));
        line.stl = num(get(KEYMAP.stl));
        line.blk = num(get(KEYMAP.blk));
        line.tov = num(get(KEYMAP.tov));
        line.oreb = num(get(KEYMAP.oreb));
        line.dreb = num(get(KEYMAP.dreb));
        line.pf = num(get(KEYMAP.pf));
        line.pm = num(get(KEYMAP.pm));
        line.fgm = fgm; line.fga = fga; line.fgPct = pct(fgm, fga);
        line.tpm = tpm; line.tpa = tpa; line.tpPct = pct(tpm, tpa);
        line.ftm = ftm; line.fta = fta; line.ftPct = pct(ftm, fta);
      }
      return line;
    });
    // Orden: titulares primero, luego por minutos.
    players.sort(
      (x, y) =>
        Number(y.starter) - Number(x.starter) ||
        (y.min ?? -1) - (x.min ?? -1),
    );
    const played = players.filter((p) => !p.dnp);
    const sum = (k: keyof PlayerLine) =>
      played.reduce((acc, p) => acc + (Number(p[k]) || 0), 0);
    const totals = {
      min: null,
      pts: sum("pts"), reb: sum("reb"), ast: sum("ast"), stl: sum("stl"),
      blk: sum("blk"), tov: sum("tov"), fgm: sum("fgm"), fga: sum("fga"),
      tpm: sum("tpm"), tpa: sum("tpa"), ftm: sum("ftm"), fta: sum("fta"),
      oreb: sum("oreb"), dreb: sum("dreb"), pf: sum("pf"),
      fgPct: pct(sum("fgm"), sum("fga")),
      tpPct: pct(sum("tpm"), sum("tpa")),
      ftPct: pct(sum("ftm"), sum("fta")),
    };
    teams.push({
      team: lite,
      homeAway: h?.c?.homeAway === "home" ? "home" : "away",
      players,
      totals,
    });
  }
  // Local primero
  teams.sort((a, b) => (a.homeAway === "home" ? -1 : 1) - (b.homeAway === "home" ? -1 : 1));

  // Equipos aunque aún no haya box score (partido por jugar)
  if (!teams.length) {
    for (const c of comp.competitors ?? []) {
      teams.push({
        team: teamLite(c),
        homeAway: c.homeAway === "home" ? "home" : "away",
        players: [],
        totals: {},
      });
    }
    teams.sort((a, b) => (a.homeAway === "home" ? -1 : 1) - (b.homeAway === "home" ? -1 : 1));
  }

  const odds = parseOddsFromPickcenter(s.pickcenter);
  return {
    box: {
      game: {
        id: String(eventId),
        status: state,
        statusText: comp.status?.type?.detail ?? "",
        startTime: comp.date ?? s.header?.competitions?.[0]?.date ?? "",
        venue: s.gameInfo?.venue?.fullName ?? "",
      },
      teams,
      odds,
      injuries,
      updatedAt: new Date().toISOString(),
    },
    odds,
  };
}

export interface PlayerInfo {
  id: string;
  name: string;
  pos: string;
  jersey: string;
  headshot: string;
  teamId: string;
  teamAbbr: string;
  teamName: string;
  teamLogo: string;
}

export async function fetchPlayerInfo(id: string): Promise<PlayerInfo> {
  const { data } = await getJson(`${WEB}/athletes/${id}`);
  const a = data.athlete ?? {};
  return {
    id: String(id),
    name: a.displayName ?? "Jugador",
    pos: a.position?.abbreviation ?? "",
    jersey: a.jersey ?? "",
    headshot: a.headshot?.href ?? `https://a.espncdn.com/i/headshots/nba/players/full/${id}.png`,
    teamId: String(a.team?.id ?? ""),
    teamAbbr: a.team?.abbreviation ?? "",
    teamName: a.team?.displayName ?? "",
    teamLogo: a.team?.abbreviation ? logoUrl(a.team.abbreviation) : "",
  };
}

/** Game log de temporada (sin pretemporada), más reciente primero. */
export async function fetchGameLog(id: string): Promise<LogGame[]> {
  const { data } = await getJson(`${WEB}/athletes/${id}/gamelog`);
  const names: string[] = data.names ?? [];
  const idx = (k: string) => names.indexOf(k);
  const meta: Record<string, any> = data.events ?? {};
  const out: LogGame[] = [];
  const seen = new Set<string>();
  for (const st of data.seasonTypes ?? []) {
    if (/pre/i.test(st.displayName ?? "")) continue;
    for (const cat of st.categories ?? []) {
      for (const ev of cat.events ?? []) {
        if (seen.has(ev.eventId)) continue;
        seen.add(ev.eventId);
        const m = meta[ev.eventId];
        if (!m) continue;
        const g = (k: string) => ev.stats?.[idx(k)];
        const [fgm, fga] = split(g("fieldGoalsMade-fieldGoalsAttempted"));
        const [tpm, tpa] = split(g("threePointFieldGoalsMade-threePointFieldGoalsAttempted"));
        const [ftm, fta] = split(g("freeThrowsMade-freeThrowsAttempted"));
        out.push({
          eventId: String(ev.eventId),
          date: m.gameDate,
          opp: m.opponent?.abbreviation ?? "",
          home: m.atVs === "vs",
          result: m.gameResult ?? "",
          score: m.score ?? "",
          min: num(g("minutes")),
          pts: num(g("points")),
          reb: num(g("totalRebounds")),
          ast: num(g("assists")),
          stl: num(g("steals")),
          blk: num(g("blocks")),
          tov: num(g("turnovers")),
          fgm, fga, fgPct: num(g("fieldGoalPct")),
          tpm, tpa, tpPct: num(g("threePointPct")),
          ftm, fta, ftPct: num(g("freeThrowPct")),
          pf: num(g("fouls")),
          pm: null,
        });
      }
    }
  }
  out.sort((a, b) => (a.date < b.date ? 1 : -1));
  return out;
}

export interface TeamGameRes {
  date: string;
  home: boolean;
  pf: number;
  pa: number;
  oppId: string;
}

export async function fetchTeamResults(teamId: string): Promise<{ id: string; abbr: string; name: string; games: TeamGameRes[] }> {
  const { data } = await getJson(`${SITE}/teams/${teamId}/schedule`);
  const games: TeamGameRes[] = [];
  for (const e of data.events ?? []) {
    const c = e.competitions?.[0];
    if (!c?.status?.type?.completed) continue;
    if (e.seasonType && ![2, 3].includes(Number(e.seasonType.type))) continue;
    const me = c.competitors.find((x: any) => String(x.team.id) === String(teamId));
    const op = c.competitors.find((x: any) => String(x.team.id) !== String(teamId));
    const pf = num(me?.score?.value ?? me?.score);
    const pa = num(op?.score?.value ?? op?.score);
    if (pf === null || pa === null) continue;
    games.push({ date: e.date, home: me.homeAway === "home", pf, pa, oppId: String(op.team.id) });
  }
  games.sort((a, b) => (a.date < b.date ? 1 : -1));
  return {
    id: String(teamId),
    abbr: data.team?.abbreviation ?? "",
    name: data.team?.displayName ?? "",
    games,
  };
}

export async function fetchTeamIds(): Promise<string[]> {
  const { data } = await getJson(`${SITE}/teams`);
  const teams = data.sports?.[0]?.leagues?.[0]?.teams ?? [];
  return teams.map((t: any) => String(t.team.id));
}

export interface RosterPlayer {
  id: string;
  name: string;
  pos: string;
  jersey: string;
  headshot: string;
  injuryStatus: string;
}

export async function fetchRoster(teamId: string): Promise<RosterPlayer[]> {
  const { data } = await getJson(`${SITE}/teams/${teamId}/roster`);
  const list: any[] = Array.isArray(data.athletes)
    ? data.athletes.flatMap((x: any) => (x.items ? x.items : [x]))
    : [];
  return list.map((a) => ({
    id: String(a.id),
    name: a.displayName ?? a.fullName,
    pos: a.position?.abbreviation ?? "",
    jersey: a.jersey ?? "",
    headshot: a.headshot?.href ?? "",
    injuryStatus: a.injuries?.[0]?.status ?? "",
  }));
}
