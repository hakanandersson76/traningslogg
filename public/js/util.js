import { SOURCES } from "../coach.js";
import { HOME_SOURCES } from "../home.js";
import { fmtNum, getLang, months, t as _, tagShort, weekdays } from "../i18n.js";

// Colours per session type; labels come from i18n (tagShort/tagName).
export const TAGS = {
  ÖK: [null, "red"],
  NK: [null, "blue"],
  HK: [null, "yellow"],
  "": [null, "grey"],
};
export const MERGE = { UK: "NK", FK: "HK" };
export const normTag = (t) => MERGE[t] || t || "";
export const $ = (id) => document.getElementById(id);
export const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );
export const num = (s) => parseFloat(String(s).replace(",", "."));
export const fmt = fmtNum;
// Insikter has two parts: the overview and the progress per exercise.
export const insNav = (v) =>
  `<div class="seg subnav" role="tablist">${[
    ["insights", _("Översikt")],
    ["progress", _("Utveckling")],
  ]
    .map(([k, l]) => `<a href="#${k}" role="tab" class="${v === k ? "on" : ""}" aria-selected="${v === k}">${l}</a>`)
    .join("")}</div>`;
export const pad = (n) => String(n).padStart(2, "0");
export const ds = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
export const pd = (s) => {
  const [a, b, c] = s.split("-").map(Number);
  return new Date(Date.UTC(a, b - 1, c));
};
export const now = new Date();
export const TODAY = ds(new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())));
export const addD = (s, n) => {
  const d = pd(s);
  d.setUTCDate(d.getUTCDate() + n);
  return ds(d);
};
export const dow = (s) => (pd(s).getUTCDay() + 6) % 7;
export const monday = (s) => addD(s, -dow(s));
export const isoWeek = (s) => {
  const d = pd(s);
  d.setUTCDate(d.getUTCDate() + 3 - dow(s));
  const y = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  return 1 + Math.round(((d - y) / 864e5 - 3 + ((y.getUTCDay() + 6) % 7)) / 7);
};
export const nice = (s) => {
  const d = pd(s);
  return getLang() === "en"
    ? `${weekdays()[dow(s)]} ${months()[d.getUTCMonth()]} ${d.getUTCDate()}`
    : `${weekdays()[dow(s)]} ${d.getUTCDate()} ${months()[d.getUTCMonth()]}`;
};
export const chip = (t) => {
  const k = TAGS[t] ? t : "";
  return `<span class="chip ${TAGS[k][1] === "yellow" ? "y" : ""}" style="background:var(--${TAGS[k][1]})">${esc(tagShort(k))}</span>`;
};
// Static texts in the page markup carry data-i18n with the Swedish source text.
export function applyStatic() {
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    el.textContent = _(el.dataset.i18n);
  });
  document.querySelectorAll("[data-i18n-title]").forEach((el) => {
    el.title = _(el.dataset.i18nTitle);
    el.setAttribute("aria-label", el.title);
  });
  document.title = _("Träningslogg");
}
export const mmss = (t) => `${Math.floor(t / 60)}:${pad(t % 60)}`;
export const topSet = (sets) => {
  const ws = sets.filter((s) => s.w != null && s.r);
  return ws.length ? ws.reduce((a, b) => (b.w > a.w || (b.w === a.w && b.r > a.r) ? b : a)) : null;
};
export const e1rm = (s) => (s && s.w > 0 ? s.w * (1 + Math.min(s.r, 12) / 30) : null);
export const rirTxt = (r) => (r === null || r === undefined ? "" : ` · ${_("{n} kvar", { n: r === 5 ? "5+" : r })}`);
export const exList = (ex) =>
  `<div class="ex">${(ex || []).map((e) => `<div>${esc(e.n)}</div><div>${esc(e.s) || "–"}${rirTxt(e.r)}</div>`).join("")}</div>`;
// The usual copy-to-clipboard icon (two overlapping sheets); the label is for screen readers and hover.
export const copyBtn = () =>
  `<button class="iconbtn" data-act="ccopy" title="${_("Kopiera som text")}" aria-label="${_("Kopiera som text")}"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg></button>`;
export const SRC = (id) => SOURCES[id] || HOME_SOURCES[id];
export const srcHTML = (ids) => {
  ids = [...new Set(ids || [])].filter((i) => SRC(i));
  if (!ids.length) return "";
  return `<div class="src">${ids.map((i) => (SRC(i).u ? `<a href="${SRC(i).u}" target="_blank" rel="noopener" title="${esc(_(SRC(i).t))}">${esc(_(SRC(i).s))}</a>` : `<span title="${esc(_(SRC(i).t))}">${esc(_(SRC(i).s))}</span>`)).join(" · ")}</div>`;
};
// Messages (also from the server, which answers in Swedish) are translated when shown.
export const msgBox = (m) => (m ? `<div class="flash ${m.k}">${esc(_(m.t))}</div>` : "");
