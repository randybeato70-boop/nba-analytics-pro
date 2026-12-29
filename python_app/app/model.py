"""Modelo estadístico ponderado para probabilidades (0-100 %).

Peso de forma:  últimos 5 = 40 %  ·  últimos 10 = 30 %  ·  temporada = 30 %
Localía:        +2.5 puntos de margen para el local (repartido ±1.25 por equipo)
Defensa rival:  puntos permitidos del rival frente a la media de la liga
Mercado:        la probabilidad final mezcla modelo (60 %) y probabilidad implícita sin margen (40 %)
                para evitar sobre-confianza cuando el modelo discrepa mucho de la casa.
"""
from typing import Optional

import pandas as pd

from .utils import clamp, mean, norm_cdf, rnd

HOME_ADV = 2.5
MARGIN_SD = 12.5
TOTAL_SD = 17.0
MODEL_WEIGHT = 0.6
W5, W10, WS = 0.4, 0.3, 0.3


def blend(l5: float, l10: float, season: float) -> float:
    return W5 * l5 + W10 * l10 + WS * season


def build_form(team_id: str, abbr: str, name: str, games: list[dict]) -> Optional[dict]:
    """`games` = resultados más recientes primero con claves pf / pa."""
    if not games:
        return None
    df = pd.DataFrame(games)
    pf, pa = df["pf"].astype(float), df["pa"].astype(float)
    wins = int((pf.head(5) > pa.head(5)).sum())
    return {
        "id": team_id, "abbr": abbr, "name": name, "n": int(len(df)),
        "offB": blend(pf.head(5).mean(), pf.head(10).mean(), pf.mean()),
        "defB": blend(pa.head(5).mean(), pa.head(10).mean(), pa.mean()),
        "off5": float(pf.head(5).mean()), "def5": float(pa.head(5).mean()),
        "rec5": f"{wins}-{min(5, len(df)) - wins}",
    }


def predict_game(home: dict, away: dict) -> dict:
    exp_home = (home["offB"] + away["defB"]) / 2 + HOME_ADV / 2
    exp_away = (away["offB"] + home["defB"]) / 2 - HOME_ADV / 2
    return {"expHome": exp_home, "expAway": exp_away, "margin": exp_home - exp_away, "total": exp_home + exp_away}


def prob_home_win(margin: float) -> float:
    return norm_cdf(margin / MARGIN_SD)


def prob_home_cover(margin: float, home_spread: float) -> float:
    return norm_cdf((margin + home_spread) / MARGIN_SD)


def prob_over(total: float, line: float) -> float:
    return 1 - norm_cdf((line - total) / TOTAL_SD)


def no_vig(a: Optional[float], b: Optional[float]) -> Optional[float]:
    if not a or not b:
        return None
    pa, pb = 1 / a, 1 / b
    return pa / (pa + pb)


def shrink(model_p: float, market_p: Optional[float]) -> float:
    p = model_p if market_p is None else MODEL_WEIGHT * model_p + (1 - MODEL_WEIGHT) * market_p
    return clamp(p, 0.02, 0.98)


def prop_model(log: list[dict], stat: str, line: float, is_home: bool, opp_factor: float) -> Optional[dict]:
    """Estima P(stat > línea) para un jugador con un DataFrame de su game log (reciente primero)."""
    df = pd.DataFrame(log)
    if df.empty or stat not in df:
        return None
    df = df[(df["min"].fillna(0) > 0) & df[stat].notna()].reset_index(drop=True)
    if len(df) < 8:
        return None
    vals = df[stat].astype(float)
    l5, l10, season = vals.head(5).mean(), vals.head(10).mean(), vals.mean()
    base = blend(l5, l10, season)
    loc = df.loc[df["home"] == is_home, stat].astype(float)
    loc_adj = clamp(0.5 * (loc.mean() - season), -0.08 * season, 0.08 * season) if len(loc) >= 5 else 0.0
    def_w = 0.6 if stat == "pts" else 0.3
    mu = (base + loc_adj) * (1 + def_w * (opp_factor - 1))
    sd = max(float(vals.head(20).std(ddof=1)) if len(vals) > 1 else 0.0, 0.15 * mu, 1.0)
    p_norm = 1 - norm_cdf((line - mu) / sd)
    last10 = vals.head(10)
    hit10 = float((last10 > line).mean())
    p_over = clamp(0.7 * p_norm + 0.3 * hit10, 0.02, 0.98)
    return {"mu": mu, "sd": sd, "pOver": p_over, "l5": l5, "l10": l10, "season": season,
            "hit10": hit10, "n10": int(len(last10)), "locAdj": loc_adj, "oppFactor": opp_factor}


def risk_of(p: float, odds: Optional[float], edge: Optional[float]) -> str:
    r = "bajo" if p >= 75 else "medio" if p >= 62 else "alto"
    if r == "bajo" and odds is not None and odds > 3.5:
        r = "medio"
    if r == "bajo" and edge is not None and edge < -5:
        r = "medio"
    return r


def make_opp(base: dict, prob: float, odds: Optional[float]) -> dict:
    p = rnd(prob * 100, 1)
    implied = rnd(100 / odds, 1) if odds else None
    edge = rnd((prob * odds - 1) * 100, 1) if odds else None
    return {
        **base, "odds": odds, "hasRealOdds": odds is not None, "probability": p, "implied": implied,
        "fairOdds": rnd(1 / prob, 2), "edge": edge, "value": edge is not None and edge > 0,
        "risk": risk_of(p, odds, edge),
    }


def averages(games: list[dict]) -> dict:
    """Promedios (temporada / L5 / L10) usando pandas."""
    df = pd.DataFrame(games)
    if df.empty:
        return {"n": 0, **{k: None for k in ("min", "pts", "reb", "ast", "stl", "blk", "tov", "tpm", "fgPct", "tpPct", "ftPct", "pm")}}
    df = df[df["min"].fillna(0) > 0]

    def m(col: str):
        s = df[col].dropna().astype(float) if col in df else pd.Series(dtype=float)
        return None if s.empty else round(float(s.mean()), 1)

    def pct(a: str, b: str):
        den = float(df[b].fillna(0).sum())
        return round(float(df[a].fillna(0).sum()) / den * 100, 1) if den else None

    return {
        "n": int(len(df)), "min": m("min"), "pts": m("pts"), "reb": m("reb"), "ast": m("ast"), "stl": m("stl"),
        "blk": m("blk"), "tov": m("tov"), "tpm": m("tpm"), "fgPct": pct("fgm", "fga"),
        "tpPct": pct("tpm", "tpa"), "ftPct": pct("ftm", "fta"), "pm": m("pm"),
    }


def trend_from_averages(l5: float, season: float, recent: list[float]) -> dict:
    pct = (l5 - season) / season * 100 if season > 0 else 0.0
    streak = 0
    if recent:
        up = recent[0] >= season
        for v in recent:
            if (v >= season) == up:
                streak += 1 if up else -1
            else:
                break
    label = "caliente" if pct >= 8 else "frio" if pct <= -8 else "neutral"
    return {"label": label, "pct": rnd(pct, 1), "streak": streak}


def mean_of(a: list[float]) -> float:
    return mean(a)
