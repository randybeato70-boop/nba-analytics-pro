"""Datos avanzados de equipo con `nba_api` (stats.nba.com) + pandas.

ESPN es la fuente principal (resultados, box score, game logs, líneas). `nba_api` añade
DefRtg / OffRtg / Pace oficiales por equipo para enriquecer la explicación de las apuestas.
stats.nba.com bloquea a veces IPs de nube: si falla, la app sigue funcionando sólo con ESPN.
"""
from datetime import datetime

from . import cache

# nba_api usa abreviaturas distintas a ESPN en algunos equipos.
ALIAS = {"GSW": "GS", "NOP": "NO", "NYK": "NY", "SAS": "SA", "UTA": "UTAH", "WAS": "WSH"}


def current_season(now: datetime | None = None) -> str:
    now = now or datetime.utcnow()
    start = now.year if now.month >= 10 else now.year - 1
    return f"{start}-{str(start + 1)[2:]}"


def _load() -> dict:
    from nba_api.stats.endpoints import leaguedashteamstats
    from nba_api.stats.static import teams as static_teams

    df = leaguedashteamstats.LeagueDashTeamStats(
        season=current_season(),
        measure_type_detailed_defense="Advanced",
        per_mode_detailed="PerGame",
        timeout=20,
    ).get_data_frames()[0]
    abbr_by_id = {t["id"]: t["abbreviation"] for t in static_teams.get_teams()}
    out = {}
    for _, r in df.iterrows():
        abbr = abbr_by_id.get(int(r["TEAM_ID"]))
        if not abbr:
            continue
        out[ALIAS.get(abbr, abbr)] = {
            "offRtg": round(float(r["OFF_RATING"]), 1),
            "defRtg": round(float(r["DEF_RATING"]), 1),
            "netRtg": round(float(r["NET_RATING"]), 1),
            "pace": round(float(r["PACE"]), 1),
        }
    return out


def team_advanced(force: bool = False) -> dict:
    """{abbr_ESPN: {offRtg, defRtg, netRtg, pace}} o {} si nba_api no está disponible."""
    try:
        return cache.cached("nbaapi:team_advanced", 6 * 3600, _load, force=force)
    except Exception as e:  # noqa: BLE001
        print("[nba_api] no disponible, se usa sólo ESPN:", str(e)[:120])
        cache.set_value("nbaapi:team_advanced", {}, 1800)  # no reintentar durante 30 min
        return {}
