"""NBA Analytics Pro – API FastAPI + frontend estático.

Arranque:  uvicorn app.main:app --reload --port 8000
"""
import re
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException, Query
from fastapi.staticfiles import StaticFiles

from . import scheduler, service

STATIC_DIR = Path(__file__).resolve().parent.parent / "static"


@asynccontextmanager
async def lifespan(_: FastAPI):
    scheduler.start()
    yield
    scheduler.stop()


app = FastAPI(title="NBA Analytics Pro", version="1.0.0", lifespan=lifespan)


def _date(raw: str | None) -> str:
    return raw if raw and re.fullmatch(r"\d{8}", raw) else service.today_et()


def _upstream(e: Exception) -> HTTPException:
    return HTTPException(status_code=502, detail=str(e))


# Los endpoints son `def` (no async): FastAPI los ejecuta en un pool de hilos, ideal para I/O bloqueante.
@app.get("/api/health")
def health():
    return {"ok": True}


@app.get("/api/status")
def status():
    return service.get_status()


@app.get("/api/games")
def games(date: str | None = Query(None, description="YYYYMMDD (hora del Este de EE. UU.)")):
    try:
        return service.get_games(_date(date))
    except Exception as e:  # noqa: BLE001
        raise _upstream(e)


@app.get("/api/games/{game_id}")
def game_box(game_id: str):
    if not game_id.isdigit():
        raise HTTPException(400, "id inválido")
    try:
        return service.get_box_score(game_id)
    except Exception as e:  # noqa: BLE001
        raise _upstream(e)


@app.get("/api/players/{player_id}")
def player(player_id: str):
    if not player_id.isdigit():
        raise HTTPException(400, "id inválido")
    try:
        return service.get_player(player_id)
    except Exception as e:  # noqa: BLE001
        raise _upstream(e)


@app.get("/api/bets")
def bets(date: str | None = None):
    try:
        return service.get_bets(_date(date))
    except Exception as e:  # noqa: BLE001
        raise _upstream(e)


@app.post("/api/refresh")
def refresh():
    """Fuerza una actualización manual (ignora la caché de partidos y apuestas del día)."""
    try:
        d = service.today_et()
        g = service.get_games(d, force=True)
        b = service.get_bets(d, force=True)
        service.mark_refresh({"games": len(g["games"]), "live": sum(1 for x in g["games"] if x["status"] == "in"),
                              "opportunities": len(b["items"]), "manual": True})
        return {"ok": True, "games": len(g["games"]), "opportunities": len(b["items"])}
    except Exception as e:  # noqa: BLE001
        raise _upstream(e)


# Frontend (HTML + Tailwind + Chart.js). Debe montarse al final para no tapar /api/*.
app.mount("/", StaticFiles(directory=STATIC_DIR, html=True), name="static")
