import { getLang, t as _, tagName, tagShort, tn as _n } from "../../i18n.js";
import { parseSessionText } from "../../parse.js";
import { S } from "../state.js";
import { canon, coachTarget, exIndex, fromTag, lastFor, sessionText } from "../data.js";
import { $, TAGS, TODAY, esc, fmt, nice } from "../util.js";

export function editorHTML() {
  if (!S.ed) return "";
  const names = [...exIndex().keys()].sort((a, b) => a.localeCompare(b, getLang()));
  const isPlan = S.ed.kind === "plan";
  const seg = `<div class="seg" role="group" aria-label="${_("Redigera som")}"><button class="${S.ed.mode !== "text" ? "on" : ""}" data-act="edmode" data-m="form">${_("Formulär")}</button><button class="${S.ed.mode === "text" ? "on" : ""}" data-act="edmode" data-m="text">${_("Text")}</button></div>`;
  const gym = !isPlan && !S.ed.id ? `<button class="sm" data-act="ggym">${_("Gymläge")}</button>` : "";
  if (S.ed.mode === "text")
    return `<section class="ed" id="edbox"><div class="row" style="justify-content:space-between;align-items:center"><h2 style="margin:0">${isPlan ? _("Planera pass") : S.ed.id ? _("Ändra pass") : _("Logga pass")}</h2><div class="row" style="gap:8px">${gym}${seg}</div></div>
  <p class="muted" style="margin:10px 0 6px">${isPlan ? _("Skriv som i Anteckningar: första raden datum och typ, sedan en övning per rad med målet.") : _("Skriv som i Anteckningar: första raden datum och typ, sedan en övning per rad. Coachens mål står ifyllda – skriv över med det du faktiskt gjorde. Rader utan set sparas inte.")}</p>
  <textarea id="e-text" class="edtext" spellcheck="false" autocapitalize="sentences">${esc(S.ed.text || "")}</textarea>
  ${S.ed.textMsg ? `<p class="flash err" style="margin:8px 0 0">${esc(S.ed.textMsg)}</p>` : ""}
  <div class="row" style="margin-top:12px"><button data-act="edcopy">${_("Kopiera")}</button><span class="sp"></span>
  ${S.ed.id ? `<button class="dan" data-act="del">${S.armed === "del" ? _("Tryck igen för att radera") : _("Radera")}</button>` : ""}
  <button data-act="cancel">${_("Avbryt")}</button><button class="pri" data-act="save">${isPlan ? _("Spara plan") : _("Spara pass")}</button></div>
  <p class="muted" style="margin:10px 0 0">${_("Set skrivs som i anteckningen: <b>{ex}</b> (kg valfritt) · kroppsvikt <b>10, 8</b> · tid <b>2:30</b> · anteckning i (parentes).", { ex: getLang() === "sv" ? "8@22,5, 6@25" : "8@22.5, 6@25" })} ${_("<b>x3</b> = tre likadana set.")}</p></section>`;
  return `<section class="ed" id="edbox"><div class="row" style="justify-content:space-between;align-items:center"><h2 style="margin:0">${isPlan ? _("Planera pass") : S.ed.id ? _("Ändra pass") : _("Logga pass")}</h2><div class="row" style="gap:8px">${gym}${seg}</div></div>
  <div class="f3" style="margin-top:12px"><div><label for="e-date">${_("Datum")}</label><input type="date" id="e-date" value="${S.ed.date}"></div>
  <div><label for="e-tag">${_("Typ")}</label><select id="e-tag">${Object.keys(TAGS)
    .filter(Boolean)
    .map((t) => `<option value="${t}" ${t === S.ed.tag ? "selected" : ""}>${tagShort(t)} ${tagName(t)}</option>`)
    .join("")}</select></div>
  <div><label for="e-note">${_("Anteckning")}</label><input id="e-note" value="${esc(S.ed.note)}" placeholder="${_("t.ex. Kyrkbyn")}"></div></div>
  <div class="row" style="margin-bottom:6px"><button class="sm ${S.ed.paste ? "on" : ""}" data-act="pastetoggle">${_("Klistra in från Anteckningar")}</button><span class="muted">${_("eller fyll med senaste:")}</span>${["ÖK", "NK", "HK"].map((t) => `<button class="sm" data-act="fill" data-t="${t}">${tagShort(t)}</button>`).join("")}</div>
  ${S.ed.paste ? pasteHTML() : ""}
  <datalist id="exnames">${names.map((n) => `<option value="${esc(n)}">`).join("")}</datalist>
  <div id="rows">${S.ed.ex.map((e, i) => rowHTML(e, i, isPlan)).join("")}</div>
  <div class="row" style="margin-top:12px"><button data-act="addrow">${_("+ Övning")}</button><span class="sp"></span>
  ${S.ed.id ? `<button class="dan" data-act="del">${S.armed === "del" ? _("Tryck igen för att radera") : _("Radera")}</button>` : ""}
  <button data-act="cancel">${_("Avbryt")}</button><button class="pri" data-act="save">${isPlan ? _("Spara plan") : _("Spara pass")}</button></div>
  <p class="muted" style="margin:10px 0 0">${_("Set skrivs som i anteckningen: <b>{ex}</b> (kg valfritt) · kroppsvikt <b>10, 8</b> · tid <b>2:30</b> · anteckning i (parentes).", { ex: getLang() === "sv" ? "8@22,5, 6@25" : "8@22.5, 6@25" })}</p></section>`;
}
export function pasteHTML() {
  const found = S.ed.pasteFound || [];
  const many = found.length > 1;
  return `<div class="paste"><label for="pastetxt">${_("Klistra in ett eller flera pass. Första raden kan vara datum och typ, t.ex. <b>{ex}</b>.", { ex: "261122 " + tagShort("ÖK") })}</label>
  <textarea id="pastetxt" placeholder="${esc(_("261122 ÖK\nBänkpress (incline) 4@15, 6@22,5kg RIR 2\nKabelrodd 6@33,5, 6@33,5\nPlankan 2:30"))}">${esc(S.ed.pasteText || "")}</textarea>
  <div class="row" style="margin-top:8px"><button class="sm" data-act="clip">${_("Hämta från urklipp")}</button><span class="sp"></span><button class="sm pri" data-act="pastefill">${_("Fyll i")}</button></div>
  ${S.ed.pasteMsg ? `<p class="muted" style="margin:8px 0 0">${S.ed.pasteMsg}</p>` : ""}
  ${many ? pasteSummary(found) : ""}
  ${many && S.ed.kind === "log" ? `<div class="row" style="margin-top:8px"><button class="sm pri" data-act="pastesaveall">${_("Spara alla {n} nya pass direkt", { n: found.filter((x) => x.date && !x.dup).length })}</button></div>` : ""}</div>`;
}
export function pasteSummary(found) {
  const dated = found.filter((x) => x.date),
    dates = dated.map((x) => x.date).sort();
  const yc = {};
  for (const d of dates) yc[d.slice(0, 4)] = (yc[d.slice(0, 4)] || 0) + 1;
  const main = Object.entries(yc).sort((a, b) => b[1] - a[1])[0]?.[0];
  const odd = dated.filter((x) => x.date.slice(0, 4) !== main || x.date > TODAY);
  const tags = dated.reduce((a, x) => {
    const k = x.tag ? tagShort(x.tag) : _("utan typ");
    a[k] = (a[k] || 0) + 1;
    return a;
  }, {});
  const seen = new Set(),
    dupDates = dates.filter((d) => seen.has(d) || !seen.add(d));
  return `<div class="note" style="margin-top:10px"><b>${_n(dated.length, "{n} pass", "{n} pass")}</b> ${dates.length ? _("från {a} till {b}", { a: `${nice(dates[0])} ${dates[0].slice(0, 4)}`, b: `${nice(dates.at(-1))} ${dates.at(-1).slice(0, 4)}` }) : ""} · ${Object.entries(
    tags,
  )
    .map(([t, n]) => `${t} ${n}`)
    .join(" · ")}
  ${found.length > dated.length ? `<br>${_("{n} pass utan datum hoppas över.", { n: found.length - dated.length })}` : ""}
  ${found.some((x) => x.dup) ? `<br>${_("{n} finns redan och hoppas över.", { n: found.filter((x) => x.dup).length })}` : ""}
  ${dupDates.length ? `<br>${_("Flera pass samma dag: {d}.", { d: [...new Set(dupDates)].join(", ") })}` : ""}
  ${odd.length ? `<br>${_("<b>Kontrollera datum</b> (annat år än {y} eller i framtiden): {d}. Rätta i texten och tryck Fyll i igen.", { y: main, d: odd.map((x) => x.date).join(", ") })}` : ""}</div>`;
}
// Editor text mode: the editor's content as Notes text, and back.
export function edToText() {
  syncEd();
  S.ed.text = sessionText({ date: S.ed.date, tag: S.ed.tag, note: S.ed.note, ex: S.ed.ex }, S.ed.kind === "log");
}
export function textToEd() {
  const found = parseSessionText(S.ed.text || "", S.ed.date);
  const p = found[0];
  if (!p || !p.ex.length) {
    S.ed.textMsg = _("Hittade inga övningar i texten.");
    return false;
  }
  const goals = new Map(S.ed.ex.map((e) => [e.n, e.goal]));
  if (p.date) S.ed.date = p.date;
  if (p.tag) S.ed.tag = p.tag;
  S.ed.note = p.note || "";
  S.ed.ex = p.ex.map((e) => ({
    n: canon(e.n),
    s: e.s,
    r: e.r ?? null,
    goal: goals.get(canon(e.n)),
  }));
  S.ed.textMsg = "";
  return true;
}
export function applyPaste(p) {
  if (p.date) S.ed.date = p.date;
  if (p.tag) S.ed.tag = p.tag;
  if (p.note) S.ed.note = p.note;
  S.ed.ex = p.ex.map((e) => ({ n: canon(e.n), s: e.s, r: e.r ?? null }));
}
export function rowHTML(e, i, isPlan) {
  const l = e.n ? lastFor(e.n, S.ed.date) : null;
  const sg = e.n && !isPlan ? coachTarget(e.n, S.ed.date) : "";
  const rv = e.r === null || e.r === undefined ? "" : String(e.r);
  const rirSel = isPlan
    ? ""
    : `<label class="rirl" for="rir-${i}">${_("Reps kvar")} <select id="rir-${i}" data-f="r" aria-label="${_("Reps kvar i sista setet")}"><option value="">–</option>${[0, 1, 2, 3, 4, 5].map((v) => `<option value="${v}" ${rv === String(v) ? "selected" : ""}>${v === 5 ? "5+" : v}</option>`).join("")}</select></label>`;
  return `<div class="er" data-i="${i}"><input list="exnames" data-f="n" value="${esc(e.n)}" placeholder="${_("Övning")}" aria-label="${_("Övning")}">
  <input class="sets" data-f="s" value="${esc(e.s)}" placeholder="${isPlan ? _("Mål, t.ex. {ex}", { ex: fmt(22.5) }) : `8@20, 6@${fmt(22.5)}`}" aria-label="${_("Set")}">
  <button class="x" data-act="rmrow" aria-label="${_("Ta bort")}">×</button>
  <div class="hint">${rirSel}${e.goal ? `${_("Mål")} <b>${esc(e.goal)}</b><button class="sm" data-act="use" data-sg="${esc(e.goal)}">${_("Använd")}</button> · ` : ""}${l ? `${_("Senast {d}", { d: nice(l.date) })}: ${esc(l.s)}${sg && !e.goal ? ` · ${_("Försök")} <b>${esc(sg)}</b><button class="sm" data-act="use" data-sg="${esc(sg)}">${_("Använd")}</button>` : ""}` : e.n ? _("Ny övning") : ""}</div></div>`;
}
export function renderLog() {
  if (!S.ed || S.ed.kind !== "log")
    S.ed = {
      kind: "log",
      date: TODAY,
      tag: "ÖK",
      note: "",
      ex: fromTag("ÖK", TODAY).map((e) => ({ n: e.n, s: "", goal: e.s })),
    };
  return (
    editorHTML() +
    `<p class="muted">${_("Tips: planerade pass startas från veckan under Coach, med målen ifyllda.")}</p>`
  );
}
export function syncEd() {
  if (!S.ed) return;
  const g = (id) => $(id);
  if (S.ed.mode === "text") {
    if (g("e-text")) S.ed.text = g("e-text").value;
    return;
  }
  if (g("e-date")) S.ed.date = g("e-date").value || S.ed.date;
  if (g("e-tag")) S.ed.tag = g("e-tag").value;
  if (g("e-note")) S.ed.note = g("e-note").value;
  document.querySelectorAll(".er").forEach((r) => {
    const i = +r.dataset.i;
    if (!S.ed.ex[i]) return;
    S.ed.ex[i].n = r.querySelector('[data-f="n"]').value.trim();
    S.ed.ex[i].s = r.querySelector('[data-f="s"]').value.trim();
    const rs = r.querySelector('[data-f="r"]');
    if (rs) S.ed.ex[i].r = rs.value === "" ? null : +rs.value;
  });
}
export const rerow = () => {
  const box = $("rows");
  if (box) box.innerHTML = S.ed.ex.map((e, i) => rowHTML(e, i, S.ed.kind === "plan")).join("");
};
