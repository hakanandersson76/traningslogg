import { getLang, t as _ } from "../../i18n.js";
import { MUSCLES } from "../../muscles.js";
import { S } from "../state.js";
import { api } from "../api.js";
import { render } from "../main.js";
import { esc, nice } from "../util.js";

// Weekly AI insight: fetched (and made, when the week is over) when the Coach tab opens.
export async function loadInsight(manual = false) {
  if (!S.aiOn || S.ins.state === "busy") return;
  S.ins.state = "busy";
  S.ins.error = "";
  if (S.view === "home") render();
  try {
    const r = await api(
      "ai/insight?lang=" + getLang(),
      manual ? { method: "POST" } : {},
    );
    S.ins.data = r.insight;
    S.ins.error = r.error || "";
    S.ins.state = "done";
  } catch (e) {
    S.ins.error = e.message || "Något gick fel.";
    S.ins.state = "done";
  }
  if (S.view === "home" || S.view === "coach") render();
}
export function insightHTML() {
  if (!S.aiOn) return "";
  if (S.ins.state === "busy" && !S.ins.data)
    return `<section class="panel insight"><p class="muted" style="margin:0">${_("Skapar veckans insikt…")}</p></section>`;
  const d = S.ins.data;
  const err = S.ins.error
    ? `<p class="flash err" style="margin:0 0 8px">${esc(_(S.ins.error))}</p>`
    : "";
  if (!d)
    return S.ins.state === "done"
      ? `<section class="panel insight"><h2>${_("Veckans insikt")}</h2>${err}<p class="muted" style="margin:0">${_("Kommer när du har loggat minst ett pass de senaste fyra veckorna.")}</p></section>`
      : "";
  const ul = (t, a, cls) =>
    a.length
      ? `<div><h3>${t}</h3><ul class="notes">${a.map((x) => `<li class="${cls}">${esc(x)}</li>`).join("")}</ul></div>`
      : "";
  const day = (s) => nice(s.slice(0, 10));
  const canNew = Date.now() >= Date.parse(d.manualAt);
  const fm = d.focus
    .map((m) => _(MUSCLES[m]?.name || m).toLowerCase())
    .join(" " + _("och") + " ");
  return `<section class="panel insight"><div class="row" style="justify-content:space-between;align-items:baseline"><h2 style="margin:0">${_("Veckans insikt")}</h2><span class="tag2 y">${_("AI")}</span></div>
  ${err}<h3 style="margin:10px 0 4px">${esc(d.title)}</h3><p style="margin:0 0 6px">${esc(d.summary)}</p>
  <div class="cols">${ul(_("Bra"), d.good, "good")}${ul(_("Håll koll på"), d.watch, "warn")}${ul(_("Tips för veckan"), d.advice, "info")}</div>
  ${
    d.focus.length
      ? `<div class="focusbox"><span>${_("Föreslaget fokus: <b>{m}</b>.", { m: esc(fm) })} ${esc(d.focusWhy)}</span>
    <button class="sm ${d.focusOn ? "" : "pri"}" data-act="insfocus" data-on="${d.focusOn ? 0 : 1}">${d.focusOn ? _("Sluta använda i coachen") : _("Använd i coachen")}</button></div>`
      : ""
  }
  <p class="muted" style="margin:10px 0 0;font-size:13px">${_("Skapad {d} · nästa skapas {n}.", { d: day(d.createdAt), n: day(d.nextAt) })} ${_("AI-genererad och kan ha fel. Vikter, reps och set kommer från den regelbaserade coachen.")}
  <button class="linkbtn" data-act="insnew" ${canNew && S.ins.state !== "busy" ? "" : "disabled"} style="font-size:13px">${S.ins.state === "busy" ? _("Skapar…") : canNew ? _("Ny insikt nu") : _("Ny insikt möjlig {d}", { d: day(d.manualAt) })}</button></p></section>`;
}
