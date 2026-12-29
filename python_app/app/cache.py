"""Caché clave/valor en SQLite con TTL, deduplicación de peticiones y stale-if-error.

Evita agotar los límites de ESPN / The Odds API: cada respuesta se guarda con una fecha de
expiración y sólo se vuelve a pedir cuando caduca (o si se fuerza la actualización).
"""
import json
import os
import sqlite3
import threading
import time
from typing import Any, Callable, Optional, Union

from . import config

_lock = threading.RLock()
_key_locks: dict[str, threading.Lock] = {}

os.makedirs(os.path.dirname(config.SQLITE_PATH) or ".", exist_ok=True)
_conn = sqlite3.connect(config.SQLITE_PATH, check_same_thread=False)
_conn.execute("PRAGMA journal_mode=WAL")
_conn.execute(
    """CREATE TABLE IF NOT EXISTS api_cache (
        key TEXT PRIMARY KEY,
        payload TEXT NOT NULL,
        expires_at REAL NOT NULL,
        updated_at REAL NOT NULL
    )"""
)
_conn.commit()


def _row(key: str) -> Optional[tuple[Any, float]]:
    with _lock:
        cur = _conn.execute("SELECT payload, expires_at FROM api_cache WHERE key=?", (key,))
        r = cur.fetchone()
    return (json.loads(r[0]), r[1]) if r else None


def set_value(key: str, value: Any, ttl: int = 86400 * 30) -> None:
    now = time.time()
    with _lock:
        _conn.execute(
            "INSERT INTO api_cache(key,payload,expires_at,updated_at) VALUES(?,?,?,?) "
            "ON CONFLICT(key) DO UPDATE SET payload=excluded.payload, expires_at=excluded.expires_at, updated_at=excluded.updated_at",
            (key, json.dumps(value), now + ttl, now),
        )
        _conn.commit()


def get_value(key: str) -> Any:
    r = _row(key)
    return r[0] if r else None


def count() -> int:
    with _lock:
        return _conn.execute("SELECT count(*) FROM api_cache").fetchone()[0]


def cached(
    key: str,
    ttl: Union[int, Callable[[Any], int]],
    loader: Callable[[], Any],
    force: bool = False,
) -> Any:
    row = _row(key)
    if row and not force and row[1] > time.time():
        return row[0]
    with _lock:
        klock = _key_locks.setdefault(key, threading.Lock())
    with klock:
        # otro hilo pudo haber rellenado la caché mientras esperábamos
        row2 = _row(key)
        if row2 and not force and row2[1] > time.time():
            return row2[0]
        try:
            value = loader()
        except Exception:
            if row2:
                return row2[0]  # stale-if-error
            raise
        t = ttl(value) if callable(ttl) else ttl
        set_value(key, value, int(t))
        return value
