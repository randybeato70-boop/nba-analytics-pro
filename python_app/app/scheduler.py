"""Scheduler automático con APScheduler.

- Cada LIVE_REFRESH_SECONDS (30 s): marcadores del día. La caché SQLite limita las llamadas reales
  (25 s con partidos en vivo, 2 min si hay partidos por jugar, 5 min si todo terminó).
- Cada FULL_REFRESH_MINUTES (5 min): calendario de mañana, forma de equipos (+ nba_api) y apuestas.
Las cuotas de The Odds API tienen su propio TTL (ODDS_TTL_MINUTES) para no agotar la cuota mensual.
"""
from apscheduler.schedulers.background import BackgroundScheduler

from . import config, service

_scheduler: BackgroundScheduler | None = None


def live_job() -> None:
    try:
        service.get_games(service.today_et())
    except Exception as e:  # noqa: BLE001
        print("[scheduler] live_job:", e)


def full_job() -> None:
    try:
        today = service.today_et()
        games = service.get_games(today)
        service.get_games(service.today_et(1))
        service.get_league()
        bets = service.get_bets(today)
        service.mark_refresh({
            "games": len(games["games"]),
            "live": sum(1 for g in games["games"] if g["status"] == "in"),
            "opportunities": len(bets["items"]),
        })
    except Exception as e:  # noqa: BLE001
        print("[scheduler] full_job:", e)


def start() -> BackgroundScheduler:
    global _scheduler
    if _scheduler:
        return _scheduler
    _scheduler = BackgroundScheduler(timezone="UTC", job_defaults={"coalesce": True, "max_instances": 1})
    _scheduler.add_job(live_job, "interval", seconds=config.LIVE_REFRESH_SECONDS, id="live")
    _scheduler.add_job(full_job, "interval", minutes=config.FULL_REFRESH_MINUTES, id="full")
    # primera carga completa en segundo plano, sin bloquear el arranque
    from datetime import datetime, timedelta, timezone

    _scheduler.add_job(full_job, "date", run_date=datetime.now(timezone.utc) + timedelta(seconds=3), id="boot")
    _scheduler.start()
    print("[scheduler] APScheduler iniciado")
    return _scheduler


def stop() -> None:
    global _scheduler
    if _scheduler:
        _scheduler.shutdown(wait=False)
        _scheduler = None
