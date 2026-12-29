import math
import re
import unicodedata
from typing import Any, Optional


def num(v: Any) -> Optional[float]:
    """Convierte a número; None si está vacío o no es numérico. Devuelve int cuando es entero."""
    if v is None or v == "" or v == "--":
        return None
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    if math.isnan(f) or math.isinf(f):
        return None
    return int(f) if f.is_integer() else f


def rnd(x: float, d: int = 1) -> float:
    f = 10**d
    return math.floor(x * f + 0.5) / f


def clamp(x: float, lo: float, hi: float) -> float:
    return min(hi, max(lo, x))


def mean(a: list[float]) -> float:
    return sum(a) / len(a) if a else 0.0


def std(a: list[float]) -> float:
    if len(a) < 2:
        return 0.0
    m = mean(a)
    return math.sqrt(sum((x - m) ** 2 for x in a) / (len(a) - 1))


def norm_cdf(z: float) -> float:
    return 0.5 * (1 + math.erf(z / math.sqrt(2)))


def american_to_decimal(ml: Any) -> Optional[float]:
    v = num(ml)
    if not v:
        return None
    return round(1 + v / 100 if v > 0 else 1 + 100 / -v, 3)


def norm_name(s: str) -> str:
    s = unicodedata.normalize("NFD", (s or "").lower())
    s = "".join(c for c in s if unicodedata.category(c) != "Mn")
    s = re.sub(r"\b(jr|sr|ii|iii|iv)\b\.?", "", s)
    s = re.sub(r"[^a-z ]", "", s)
    return re.sub(r"\s+", " ", s).strip()


def last_word(s: str) -> str:
    parts = norm_name(s).split(" ")
    return parts[-1] if parts else ""
