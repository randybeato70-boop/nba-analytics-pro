export type Status = "pre" | "in" | "post";

export interface TeamLite {
  id: string;
  abbr: string;
  name: string;
  logo: string;
  score: number | null;
  record: string;
  linescores?: number[];
}

export interface BookOdds {
  book: string;
  moneyline: { home: number | null; away: number | null };
  spread: {
    home: number; // línea del local (ej. -4.5)
    homePrice: number | null;
    awayPrice: number | null;
  } | null;
  total: { line: number; over: number | null; under: number | null } | null;
}

export interface GameOdds {
  source: string; // "the-odds-api" | "espn"
  book: string;
  eventId?: string;
  moneyline: { home: number | null; away: number | null };
  spread: {
    home: number; // línea del local (ej. -4.5)
    homePrice: number | null;
    awayPrice: number | null;
  } | null;
  total: { line: number; over: number | null; under: number | null } | null;
  /** Cuotas por casa de apuestas para comparar (DraftKings, FanDuel, BetMGM, Caesars, Pinnacle…). */
  books?: BookOdds[];
  updatedAt: string;
}

export type AvailabilityStatus =
  | "active"
  | "questionable"
  | "probable"
  | "doubtful"
  | "out"
  | "dnp";

export interface InjuryReport {
  teamId: string;
  playerId: string;
  name: string;
  status: AvailabilityStatus;
  detail: string;
}

export interface Leader {
  teamId: string;
  cat: string;
  athleteId: string;
  name: string;
  value: number;
}

export interface Game {
  id: string;
  startTime: string;
  status: Status;
  statusText: string;
  clock: string;
  period: number;
  home: TeamLite;
  away: TeamLite;
  venue: string;
  leaders: Leader[];
  odds: GameOdds | null;
  /** Mejor pick con valor real (cuota y probabilidad estimada > implícita), si existe. */
  bestPick?: Opportunity | null;
}

export interface PlayerLine {
  id: string;
  name: string;
  pos: string;
  jersey: string;
  headshot: string;
  starter: boolean;
  dnp: boolean;
  reason: string;
  /** Estado reportado por ESPN (Out / Doubtful / Questionable / Probable / Active). */
  availability?: AvailabilityStatus;
  /** Detalle de la lesión o motivo de no jugar, si ESPN lo reporta. */
  injuryDetail?: string;
  /** Promedios de temporada / últimos 5 / últimos 10 (útiles antes del partido). */
  seasonAvg?: Partial<Pick<PlayerLine, "pts" | "reb" | "ast" | "tpm" | "tov" | "min">>;
  l5Avg?: Partial<Pick<PlayerLine, "pts" | "reb" | "ast" | "tpm" | "tov" | "min">>;
  l10Avg?: Partial<Pick<PlayerLine, "pts" | "reb" | "ast" | "tpm" | "tov" | "min">>;
  min: number | null;
  pts: number | null;
  reb: number | null;
  ast: number | null;
  stl: number | null;
  blk: number | null;
  tov: number | null;
  fgm: number | null;
  fga: number | null;
  fgPct: number | null;
  tpm: number | null;
  tpa: number | null;
  tpPct: number | null;
  ftm: number | null;
  fta: number | null;
  ftPct: number | null;
  oreb: number | null;
  dreb: number | null;
  pf: number | null;
  pm: number | null;
}

export interface BoxTeam {
  team: TeamLite;
  homeAway: "home" | "away";
  players: PlayerLine[];
  totals: Partial<PlayerLine>;
}

export interface BoxScore {
  game: {
    id: string;
    status: Status;
    statusText: string;
    startTime: string;
    venue: string;
  };
  teams: BoxTeam[];
  odds: GameOdds | null;
  injuries?: InjuryReport[];
  updatedAt?: string;
}

/** Respuesta completa de un partido: box score + disponibilidad + apuestas de ESE juego. */
export interface GameDetail extends BoxScore {
  bets: Opportunity[];
  propsMode: "real" | "referencia";
  oddsSource: "the-odds-api" | "espn";
}

export type PropMarket = "points" | "rebounds" | "assists" | "threes" | "pra";

export interface LogGame {
  eventId: string;
  date: string;
  opp: string;
  home: boolean;
  result: string;
  score: string;
  min: number | null;
  pts: number | null;
  reb: number | null;
  ast: number | null;
  stl: number | null;
  blk: number | null;
  tov: number | null;
  fgm: number | null;
  fga: number | null;
  fgPct: number | null;
  tpm: number | null;
  tpa: number | null;
  tpPct: number | null;
  ftm: number | null;
  fta: number | null;
  ftPct: number | null;
  pf: number | null;
  pm: number | null;
}

export type Confidence = "alta" | "media" | "baja";
export type PickSection =
  | "ganador"
  | "handicap"
  | "totales"
  | "puntos"
  | "rebotes"
  | "asistencias"
  | "triples";

export interface Opportunity {
  id: string;
  kind: "moneyline" | "spread" | "total" | "prop";
  market: string;
  pick: string;
  gameId: string;
  matchup: string;
  startTime: string;
  player?: string;
  playerId?: string;
  teamSide?: "home" | "away";
  stat?: "pts" | "reb" | "ast" | "tpm" | "pra";
  line: number | null;
  odds: number | null; // cuota decimal
  book: string;
  hasRealOdds: boolean;
  probability: number; // 0-100 (estimada, sin vig cuando hay cuotas)
  marketProbability: number | null; // % según cuotas (sin vig)
  implied: number | null; // % implícito de la cuota (con vig)
  fairOdds: number;
  edge: number | null; // EV en % (p*cuota-1)
  value: boolean;
  risk: "bajo" | "medio" | "alto";
  confidence: Confidence;
  section: PickSection;
  explanation: string;
  /** Detalles concretos para el "Por qué" (datos reales, sin inventar). */
  facts?: string[];
}

/** Probabilidad de victoria de cada equipo según cuotas (sin vig), por partido. */
export interface GameWinProb {
  home: number;
  away: number;
  book: string;
  source: "the-odds-api" | "espn";
}
