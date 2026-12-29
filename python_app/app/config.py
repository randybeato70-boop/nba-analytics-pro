"""Configuración leída de variables de entorno / archivo .env."""
import os
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")


def _bool(name: str, default: str = "true") -> bool:
    return os.getenv(name, default).strip().lower() not in ("false", "0", "no", "")


ODDS_API_KEY = os.getenv("ODDS_API_KEY", "").strip()
ODDS_REGIONS = os.getenv("ODDS_REGIONS", "us")
ODDS_TTL_SEC = int(float(os.getenv("ODDS_TTL_MINUTES", "30")) * 60)
ODDS_PROPS_TTL_SEC = int(float(os.getenv("ODDS_PROPS_TTL_MINUTES", "120")) * 60)
ODDS_PROPS_ENABLED = _bool("ODDS_PROPS_ENABLED", "true")

SQLITE_PATH = os.getenv("SQLITE_PATH", str(BASE_DIR / "data" / "cache.sqlite"))
LIVE_REFRESH_SECONDS = int(os.getenv("LIVE_REFRESH_SECONDS", "30"))
FULL_REFRESH_MINUTES = int(os.getenv("FULL_REFRESH_MINUTES", "5"))
PORT = int(os.getenv("PORT", "8000"))


def odds_enabled() -> bool:
    return bool(ODDS_API_KEY)


def props_enabled() -> bool:
    return odds_enabled() and ODDS_PROPS_ENABLED
