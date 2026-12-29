import { getBets, getGames, getLeague, markRefresh, todayET } from "./service";

const g = globalThis as typeof globalThis & { __nbaScheduler?: boolean };

/**
 * Scheduler en proceso (equivalente al APScheduler de la versión Python).
 * - cada 30 s: marcadores del día (la caché limita las llamadas reales: 25 s en vivo, 2 min por jugar)
 * - cada 5 min: calendario de mañana, forma de equipos y oportunidades de apuesta
 * Las cuotas de The Odds API tienen su propio TTL (ODDS_TTL_MINUTES) para proteger la cuota mensual.
 */
export function startScheduler() {
  if (g.__nbaScheduler) return;
  g.__nbaScheduler = true;
  let tick = 0;

  const run = async () => {
    try {
      const today = todayET();
      const games = await getGames(today);
      if (tick % 10 === 0) {
        await getGames(todayET(1));
        await getLeague();
        const bets = await getBets(today);
        await markRefresh({
          games: games.games.length,
          live: games.games.filter((x) => x.status === "in").length,
          opportunities: bets.items.length,
        });
      }
    } catch (e) {
      console.error("[scheduler] error:", e instanceof Error ? e.message : e);
    }
    tick++;
  };

  setTimeout(run, 5000).unref?.();
  setInterval(run, 30000).unref?.();
  console.log("[scheduler] iniciado");
}
