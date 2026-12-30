# Progreso NBA Analytics Pro

## Respaldo
- Tag `backup-pre-fase1` creado y subido sobre `913be84` (versión publicada antes de Fase 1).

## Fase 1 — Diseño (publicada)
- [x] Iconos SVG estilo Lucide (stroke 1.5), sin emojis en UI.
- [x] Paleta azul oscuro + naranja, bordes sutiles, jerarquía clara, `tabular-nums`.
- [x] Pestañas Box score (selector visitante/local), Apuestas, En vivo.
- [x] Fechas capitalizadas y "Actualizado hace X s".
- [x] Filtro +90% apagado por defecto (también Líderes/Tendencias).
- [x] Mensajes explicativos cuando no hay datos.
- [x] `npx tsc --noEmit` y `npm run build` OK.
- [x] Commit/push (`59689de`) y Vercel confirmado (HTTP 200).

## Fase 2 — Probabilidades y picks (publicada)
- [x] % de victoria sin vig por equipo en cada tarjeta y en el detalle (DET 1.271 / NO 3.93 → 75.6% / 24.4%).
- [x] Mejor pick con su % en cada tarjeta (o "Sin pick recomendado").
- [x] "Picks del partido": hasta 5 mejores de ese juego con cuota real + probabilidad estimada > implícita (EV > 0), ordenados por mayor probabilidad estimada y desempate por EV.
- [x] Toggle rápido "Solo alta prob. (≥90%)" en tarjetas y en "Picks del partido", manteniendo la opción de ver todos los de EV > 0.
- [x] Cada pick muestra mercado, línea, cuota, % estimado, % implícito, ventaja, confianza y "Por qué" con datos reales (L5/L10/temporada, local/visitante, defensa rival, minutos, lesiones y descanso).
- [x] Props: proyección ponderada L5/L10/temporada ajustada por rival y minutos + probabilidad Over/Under por desviación estándar (Normal).
- [x] Nunca se inventan cuotas ni porcentajes: sin cuota real = sin pick recomendado.
- [x] `npx tsc --noEmit` y `npm run build` OK.
- [x] Commit/push (`0ecbdc7`) y Vercel confirmado (HTTP 200).

## Fase 3 — Apuestas por secciones plegables (cerrada)
- [x] Secciones plegables (`CollapsibleSection`) en el detalle del partido (Mercados del partido, Props por jugador, equipos, comparativa/referencia) y en Apuestas y Props (agrupadas por partido).
- [x] Mercados sin cuota real ocultos de la lista de apuestas; referencias del modelo separadas e informativas, sin generar picks ni % inventados.
- [x] Caché de cuotas y props en `api_cache` con stale-if-error y control de entradas en Ajustes; protección de la cuota gratuita de The Odds API.
- [x] Explicación explícita de filtros vacíos con botón «Quitar filtros» y corrección de desbordamiento en controles móviles.
- [x] Banners de error sin emojis (`ErrorBanner`).

## Fase 4 — En vivo (cancha SVG, animaciones, play-by-play en español) (cerrada)
- [x] Cancha SVG de media cancha con aro, arco de 3 puntos, pintada y tiros desde coordenadas reales ESPN (filtrando centinelas inválidos).
- [x] Animación del último tiro (trayectoria hacia el aro + pulso), mapa de tiros con filtro por equipo, anotados/fallados y 3PT.
- [x] Posesión actual, rachas (actual y mayor parcial), líderes (PTS/REB/AST enlazados al jugador) y gráfica de probabilidad de victoria jugada a jugada (ESPN).
- [x] Avance orientativo de los picks pre-partido del juego.
- [x] Play-by-play en español, actualización automática cada 13 s, filtros (todas / canastas / por equipo) y rótulo «Recreación jugada a jugada» con aviso de fuente oficial.

## Fase 5 — Historial de picks (cerrada)
- [x] Tabla `pick_history` creada automáticamente en Neon (sin tocar `src/db/index.ts` ni `DATABASE_URL`).
- [x] Picks pre-partido guardados con cuota real y EV > 0 (sin duplicados) al consultar apuestas del día o del partido.
- [x] Resolución con marcadores finales y box score de ESPN: ganados, perdidos, empates y pendientes; jugadores sin dato real (DNP) = empate, nunca acierto inventado.
- [x] Estadísticas reales: total, ganados, perdidos, pendientes, % de aciertos sobre resueltos, unidades y ROI.
- [x] Sección «Historial de Picks» en menú y navegación móvil + seguimiento de picks en el Gamecast.

## Correcciones finales
- [x] `npx tsc --noEmit` (0 errores) y `npm run build` (0 errores).
- [x] Emojis residuales eliminados, filtros vacíos explicados y diseño móvil/iPhone sin desbordamiento.
- [x] Commit único `fix: correcciones finales y cierre de pendientes` y push a `origin main`.
