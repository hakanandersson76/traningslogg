// Insikter: the detailed view of how training is going. Rule-based numbers and
// charts (public/insights.js, coach.js) plus the AI weekly review with its
// experiment and the monthly summary.
import { MAIN, MUSCLES } from "../../muscles.js";
import { consistency, strengthTrends, volumeHeatmap, weeklyReview, weeklySeries } from "../../insights.js";
import { t as _ } from "../../i18n.js";
import { S } from "../state.js";
import { coachNow, goalNow } from "../data.js";
import { TAGS, TODAY, esc, fmt, insNav, isoWeek, nice, srcHTML } from "../util.js";
import { insightHTML, loadInsight, loadMonthly, monthlyHTML } from "./insight.js";

const pct = (x) => (x == null ? "–" : `${Math.round(x * 100)} %`);
const num = (x) => fmt(Math.round(x * 10) / 10);

export function renderInsights() {
  if (!S.sessions.length) return insNav("insights") + roadmapHTML();
  if (S.aiOn && !S.ins.state) setTimeout(() => loadInsight(), 0);
  if (S.aiOn && !S.mon.state) setTimeout(() => loadMonthly(), 0);
  const r = coachNow();
  const goal = goalNow();
  const minutes = S.me.sessionMin || 40;
  let h = insNav("insights") + (S.sessions.length < 6 ? roadmapHTML() : "");
  h += reviewHTML(weeklyReview(S.sessions, TODAY, goal));
  h += insightHTML();
  h += monthlyHTML();
  h += seriesHTML(weeklySeries(S.sessions, TODAY, goal));
  h += liftsHTML(strengthTrends(S.sessions, TODAY));
  h += heatHTML(volumeHeatmap(S.sessions, TODAY, goal, minutes, 8, S.me.weekGoal || 2));
  h += consistencyHTML(consistency(S.sessions, TODAY, minutes));
  h += `<h2 style="margin:28px 0 6px">${_("Senaste 4 veckorna")}</h2>` + analysisHTML(r);
  return h;
}

// ---- new users: what will show up here, and when ----
function roadmapHTML() {
  const n = S.sessions.length;
  const weeks = n
    ? Math.floor(
        (Date.parse(TODAY) - Date.parse([...S.sessions].sort((a, b) => (a.date < b.date ? -1 : 1))[0].date)) / 6048e5,
      )
    : 0;
  const cnt = {};
  for (const s of S.sessions) for (const e of s.ex || []) if (e.s) cnt[e.n] = (cnt[e.n] || 0) + 1;
  const four = Object.values(cnt).some((c) => c >= 4);
  const items = [
    [n >= 1, _("Efter första passet: veckan i siffror, coachens feedback på passet och veckans AI-insikt.")],
    [n >= 3, _("Efter 3 pass: hur ofta du når coachens mål, och coachen föreslår vikter och reps.")],
    [weeks >= 2, _("Efter 2 veckor: tunga set per muskel och vecka, och hur jämnt du tränar.")],
    [four, _("När en övning är gjord 4 gånger: styrkekurva och trend för den.")],
  ];
  return `<section class="panel"><h2 style="margin-top:0">${_("Det här fylls på allt eftersom")}</h2>
  <ul class="steps2">${items.map(([ok, t]) => `<li class="${ok ? "done" : ""}">${ok ? "✓" : "○"} ${t}</li>`).join("")}</ul></section>`;
}

// ---- the week in numbers ----
function reviewHTML(w) {
  const cols = [
    [_("Den här veckan"), _n0(w.daysIn), w.thisWeek],
    [_("Förra veckan"), "", w.lastWeek],
    [_("Snitt 4 veckor innan"), "", w.avg4],
  ];
  const rows = [
    [_("Pass"), (c) => num(c.sessions)],
    [_("Arbetsset"), (c) => num(c.sets)],
    [_("Ton lyft"), (c) => num(c.tonnes)],
    [
      _("Mål nådda"),
      (c) => (c.hit.n ? `${pct(c.hit.rate)} <small class="muted">${_("av {n}", { n: c.hit.n })}</small>` : "–"),
    ],
  ];
  return `<section class="panel"><h2 style="margin-top:0">${_("Veckan i siffror")}</h2>
  <div class="tblwrap"><table class="review"><thead><tr><th></th>${cols.map(([t, sub]) => `<th>${t}${sub ? `<small>${sub}</small>` : ""}</th>`).join("")}</tr></thead>
  <tbody>${rows.map(([t, f]) => `<tr><th>${t}</th>${cols.map(([, , c]) => `<td>${f(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
  <p class="muted" style="margin:8px 0 0;font-size:14px">${_("Mål nådda = andel av coachens mål du klarade (samma vikt eller tyngre med minst lika många reps). Under 50 % är vanligt – målen ska vara lite utmanande.")}</p></section>`;
}
const _n0 = (d) => _("dag {d} av 7", { d });

// ---- 12 weeks: hit rate (workouts per week is the coach chart further down) ----
function seriesHTML(ws) {
  const bars = (val, max, label, title, cls = "") =>
    `<div class="wk2">${ws
      .map((w) => {
        const v = val(w);
        return `<div title="${esc(title(w))}"><i class="${cls}" style="height:${v == null ? 0 : Math.max(2, (v / max) * 100)}%"></i>${v == null ? `<em>–</em>` : ""}<span>${isoWeek(w.start)}</span></div>`;
      })
      .join("")}</div>`;
  return `<section class="panel"><h2 style="margin-top:0">${_("Mål nådda per vecka")}</h2><p class="muted" style="margin:0">${_("Andel av coachens mål du klarade, senaste 12 veckorna. Streck = 50 %. Tomt = inga mål att jämföra (ingen träning eller bara nya övningar).")}</p>
  <div class="wk2wrap"><u class="mid"></u>${bars(
    (w) => w.hitRate,
    1,
    "",
    (w) =>
      w.hitN
        ? _("v{w}: {p} av {n} mål", { w: isoWeek(w.start), p: Math.round(w.hitRate * w.hitN), n: w.hitN })
        : _("v{w}: inga mål att jämföra", { w: isoWeek(w.start) }),
    "hit",
  )}</div></section>`;
}

// ---- key lifts: estimated 1RM, 12 weeks, small multiples ----
function spark(points) {
  const W = 220,
    H = 56,
    P = 4;
  const vs = points.map((p) => p.v);
  const lo = Math.min(...vs),
    hi = Math.max(...vs);
  const d0 = Date.parse(points[0].date),
    d1 = Date.parse(points.at(-1).date) || d0 + 1;
  const x = (p) => P + ((Date.parse(p.date) - d0) / Math.max(1, d1 - d0)) * (W - 2 * P);
  const y = (v) => H - P - ((v - lo) / Math.max(1e-9, hi - lo)) * (H - 2 * P);
  const path = points.map((p, i) => `${i ? "L" : "M"}${x(p).toFixed(1)},${y(p.v).toFixed(1)}`).join("");
  const last = points.at(-1);
  return `<svg viewBox="0 0 ${W} ${H}" class="spark" role="img" aria-label="${esc(points.map((p) => `${nice(p.date)} ${num(p.v)} kg`).join(", "))}"><path d="${path}" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>${points.map((p) => `<circle cx="${x(p).toFixed(1)}" cy="${y(p.v).toFixed(1)}" r="6" fill="transparent"><title>${esc(nice(p.date))}: ${num(p.v)} kg</title></circle>`).join("")}<circle cx="${x(last).toFixed(1)}" cy="${y(last.v).toFixed(1)}" r="4" fill="currentColor" stroke="var(--bg)" stroke-width="2"/></svg>`;
}
function liftsHTML(ts) {
  if (!ts.length) return "";
  const st = { up: [_("Ökar"), "up"], flat: [_("Står still"), "flat"], down: [_("Minskar"), "down"] };
  return `<section class="panel"><h2 style="margin-top:0">${_("Styrka i nyckelövningar")}</h2><p class="muted" style="margin:0 0 10px">${_("Beräknat 1RM per pass senaste 12 veckorna (Epley, högst 12 reps räknas). Trenden är en rak linje genom punkterna, i procent per månad. Övningar gjorda minst 4 gånger senaste 16 veckorna, basövningar först.")}</p>
  <div class="lifts">${ts
    .map(
      (
        t,
      ) => `<a class="lift ${t.status}" href="#progress" data-ex="${esc(t.n)}"><div class="row" style="justify-content:space-between;gap:6px;flex-wrap:nowrap"><b>${esc(t.n)}</b><span class="badge2 ${st[t.status][1]}">${t.status === "up" ? "↑" : t.status === "down" ? "↓" : "→"} ${st[t.status][0]}</span></div>
      ${spark(t.points)}<div class="row" style="justify-content:space-between"><span class="muted">${num(t.first)} → <b class="ink">${num(t.last)} kg</b></span><span class="${t.status === "up" ? "up" : "muted"}">${t.pctMonth > 0 ? "+" : t.pctMonth < 0 ? "−" : "±"}${fmt(Math.abs(Math.round(t.pctMonth * 1000) / 10))} %/${_("mån")}</span></div></a>`,
    )
    .join("")}</div>${srcHTML(["rule"])}</section>`;
}

// ---- volume heatmap ----
function heatHTML(hm) {
  const lvl = (v) => (!v ? 0 : v < hm.target * 0.5 ? 1 : v < hm.target - 0.5 ? 2 : v < hm.target * 1.5 ? 3 : 4);
  return `<section class="panel"><h2 style="margin-top:0">${_("Tunga set per muskel och vecka")}</h2><p class="muted" style="margin:0 0 10px">${_("Ditt mål är {t} set per stor muskel och vecka. Grönt = målet nått eller nära, gult = under halva målet. En rad med mycket gult är en muskel som får för lite.", { t: hm.target })}</p>
  <div class="tblwrap"><table class="heat"><thead><tr><th></th>${hm.weeks.map((w) => `<th>${_("v{w}", { w: isoWeek(w.start) })}${w.partial ? "*" : ""}</th>`).join("")}</tr></thead>
  <tbody>${hm.muscles
    .map(
      (m) =>
        `<tr><th>${esc(_(MUSCLES[m].name))}</th>${hm.weeks
          .map((w) => {
            const v = w.vol[m] || 0;
            return `<td class="h${lvl(v)}" title="${esc(_(MUSCLES[m].name))}, ${_("v{w}", { w: isoWeek(w.start) })}: ${num(v)} ${_("set")}">${v ? num(v) : ""}</td>`;
          })
          .join("")}</tr>`,
    )
    .join("")}</tbody></table></div>
  <div class="heatkey"><i class="h0"></i><span>0</span><i class="h1"></i><span>${_("under halva målet")}</span><i class="h2"></i><span>${_("nära")}</span><i class="h3"></i><span>${_("mål nått")}</span><i class="h4"></i><span>${_("långt över")}</span></div>
  <p class="muted" style="margin:6px 0 0;font-size:13px">${_("* = veckan pågår.")}</p>${srcHTML(["pelland2024"])}</section>`;
}

// ---- consistency ----
function consistencyHTML(c) {
  const ab = c.types.A + c.types.B;
  return `<section class="panel"><h2 style="margin-top:0">${_("Regelbundenhet")}</h2><div class="stats3">
  <div><b>${num(c.perWeek)}</b><span>${_("pass per vecka, senaste 8 veckorna")}</span></div>
  <div><b>${c.avgMin == null ? "–" : c.avgMin + " min"}</b><span>${_("uppskattad passlängd (du har {m} min)", { m: c.planned })}</span></div>
  <div><b>${["HK", "ÖK", "NK"].map((t) => `${c.types[t] || 0} ${TAGS[t] ? t : ""}`).join(" · ")}</b><span>${_("pass per typ, senaste 8 veckorna")}${ab ? " · " + _("helkropp A {a}, B {b}", { a: c.types.A, b: c.types.B }) : ""}</span></div></div>
  <p class="muted" style="margin:8px 0 0;font-size:14px">${_("Passlängden räknas fram från loggade set med samma tumregel som coachen planerar med (basövning 2,5 min, isolation 1,75 min per set inklusive vila).")}</p></section>`;
}

// ---- the coach's 4-week analysis (moved here from the Coach tab) ----
function analysisHTML(r) {
  const G = r.G;
  let h = "";
  const mx = Math.max(3, ...r.weeks.map((w) => w.total));
  const B = G.band,
    VT = r.volTarget,
    SC = Math.max(B[0] * 1.25, VT.target * 2, ...r.vol.map((v) => v.perWeek + 1)); // scale: your level and target readable; the band runs on past the edge
  const dl = (v) => {
    const d = Math.round(v.delta * 10) / 10;
    return Math.abs(d) < 0.5
      ? `<small class="muted">±0</small>`
      : `<small class="${d > 0 ? "up" : "muted"}">${d > 0 ? "+" : "−"}${fmt(Math.abs(d))}</small>`;
  };
  h += `<div class="cols"><div><h3>${_("Gånger per vecka och muskelgrupp")}</h3><p class="muted" style="margin:0 0 10px">${_("Snitt senaste 4 veckorna. Streckad linje = målet 2 gånger.")}</p>
  <div class="freq">${r.freq.map((f) => `<span>${_(f.name)}</span><span class="bar"><u style="left:${(2 / 4) * 100}%"></u><i style="width:${(Math.min(f.perWeek, 4) / 4) * 100}%;background:${f.g !== "core" && f.perWeek < 1.75 ? "var(--red)" : "var(--ink)"}"></i></span><b>${fmt(Math.round(f.perWeek * 10) / 10)}</b>`).join("")}</div>${srcHTML(["schoenfeld2016", "schoenfeld2019"])}</div>
  <div><h3>${_("Tunga set per vecka")}</h3><p class="muted" style="margin:0 0 10px">${_("Snitt senaste 4 veckorna. Svart streck = ditt mål, {t} set – vad {f} pass × {m} min räcker till. Ljust band = {a}–{b} set, nära maximal tillväxt.", { t: VT.target, f: fmt(VT.freq), m: VT.minutes, a: B[0], b: B[1] })} ${_("Siffran efter stapeln är förändringen mot de 4 veckorna innan.")} ${_("Gråa muskler är mindre och har inget eget mål.")} ${r.rirShare < 0.3 ? _("Utan loggade reps kvar räknas alla arbetsset som tunga.") : _("Set med 4+ reps kvar räknas som halva eller inget.")}</p>
  <div class="vol">${r.vol.map((v) => `<span${v.main ? "" : ` class="muted" title="${_("Mindre muskel, inget volymmål")}"`}>${_(v.name)}</span><span class="bar"><u style="left:${(Math.min(B[0], SC) / SC) * 100}%;right:${Math.max(0, 100 - (B[1] / SC) * 100)}%${B[1] > SC ? ";border-right:0;border-radius:0" : ""}"></u>${v.main ? `<s style="left:${(VT.target / SC) * 100}%"></s>` : ""}<i class="${v.main && v.perWeek >= VT.target - 0.5 ? "ok" : ""}" style="width:${(Math.min(v.perWeek, SC) / SC) * 100}%"></i></span><b>${fmt(Math.round(v.perWeek * 10) / 10)} ${dl(v)}</b>`).join("")}</div>${srcHTML(goalNow() === "health" ? ["rule"] : ["ralston2017", "pelland2024"])}</div></div>
  <div class="cols"><div><h3>${_("Pass per vecka")}</h3><p class="muted" style="margin:0">${_("Snitt {a} senaste 4 veckorna ({b} innan). Otaggade pass färgas efter övningarna.", { a: fmt(Math.round(r.last4 * 10) / 10), b: fmt(Math.round(r.prev4 * 10) / 10) })}</p>
  <div class="wk" style="margin-bottom:26px">${r.weeks.map((w) => `<div title="${_("v{w}: {n} pass", { w: isoWeek(w.start), n: w.total })}">${["ÖK", "NK", "HK", ""].map((t) => (w[t] ? `<i style="height:${(w[t] / mx) * 100}%;background:var(--${TAGS[t][1]})"></i>` : "")).join("")}<span>${isoWeek(w.start)}</span></div>`).join("")}</div></div></div>`;
  const li = (arr, f) =>
    arr.length ? `<ul class="tl">${arr.map(f).join("")}</ul>` : `<p class="muted">${_("Inget just nu.")}</p>`;
  const exl = (n) => `<a href="#progress" data-ex="${esc(n)}">${esc(n)}</a>`;
  const dp = (t) => `${t.delta > 0 ? "+" : "−"}${Math.abs(Math.round(t.delta * 100))} %`;
  h += `<div class="cols"><div><h3>${_("Framsteg")}</h3><p class="muted" style="margin:0 0 6px">${_("Beräknat 1RM, senaste 3 passen mot de 3 innan.")}</p>${li(r.up.slice(0, 8), (t) => `<li>${exl(t.n)}<em>${dp(t)}</em></li>`)}</div>
  <div><h3>${_("Står still")}</h3><p class="muted" style="margin:0 0 6px">${_("Ingen ökning senaste 4 passen. Byt repsintervall eller variant.")}</p>${li(r.flat.slice(0, 8), (t) => `<li>${exl(t.n)}<em>${t.lastTop.r}@${fmt(t.lastTop.w)}</em></li>`)}</div>
  <div><h3>${_("Tappat")}</h3><p class="muted" style="margin:0 0 6px">${_("Kan vara medvetet (djupare, bättre teknik) – kolla anteckningarna.")}</p>${li(r.down.slice(0, 8), (t) => `<li>${exl(t.n)}<em>${dp(t)}</em></li>`)}</div></div>
  <div class="cols"><div><h3>${_("Nya rekord, 30 dagar")}</h3>${li(r.prs, (p) => `<li>${exl(p.n)}<em>${p.top.r}@${fmt(p.top.w)} · ${nice(p.date)}</em></li>`)}</div>
  <div><h3>${_("Bortglömda övningar")}</h3><p class="muted" style="margin:0 0 6px">${_("Gjorda ofta förut, inte senaste 45 dagarna.")}</p>${li(r.neglected, (x) => `<li>${exl(x.n)}<em>${_("{d} d sedan · {n} pass", { d: x.since, n: x.count })}</em></li>`)}</div></div>`;
  return h;
}
