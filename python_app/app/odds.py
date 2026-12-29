"""Cliente de The Odds API (https://the-odds-api.com) – cuotas decimales y props de jugador.

Consumo de créditos: /odds con 3 mercados (h2h, spreads, totals) cuesta 3 créditos por región;
cada evento con 3 mercados de props cuesta otros 3. Todo se cachea en SQLite.
"""
from collections import Counter
from datetime import datetime, timezone
from typing import Optional

from . import cache, config
from .http_client import get_json
from .utils import rnd

BASE = "https://api.the-odds-api.com/v4/sports/basketball_nba"


def _get(path: str, params: dict):
    q = {"apiKey": config.ODDS_API_KEY, "regions": config.ODDS_REGIONS, "oddsFormat": "decimal", **params}
    data, headers = get_json(BASE + path, params=q, retries=0)
    cache.set_value(
        "meta:oddsQuota",
        {
            "remaining": headers.get("x-requests-remaining"),
            "used": headers.get("x-requests-used"),
            "at": datetime.now(timezone.utc).isoformat(),
        },
    )
    return data


def _most_common(vals: list[float]) -> Optional[float]:
    return Counter(vals).most_common(1)[0][0] if vals else None


def _parse_event(ev: dict) -> dict:
    books = ev.get("bookmakers", [])
    best_h2h: dict[str, tuple[float, str]] = {}
    spread_pts, total_pts = [], []
    for b in books:
        for m in b.get("markets", []):
            if m["key"] == "h2h":
                for o in m["outcomes"]:
                    if o["name"] not in best_h2h or o["price"] > best_h2h[o["name"]][0]:
                        best_h2h[o["name"]] = (o["price"], b["title"])
            elif m["key"] == "spreads":
                o = next((x for x in m["outcomes"] if x["name"] == ev["home_team"]), None)
                if o:
                    spread_pts.append(o["point"])
            elif m["key"] == "totals":
                o = next((x for x in m["outcomes"] if x["name"] == "Over"), None)
                if o:
                    total_pts.append(o["point"])
    s_line, t_line = _most_common(spread_pts), _most_common(total_pts)
    s_home = s_away = t_over = t_under = None

    def better(cur, price, title):
        return (price, title) if cur is None or price > cur[0] else cur

    for b in books:
        for m in b.get("markets", []):
            if m["key"] == "spreads" and s_line is not None:
                for o in m["outcomes"]:
                    if o["name"] == ev["home_team"] and o["point"] == s_line:
                        s_home = better(s_home, o["price"], b["title"])
                    if o["name"] == ev["away_team"] and o["point"] == -s_line:
                        s_away = better(s_away, o["price"], b["title"])
            elif m["key"] == "totals" and t_line is not None:
                for o in m["outcomes"]:
                    if o["name"] == "Over" and o["point"] == t_line:
                        t_over = better(t_over, o["price"], b["title"])
                    if o["name"] == "Under" and o["point"] == t_line:
                        t_under = better(t_under, o["price"], b["title"])
    names = []
    for x in (best_h2h.get(ev["home_team"]), s_home, t_over):
        if x and x[1] not in names:
            names.append(x[1])
    hh, aa = best_h2h.get(ev["home_team"]), best_h2h.get(ev["away_team"])
    return {
        "eventId": ev["id"], "home": ev["home_team"], "away": ev["away_team"], "commence": ev["commence_time"],
        "odds": {
            "source": "the-odds-api",
            "book": f"Mejor precio ({', '.join(names[:2])})" if names else "Mejor precio",
            "eventId": ev["id"],
            "moneyline": {"home": rnd(hh[0], 3) if hh else None, "away": rnd(aa[0], 3) if aa else None},
            "spread": None if s_line is None else {
                "home": s_line, "homePrice": s_home[0] if s_home else None, "awayPrice": s_away[0] if s_away else None},
            "total": None if t_line is None else {
                "line": t_line, "over": t_over[0] if t_over else None, "under": t_under[0] if t_under else None},
            "updatedAt": datetime.now(timezone.utc).isoformat(),
        },
    }


def get_featured_odds(force: bool = False) -> list[dict]:
    if not config.odds_enabled():
        return []
    try:
        return cache.cached(
            "oddsapi:featured", config.ODDS_TTL_SEC,
            lambda: [_parse_event(e) for e in _get("/odds", {"markets": "h2h,spreads,totals"})],
            force=force,
        )
    except Exception as e:  # noqa: BLE001
        print("[odds] featured error:", e)
        return []


_MKT = {"player_points": "points", "player_rebounds": "rebounds", "player_assists": "assists"}


def _load_props(event_id: str) -> list[dict]:
    data = _get(f"/events/{event_id}/odds", {"markets": "player_points,player_rebounds,player_assists"})
    groups: dict[tuple, list[dict]] = {}
    for b in data.get("bookmakers", []):
        for m in b.get("markets", []):
            market = _MKT.get(m["key"])
            if not market:
                continue
            for o in m.get("outcomes", []):
                if "point" not in o:
                    continue
                groups.setdefault((o["description"], market), []).append(
                    {"side": o["name"], "point": o["point"], "price": o["price"], "book": b["title"]}
                )
    out = []
    for (player, market), arr in groups.items():
        line = _most_common([a["point"] for a in arr])
        if line is None:
            continue
        same = [a for a in arr if a["point"] == line]
        over = max((a for a in same if a["side"] == "Over"), key=lambda a: a["price"], default=None)
        under = max((a for a in same if a["side"] == "Under"), key=lambda a: a["price"], default=None)
        out.append({
            "player": player, "market": market, "line": line,
            "over": over["price"] if over else None, "under": under["price"] if under else None,
            "book": (over or under or {}).get("book", ""),
        })
    return out


def get_player_props(event_id: str, force: bool = False) -> list[dict]:
    if not config.props_enabled():
        return []
    try:
        return cache.cached(f"oddsapi:props:{event_id}", config.ODDS_PROPS_TTL_SEC, lambda: _load_props(event_id), force=force)
    except Exception as e:  # noqa: BLE001
        print("[odds] props error:", e)
        return []
