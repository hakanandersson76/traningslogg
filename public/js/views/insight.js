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
    const r = await api("ai/insight?lang=" + getLang(), manual ? { method: "POST" } : {});
    S.ins.data = r.insight;
    S.ins.error = r.error || "";
    S.ins.state = "done";
  } catch (e) {
    S.ins.error = e.message || "Något gick fel.";
    S.ins.state = "done";
  }
  if (["home", "coach", "insights"].includes(S.view)) render();
}
// Monthly summary of last month: made the first time Insikter opens after the month.
export async function loadMonthly() {
  if (!S.aiOn || S.mon.state === "busy") return;
  S.mon.state = "busy";
  try {
    const r = await api("ai/monthly?lang=" + getLang());
    S.mon.data = r.monthly;
    S.mon.month = r.month;
    S.mon.error = r.error || "";
  } catch (e) {
    S.mon.error = e.message || "Något gick fel.";
  }
  S.mon.state = "done";
  if (S.view === "insights") render();
}
export function monthlyHTML() {
  const m = S.mon.data;
  if (!S.aiOn || !m) return "";
  const [y, mo] = m.month.split("-").map(Number);
  const name = new Date(Date.UTC(y, mo - 1, 1)).toLocaleDateString(getLang() === "en" ? "en-GB" : "sv-SE", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  const ul = (t, a) =>
    a?.length
      ? `<div><h3>${t}</h3><ul class="notes">${a.map((x) => `<li class="info">${esc(x)}</li>`).join("")}</ul></div>`
      : "";
  const fresh = +new Date().toISOString().slice(8, 10) <= 7; // open during the first week of the new month
  return `<details class="panel insight monthly" ${fresh ? "open" : ""}><summary><span class="row" style="justify-content:space-between;align-items:baseline;display:inline-flex;width:calc(100% - 24px)"><b>${_("Månadens sammanfattning: {m}", { m: esc(name) })}</b><span class="tag2 y">${_("AI")}</span></span></summary>
  <h3 style="margin:10px 0 4px">${esc(m.title)}</h3><p style="margin:0 0 6px">${esc(m.summary)}</p>
  <div class="cols">${ul(_("Höjdpunkter"), m.highlights)}${ul(_("Nästa månad"), m.nextMonth)}</div>
  <p class="muted" style="margin:8px 0 0;font-size:13px">${_("AI-genererad och kan ha fel.")}</p></details>`;
}
// "Fråga coachen": free questions about one's own training (kept for this visit only).
export function askHTML() {
  if (!S.aiOn) return "";
  const a = S.ask;
  return `<section class="panel ask"><div class="row" style="justify-content:space-between;align-items:baseline"><h2 style="margin:0">${_("Fråga coachen")}</h2><span class="tag2 y">${_("AI")}</span></div>
  <p class="muted" style="margin:6px 0 10px">${_("Ställ en fråga om din egen träning, till exempel varför en övning står still. Svaret bygger på dina pass och coachens siffror.")}</p>
  ${a.list.map((x) => `<div class="qa"><p class="q">${esc(x.q)}</p><p class="a">${esc(x.a).replace(/\n/g, "<br>")}</p></div>`).join("")}
  ${a.err ? `<p class="flash err" style="margin:0 0 8px">${esc(_(a.err))}</p>` : ""}
  <form data-form="ask" class="row" style="align-items:flex-end"><input name="q" maxlength="500" placeholder="${esc(_("Varför står bänkpressen still?"))}" style="flex:1;min-width:200px" ${a.busy ? "disabled" : ""} aria-label="${_("Din fråga")}"><button class="pri" ${a.busy ? "disabled" : ""}>${a.busy ? _("Tänker…") : _("Fråga")}</button></form>
  <p class="muted" style="margin:8px 0 0;font-size:13px">${_("AI-genererad och kan ha fel. Ingen medicinsk rådgivning.")}</p></section>`;
}
export async function ask(q) {
  q = String(q || "").trim();
  if (q.length < 3 || S.ask.busy) return;
  S.ask.busy = true;
  S.ask.err = "";
  render();
  try {
    const r = await api("ai/ask", {
      method: "POST",
      body: JSON.stringify({ q, lang: getLang(), prior: S.ask.list.slice(-3) }),
    });
    S.ask.list.push({ q, a: r.answer });
  } catch (e) {
    S.ask.err = e.message || "Något gick fel.";
  }
  S.ask.busy = false;
  render();
}
// Short version for Home: the headline and a link to Insikter.
export function insightTeaser() {
  if (!S.aiOn) return "";
  const d = S.ins.data;
  if (!d)
    return S.ins.state === "busy"
      ? `<section class="panel insight"><p class="muted" style="margin:0">${_("Skapar veckans insikt…")}</p></section>`
      : "";
  return `<section class="panel insight"><div class="row" style="justify-content:space-between;align-items:baseline"><h2 style="margin:0">${_("Veckans insikt")}</h2><span class="tag2 y">${_("AI")}</span></div>
  <h3 style="margin:8px 0 4px">${esc(d.title)}</h3><p style="margin:0 0 8px">${esc(d.summary)}</p>
  ${d.experiment ? `<p style="margin:0 0 8px"><b>${d.expOn ? _("Pågående experiment:") : _("Förslag på experiment:")}</b> ${esc(d.experiment.text)}</p>` : ""}
  <a class="btn sm" href="#insights">${_("Hela genomgången under Insikter")} →</a></section>`;
}
export function insightHTML() {
  if (!S.aiOn) return "";
  if (S.ins.state === "busy" && !S.ins.data)
    return `<section class="panel insight"><p class="muted" style="margin:0">${_("Skapar veckans insikt…")}</p></section>`;
  const d = S.ins.data;
  const err = S.ins.error ? `<p class="flash err" style="margin:0 0 8px">${esc(_(S.ins.error))}</p>` : "";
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
  const fm = d.focus.map((m) => _(MUSCLES[m]?.name || m).toLowerCase()).join(" " + _("och") + " ");
  return `<section class="panel insight"><div class="row" style="justify-content:space-between;align-items:baseline"><h2 style="margin:0">${_("Veckans insikt")}</h2><span class="tag2 y">${_("AI")}</span></div>
  ${err}<h3 style="margin:10px 0 4px">${esc(d.title)}</h3><p style="margin:0 0 6px">${esc(d.summary)}</p>
  <div class="cols">${ul(_("Bra"), d.good, "good")}${ul(_("Håll koll på"), d.watch, "warn")}${ul(_("Tips för veckan"), d.advice, "info")}</div>
  ${
    d.focus.length
      ? `<div class="focusbox"><span>${_("Föreslaget fokus: <b>{m}</b>.", { m: esc(fm) })} ${esc(d.focusWhy)}</span>
    <button class="sm ${d.focusOn ? "" : "pri"}" data-act="insfocus" data-on="${d.focusOn ? 0 : 1}">${d.focusOn ? _("Sluta använda i coachen") : _("Använd i coachen")}</button></div>`
      : ""
  }
  ${d.lastExperiment ? `<div class="lastexp"><b>${_("Förra veckans experiment:")}</b> ${esc(d.lastExperiment)}</div>` : ""}
  ${
    d.experiment
      ? `<div class="expbox ${d.expOn ? "on" : ""}"><div><b>${_("Veckans experiment")}</b><p style="margin:4px 0">${esc(d.experiment.text)}</p><p class="muted" style="margin:0;font-size:14px">${esc(d.experiment.why)} ${d.expOn ? _("Används i coachens förslag sedan {d}. Nästa genomgång tittar på hur det gick.", { d: nice(d.expFrom) }) : _("Slår du på det lägger coachen in det i förslagen fram till nästa genomgång, som sedan tittar på hur det gick.")}</p></div>
    <button class="sm ${d.expOn ? "" : "pri"}" data-act="insexp" data-on="${d.expOn ? 0 : 1}">${d.expOn ? _("Avsluta experimentet") : _("Prova i en vecka")}</button></div>`
      : ""
  }
  <p class="muted" style="margin:10px 0 0;font-size:13px">${_("Skapad {d} · nästa skapas {n}.", { d: day(d.createdAt), n: day(d.nextAt) })} ${_("AI-genererad och kan ha fel. Vikter, reps och set kommer från den regelbaserade coachen.")}
  <button class="linkbtn" data-act="insnew" ${canNew && S.ins.state !== "busy" ? "" : "disabled"} style="font-size:13px">${S.ins.state === "busy" ? _("Skapar…") : canNew ? _("Ny insikt nu") : _("Ny insikt möjlig {d}", { d: day(d.manualAt) })}</button></p></section>`;
}
