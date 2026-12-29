"""Cliente de la API pública de ESPN (scoreboard, box score, game log, calendario, rosters)."""
from typing import Any, Optional

from .http_client import get_json
from .utils import american_to_decimal, num

SITE = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba"
WEB = "https://site.web.api.espn.com/apis/common/v3/sports/basketball/nba"


def logo_url(abbr: str) -> str:
    return f"https://a.espncdn.com/i/teamlogos/nba/500/{(abbr or 'nba').lower()}.png"


def _total_record(c: dict) -> str:
    for key in ("records", "record"):
        arr = c.get(key)
        if isinstance(arr, list):
            for r in arr:
                if r.get("type") == "total":
                    return r.get("summary", "")
    return ""


def team_lite(c: dict) -> dict:
    t = c.get("team") or {}
    score = c.get("score")
    if isinstance(score, dict):
        score = score.get("displayValue", score.get("value"))
    ls = c.get("linescores") or []
    return {
        "id": str(t.get("id", c.get("id"))),
        "abbr": t.get("abbreviation", ""),
        "name": t.get("displayName") or t.get("name", ""),
        "logo": logo_url(t.get("abbreviation", "")),
        "score": num(score) if score not in (None, "") else None,
        "record": _total_record(c),
        "linescores": [num(l.get("displayValue", l.get("value", 0))) or 0 for l in ls],
    }


def fetch_scoreboard(date: str) -> list[dict]:
    data, _ = get_json(f"{SITE}/scoreboard", params={"dates": date, "limit": 50})
    games = []
    for e in data.get("events", []):
        comp = e["competitions"][0]
        home = next(c for c in comp["competitors"] if c["homeAway"] == "home")
        away = next(c for c in comp["competitors"] if c["homeAway"] == "away")
        st = e.get("status") or comp.get("status") or {}
        leaders = []
        for c in comp["competitors"]:
            for cat in c.get("leaders", []) or []:
                ls = cat.get("leaders") or []
                if ls and ls[0].get("athlete", {}).get("id"):
                    a = ls[0]["athlete"]
                    leaders.append(
                        {
                            "teamId": str((c.get("team") or {}).get("id", c.get("id"))),
                            "cat": cat.get("name"),
                            "athleteId": str(a["id"]),
                            "name": a.get("displayName") or a.get("fullName"),
                            "value": float(ls[0].get("value") or 0),
                        }
                    )
        games.append(
            {
                "id": str(e["id"]),
                "startTime": e["date"],
                "status": st["type"]["state"],
                "statusText": st["type"].get("shortDetail") or st["type"].get("detail", ""),
                "clock": st.get("displayClock", ""),
                "period": st.get("period", 0),
                "home": team_lite(home),
                "away": team_lite(away),
                "venue": (comp.get("venue") or {}).get("fullName", ""),
                "leaders": leaders,
                "odds": None,
            }
        )
    return games


def _odds_from_pickcenter(pc: Any) -> Optional[dict]:
    if not isinstance(pc, list):
        return None
    o = next((x for x in pc if "spread" in x or "homeTeamOdds" in x), None)
    if not o:
        return None
    home = o.get("homeTeamOdds") or {}
    away = o.get("awayTeamOdds") or {}
    spread = num(o.get("spread"))
    ou = num(o.get("overUnder"))
    from datetime import datetime, timezone

    return {
        "source": "espn",
        "book": (o.get("provider") or {}).get("name", "ESPN BET"),
        "moneyline": {
            "home": american_to_decimal(home.get("moneyLine")),
            "away": american_to_decimal(away.get("moneyLine")),
        },
        "spread": None
        if spread is None
        else {
            "home": spread,
            "homePrice": american_to_decimal(home.get("spreadOdds")),
            "awayPrice": american_to_decimal(away.get("spreadOdds")),
        },
        "total": None
        if ou is None
        else {
            "line": ou,
            "over": american_to_decimal(o.get("overOdds")),
            "under": american_to_decimal(o.get("underOdds")),
        },
        "updatedAt": datetime.now(timezone.utc).isoformat(),
    }


def _split(s: Any):
    if not isinstance(s, str) or "-" not in s:
        return None, None
    a, b = s.split("-", 1)
    return num(a), num(b)


def _pct(m, a):
    if m is None or a is None:
        return None
    return 0 if a == 0 else round(m / a * 1000) / 10


def fetch_summary(event_id: str) -> dict:
    """Devuelve {'box': BoxScore, 'odds': GameOdds|None}."""
    s, _ = get_json(f"{SITE}/summary", params={"event": event_id})
    comp = ((s.get("header") or {}).get("competitions") or [{}])[0]
    state = ((comp.get("status") or {}).get("type") or {}).get("state", "pre")
    header_teams = {str(c["team"]["id"]): c for c in comp.get("competitors", [])}

    teams = []
    for tp in (s.get("boxscore") or {}).get("players", []):
        tid = str(tp["team"]["id"])
        hc = header_teams.get(tid)
        lite = team_lite(hc) if hc else {
            "id": tid, "abbr": tp["team"].get("abbreviation", ""), "name": tp["team"].get("displayName", ""),
            "logo": logo_url(tp["team"].get("abbreviation", "")), "score": None, "record": "", "linescores": [],
        }
        block = (tp.get("statistics") or [{}])[0]
        keys = block.get("keys", [])
        players = []
        for a in block.get("athletes", []):
            stats = a.get("stats") or []

            def g(k, _stats=stats):
                return _stats[keys.index(k)] if k in keys and keys.index(k) < len(_stats) else None

            dnp = bool(a.get("didNotPlay")) or not stats
            ath = a["athlete"]
            line = {
                "id": str(ath["id"]), "name": ath.get("displayName", ""),
                "pos": (ath.get("position") or {}).get("abbreviation", ""),
                "jersey": ath.get("jersey", ""), "headshot": (ath.get("headshot") or {}).get("href", ""),
                "starter": bool(a.get("starter")), "dnp": dnp, "reason": a.get("reason", ""),
                **{k: None for k in ("min", "pts", "reb", "ast", "stl", "blk", "tov", "fgm", "fga", "fgPct",
                                      "tpm", "tpa", "tpPct", "ftm", "fta", "ftPct", "oreb", "dreb", "pf", "pm")},
            }
            if not dnp:
                fgm, fga = _split(g("fieldGoalsMade-fieldGoalsAttempted"))
                tpm, tpa = _split(g("threePointFieldGoalsMade-threePointFieldGoalsAttempted"))
                ftm, fta = _split(g("freeThrowsMade-freeThrowsAttempted"))
                line.update(
                    min=num(g("minutes")), pts=num(g("points")), reb=num(g("rebounds")), ast=num(g("assists")),
                    stl=num(g("steals")), blk=num(g("blocks")), tov=num(g("turnovers")),
                    oreb=num(g("offensiveRebounds")), dreb=num(g("defensiveRebounds")),
                    pf=num(g("fouls")), pm=num(g("plusMinus")),
                    fgm=fgm, fga=fga, fgPct=_pct(fgm, fga), tpm=tpm, tpa=tpa, tpPct=_pct(tpm, tpa),
                    ftm=ftm, fta=fta, ftPct=_pct(ftm, fta),
                )
            players.append(line)
        players.sort(key=lambda p: (not p["starter"], -(p["min"] if p["min"] is not None else -1)))
        played = [p for p in players if not p["dnp"]]

        def sm(k):
            return sum((p[k] or 0) for p in played)

        totals = {k: sm(k) for k in ("pts", "reb", "ast", "stl", "blk", "tov", "fgm", "fga", "tpm", "tpa",
                                      "ftm", "fta", "oreb", "dreb", "pf")}
        totals.update(min=None, fgPct=_pct(sm("fgm"), sm("fga")), tpPct=_pct(sm("tpm"), sm("tpa")),
                      ftPct=_pct(sm("ftm"), sm("fta")))
        teams.append({"team": lite, "homeAway": "home" if (hc or {}).get("homeAway") == "home" else "away",
                      "players": players, "totals": totals})

    if not teams:
        for c in comp.get("competitors", []):
            teams.append({"team": team_lite(c), "homeAway": "home" if c.get("homeAway") == "home" else "away",
                          "players": [], "totals": {}})
    teams.sort(key=lambda t: 0 if t["homeAway"] == "home" else 1)

    odds = _odds_from_pickcenter(s.get("pickcenter"))
    box = {
        "game": {
            "id": str(event_id), "status": state,
            "statusText": ((comp.get("status") or {}).get("type") or {}).get("detail", ""),
            "startTime": comp.get("date", ""),
            "venue": ((s.get("gameInfo") or {}).get("venue") or {}).get("fullName", ""),
        },
        "teams": teams,
        "odds": odds,
    }
    return {"box": box, "odds": odds}


def fetch_player_info(pid: str) -> dict:
    data, _ = get_json(f"{WEB}/athletes/{pid}")
    a = data.get("athlete") or {}
    team = a.get("team") or {}
    return {
        "id": str(pid),
        "name": a.get("displayName", "Jugador"),
        "pos": (a.get("position") or {}).get("abbreviation", ""),
        "jersey": a.get("jersey", ""),
        "headshot": (a.get("headshot") or {}).get("href") or f"https://a.espncdn.com/i/headshots/nba/players/full/{pid}.png",
        "teamId": str(team.get("id", "")),
        "teamAbbr": team.get("abbreviation", ""),
        "teamName": team.get("displayName", ""),
        "teamLogo": logo_url(team["abbreviation"]) if team.get("abbreviation") else "",
    }


def fetch_game_log(pid: str) -> list[dict]:
    """Game log de la temporada (sin pretemporada), más reciente primero."""
    import re

    data, _ = get_json(f"{WEB}/athletes/{pid}/gamelog")
    names = data.get("names", [])
    meta = data.get("events", {})
    out, seen = [], set()
    for st in data.get("seasonTypes", []):
        if re.search("pre", st.get("displayName", ""), re.I):
            continue
        for cat in st.get("categories", []):
            for ev in cat.get("events", []):
                eid = ev["eventId"]
                if eid in seen or eid not in meta:
                    continue
                seen.add(eid)
                m = meta[eid]

                def g(k, _ev=ev):
                    return _ev["stats"][names.index(k)] if k in names and names.index(k) < len(_ev["stats"]) else None

                fgm, fga = _split(g("fieldGoalsMade-fieldGoalsAttempted"))
                tpm, tpa = _split(g("threePointFieldGoalsMade-threePointFieldGoalsAttempted"))
                ftm, fta = _split(g("freeThrowsMade-freeThrowsAttempted"))
                out.append(
                    {
                        "eventId": str(eid), "date": m.get("gameDate", ""),
                        "opp": (m.get("opponent") or {}).get("abbreviation", ""),
                        "home": m.get("atVs") == "vs", "result": m.get("gameResult", ""), "score": m.get("score", ""),
                        "min": num(g("minutes")), "pts": num(g("points")), "reb": num(g("totalRebounds")),
                        "ast": num(g("assists")), "stl": num(g("steals")), "blk": num(g("blocks")),
                        "tov": num(g("turnovers")), "fgm": fgm, "fga": fga, "fgPct": num(g("fieldGoalPct")),
                        "tpm": tpm, "tpa": tpa, "tpPct": num(g("threePointPct")),
                        "ftm": ftm, "fta": fta, "ftPct": num(g("freeThrowPct")),
                        "pf": num(g("fouls")), "pm": None,
                    }
                )
    out.sort(key=lambda g: g["date"], reverse=True)
    return out


def fetch_team_results(team_id: str) -> dict:
    data, _ = get_json(f"{SITE}/teams/{team_id}/schedule")
    games = []
    for e in data.get("events", []):
        c = (e.get("competitions") or [{}])[0]
        if not ((c.get("status") or {}).get("type") or {}).get("completed"):
            continue
        stype = (e.get("seasonType") or {}).get("type")
        if stype is not None and int(stype) not in (2, 3):
            continue
        me = next((x for x in c["competitors"] if str(x["team"]["id"]) == str(team_id)), None)
        op = next((x for x in c["competitors"] if str(x["team"]["id"]) != str(team_id)), None)
        if not me or not op:
            continue

        def sc(x):
            v = x.get("score")
            return num(v.get("value") if isinstance(v, dict) else v)

        pf, pa = sc(me), sc(op)
        if pf is None or pa is None:
            continue
        games.append({"date": e["date"], "home": me["homeAway"] == "home", "pf": pf, "pa": pa, "oppId": str(op["team"]["id"])})
    games.sort(key=lambda g: g["date"], reverse=True)
    team = data.get("team") or {}
    return {"id": str(team_id), "abbr": team.get("abbreviation", ""), "name": team.get("displayName", ""), "games": games}


def fetch_team_ids() -> list[str]:
    data, _ = get_json(f"{SITE}/teams")
    teams = (((data.get("sports") or [{}])[0].get("leagues") or [{}])[0].get("teams")) or []
    return [str(t["team"]["id"]) for t in teams]


def fetch_roster(team_id: str) -> list[dict]:
    data, _ = get_json(f"{SITE}/teams/{team_id}/roster")
    out = []
    for x in data.get("athletes", []) or []:
        items = x.get("items") if isinstance(x, dict) and "items" in x else [x]
        for a in items:
            out.append({"id": str(a["id"]), "name": a.get("displayName") or a.get("fullName", "")})
    return out
