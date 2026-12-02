import { SOURCES } from "../../coach.js";
import { t as _, tagName, tagShort, tn as _n } from "../../i18n.js";
import { MUSCLES, musclesOf, setMuscleOverrides } from "../../muscles.js";
import { S } from "../state.js";
import { api, save } from "../api.js";
import { coachNow, experimentNow, focusNow, nextName, typeNote, typePicker } from "../data.js";
import { renderWeek } from "./plan.js";
import { render } from "../main.js";
import { TAGS, TODAY, addD, chip, copyBtn, esc, fmt, isoWeek, nice, rirTxt, srcHTML } from "../util.js";

export function renderCoach() {
  const week = renderWeek();
  if (!S.sessions.length)
    return week + `<p class="empty">${_("Inga pass än. Importera eller logga ett pass först.")}</p>`;
  const r = coachNow();
  const n = r.next,
    G = r.G,
    B = G.band;
  const when = n.date === TODAY ? _("idag") : n.date === addD(TODAY, 1) ? _("i morgon") : nice(n.date);
  const hasPlan = S.plans.find((p) => p.date === n.date && !p.done);
  const kindTxt = {
    weight: _("Öka vikt"),
    reps: _("Fler reps"),
    repeat: _("Upprepa"),
    deload: _("Lättare vecka"),
    lower: _("Sänk"),
    time: _("Längre"),
    plateau: _("Platå"),
    comeback: _("Comeback"),
    new: _("Ny"),
    variant: _("Variation"),
  };
  const swapSel = (p) => {
    const opts = [p.orig, ...p.alts.filter((a) => a !== p.orig)];
    if (!opts.includes(p.n)) opts.splice(1, 0, p.n);
    return opts.length > 1
      ? `<label class="swapw">${_("Byt")} ▾<select data-swap="${esc(p.orig)}" aria-label="${_("Byt övning")}">${opts.map((o) => `<option value="${esc(o)}" ${o === p.n ? "selected" : ""}>${o === p.n ? _("Byt övning") : esc(o)}</option>`).join("")}</select></label>`
      : "";
  };
  let h = `${week}<div class="row" style="margin:18px 0 12px"><span class="muted">${_("Ditt mål:")}</span><b>${_(G.label)}</b><span class="muted">· ${_("{a} reps i basövningar, {b} i isolationsövningar, {r} reps kvar", { a: `${G.comp[0]}–${G.comp[1]}`, b: `${G.iso[0]}–${G.iso[1]}`, r: G.rir })}</span><a href="#settings" class="linkbtn" style="font-size:15px">${_("Ändra")}</a></div>
  <section class="hero"><div><span class="muted">${_("Nästa pass, {when}", { when })}</span><h2>${chip(n.tag)} ${nextName(n)}</h2>${typePicker(n)}${typeNote(n)}<p style="margin:10px 0 6px">${esc(n.why)}${n.abWhy ? " " + esc(n.abWhy) : ""}</p>
  ${n.restWhy ? `<div class="warnbox">${esc(n.restWhy)}</div>` : ""}${srcHTML(n.src)}
  <div class="row" style="margin-top:12px"><button class="pri" data-act="cstart">${_("Starta passet")}</button><button data-act="cplan">${hasPlan ? _("Ersätt planen") : _("Lägg i planen")}</button>${copyBtn()}</div></div>
  <div><ul class="pl">${r.plan.map((p) => `<li><span>${esc(p.n)}<span class="k ${p.kind}">${p.exp ? _("Experiment") : p.focus ? _("Fokus") : p.added ? _("Tillagd") : kindTxt[p.kind] || ""}</span>${swapSel(p)}</span><b>${esc(p.target) || "–"}</b><small>${esc(p.why)}${p.last ? ` ${_("Senast {d}", { d: nice(p.last.date) })}: ${esc(p.last.s)}${rirTxt(p.last.rir)}.` : ""}</small>${srcHTML(p.src)}</li>`).join("") || `<li><span class="muted">${_("Inga tidigare {t}-pass att utgå från.", { t: tagShort(n.tag) })}</span></li>`}</ul>${r.plan.length ? `<p class="muted" style="margin:8px 0 0;font-size:14px">${_("Cirka {m} min av dina {t} min, {n} arbetsset (x3 = tre likadana set), uppvärmning ej inräknad.", { m: r.plan.minutes, t: r.minutes, n: r.plan.reduce((a, p) => a + (p.sets || 0), 0) })}${r.plan.dropped?.length ? " " + _("Fick inte plats: {list}.", { list: r.plan.dropped.map(esc).join(", ") }) : ""} <a href="#settings">${_("Ändra passlängd")}</a></p>${srcHTML(["rule"])}` : ""}</div></section>`;
  const ex = experimentNow();
  h += `<p class="muted" style="margin:0 0 12px">${ex ? _("Veckans experiment används i förslaget: {t}", { t: esc(ex.text) }) + " " : focusNow().length ? _("Fokus från insikten används i förslaget.") + " " : ""}${_('Analys, trender och veckans genomgång finns under <a href="#insights">Insikter</a>.')}</p>`;
  if (r.notes.length)
    h += `<h3 style="font-size:24px;margin-bottom:4px">${_("Att tänka på")}</h3><ul class="notes">${r.notes.map((x) => `<li class="${x.k}">${esc(x.t)}${srcHTML(x.src)}</li>`).join("")}</ul>`;
  h += `  ${musclePanel(r)}
  <section class="panel"><h2>${_("Så tänker coachen")}</h2>
  <ul class="refs"><li>${_("<b>Ökning:</b> dubbel progression – fler reps inom ditt intervall, sedan mer vikt. Kändes det lätt (3+ reps kvar) ökar den snabbare.")}</li>
  <li>${_("<b>Hur nära failure:</b> {r} reps kvar i sista setet för målet {g}.", { r: G.rir, g: _(G.label).toLowerCase() })}</li>
  <li>${_("<b>Vilket set räknas:</b> det tyngsta setet som nådde ditt repsintervall. Ett tyngre set med för få reps räknas som ett försök. Nådde inget set intervallet räknar coachen fram en vikt från ditt bästa set.")}</li>
  <li>${_("<b>Frekvens:</b> varje muskelgrupp minst två gånger i veckan.")}</li>
  <li>${_("<b>Volym:</b> ditt mål är {t} tunga set per stor muskel och vecka – vad {f} pass × {m} min räcker till. {a}–{b} set ger nära maximal tillväxt men kräver mer tid. Nyttan per set är störst i början, så även en lägre nivå ger mycket.", { t: r.volTarget.target, f: fmt(r.volTarget.freq), m: r.volTarget.minutes, a: B[0], b: B[1] })} ${_("Ett set räknas helt för övningens huvudmuskler och som ett halvt för muskler som hjälper till.")}</li>
  <li>${_("<b>Få set, fler övningar:</b> de första seten för en muskel i ett pass ger mest, sedan avtar nyttan. När tiden är kort får alla övningar ett set innan någon får ett andra.")}</li>
  <li>${_("<b>Variation:</b> en övning som stått still byts mot en av dina andra övningar för samma muskel, och en stor muskel med för lite volym får en övning tillagd. Du kan alltid byta själv.")}</li>
  <li>${_("<b>Passlängd:</b> uppskattad tid per set inklusive vila (basövning 2,5 min, isolation 1,75 min) plus byten mellan övningar. Uppvärmning ingår inte. Räcker inte tiden ens till ett set per övning tas bål bort först, sedan en andra övning för samma muskel.")}</li><li>${_("<b>Tumregler</b> (inte direkt från studier): 90 % efter mer än 4 veckors uppehåll, platå när toppsetet stått still tre pass, steg på 2,5 kg (5 kg från 100 kg, 1 kg under 10 kg).")}</li></ul>
  <h3 style="font-size:20px;margin:12px 0 6px">${_("Källor")}</h3><ul class="refs">${Object.entries(SOURCES)
    .filter(([k]) => k !== "rule")
    .map(([, s]) => `<li>${esc(_(s.t))} <a href="${s.u}" target="_blank" rel="noopener">${_("Läs mer")}</a></li>`)
    .join("")}</ul></section>`;
  return h;
}
// Which muscles each exercise trains: read from the name, the user can correct it.

export function musclePanel(r) {
  const names = [...new Set(S.sessions.flatMap((s) => (s.ex || []).map((e) => e.n)).filter(Boolean))];
  const cnt = (n) => S.sessions.filter((s) => (s.ex || []).some((e) => e.n === n)).length;
  const unk = names.filter((n) => !musclesOf(n).known).sort((a, b) => cnt(b) - cnt(a));
  const chips = (n) => {
    const m = musclesOf(n);
    return m.known
      ? m.p
          .map((x) => `<b>${_(MUSCLES[x].name)}</b>`)
          .concat(m.s.map((x) => `<span class="muted">${_(MUSCLES[x].name)}</span>`))
          .join(", ") + (m.own ? ` <small class="muted">· ${_("ditt val")}</small>` : "")
      : `<span class="muted">${_("okänd")}</span>`;
  };
  const sugTxt = (n) => {
    const g = S.aiSug[n];
    return (
      `<span class="tag2 y">${_("AI-förslag")}</span> ` +
      g.p
        .map((x) => `<b>${_(MUSCLES[x].name)}</b>`)
        .concat(g.s.map((x) => `<span class="muted">${_(MUSCLES[x].name)}</span>`))
        .join(", ")
    );
  };
  const row = (n) =>
    S.musEdit === n
      ? musForm(n)
      : !musclesOf(n).known && S.aiSug[n]
        ? `<li><span>${esc(n)}</span><span class="mus">${sugTxt(n)}</span><span class="row" style="gap:6px"><button class="sm pri" data-act="musok" data-n="${esc(n)}">${_("Godkänn")}</button><button class="linkbtn" data-act="musedit" data-n="${esc(n)}">${_("Ändra")}</button></span></li>`
        : `<li><span>${esc(n)}</span><span class="mus">${chips(n)}</span><button class="linkbtn" data-act="musedit" data-n="${esc(n)}">${_("Ändra")}</button></li>`;
  const askAi = unk.filter((n) => !S.aiSug[n]).slice(0, 25);
  const shown = S.musAll ? [...names].sort((a, b) => a.localeCompare(b)) : unk.slice(0, 10);
  return `<section class="panel"><h2>${_("Övningar och muskler")}</h2><p class="muted" style="margin-top:0">${_("Coachen läser av vilka muskler en övning tränar från namnet du skriver. Huvudmuskler räknas fullt, muskler som hjälper till som ett halvt set. Rätta om den gissar fel.")}</p>
  ${unk.length ? `<p style="margin:0 0 6px">${_n(unk.length, "Coachen känner inte igen {n} övning:", "Coachen känner inte igen {n} övningar:")}</p>` : `<p class="muted" style="margin:0 0 6px">${_("Alla dina övningar är igenkända.")}</p>`}
  ${S.aiOn && askAi.length ? `<p style="margin:0 0 8px"><button class="sm" data-act="aimus" ${S.aiBusy ? "disabled" : ""}>${S.aiBusy ? _("Frågar AI…") : _n(askAi.length, "Föreslå muskler med AI ({n} övning)", "Föreslå muskler med AI ({n} övningar)")}</button> <small class="muted">${_("Du godkänner varje förslag. Övningsnamnen skickas till Anthropic.")}</small></p>` : ""}
  <ul class="muslist">${shown.map(row).join("")}</ul>
  <button class="linkbtn" data-act="musall">${S.musAll ? _("Visa bara okända") : _("Visa alla {n} övningar", { n: names.length })}</button></section>`;
}
export function musForm(n) {
  const m = !musclesOf(n).known && S.aiSug[n] ? S.aiSug[n] : musclesOf(n);
  const box = (k, x, on) =>
    `<label class="chk"><input type="checkbox" name="${k}" value="${x}" ${on ? "checked" : ""}>${_(MUSCLES[x].name)}</label>`;
  return `<li class="musform"><form data-form="muscles" data-n="${esc(n)}"><b>${esc(n)}</b>
  <p class="muted" style="margin:6px 0 2px">${_("Huvudmuskler")}</p><div class="chks">${Object.keys(MUSCLES)
    .map((x) => box("p", x, m.p.includes(x)))
    .join("")}</div>
  <p class="muted" style="margin:8px 0 2px">${_("Hjälper till")}</p><div class="chks">${Object.keys(MUSCLES)
    .map((x) => box("s", x, m.s.includes(x)))
    .join("")}</div>
  <div class="row" style="margin-top:8px"><button class="pri">${_("Spara")}</button>${m.own ? `<button type="button" data-act="musauto" data-n="${esc(n)}">${_("Automatiskt")}</button>` : ""}<button type="button" data-act="musedit" data-n="">${_("Avbryt")}</button></div></form></li>`;
}
export async function saveMuscles(n, p, s, c) {
  try {
    await api("muscles", {
      method: "PUT",
      body: JSON.stringify(typeof c === "boolean" ? { name: n, p, s, c } : { name: n, p, s }),
    });
    if (p.length) S.muscles[n] = typeof c === "boolean" ? { p, s, c } : { p, s };
    else delete S.muscles[n];
    delete S.aiSug[n];
    setMuscleOverrides(S.muscles);
    save();
    S.musEdit = null;
    render();
  } catch (e) {
    S.flash = { k: "err", t: e.message || "Kunde inte spara, försök igen" };
    render();
  }
}
