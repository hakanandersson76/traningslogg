// Gym mode: the workout in progress, one exercise at a time, made for a phone in the
// gym. It is another view of the same S.ed as the editor (kind "log"), so saving,
// the set format and coach feedback work exactly as before. Sets are written in the
// documented format ("9@25", "10", "2:30") and joined with ", ".
import { isCompound } from "../../coach.js";
import { t as _, tagName } from "../../i18n.js";
import { parseSets } from "../../parse.js";
import { S } from "../state.js";
import { exIndex, lastFor } from "../data.js";
import { $, esc, fmt, nice } from "../util.js";

// ---- draft: a workout in progress survives a reload or a locked phone ----
const draftKey = () => (S.me ? "gymdraft:" + S.me.id : "");
export function saveDraft() {
  try {
    if (S.ed && S.ed.kind === "log" && !S.ed.id) localStorage.setItem(draftKey(), JSON.stringify(S.ed));
  } catch (e) {}
}
export function loadDraft() {
  try {
    const d = JSON.parse(localStorage.getItem(draftKey()) || "null");
    return d && d.kind === "log" && Array.isArray(d.ex) ? d : null;
  } catch (e) {
    return null;
  }
}
export function clearDraft() {
  try {
    localStorage.removeItem(draftKey());
  } catch (e) {}
}
// Logged sets so far in a draft (for the "continue" banner).
export const draftSets = (d) => (d?.ex || []).reduce((a, e) => a + parseSets(e.s || "").length, 0);

// ---- keep the screen on while training (where the browser allows it) ----
let lock = null;
export async function keepAwake(on) {
  try {
    if (on && !lock && navigator.wakeLock) {
      lock = await navigator.wakeLock.request("screen");
      lock.addEventListener?.("release", () => (lock = null));
    } else if (!on && lock) {
      await lock.release();
      lock = null;
    }
  } catch (e) {
    lock = null;
  }
}
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && S.view === "gym") keepAwake(true);
});

// ---- helpers ----
const num = (v) => {
  const x = parseFloat(String(v ?? "").replace(",", "."));
  return Number.isFinite(x) ? x : null;
};
const stepFor = (w) => (w >= 100 ? 5 : w >= 10 ? 2.5 : 1);
const mmss = (t) => `${Math.floor(t / 60)}:${String(Math.round(t % 60)).padStart(2, "0")}`;
const restFor = (n) => (isCompound(n) ? 120 : 90); // rule of thumb, seconds
const cur = () => S.ed.ex[S.ed.gi] || null;
// What the next set should be: the last set logged today, else the coach's target, else last time.
function nextSet(e) {
  const done = parseSets(e.s || "");
  const from = done.at(-1) || parseSets(e.goal || "")[0] || parseSets(lastFor(e.n, S.ed.date)?.s || "").at(-1) || {};
  if (from.t) return { mode: "time", t: from.t };
  if (from.w > 0) return { mode: "weight", r: from.r || 8, w: from.w };
  if (from.r) return { mode: "reps", r: from.r };
  return { mode: "weight", r: 8, w: "" };
}
const setText = (x) => (x.t ? mmss(x.t) : x.w > 0 ? `${x.r}@${fmt(x.w)}` : `${x.r}`);

export function startGym() {
  if (!S.ed) return;
  if (!(S.ed.gi >= 0))
    S.ed.gi = Math.max(
      0,
      S.ed.ex.findIndex((e) => !e.s),
    );
  if (S.ed.gi >= S.ed.ex.length) S.ed.gi = 0;
  saveDraft();
}

export function renderGym() {
  if (!S.ed) return "";
  startGym();
  keepAwake(true);
  const ex = S.ed.ex;
  const e = cur();
  const i = S.ed.gi;
  const doneN = ex.filter((x) => x.s).length;
  const head = `<div class="gymhead"><div><span class="muted">${_("Gymläge")} · ${nice(S.ed.date)}</span><h2>${esc((tagName(S.ed.tag) || _("Pass")) + (S.ed.tag === "HK" && S.ed.variant ? " " + S.ed.variant : ""))}</h2></div>
    <div class="gymdots" role="group" aria-label="${_("Övningar")}">${ex.map((x, k) => `<button class="${k === i ? "on" : ""} ${x.s ? "ok" : ""}" data-act="ggo" data-i="${k}" title="${esc(x.n)}" aria-label="${esc(x.n)}">${x.s ? "✓" : k + 1}</button>`).join("")}</div>
    <p class="muted" style="margin:6px 0 0;font-size:13px">${_("{d} av {n} övningar loggade", { d: doneN, n: ex.length })}</p></div>`;
  if (!e) {
    return `<section class="gym">${head}<p>${_("Inga övningar i passet än.")}</p>${addHTML()}${footHTML()}</section>`;
  }
  const done = parseSets(e.s || "");
  const nx = nextSet(e);
  const last = lastFor(e.n, S.ed.date);
  const inputs =
    nx.mode === "time"
      ? `<div class="gin"><label for="g-t">${_("Tid")}</label><div class="step"><button data-act="gstep" data-f="t" data-d="-15" aria-label="-15 s">−</button><input id="g-t" inputmode="numeric" value="${mmss(nx.t)}"><button data-act="gstep" data-f="t" data-d="15" aria-label="+15 s">+</button></div></div>`
      : `<div class="gin"><label for="g-r">${_("Reps")}</label><div class="step"><button data-act="gstep" data-f="r" data-d="-1" aria-label="-1">−</button><input id="g-r" type="number" inputmode="numeric" min="0" value="${nx.r}"><button data-act="gstep" data-f="r" data-d="1" aria-label="+1">+</button></div></div>` +
        (nx.mode === "weight"
          ? `<div class="gin"><label for="g-w">${_("Vikt (kg)")}</label><div class="step"><button data-act="gstep" data-f="w" data-d="-1" aria-label="-">−</button><input id="g-w" inputmode="decimal" value="${nx.w === "" ? "" : fmt(nx.w)}" placeholder="${_("kroppsvikt")}"><button data-act="gstep" data-f="w" data-d="1" aria-label="+">+</button></div></div>`
          : "");
  const rir = e.r ?? null;
  const rest = S.ed.rest;
  return `<section class="gym">${head}
  <div class="gymcard">
    <div class="gymname"><h3>${esc(e.n)}</h3>${e.goal ? `<div class="gymgoal"><span class="muted">${_("Mål")}</span> <b>${esc(e.goal)}</b></div>` : ""}</div>
    ${last ? `<p class="muted" style="margin:4px 0 0">${_("Senast {d}", { d: nice(last.date) })}: ${esc(last.s)}</p>` : ""}
    <ol class="gymsets">${done.map((x, k) => `<li><span>${k + 1}</span><b>${esc(setText(x))}</b>${k === done.length - 1 ? `<button class="sm" data-act="gundo" aria-label="${_("Ångra senaste setet")}">${_("Ångra")}</button>` : ""}</li>`).join("") || `<li class="muted">${_("Inga set än.")}</li>`}</ol>
    <div class="gyminputs">${inputs}</div>
    <button class="pri big gymdone" data-act="gset">${_("Klart set {n}", { n: done.length + 1 })} ✓</button>
    ${rest ? `<div class="gymrest" id="grest" data-at="${rest.at}" data-dur="${rest.dur}"><span id="grest-t">${_("Vila")} 0:00</span><span class="muted"> / ${mmss(rest.dur)}</span><button class="sm" data-act="grestx" aria-label="${_("Stäng")}">✕</button></div>` : ""}
    <details class="gymmore"><summary>${_("Annat set eller reps kvar")}</summary>
      <div class="row" style="margin-top:8px;align-items:flex-end"><div style="flex:1;min-width:140px"><label for="g-free">${_("Skriv setet själv")}</label><input id="g-free" placeholder="${esc(_("t.ex. 10/8@16,25 eller 2:30"))}"></div><button data-act="gfree">${_("Lägg till")}</button></div>
      <label style="margin-top:10px">${_("Reps kvar i sista setet (valfritt)")}</label>
      <div class="seg" role="group">${[0, 1, 2, 3, 4, 5].map((k) => `<button class="${rir === k ? "on" : ""}" data-act="grir" data-r="${k}">${k === 5 ? "5+" : k}</button>`).join("")}</div>
    </details>
  </div>
  <div class="row gymnav"><button data-act="ggo" data-i="${i - 1}" ${i === 0 ? "disabled" : ""}>← ${_("Föregående")}</button><span class="sp"></span>${i < ex.length - 1 ? `<button data-act="ggo" data-i="${i + 1}">${_("Nästa")} →</button>` : ""}</div>
  ${addHTML()}${footHTML()}</section>`;
}
function addHTML() {
  const names = [...exIndex().keys()].sort();
  return `<details class="gymmore"><summary>${_("+ Övning")}</summary><datalist id="gexnames">${names.map((n) => `<option value="${esc(n)}">`).join("")}</datalist>
    <div class="row" style="margin-top:8px"><input id="g-add" list="gexnames" placeholder="${_("Övning")}" style="flex:1;min-width:160px"><button data-act="gadd">${_("Lägg till")}</button></div></details>`;
}
function footHTML() {
  return `<div class="row gymfoot"><button class="sm" data-act="gform">${_("Formulär")}</button><button class="sm dan" data-act="gquit">${S.armed === "gquit" ? _("Tryck igen för att slänga passet") : _("Avbryt passet")}</button><span class="sp"></span><button class="pri" data-act="save">${_("Spara passet")}</button></div>`;
}

// Rest timer: one ticker for the whole app; it only touches the timer element.
setInterval(() => {
  const el = $("grest");
  if (!el) return;
  const s = (Date.now() - +el.dataset.at) / 1000;
  const t = $("grest-t");
  if (t) t.textContent = `${_("Vila")} ${mmss(Math.max(0, s))}`;
  el.classList.toggle("over", s >= +el.dataset.dur);
}, 1000);

// ---- actions (action map: data-act → handler) ----
const rerender = (render) => {
  saveDraft();
  render();
};
export const GYM_ACTIONS = {
  ggo(b, { render }) {
    const i = +b.dataset.i;
    if (i < 0 || i >= S.ed.ex.length) return;
    S.ed.gi = i;
    S.ed.rest = null;
    rerender(render);
    window.scrollTo(0, 0);
  },
  gstep(b) {
    const f = b.dataset.f,
      d = +b.dataset.d;
    const el = $("g-" + f);
    if (!el) return;
    if (f === "t") {
      const m = String(el.value).match(/^(\d+):(\d\d)$/);
      const t = m ? +m[1] * 60 + +m[2] : num(el.value) || 0;
      el.value = mmss(Math.max(0, t + d));
    } else if (f === "w") {
      const w = num(el.value) ?? 0;
      el.value = fmt(Math.max(0, Math.round((w + d * stepFor(d > 0 ? w : w - 0.01)) * 100) / 100));
    } else el.value = Math.max(0, (num(el.value) || 0) + d);
  },
  gset(b, { render }) {
    const e = cur();
    if (!e) return;
    let txt = "";
    const tEl = $("g-t");
    if (tEl) {
      const m = String(tEl.value)
        .trim()
        .match(/^(\d+):(\d\d)$/);
      if (!m) return;
      txt = `${+m[1]}:${m[2]}`;
    } else {
      const r = Math.round(num($("g-r")?.value) || 0);
      if (!r) return;
      const w = $("g-w") ? num($("g-w").value) : null;
      txt = w ? `${r}@${fmt(w)}` : `${r}`;
    }
    e.s = e.s ? `${e.s}, ${txt}` : txt;
    S.ed.rest = { at: Date.now(), dur: restFor(e.n) };
    rerender(render);
  },
  gfree(b, { render }) {
    const e = cur();
    const v = $("g-free")?.value.trim();
    if (!e || !v || !parseSets(v).length) return;
    e.s = e.s ? `${e.s}, ${v}` : v;
    S.ed.rest = { at: Date.now(), dur: restFor(e.n) };
    rerender(render);
  },
  gundo(b, { render }) {
    const e = cur();
    if (!e || !e.s) return;
    const parts = e.s.split(/,\s+/);
    parts.pop();
    e.s = parts.join(", ");
    S.ed.rest = null;
    rerender(render);
  },
  grir(b, { render }) {
    const e = cur();
    if (!e) return;
    const r = +b.dataset.r;
    e.r = e.r === r ? null : r;
    rerender(render);
  },
  grestx(b, { render }) {
    S.ed.rest = null;
    rerender(render);
  },
  gadd(b, { render, canon }) {
    const v = $("g-add")?.value.trim();
    if (!v) return;
    S.ed.ex.push({ n: canon(v), s: "", goal: "" });
    S.ed.gi = S.ed.ex.length - 1;
    S.ed.rest = null;
    rerender(render);
  },
  ggym() {
    startGym();
    location.hash = "gym";
  },
  gform() {
    saveDraft();
    location.hash = "log";
  },
  gquit(b, { render }) {
    if (S.armed !== "gquit") {
      S.armed = "gquit";
      render();
      return;
    }
    S.armed = null;
    clearDraft();
    S.ed = null;
    keepAwake(false);
    location.hash = "home";
  },
};
