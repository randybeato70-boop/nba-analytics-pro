# 🏀 NBA Analytics Pro (versión Python)

Aplicación web en modo oscuro y responsiva (PC y celular) con:

1. **Panel diario** de partidos (por jugar / en vivo / final), marcador y hora local.
2. **Box score completo** por partido y por jugador: MIN, PTS, REB, AST, STL, BLK, TOV, triples, FG%, 3P%, FT% y +/-.
3. **Historial y tendencias**: promedio de temporada, últimos 5 y 10 partidos, indicador de racha 🔥 / 🧊 y gráfico Chart.js.
4. **Apuestas y probabilidades (%)**: moneyline, spread, totales y props de puntos/rebotes/asistencias, ordenadas de mayor a menor
   probabilidad, con filtros (≥60/70/80/90 %, cuota decimal mínima, mercado, solo valor EV+), explicación y etiqueta de riesgo.
5. **Actualización automática** con APScheduler + caché SQLite (no agota los límites de las APIs).

> ⚠️ Ningún modelo garantiza resultados. Las probabilidades son estimaciones estadísticas con fines informativos.

## Estructura de carpetas

```
python_app/
├── requirements.txt
├── .env.example            # copia a .env y pon tu ODDS_API_KEY
├── README.md
├── app/
│   ├── main.py             # FastAPI: endpoints /api/* + sirve el frontend
│   ├── config.py           # variables de entorno
│   ├── cache.py            # caché SQLite con TTL, dedupe y stale-if-error
│   ├── http_client.py      # requests con reintentos + pool de hilos
│   ├── espn.py             # ESPN public API (scoreboard, box score, game log, calendario, rosters, líneas)
│   ├── nba_api_provider.py # nba_api + pandas: DefRtg / OffRtg / Pace oficiales (opcional)
│   ├── odds.py             # The Odds API (cuotas decimales, mejor precio entre casas, props)
│   ├── model.py            # modelo estadístico ponderado (pandas)
│   ├── service.py          # lógica: partidos, jugadores, liga, oportunidades
│   └── scheduler.py        # APScheduler (jobs en vivo y completo)
└── static/
    ├── index.html          # HTML + Tailwind (CDN) + Chart.js (CDN)
    └── app.js              # SPA vanilla JS
```

## Instalación y arranque (comandos exactos)

```bash
cd python_app

# 1) Entorno virtual + dependencias (Python 3.10+)
python3 -m venv .venv
source .venv/bin/activate            # Windows: .venv\Scripts\activate
pip install -r requirements.txt

# 2) Configurar la clave de The Odds API
cp .env.example .env                 # Windows: copy .env.example .env
#   edita .env y escribe:  ODDS_API_KEY=tu_clave
#   (o exporta la variable:  export ODDS_API_KEY=tu_clave)

# 3) Arrancar
uvicorn app.main:app --host 0.0.0.0 --port 8000
```

Abre <http://localhost:8000> (en el celular, usa la IP de tu PC: `http://192.168.x.x:8000`).
Documentación interactiva de la API: <http://localhost:8000/docs>.

Obtén la clave gratuita en <https://the-odds-api.com> (500 créditos/mes).
**Sin clave** la app sigue funcionando: usa las líneas de ESPN (DraftKings) para moneyline/spread/totales y,
para props de jugador, líneas de referencia del modelo (sin cuota, con "cuota justa").

## Endpoints

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/api/games?date=YYYYMMDD` | Partidos del día + cuotas |
| GET | `/api/games/{id}` | Box score completo |
| GET | `/api/players/{id}` | Promedios, L5/L10, tendencia, historial |
| GET | `/api/bets?date=YYYYMMDD` | Oportunidades ordenadas por probabilidad |
| GET | `/api/status` | Estado de fuentes, cuota de créditos, última actualización |
| POST | `/api/refresh` | Fuerza actualización |

## Modelo de probabilidad

* **Forma ponderada**: últimos 5 = 40 %, últimos 10 = 30 %, temporada = 30 %.
* **Equipos**: puntos esperados = (ataque propio + defensa rival) / 2 ± localía (+2.5 de margen para el local).
  Moneyline / spread = `Φ(margen/12.5)`, totales = `Φ((proyección − línea)/17)`.
* **Jugadores**: media ponderada de la estadística + ajuste local/visitante + factor de defensa del rival
  (puntos permitidos / media de liga); probabilidad = 70 % distribución normal + 30 % frecuencia real en los últimos 10 partidos.
* **Mercado**: la probabilidad final se mezcla (60 % modelo / 40 % probabilidad implícita sin margen) para evitar sobreconfianza.
* **Valor (EV)** = `probabilidad × cuota − 1`. **Cuota justa** = `1 / probabilidad`.
* **Riesgo**: BAJO ≥ 75 %, MEDIO ≥ 62 %, ALTO por debajo (se degrada si la cuota es alta o el EV es negativo).

## Consumo de la Odds API

Moneyline + spread + totales de **todos** los partidos = 3 créditos por consulta (cacheado `ODDS_TTL_MINUTES`, 30 min).
Props de jugador = 3 créditos por partido (cacheado `ODDS_PROPS_TTL_MINUTES`, 120 min). Para ahorrar, pon
`ODDS_PROPS_ENABLED=false` o sube los TTL. El saldo restante se muestra en la cabecera de la web.

## Fuentes

* **ESPN public API** (principal): marcadores, box scores, game logs, calendarios, rosters y líneas de respaldo.
* **nba_api**: estadísticas avanzadas por equipo (DefRtg, Pace) vía pandas; si `stats.nba.com` no responde se omite sin romper la app.
* **The Odds API**: cuotas y líneas de múltiples casas (mejor precio por mercado) y props de jugador.
