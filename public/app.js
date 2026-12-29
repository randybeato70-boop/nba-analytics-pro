/* NBA Analytics Pro – frontend (vanilla JS + Tailwind + Chart.js) */
"use strict";

const $ = (s, el = document) => el.querySelector(s);
const view = $("#view");
const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const n = (v, d = 0) => (v === null || v === undefined || Number.isNaN(v) ? "–" : Number(v).toFixed(d));
const pctf = (v) => (v === null || v === undefined ? "–" : Number(v).toFixed(1));
const sign = (v) => (v > 0 ? "+" + v : String(v));

/* ───────── estado ───────── */
function etToday() {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" })
    .formatToParts(new Date());
  const g = (t) => p.find((x) => x.type === t).value;
  return g("year") + g("month") + g("day");
}
const state = {
  date: etToday(),
  today: etToday(),
  filters: { minProb: 60, minOdds: 0, kind: "all", onlyReal: false, onlyValue: false },
  boxTab: 0,
  chart: null,
  lastRoute: "",
};

function shiftDate(yyyymmdd, days) {
  const d = new Date(Date.UTC(+yyyymmdd.slice(0, 4), +yyyymmdd.slice(4, 6) - 1, +yyyymmdd.slice(6, 8)));
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10).replace(/-/g, "");
}
const toInput = (s) => `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
const fromInput = (s) => s.replace(/-/g, "");
function prettyDate(s) {
  const d = new Date(Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8), 12));
  return d.toLocaleDateString("es", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
}
const localTime = (iso) => new Date(iso).toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit" });

async function api(path, opts) {
  const r = await fetch(path, opts);
  let j = {};
  try { j = await r.json(); } catch { /* sin cuerpo */ }
  if (!r.ok) throw new Error(j.error || j.detail || `Error ${r.status}`);
  return j;
}

const spinner = (t = "Cargando…") =>
  `<div class="py-16 text-center text-slate-400"><div class="mx-auto mb-3 h-8 w-8 animate-spin rounded-full border-2 border-slate-700 border-t-orange-500"></div>${esc(t)}</div>`;
const errorBox = (m) =>
  `<div class="rounded-xl border border-red-900/60 bg-red-950/40 p-4 text-sm text-red-300">⚠️ ${esc(m)}</div>`;

/* ───────── navegación ───────── */
const NAV = [
  { href: "#/", label: "Partidos", icon: "📅", match: /^#?\/?$|^#\/(game|player)/ },
  { href: "#/bets", label: "Apuestas %", icon: "🎯", match: /^#\/bets/ },
];
function renderNav() {
  const h = location.hash || "#/";
  const active = (x) => (x.href === "#/bets" ? /^#\/bets/.test(h) : !/^#\/bets/.test(h));
  $("#nav-desktop").innerHTML = NAV.map(
    (x) => `<a href="${x.href}" class="rounded-lg px-3 py-1.5 ${active(x) ? "bg-orange-500/15 text-orange-400" : "text-slate-300 hover:bg-slate-800"}">${x.icon} ${x.label}</a>`,
  ).join("");
  $("#nav-mobile").innerHTML = NAV.map(
    (x) => `<a href="${x.href}" class="py-3 text-center ${active(x) ? "text-orange-400 font-semibold" : "text-slate-400"}">${x.icon} ${x.label}</a>`,
  ).join("");
}

function dateNav(target) {
  const isToday = state.date === state.today;
  return `
  <div class="mb-4 flex flex-wrap items-center gap-2">
    <button data-d="-1" class="dn rounded-lg border border-slate-700 px-3 py-1.5 text-sm hover:bg-slate-800">←</button>
    <input id="dn-input" type="date" value="${toInput(state.date)}" class="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm" />
    <button data-d="1" class="dn rounded-lg border border-slate-700 px-3 py-1.5 text-sm hover:bg-slate-800">→</button>
    ${isToday ? "" : `<button id="dn-today" class="rounded-lg bg-orange-500 px-3 py-1.5 text-sm font-semibold text-slate-950">Hoy</button>`}
    <span class="ml-1 text-sm capitalize text-slate-400">${esc(prettyDate(state.date))}</span>
  </div>`;
}
function bindDateNav() {
  document.querySelectorAll(".dn").forEach((b) =>
    b.addEventListener("click", () => { state.date = shiftDate(state.date, +b.dataset.d); route(); }));
  const inp = $("#dn-input");
  if (inp) inp.addEventListener("change", () => { if (inp.value) { state.date = fromInput(inp.value); route(); } });
  const t = $("#dn-today");
  if (t) t.addEventListener("click", () => { state.date = state.today; route(); });
}

/* ───────── partidos del día ───────── */
function statusBadge(g) {
  if (g.status === "in")
    return `<span class="inline-flex items-center gap-1.5 rounded-full bg-red-500/15 px-2 py-0.5 text-xs font-semibold text-red-400"><span class="live-dot h-1.5 w-1.5 rounded-full bg-red-500"></span>EN VIVO · ${esc(g.statusText)}</span>`;
  if (g.status === "post")
    return `<span class="rounded-full bg-slate-700/50 px-2 py-0.5 text-xs font-semibold text-slate-300">FINAL</span>`;
  return `<span class="rounded-full bg-sky-500/15 px-2 py-0.5 text-xs font-semibold text-sky-300">POR JUGAR · ${esc(localTime(g.startTime))}</span>`;
}
function teamRow(t, g, winner) {
  const showScore = g.status !== "pre";
  return `<div class="flex items-center gap-3 py-1.5">
    <img src="${esc(t.logo)}" alt="" loading="lazy" class="h-9 w-9 object-contain" onerror="this.style.visibility='hidden'" />
    <div class="min-w-0 flex-1">
      <div class="truncate ${winner ? "font-bold text-white" : "text-slate-200"}">${esc(t.name)}</div>
      <div class="text-xs text-slate-500">${esc(t.record)}</div>
    </div>
    <div class="text-2xl tabular-nums ${winner ? "font-extrabold text-white" : "font-semibold text-slate-400"}">${showScore ? n(t.score) : ""}</div>
  </div>`;
}
function oddsLine(g) {
  const o = g.odds;
  if (!o || g.status !== "pre") return "";
  const ml = o.moneyline;
  const parts = [];
  if (ml.home || ml.away) parts.push(`ML <b class="text-slate-300">${g.away.abbr} ${n(ml.away, 2)}</b> / <b class="text-slate-300">${g.home.abbr} ${n(ml.home, 2)}</b>`);
  if (o.spread) parts.push(`Spread <b class="text-slate-300">${g.home.abbr} ${sign(o.spread.home)}</b>`);
  if (o.total) parts.push(`Total <b class="text-slate-300">${o.total.line}</b>`);
  return `<div class="mt-2 border-t border-slate-800 pt-2 text-[11px] text-slate-500 flex flex-wrap gap-x-3 gap-y-1">${parts.join("")}<span class="ml-auto">${esc(o.book)}</span></div>`;
}
function leadersLine(g) {
  if (g.status === "pre") return "";
  const pts = g.leaders.filter((l) => l.cat === "points").sort((a, b) => b.value - a.value);
  if (!pts.length) return "";
  return `<div class="mt-2 text-[11px] text-slate-500">Líderes: ${pts
    .map((l) => `<a class="text-slate-300 hover:text-orange-400" href="#/player/${l.athleteId}">${esc(l.name)}</a> ${l.value} pts`)
    .join(" · ")}</div>`;
}
function gameCard(g) {
  const hs = g.home.score, as = g.away.score;
  const final = g.status === "post";
  const hw = final && hs > as, aw = final && as > hs;
  return `<div class="group rounded-2xl border border-slate-800 bg-slate-900/70 p-4 transition hover:border-orange-500/50">
    <a href="#/game/${g.id}" class="block">
      <div class="mb-2 flex items-center justify-between gap-2">${statusBadge(g)}<span class="truncate text-[11px] text-slate-500">${esc(g.venue)}</span></div>
      ${teamRow(g.away, g, aw)}${teamRow(g.home, g, hw)}
    </a>
    ${leadersLine(g)}${oddsLine(g)}
    <a href="#/game/${g.id}" class="mt-3 block text-center text-xs font-semibold text-orange-400 hover:underline">Ver box score completo →</a>
  </div>`;
}

async function viewGames(silent) {
  if (!silent) view.innerHTML = dateNav() + spinner("Cargando partidos…");
  try {
    const d = await api(`/api/games?date=${state.date}`);
    const live = d.games.filter((g) => g.status === "in");
    const pre = d.games.filter((g) => g.status === "pre");
    const post = d.games.filter((g) => g.status === "post");
    const sect = (title, arr) =>
      arr.length ? `<h2 class="mb-2 mt-5 text-sm font-semibold uppercase tracking-wider text-slate-400">${title} <span class="text-slate-600">(${arr.length})</span></h2>
        <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">${arr.map(gameCard).join("")}</div>` : "";
    view.innerHTML = dateNav() +
      (d.games.length
        ? sect("En vivo", live) + sect("Por jugar", pre) + sect("Finalizados", post)
        : `<div class="rounded-xl border border-slate-800 bg-slate-900/60 p-8 text-center text-slate-400">No hay partidos NBA programados para esta fecha.</div>`) +
      `<p class="mt-6 text-[11px] text-slate-600">Actualizado ${new Date(d.updatedAt).toLocaleTimeString("es")} · se refresca solo cada 30 s.</p>`;
    bindDateNav();
  } catch (e) {
    if (!silent) { view.innerHTML = dateNav() + errorBox(e.message); bindDateNav(); }
  }
}

/* ───────── box score ───────── */
const BOX_COLS = [
  ["min", "MIN", 0], ["pts", "PTS", 0], ["reb", "REB", 0], ["ast", "AST", 0], ["stl", "STL", 0], ["blk", "BLK", 0], ["tov", "TOV", 0],
  ["fg", "FG", 0], ["fgPct", "FG%", 1], ["tp", "3P", 0], ["tpPct", "3P%", 1], ["ft", "FT", 0], ["ftPct", "FT%", 1], ["pm", "+/-", 0],
];
function cell(p, key, dec) {
  if (p.dnp) return "–";
  if (key === "fg") return `${n(p.fgm)}-${n(p.fga)}`;
  if (key === "tp") return `${n(p.tpm)}-${n(p.tpa)}`;
  if (key === "ft") return `${n(p.ftm)}-${n(p.fta)}`;
  if (key === "pm") return p.pm === null || p.pm === undefined ? "–" : `<span class="${p.pm > 0 ? "text-emerald-400" : p.pm < 0 ? "text-red-400" : ""}">${sign(p.pm)}</span>`;
  if (key.endsWith("Pct")) return pctf(p[key]);
  return n(p[key], dec);
}
function boxTable(t) {
  const head = BOX_COLS.map((c) => `<th>${c[1]}</th>`).join("");
  const rows = t.players.map((p) => {
    const hot = !p.dnp && p.pts >= 25;
    return `<tr class="${p.dnp ? "opacity-50" : ""}">
      <td><a href="#/player/${p.id}" class="flex items-center gap-2 ${hot ? "text-orange-300" : "text-slate-100"} hover:text-orange-400">
        <span>${esc(p.name)}</span><span class="text-[10px] text-slate-500">${esc(p.pos)}${p.starter ? " · T" : ""}</span></a>
        ${p.dnp ? `<div class="text-[10px] text-slate-600">DNP ${esc(p.reason)}</div>` : ""}</td>
      ${BOX_COLS.map((c) => `<td class="${c[0] === "pts" && !p.dnp ? "font-bold text-white" : "text-slate-300"}">${cell(p, c[0], c[2])}</td>`).join("")}
    </tr>`;
  }).join("");
  const tt = t.totals;
  const total = t.players.length
    ? `<tr class="border-t-2 border-slate-700 font-semibold"><td>Equipo</td>${BOX_COLS.map((c) => {
        const v = c[0] === "min" ? "" : cell({ ...tt, dnp: false }, c[0], c[2]);
        return `<td class="text-slate-200">${c[0] === "pm" ? "" : v}</td>`;
      }).join("")}</tr>` : "";
  return `<div class="scroll-x rounded-xl border border-slate-800 bg-slate-900"><table class="tbl w-full text-sm"><thead><tr><th>Jugador</th>${head}</tr></thead><tbody>${rows}${total}</tbody></table></div>`;
}
function lineScore(b) {
  const maxP = Math.max(...b.teams.map((t) => (t.team.linescores || []).length), 4);
  const hdr = Array.from({ length: maxP }, (_, i) => `<th>${i < 4 ? "Q" + (i + 1) : "OT" + (i - 3)}</th>`).join("");
  const row = (t) => `<tr><td class="font-semibold">${esc(t.team.abbr)}</td>${Array.from({ length: maxP }, (_, i) => `<td>${(t.team.linescores || [])[i] ?? "–"}</td>`).join("")}<td class="font-extrabold text-white">${n(t.team.score)}</td></tr>`;
  const ordered = [...b.teams].sort((a, c) => (a.homeAway === "away" ? -1 : 1) - (c.homeAway === "away" ? -1 : 1));
  return `<div class="scroll-x"><table class="tbl text-sm w-full max-w-md"><thead><tr><th></th>${hdr}<th>T</th></tr></thead><tbody>${ordered.map(row).join("")}</tbody></table></div>`;
}

async function viewGame(id, silent) {
  if (!silent) view.innerHTML = spinner("Cargando box score…");
  try {
    const b = await api(`/api/games/${id}`);
    const [home, away] = [b.teams.find((t) => t.homeAway === "home"), b.teams.find((t) => t.homeAway === "away")];
    const tabs = b.teams.map((t, i) =>
      `<button data-tab="${i}" class="tab rounded-lg px-3 py-1.5 text-sm font-semibold ${state.boxTab === i ? "bg-orange-500 text-slate-950" : "border border-slate-700 text-slate-300"}">${esc(t.team.abbr)} <span class="text-xs opacity-70">${t.homeAway === "home" ? "local" : "visita"}</span></button>`).join("");
    const o = b.odds;
    const oddsHtml = o && b.game.status === "pre"
      ? `<div class="mt-3 rounded-lg bg-slate-800/50 p-3 text-xs text-slate-400">Líneas (${esc(o.book)}): ${o.spread ? `Spread ${home.team.abbr} ${sign(o.spread.home)} · ` : ""}${o.total ? `Total ${o.total.line} · ` : ""}ML ${away.team.abbr} ${n(o.moneyline.away, 2)} / ${home.team.abbr} ${n(o.moneyline.home, 2)}</div>` : "";
    const statusTxt = b.game.status === "in" ? `<span class="text-red-400 font-semibold"><span class="live-dot">●</span> EN VIVO · ${esc(b.game.statusText)}</span>` : b.game.status === "post" ? "Final" : esc(localTime(b.game.startTime)) + " (hora local)";
    view.innerHTML = `
      <a href="#/" class="text-sm text-slate-400 hover:text-orange-400">← Partidos</a>
      <div class="mt-3 rounded-2xl border border-slate-800 bg-slate-900/70 p-4 sm:p-5">
        <div class="flex items-center justify-between gap-2 text-xs text-slate-400"><span>${statusTxt}</span><span class="truncate">${esc(b.game.venue)}</span></div>
        <div class="mt-3 grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-center">
          ${[away, home].map((t, i) => `${i === 1 ? `<div class="text-slate-600 text-xl">@</div>` : ""}
            <div><img src="${esc(t.team.logo)}" class="mx-auto h-12 w-12 sm:h-16 sm:w-16 object-contain" onerror="this.style.visibility='hidden'" />
            <div class="mt-1 text-sm sm:text-base font-semibold">${esc(t.team.name)}</div>
            <div class="text-3xl sm:text-5xl font-extrabold tabular-nums">${b.game.status === "pre" ? "–" : n(t.team.score)}</div>
            <div class="text-xs text-slate-500">${esc(t.team.record)}</div></div>`).join("")}
        </div>
        ${b.game.status !== "pre" ? `<div class="mt-4">${lineScore(b)}</div>` : ""}
        ${oddsHtml}
      </div>
      <div class="mt-4 flex gap-2">${tabs}</div>
      <div class="mt-3" id="box">${b.teams[state.boxTab].players.length ? boxTable(b.teams[state.boxTab]) : `<div class="rounded-xl border border-slate-800 bg-slate-900/60 p-6 text-center text-sm text-slate-400">El box score estará disponible cuando empiece el partido.</div>`}</div>
      <p class="mt-3 text-[11px] text-slate-600">T = titular · DNP = no jugó. Toca un jugador para ver su historial, promedios y tendencia.</p>`;
    document.querySelectorAll(".tab").forEach((bt) => bt.addEventListener("click", () => { state.boxTab = +bt.dataset.tab; viewGame(id, true); }));
  } catch (e) {
    if (!silent) view.innerHTML = `<a href="#/" class="text-sm text-slate-400">← Partidos</a><div class="mt-3">${errorBox(e.message)}</div>`;
  }
}

/* ───────── jugador ───────── */
function trendBadge(t) {
  if (t.label === "caliente")
    return `<span class="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-3 py-1 text-sm font-bold text-emerald-400">🔥 Racha positiva <span class="font-medium">(${sign(t.pct)}% vs temporada)</span></span>`;
  if (t.label === "frio")
    return `<span class="inline-flex items-center gap-1 rounded-full bg-red-500/15 px-3 py-1 text-sm font-bold text-red-400">🧊 Racha negativa <span class="font-medium">(${sign(t.pct)}% vs temporada)</span></span>`;
  return `<span class="inline-flex items-center gap-1 rounded-full bg-slate-600/30 px-3 py-1 text-sm font-bold text-slate-300">➖ Estable <span class="font-medium">(${sign(t.pct)}%)</span></span>`;
}
function avgCard(title, a, base) {
  const stat = (k, lab, d = 1, suffix = "") => {
    const diff = base && a[k] !== null && base[k] !== null && base !== a ? a[k] - base[k] : null;
    const arrow = diff === null || Math.abs(diff) < 0.05 ? "" : `<span class="ml-1 text-[10px] ${diff > 0 ? "text-emerald-400" : "text-red-400"}">${diff > 0 ? "▲" : "▼"}</span>`;
    return `<div><div class="text-[10px] uppercase text-slate-500">${lab}</div><div class="text-lg font-bold tabular-nums">${a[k] === null ? "–" : n(a[k], d)}${suffix}${arrow}</div></div>`;
  };
  return `<div class="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
    <div class="mb-3 flex items-baseline justify-between"><h3 class="font-semibold text-slate-200">${title}</h3><span class="text-xs text-slate-500">${a.n} PJ</span></div>
    <div class="grid grid-cols-4 gap-3">${stat("pts", "PTS")}${stat("reb", "REB")}${stat("ast", "AST")}${stat("min", "MIN")}
    ${stat("stl", "STL")}${stat("blk", "BLK")}${stat("tov", "TOV")}${stat("tpm", "3PM")}
    ${stat("fgPct", "FG%", 1)}${stat("tpPct", "3P%", 1)}${stat("ftPct", "FT%", 1)}${stat("pm", "+/-", 1)}</div></div>`;
}
function logTable(games, seasonPts) {
  const head = ["Fecha", "Rival", "Res.", "MIN", "PTS", "REB", "AST", "STL", "BLK", "TOV", "FG", "FG%", "3P", "3P%", "FT", "FT%", "+/-"];
  const rows = games.map((g) => {
    const d = new Date(g.date).toLocaleDateString("es", { day: "2-digit", month: "short" });
    const res = g.result === "W" ? `<span class="text-emerald-400">V</span>` : g.result === "L" ? `<span class="text-red-400">D</span>` : "";
    return `<tr><td>${d}</td><td>${g.home ? "vs" : "@"} ${esc(g.opp)}</td><td>${res} <span class="text-slate-500 text-xs">${esc(g.score)}</span></td>
      <td>${n(g.min)}</td><td class="font-bold ${g.pts >= seasonPts ? "text-emerald-400" : "text-slate-200"}">${n(g.pts)}</td><td>${n(g.reb)}</td><td>${n(g.ast)}</td><td>${n(g.stl)}</td><td>${n(g.blk)}</td><td>${n(g.tov)}</td>
      <td>${n(g.fgm)}-${n(g.fga)}</td><td>${pctf(g.fgPct)}</td><td>${n(g.tpm)}-${n(g.tpa)}</td><td>${pctf(g.tpPct)}</td><td>${n(g.ftm)}-${n(g.fta)}</td><td>${pctf(g.ftPct)}</td>
      <td>${g.pm === null || g.pm === undefined ? "–" : `<span class="${g.pm > 0 ? "text-emerald-400" : g.pm < 0 ? "text-red-400" : ""}">${sign(g.pm)}</span>`}</td></tr>`;
  }).join("");
  return `<div class="scroll-x rounded-xl border border-slate-800 bg-slate-900"><table class="tbl w-full text-sm"><thead><tr>${head.map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table></div>`;
}
function drawChart(d) {
  const el = $("#chart");
  if (!el || !window.Chart) return;
  if (state.chart) state.chart.destroy();
  const labels = d.chart.map((g) => `${g.home ? "vs" : "@"} ${g.opp}`);
  const mk = (label, key, color) => ({ label, data: d.chart.map((g) => g[key]), borderColor: color, backgroundColor: color + "33", tension: 0.3, pointRadius: 3, borderWidth: 2 });
  state.chart = new Chart(el, {
    type: "line",
    data: {
      labels,
      datasets: [
        mk("PTS", "pts", "#f97316"), mk("REB", "reb", "#38bdf8"), mk("AST", "ast", "#a3e635"),
        { label: "Prom. PTS temporada", data: d.chart.map(() => d.season.pts), borderColor: "#f9731688", borderDash: [6, 6], pointRadius: 0, borderWidth: 1 },
      ],
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      plugins: { legend: { labels: { color: "#cbd5e1", boxWidth: 12 } } },
      scales: { x: { ticks: { color: "#64748b", maxRotation: 60 }, grid: { color: "#1e293b" } }, y: { ticks: { color: "#94a3b8" }, grid: { color: "#1e293b" }, beginAtZero: true } },
    },
  });
}
async function viewPlayer(id) {
  view.innerHTML = spinner("Cargando jugador (incluye +/- de los últimos 10 partidos)…");
  try {
    const d = await api(`/api/players/${id}`);
    const p = d.player;
    const form = d.games.slice(0, 10).map((g) => {
      const pra = (g.pts || 0) + (g.reb || 0) + (g.ast || 0);
      const up = pra >= d.trend.season;
      return `<div title="${esc(g.opp)}: ${pra} PRA" class="h-8 w-3 rounded-sm ${up ? "bg-emerald-500" : "bg-red-500"}" style="opacity:${0.35 + Math.min(0.65, Math.abs(pra - d.trend.season) / 20)}"></div>`;
    }).reverse().join("");
    view.innerHTML = `
      <a href="javascript:history.back()" class="text-sm text-slate-400 hover:text-orange-400">← Volver</a>
      <div class="mt-3 flex flex-wrap items-center gap-4 rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
        <img src="${esc(p.headshot)}" class="h-20 w-20 rounded-full bg-slate-800 object-cover object-top" onerror="this.style.visibility='hidden'" />
        <div class="min-w-0 flex-1">
          <h1 class="text-2xl font-extrabold">${esc(p.name)}</h1>
          <div class="flex items-center gap-2 text-sm text-slate-400">${p.teamLogo ? `<img src="${esc(p.teamLogo)}" class="h-5 w-5" />` : ""}${esc(p.teamName)} · ${esc(p.pos)} ${p.jersey ? "· #" + esc(p.jersey) : ""}</div>
          <div class="mt-2">${trendBadge(d.trend)}</div>
        </div>
        <div class="w-full sm:w-auto">
          <div class="text-[10px] uppercase text-slate-500 mb-1">Últimos 10 (PTS+REB+AST vs prom. ${n(d.trend.season, 1)})</div>
          <div class="flex items-end gap-1">${form}</div>
          <div class="mt-1 text-[11px] text-slate-500">Prom. L5: <b class="text-slate-300">${n(d.trend.l5, 1)}</b> · racha ${d.trend.streak > 0 ? d.trend.streak + " juegos sobre el promedio" : d.trend.streak < 0 ? -d.trend.streak + " juegos bajo el promedio" : "—"}</div>
        </div>
      </div>
      <div class="mt-4 grid gap-3 lg:grid-cols-3">${avgCard("Temporada", d.season)}${avgCard("Últimos 10", d.l10, d.season)}${avgCard("Últimos 5", d.l5, d.season)}</div>
      <div class="mt-4 rounded-2xl border border-slate-800 bg-slate-900/70 p-4"><h3 class="mb-2 font-semibold">Evolución últimos ${d.chart.length} partidos</h3><div class="h-64"><canvas id="chart"></canvas></div></div>
      <h3 class="mb-2 mt-5 font-semibold">Historial completo de partidos <span class="text-xs font-normal text-slate-500">(verde = por encima de su promedio de puntos)</span></h3>
      ${logTable(d.games, d.season.pts ?? 0)}
      <p class="mt-2 text-[11px] text-slate-600">El +/- se obtiene del box score y está disponible para los últimos 10 partidos.</p>`;
    drawChart(d);
  } catch (e) {
    view.innerHTML = `<a href="javascript:history.back()" class="text-sm text-slate-400">← Volver</a><div class="mt-3">${errorBox(e.message)}</div>`;
  }
}

/* ───────── apuestas ───────── */
const KIND_LABEL = { moneyline: "Moneyline", spread: "Spread", total: "Total", prop: "Prop jugador" };
const RISK = {
  bajo: ["Riesgo BAJO", "bg-emerald-500/15 text-emerald-400 border-emerald-500/40"],
  medio: ["Riesgo MEDIO", "bg-amber-500/15 text-amber-400 border-amber-500/40"],
  alto: ["Riesgo ALTO", "bg-red-500/15 text-red-400 border-red-500/40"],
};
function ringColor(p) { return p >= 80 ? "#10b981" : p >= 70 ? "#84cc16" : p >= 60 ? "#f59e0b" : "#f97316"; }

function betCard(o) {
  const r = RISK[o.risk];
  const oddsChip = o.hasRealOdds
    ? `<span class="rounded-md bg-slate-800 px-2 py-1 text-sm font-bold">Cuota ${n(o.odds, 2)}</span><span class="text-xs text-slate-500">implícita ${n(o.implied, 1)}%</span>`
    : `<span class="rounded-md bg-slate-800 px-2 py-1 text-xs font-semibold text-slate-300" title="Sin cuota de casa: cuota justa del modelo">Cuota justa ${n(o.fairOdds, 2)}</span><span class="text-xs text-slate-500">sin cuota real</span>`;
  const edge = o.edge === null ? "" : `<span class="rounded-md px-2 py-1 text-xs font-bold ${o.value ? "bg-emerald-500/15 text-emerald-400" : "bg-slate-800 text-slate-400"}">${o.value ? "VALOR " : "EV "}${sign(o.edge)}%</span>`;
  return `<div class="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
    <div class="flex gap-3">
      <div class="ring" style="--p:${o.probability};--c:${ringColor(o.probability)}"><span>${n(o.probability, 0)}%</span></div>
      <div class="min-w-0 flex-1">
        <div class="flex flex-wrap items-center gap-2"><span class="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400">${KIND_LABEL[o.kind]}</span>
          <span class="text-[11px] text-slate-500">${esc(o.matchup)} · ${esc(localTime(o.startTime))}</span></div>
        <div class="mt-1 text-base font-bold leading-snug">${o.playerId ? `<a class="hover:text-orange-400" href="#/player/${o.playerId}">${esc(o.pick)}</a>` : esc(o.pick)}</div>
        <div class="mt-2 flex flex-wrap items-center gap-2">${oddsChip}${edge}
          <span class="rounded-md border px-2 py-1 text-xs font-bold ${r[1]}" title="Estado de riesgo estimado según probabilidad, cuota y valor">${r[0]}</span></div>
      </div>
    </div>
    <details class="mt-3"><summary class="text-xs font-semibold text-orange-400">¿Por qué? · Probabilidad estimada ${n(o.probability, 1)}% ▾</summary>
      <p class="mt-2 text-xs leading-relaxed text-slate-400">${esc(o.explanation)}</p>
      <p class="mt-1 text-[11px] text-slate-600">Fuente de cuota: ${esc(o.book)} · <a class="underline" href="#/game/${o.gameId}">ver partido</a></p></details>
  </div>`;
}

function chip(active, attrs, label) {
  return `<button ${attrs} class="rounded-full border px-3 py-1 text-sm ${active ? "border-orange-500 bg-orange-500/15 text-orange-300 font-semibold" : "border-slate-700 text-slate-300 hover:bg-slate-800"}">${label}</button>`;
}
async function viewBets(silent) {
  if (!silent) view.innerHTML = dateNav() + spinner("Calculando probabilidades (primera vez puede tardar unos segundos)…");
  try {
    const d = await api(`/api/bets?date=${state.date}`);
    const f = state.filters;
    const items = d.items.filter((o) =>
      o.probability >= f.minProb && (f.kind === "all" || o.kind === f.kind) &&
      (!f.onlyReal || o.hasRealOdds) && (!f.onlyValue || o.value) && (f.minOdds <= 0 || (o.odds !== null && o.odds >= f.minOdds)));
    const src = d.oddsSource === "the-odds-api" ? "The Odds API (mejor precio entre casas)" : "ESPN / DraftKings (configura ODDS_API_KEY para The Odds API)";
    view.innerHTML = dateNav() + `
      <div class="mb-4 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-200">
        ⚠️ <b>Ningún modelo garantiza resultados.</b> Las probabilidades son estimaciones estadísticas (ponderación L5 40% · L10 30% · temporada 30%, localía y defensa rival, combinadas con el mercado). Úsalas solo como información; apuesta con responsabilidad.
      </div>
      <div class="mb-3 rounded-2xl border border-slate-800 bg-slate-900/70 p-3 space-y-3">
        <div class="flex flex-wrap items-center gap-2"><span class="text-xs uppercase text-slate-500 w-full sm:w-auto">Probabilidad mín.</span>
          ${[0, 60, 70, 80, 90].map((v) => chip(f.minProb === v, `data-prob="${v}"`, v ? `≥ ${v}%` : "Todas")).join("")}</div>
        <div class="flex flex-wrap items-center gap-2"><span class="text-xs uppercase text-slate-500 w-full sm:w-auto">Mercado</span>
          ${[["all", "Todos"], ["moneyline", "Moneyline"], ["spread", "Spread"], ["total", "Totales"], ["prop", "Props"]].map(([k, l]) => chip(f.kind === k, `data-kind="${k}"`, l)).join("")}</div>
        <div class="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          <label class="flex items-center gap-2 text-slate-300">Cuota decimal mín.
            <input id="f-odds" type="number" step="0.05" min="0" value="${f.minOdds || ""}" placeholder="1.50" class="w-20 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1" /></label>
          <label class="flex items-center gap-2 text-slate-300"><input id="f-real" type="checkbox" ${f.onlyReal ? "checked" : ""} class="accent-orange-500" /> Solo con cuota real</label>
          <label class="flex items-center gap-2 text-slate-300"><input id="f-value" type="checkbox" ${f.onlyValue ? "checked" : ""} class="accent-orange-500" /> Solo con valor (EV+)</label>
        </div>
      </div>
      <div class="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <span><b class="text-slate-300">${items.length}</b> oportunidades de ${d.items.length} · ${d.gamesConsidered} partidos por jugar · Cuotas: ${esc(src)}</span>
        <span>Props: ${d.propsMode === "real" ? "cuotas reales" : "líneas de referencia del modelo (sin cuota)"}</span></div>
      ${items.length ? `<div class="grid gap-3 md:grid-cols-2">${items.slice(0, 120).map(betCard).join("")}</div>`
        : `<div class="rounded-xl border border-slate-800 bg-slate-900/60 p-8 text-center text-slate-400">${d.gamesConsidered ? "Ninguna oportunidad cumple los filtros. Baja la probabilidad mínima." : "No hay partidos por jugar en esta fecha. Prueba con otra fecha."}</div>`}
      <p class="mt-4 text-[11px] text-slate-600">Calculado ${new Date(d.generatedAt).toLocaleTimeString("es")} · EV = probabilidad × cuota − 1. "Cuota justa" = 1 / probabilidad.</p>`;
    bindDateNav();
    document.querySelectorAll("[data-prob]").forEach((b) => b.addEventListener("click", () => { f.minProb = +b.dataset.prob; viewBets(true); }));
    document.querySelectorAll("[data-kind]").forEach((b) => b.addEventListener("click", () => { f.kind = b.dataset.kind; viewBets(true); }));
    $("#f-odds").addEventListener("change", (e) => { f.minOdds = parseFloat(e.target.value) || 0; viewBets(true); });
    $("#f-real").addEventListener("change", (e) => { f.onlyReal = e.target.checked; viewBets(true); });
    $("#f-value").addEventListener("change", (e) => { f.onlyValue = e.target.checked; viewBets(true); });
  } catch (e) {
    if (!silent) { view.innerHTML = dateNav() + errorBox(e.message); bindDateNav(); }
  }
}

/* ───────── estado / router ───────── */
async function loadStatus() {
  try {
    const s = await api("/api/status");
    state.today = s.today || state.today;
    const q = s.quota && s.quota.remaining ? ` · créditos restantes: ${esc(s.quota.remaining)}` : "";
    const last = s.lastRefresh && s.lastRefresh.at ? new Date(s.lastRefresh.at).toLocaleTimeString("es") : "pendiente";
    $("#status-bar").innerHTML = `
      <span>Cuotas: <b class="${s.oddsKeyConfigured ? "text-emerald-400" : "text-amber-400"}">${esc(s.oddsSource)}</b>${q}</span>
      <span>Props: ${esc(s.propsMode)}</span><span>Última actualización automática: ${last}</span>`;
  } catch { /* ignorar */ }
}

let timer = null;
function route(silent = false) {
  const h = location.hash || "#/";
  renderNav();
  if (state.chart && !/^#\/player/.test(h)) { state.chart.destroy(); state.chart = null; }
  let m;
  if ((m = h.match(/^#\/game\/(\d+)/))) { if (state.lastRoute !== h) state.boxTab = 0; viewGame(m[1], silent); }
  else if ((m = h.match(/^#\/player\/(\d+)/))) { if (!silent) viewPlayer(m[1]); }
  else if (/^#\/bets/.test(h)) viewBets(silent);
  else viewGames(silent);
  if (!silent) window.scrollTo(0, 0);
  state.lastRoute = h;
}
window.addEventListener("hashchange", () => route());
$("#btn-refresh").addEventListener("click", async (e) => {
  const b = e.currentTarget;
  b.disabled = true; b.textContent = "Actualizando…";
  try { await api("/api/refresh", { method: "POST" }); } catch { /* se muestra al recargar */ }
  b.disabled = false; b.textContent = "↻ Actualizar";
  loadStatus(); route();
});

// Auto-actualización: partidos/box score cada 30 s, apuestas cada 5 min.
timer = setInterval(() => {
  if (document.hidden) return;
  const h = location.hash || "#/";
  if (/^#\/bets/.test(h)) { if (Date.now() % 300000 < 30000) route(true); }
  else if (/^#\/game/.test(h) || (!/^#\/player/.test(h) && state.date === state.today)) route(true);
}, 30000);
setInterval(loadStatus, 120000);

loadStatus().finally(() => route());
