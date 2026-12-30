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

## Fase 2 — Probabilidades y picks (pendiente de publicación)
- [x] % de victoria sin vig por equipo en cada tarjeta y en el detalle (DET 1.271 / NO 3.93 → 75.6% / 24.4%).
- [x] Mejor pick con su % en cada tarjeta (o "Sin pick recomendado").
- [x] "Picks del partido": hasta 5 mejores de ese juego con cuota real + probabilidad estimada > implícita (EV > 0), ordenados por mayor probabilidad estimada y desempate por EV.
- [x] Toggle rápido "Solo alta prob. (≥90%)" en tarjetas y en "Picks del partido", manteniendo la opción de ver todos los de EV > 0.
- [x] Cada pick muestra mercado, línea, cuota, % estimado, % implícito, ventaja, confianza y "Por qué" con datos reales (L5/L10/temporada, local/visitante, defensa rival, minutos, lesiones y descanso).
- [x] Props: proyección ponderada L5/L10/temporada ajustada por rival y minutos + probabilidad Over/Under por desviación estándar (Normal).
- [x] Nunca se inventan cuotas ni porcentajes: sin cuota real = sin pick recomendado.
- [x] `npx tsc --noEmit` y `npm run build` OK.
- [ ] Revisión y aprobación antes de publicar.

## Fase 3 — Apuestas por secciones plegables
- [ ] Pendiente.

## Fase 4 — En vivo (cancha SVG, animaciones, play-by-play en español)
- [ ] Pendiente.

## Fase 5 — Historial de picks
- [ ] Pendiente.
