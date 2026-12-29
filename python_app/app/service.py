"""Lógica de negocio: partidos, box scores, jugadores, liga y oportunidades de apuesta."""
from datetime import datetime, timedelta, timezone
from typing import Any, Optional
from zoneinfo import ZoneInfo

from . import cache, config, espn, model, nba_api_provider, odds
from .http_client import pool_map
from .utils import last_word, mean, norm_name, rnd

ET = ZoneInfo("America/New_York")


def today_et(offset_days: int = 0) -> str:
    return (datetime.now(ET) + timedelta(days=offset_days)).strftime("%Y%m%d")


# ───────────── resumen / box score ─────────────
def get_summary(event_id: str, force: bool = False) -> dict:
    def ttl(v):
        st = v["box"]["game"]["status"]
        return 25 if st == "in" else 1200 if st == "pre" else 86400

    return cache.cached(f"summary:{event_id}", ttl, lambda: espn.fetch_summary(event_id), force=force)


def get_box_score(event_id: str) -> dict:
    return get_summary(event_id)["box"]


# ───────────── partidos ─────────────
def _attach_odds(games: list[dict]) -> None:
    featured = odds.get_featured_odds()
    for g in games:
        if g["status"] != "pre":
            continue
        hit = next(
            (f for f in featured if last_word(f["home"]) == last_word(g["home"]["name"])
             and last_word(f["away"]) == last_word(g["away"]["name"])),
            None,
        )
        if hit:
            g["odds"] = hit["odds"]
            continue
        try:
            g["odds"] = get_summary(g["id"])["odds"]
        except Exception:  # noqa: BLE001
            g["odds"] = None


def get_games(date: str, force: bool = False) -> dict:
    def ttl(v):
        gs = v["games"]
        if any(g["status"] == "in" for g in gs):
            return 25
        if any(g["status"] == "pre" for g in gs):
            return 120
        return 300 if date >= today_et(-1) else 21600

    def load():
        games = espn.fetch_scoreboard(date)
        _attach_odds(games)
        return {
            "date": date,
            "updatedAt": datetime.now(timezone.utc).isoformat(),
            "oddsSource": "the-odds-api" if config.odds_enabled() else "espn",
            "games": games,
        }

    return cache.cached(f"games:{date}", ttl, load, force=force)


# ───────────── jugadores ─────────────
def get_player_log(pid: str, force: bool = False) -> list[dict]:
    return cache.cached(f"plog:{pid}", 1800, lambda: espn.fetch_game_log(pid), force=force)


def get_player_info(pid: str) -> dict:
    return cache.cached(f"pinfo:{pid}", 86400, lambda: espn.fetch_player_info(pid))


def get_player(pid: str) -> dict:
    info = get_player_info(pid)
    log = get_player_log(pid)
    played = [g for g in log if (g.get("min") or 0) > 0]

    # El +/- no viene en el game log: se lee del box score de los últimos 10 partidos.
    last10 = played[:10]

    def fill_pm(g: dict):
        box = get_summary(g["eventId"])["box"]
        for t in box["teams"]:
            for p in t["players"]:
                if p["id"] == pid:
                    g["pm"] = p["pm"]

    pool_map(last10, 5, fill_pm)

    def pra(g: dict) -> float:
        return (g.get("pts") or 0) + (g.get("reb") or 0) + (g.get("ast") or 0)

    season_pra = mean([pra(g) for g in played])
    l5_pra = mean([pra(g) for g in played[:5]])
    trend = model.trend_from_averages(l5_pra, season_pra, [pra(g) for g in played[:10]])
    season = model.averages(played)
    return {
        "player": info,
        "season": season,
        "l5": model.averages(played[:5]),
        "l10": model.averages(played[:10]),
        "trend": {**trend, "metric": "PTS+REB+AST", "season": rnd(season_pra, 1), "l5": rnd(l5_pra, 1)},
        "games": played,
        "chart": [
            {"date": g["date"], "opp": g["opp"], "home": g["home"], "pts": g["pts"], "reb": g["reb"], "ast": g["ast"]}
            for g in reversed(played[:15])
        ],
    }


# ───────────── liga / equipos ─────────────
def get_league(force: bool = False) -> dict:
    def load():
        ids = cache.cached("teams:ids", 86400, espn.fetch_team_ids)
        results = pool_map(ids, 8, espn.fetch_team_results)
        base = []
        for r in results:
            if not r:
                continue
            f = model.build_form(r["id"], r["abbr"], r["name"], r["games"])
            if f:
                base.append(f)
        by_off = [t["id"] for t in sorted(base, key=lambda t: -t["offB"])]
        by_def = [t["id"] for t in sorted(base, key=lambda t: t["defB"])]
        adv = nba_api_provider.team_advanced()
        teams = {}
        for t in base:
            a = adv.get(t["abbr"], {})
            teams[t["id"]] = {**t, "offRank": by_off.index(t["id"]) + 1, "defRank": by_def.index(t["id"]) + 1,
                              "defRtg": a.get("defRtg"), "pace": a.get("pace")}
        return {"teams": teams, "avgPts": mean([t["offB"] for t in base]) or 114}

    return cache.cached("league:forms", 7200, load, force=force)


# ───────────── oportunidades de apuesta ─────────────
MARKET_LABEL = {"pts": "Puntos", "reb": "Rebotes", "ast": "Asistencias"}
MARKET_STAT = {"points": "pts", "rebounds": "reb", "assists": "ast"}
MIN_AVG = {"pts": 10, "reb": 4, "ast": 3}


def _rank(r: int) -> str:
    return f"{r}º de 30"


def _value_text(edge, odds_v, implied) -> str:
    if odds_v is None or edge is None:
        return "Sin cuota real disponible: se muestra la cuota justa del modelo como referencia."
    if edge > 0:
        return f"La cuota {odds_v:.2f} implica {implied}% y el modelo estima más → valor esperado +{edge}%."
    return f"La cuota {odds_v:.2f} implica {implied}%: no hay valor frente a la casa (EV {edge}%)."


def _sgn(v) -> str:
    return f"+{v}" if v > 0 else str(v)


def _game_bets(g: dict, league: dict) -> list[dict]:
    out: list[dict] = []
    home, away = league["teams"].get(g["home"]["id"]), league["teams"].get(g["away"]["id"])
    if not home or not away:
        return out
    pred = model.predict_game(home, away)
    matchup = f"{g['away']['abbr']} @ {g['home']['abbr']}"
    o = g.get("odds")
    book = o["book"] if o else "—"
    common = {"gameId": g["id"], "matchup": matchup, "startTime": g["startTime"]}
    exp_txt = (f"Puntos esperados: {g['home']['abbr']} {rnd(pred['expHome'])} – {g['away']['abbr']} {rnd(pred['expAway'])} "
               "(ataque propio y defensa rival ponderados L5/L10/temporada, localía +1.25).")

    # Moneyline
    p_home = model.shrink(model.prob_home_win(pred["margin"]),
                          model.no_vig(o["moneyline"]["home"], o["moneyline"]["away"]) if o else None)
    home_fav = p_home >= 0.5
    side = g["home"] if home_fav else g["away"]
    opp_team = away if home_fav else home
    side_form = home if home_fav else away
    side_odds = (o["moneyline"]["home"] if home_fav else o["moneyline"]["away"]) if o else None
    ml = model.make_opp({"id": f"{g['id']}:ml", "kind": "moneyline", "market": "Moneyline",
                         "pick": f"{side['name']} gana", "line": None, "book": book, **common, "explanation": ""},
                        p_home if home_fav else 1 - p_home, side_odds)
    rtg = f" DefRtg oficial (nba_api): {opp_team['defRtg']}." if opp_team.get("defRtg") else ""
    ml["explanation"] = (f"{exp_txt} Defensa de {opp_team['abbr']}: {_rank(opp_team['defRank'])} (permite {rnd(opp_team['defB'])}).{rtg} "
                         f"Racha reciente {side['abbr']}: {side_form['rec5']} en sus últimos 5. {_value_text(ml['edge'], side_odds, ml['implied'])}")
    if o and (o["moneyline"]["home"] or o["moneyline"]["away"]):
        out.append(ml)

    # Spread
    if o and o.get("spread"):
        s = o["spread"]
        p_cover = model.shrink(model.prob_home_cover(pred["margin"], s["home"]), model.no_vig(s["homePrice"], s["awayPrice"]))
        home_side = p_cover >= 0.5
        line = s["home"] if home_side else -s["home"]
        team = g["home"] if home_side else g["away"]
        price = s["homePrice"] if home_side else s["awayPrice"]
        sp = model.make_opp({"id": f"{g['id']}:spread", "kind": "spread", "market": "Spread (hándicap)",
                             "pick": f"{team['abbr']} {'+' if line > 0 else ''}{line}", "line": line, "book": book,
                             **common, "explanation": ""}, p_cover if home_side else 1 - p_cover, price)
        sp["explanation"] = (f"Margen esperado del modelo: {g['home']['abbr']} {'+' if pred['margin'] >= 0 else ''}{rnd(pred['margin'])} "
                             f"vs línea {_sgn(s['home'])}. {exp_txt} {_value_text(sp['edge'], price, sp['implied'])}")
        out.append(sp)

    # Totales
    if o and o.get("total"):
        t = o["total"]
        p_ov = model.shrink(model.prob_over(pred["total"], t["line"]), model.no_vig(t["over"], t["under"]))
        over = p_ov >= 0.5
        price = t["over"] if over else t["under"]
        tt = model.make_opp({"id": f"{g['id']}:total", "kind": "total", "market": "Total de puntos",
                             "pick": f"{'Más de' if over else 'Menos de'} {t['line']}", "line": t["line"], "book": book,
                             **common, "explanation": ""}, p_ov if over else 1 - p_ov, price)
        pace = ""
        if home.get("pace") and away.get("pace"):
            pace = f" Ritmo (nba_api): {g['home']['abbr']} {home['pace']} / {g['away']['abbr']} {away['pace']}."
        tt["explanation"] = (f"Total proyectado {rnd(pred['total'])} vs línea {t['line']}. Ritmo ofensivo: {g['home']['abbr']} {rnd(home['off5'])} PPJ y "
                             f"{g['away']['abbr']} {rnd(away['off5'])} PPJ en los últimos 5; defensas {_rank(home['defRank'])} ({g['home']['abbr']}) "
                             f"y {_rank(away['defRank'])} ({g['away']['abbr']}).{pace} {_value_text(tt['edge'], price, tt['implied'])}")
        out.append(tt)

    # Props de jugador
    cands: list[dict] = []
    real = config.props_enabled() and o and o.get("source") == "the-odds-api" and o.get("eventId")
    if real:
        props = odds.get_player_props(o["eventId"])
        by_name: dict[str, dict] = {}
        for tid in (g["home"]["id"], g["away"]["id"]):
            roster = cache.cached(f"roster:{tid}", 86400, lambda tid=tid: espn.fetch_roster(tid))
            for p in roster:
                by_name[norm_name(p["name"])] = {"id": p["id"], "tid": tid}
        top = {norm_name(p["player"]) for p in sorted((p for p in props if p["market"] == "points"),
                                                         key=lambda p: -p["line"])[:12]}
        for p in props:
            key = norm_name(p["player"])
            hit = by_name.get(key)
            if key in top and hit:
                cands.append({"playerId": hit["id"], "name": p["player"], "teamId": hit["tid"],
                              "stat": MARKET_STAT[p["market"]], "line": p["line"], "over": p["over"],
                              "under": p["under"], "book": p["book"]})
    else:
        seen = set()
        for l in g.get("leaders", []):
            if l["athleteId"] in seen:
                continue
            seen.add(l["athleteId"])
            for stat in ("pts", "reb", "ast"):
                cands.append({"playerId": l["athleteId"], "name": l["name"], "teamId": l["teamId"], "stat": stat,
                              "line": None, "over": None, "under": None, "book": "Línea de referencia"})

    def eval_cand(c: dict) -> Optional[dict]:
        log = get_player_log(c["playerId"])
        played = [x for x in log if (x.get("min") or 0) > 0 and x.get(c["stat"]) is not None]
        if len(played) < 8:
            return None
        line = c["line"]
        if line is None:
            avg = mean([x[c["stat"]] for x in played])
            if avg < MIN_AVG[c["stat"]]:
                return None
            line = int(avg) + 0.5
        is_home = c["teamId"] == g["home"]["id"]
        opp_t = away if is_home else home
        est = model.prop_model(log, c["stat"], line, is_home, opp_t["defB"] / league["avgPts"])
        if not est:
            return None
        p_over = model.shrink(est["pOver"], model.no_vig(c["over"], c["under"]))
        is_over = p_over >= 0.5
        price = c["over"] if is_over else c["under"]
        label = MARKET_LABEL[c["stat"]]
        op = model.make_opp(
            {"id": f"{g['id']}:{c['playerId']}:{c['stat']}", "kind": "prop", "market": f"{label} del jugador",
             "pick": f"{c['name']} {'Más de' if is_over else 'Menos de'} {line} {label.lower()}", "line": line,
             "book": c["book"], **common, "player": c["name"], "playerId": c["playerId"], "explanation": ""},
            p_over if is_over else 1 - p_over, price)
        hits = round(est["hit10"] * est["n10"])
        op["explanation"] = (
            f"{c['name']}: {rnd(est['l5'])} en los últimos 5, {rnd(est['l10'])} en 10 y {rnd(est['season'])} en la temporada "
            f"(proyección ponderada {rnd(est['mu'])}; superó {line} en {hits}/{est['n10']} de sus últimos {est['n10']}). "
            f"{'Juega de local' if is_home else 'Juega de visitante'} (ajuste {'+' if est['locAdj'] >= 0 else ''}{rnd(est['locAdj'])}). "
            f"Defensa de {opp_t['abbr']}: {_rank(opp_t['defRank'])}. {_value_text(op['edge'], price, op['implied'])}")
        return op

    out.extend(r for r in pool_map(cands, 6, eval_cand) if r)
    return out


def get_bets(date: str, force: bool = False) -> dict:
    def load():
        games = get_games(date, force)["games"]
        pre = [g for g in games if g["status"] == "pre"]
        league = get_league(force)
        items: list[dict] = []
        for g in pre:
            try:
                items.extend(_game_bets(g, league))
            except Exception as e:  # noqa: BLE001
                print("[bets] error en", g["id"], e)
        items.sort(key=lambda x: -x["probability"])
        return {
            "date": date,
            "generatedAt": datetime.now(timezone.utc).isoformat(),
            "oddsSource": "the-odds-api" if config.odds_enabled() else "espn",
            "propsMode": "real" if config.props_enabled() else "referencia",
            "gamesConsidered": len(pre),
            "items": items,
        }

    return cache.cached(f"bets:{date}", 600, load, force=force)


# ───────────── estado ─────────────
def mark_refresh(info: dict[str, Any]) -> None:
    cache.set_value("meta:lastRefresh", {**info, "at": datetime.now(timezone.utc).isoformat()})


def get_status() -> dict:
    return {
        "oddsKeyConfigured": config.odds_enabled(),
        "oddsSource": "The Odds API" if config.odds_enabled() else "ESPN (DraftKings) — sin ODDS_API_KEY",
        "propsMode": "cuotas reales (The Odds API)" if config.props_enabled() else "líneas de referencia del modelo",
        "quota": cache.get_value("meta:oddsQuota"),
        "lastRefresh": cache.get_value("meta:lastRefresh"),
        "cacheEntries": cache.count(),
        "today": today_et(),
        "blendWeights": {"last5": 0.4, "last10": 0.3, "season": 0.3},
    }
