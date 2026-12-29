import time
from concurrent.futures import ThreadPoolExecutor
from typing import Any, Callable, Iterable, Optional

import requests

_session = requests.Session()
_session.headers.update({"User-Agent": "Mozilla/5.0 NBA-Analytics-Pro"})


def get_json(url: str, params: Optional[dict] = None, headers: Optional[dict] = None, retries: int = 1):
    """GET con reintentos. Devuelve (json, headers)."""
    last: Exception | None = None
    for _ in range(retries + 1):
        try:
            r = _session.get(url, params=params, headers=headers, timeout=20)
            r.raise_for_status()
            return r.json(), r.headers
        except Exception as e:  # noqa: BLE001
            last = e
            time.sleep(0.4)
    raise last  # type: ignore[misc]


def pool_map(items: Iterable[Any], limit: int, fn: Callable[[Any], Any]) -> list[Any]:
    """Aplica fn a cada item con concurrencia limitada. Los errores se devuelven como None."""
    items = list(items)

    def safe(x: Any):
        try:
            return fn(x)
        except Exception:  # noqa: BLE001
            return None

    with ThreadPoolExecutor(max_workers=max(1, min(limit, len(items) or 1))) as ex:
        return list(ex.map(safe, items))
