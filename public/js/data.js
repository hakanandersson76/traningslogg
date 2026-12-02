import {
  allocSets,
  coachReport,
  effectiveTag,
  fitToTime,
  history as exHistory,
  nextTarget,
  withSets,
} from "../coach.js";
import { t as _, tagName, tagShort } from "../i18n.js";
import { S } from "./state.js";
import { render } from "./main.js";
import { $, TODAY } from "./util.js";

export function exIndex() {
  const m = new Map();
  for (const s of [...S.sessions].sort((a, b) => (a.date < b.date ? -1 : 1)))
    for (const e of s.ex || []) {
      if (!e.n) continue;
      if (!m.has(e.n)) m.set(e.n, []);
      m.get(e.n).push({ date: s.date, s: e.s || "", sid: s.id });
    }
  return m;
}
export function lastFor(n, before) {
  const l = exIndex().get(n) || [];
  for (let i = l.length - 1; i >= 0; i--) if (!before || l[i].date < before) return l[i];
  return null;
}
export const goalNow = () => S.me?.goal || "muscle";
export const minNow = () => S.me?.sessionMin || 40;
// Exercises the user swapped in today's coach proposal ({original: chosen}).
export const swapKey = () => (S.me ? "gymlog-swaps-" + S.me.id : "");
export function loadSwaps() {
  try {
    const s = JSON.parse(localStorage.getItem(swapKey()) || "null");
    S.swaps = s && s.d === TODAY ? s.m : {};
  } catch (e) {
    S.swaps = {};
  }
}
export function saveSwaps() {
  try {
    localStorage.setItem(swapKey(), JSON.stringify({ d: TODAY, m: S.swaps }));
  } catch (e) {}
}
export const focusNow = () => (S.ins.data?.focusOn ? S.ins.data.focus || [] : []);
// The weekly experiment, when switched on: the coach applies it until the next review.
export const experimentNow = () => (S.ins.data?.expOn && S.ins.data.experiment ? S.ins.data.experiment : null);
// Type the user picked instead of the coach's suggestion (for today only).
export const pickKey = () => (S.me ? "gymlog-type-" + S.me.id : "");
export function typePicked() {
  try {
    const s = JSON.parse(localStorage.getItem(pickKey()) || "null");
    return s && s.d === TODAY ? s.t : "";
  } catch (e) {
    return "";
  }
}
export function pickType(t, suggested) {
  try {
    if (!t || t === suggested) localStorage.removeItem(pickKey());
    else localStorage.setItem(pickKey(), JSON.stringify({ d: TODAY, t }));
  } catch (e) {}
}
export const coachNow = () =>
  coachReport(S.sessions, TODAY, goalNow(), minNow(), {
    swaps: S.swaps,
    focus: focusNow(),
    experiment: experimentNow(),
    tag: typePicked(),
    split: S.me?.split ?? "auto",
    weekGoal: S.me?.weekGoal || 2,
  });
// "Helkropp A" when the coach runs full body A/B, else the type's name.
export const nextName = (n) => tagName(n.tag) + (n.variant ? " " + n.variant : "");
// Three ready-made types to choose from; the coach's suggestion is marked.
export const typePicker = (n) =>
  `<div class="seg typepick" role="group" aria-label="${_("Typ av pass")}">${["HK", "ÖK", "NK"].map((t) => `<button class="${n.tag === t ? "on" : ""}" data-act="ctype" data-t="${t}" data-s="${n.suggested}" title="${tagName(t)}"><span class="long">${tagName(t)}${t === "HK" && n.mode === "ab" && n.variant && n.tag === "HK" ? " " + n.variant : ""}</span><span class="short">${tagShort(t)}</span>${n.suggested === t ? ` <small>★</small>` : ""}</button>`).join("")}</div>`;
export const typeNote = (n) =>
  `<p class="muted" style="margin:6px 0 0;font-size:13px">${n.chosen ? _("Ditt val. ★ = coachens förslag.") : _("★ = coachens förslag. Tryck för att välja en annan typ.")}</p>`;
export function coachTarget(n, date) {
  const ents = exHistory(S.sessions.filter((s) => s.date < date)).get(n);
  return ents ? nextTarget(ents, date, goalNow(), n).target : "";
}
export function fromTag(tag, date) {
  const last = [...S.sessions]
    .filter((s) => effectiveTag(s) === tag && s.date < date)
    .sort((a, b) => (a.date < b.date ? 1 : -1))[0];
  if (!last) return [];
  const ex = (last.ex || []).filter((e) => e.n);
  const n = allocSets(
    ex.map((e) => e.n),
    goalNow(),
  );
  const fit = fitToTime(
    ex.map((e, i) => ({ n: e.n, sets: n[i], one: coachTarget(e.n, date) })),
    minNow(),
    goalNow() === "health" ? 2 : 3,
  );
  return fit.items.map((x) => ({ n: x.n, s: withSets(x.one, x.sets) }));
}
export const canon = (n) => {
  const k = n.toLowerCase();
  for (const x of exIndex().keys()) if (x.toLowerCase() === k) return x;
  return n;
};
export const sameSession = (p) =>
  S.sessions.some(
    (s) =>
      s.date === p.date &&
      (s.ex || []).map((e) => e.n + "|" + e.s).join("~") === p.ex.map((e) => e.n + "|" + e.s).join("~"),
  );
// A session as Notes text: "261124 NK (note)" and one line per exercise "Name sets".
// useGoal: an exercise without sets gets its coach target, to overwrite with the result.
export const sessionText = (s, useGoal = false) =>
  `${s.date.slice(2).replace(/-/g, "")}${s.tag ? " " + tagShort(s.tag) : ""}${s.note ? ` (${s.note})` : ""}\n` +
  (s.ex || [])
    .filter((e) => e.n)
    .map((e) => {
      const sets = e.s || (useGoal ? e.goal || "" : "");
      return `${e.n}${sets ? " " + sets : ""}${e.r !== null && e.r !== undefined ? " RIR " + e.r : ""}`;
    })
    .join("\n");
export const coachText = (r) =>
  sessionText({
    date: r.next.date,
    tag: r.next.tag,
    note: "",
    ex: r.plan.map((p) => ({ n: p.n, s: p.target })),
  });
export async function copyText(t, msg) {
  try {
    await navigator.clipboard.writeText(t);
    S.flash = { k: "ok", t: msg };
    S.copyBox = null;
  } catch (e) {
    S.copyBox = t;
  }
  render();
  if (S.copyBox)
    setTimeout(() => {
      const x = $("copybox");
      if (x) {
        x.focus();
        x.select();
      }
    }, 0);
}
