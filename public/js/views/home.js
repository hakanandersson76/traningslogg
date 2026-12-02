import { HOME_SOURCES, homeStats, mondayOf } from "../../home.js";
import { months, t as _, tagName, tn as _n } from "../../i18n.js";
import { S } from "../state.js";
import { coachNow, nextName, typeNote, typePicker } from "../data.js";
import { draftSets, loadDraft } from "./gym.js";
import { TODAY, addD, chip, copyBtn, esc, fmt, isoWeek, nice, pd, srcHTML } from "../util.js";
import { fbCard } from "./feedback.js";
import { insightTeaser, loadInsight } from "./insight.js";
import { renderWelcome, showWelcome } from "./welcome.js";

// ---- Home: motivation based on behavioural science (see public/home.js) ----
export function renderHome() {
  if (S.aiOn && !S.ins.state) setTimeout(() => loadInsight(), 0);
  if (showWelcome()) return renderWelcome();
  const s = homeStats(S.sessions, TODAY, S.me.weekGoal || 2),
    r = coachNow(),
    n = r.next,
    w = s.week;
  const planned = S.plans.filter((p) => !p.done && p.date >= TODAY && mondayOf(p.date) === mondayOf(TODAY)).length;
  const kg = (x) => (x >= 10000 ? _("{n} ton", { n: fmt(Math.round(x / 100) / 10) }) : _("{n} kg", { n: fmt(x) }));
  // One message, the most useful right now.
  let nudge;
  if (s.gap != null && s.gap >= 10)
    nudge = _("Välkommen tillbaka! Det har gått {d} dagar. Ett kort pass räknas – coachen börjar lite lättare.", {
      d: s.gap,
    });
  else if (w.met) nudge = _("Veckans mål är klart – allt nu är bonus. Snyggt!");
  else if (s.fresh === "week" && !w.done)
    nudge = _("Ny vecka, nystart. Bestäm nu vilka dagar du tränar – en plan gör att det blir av.");
  else if (s.fresh === "month") nudge = _("Ny månad – ett bra läge att sätta fart igen.");
  else if (s.streak.atRisk)
    nudge = _n(
      s.streak.current,
      "Träna en gång före söndag så fortsätter din svit på {n} vecka.",
      "Träna en gång före söndag så fortsätter din svit på {n} veckor.",
    );
  else if (w.left === 1)
    nudge = _n(
      w.daysLeft,
      "Ett pass kvar till veckans mål – {n} dag kvar.",
      "Ett pass kvar till veckans mål – {n} dagar kvar.",
    );
  else
    nudge = _("{a} pass kvar till veckans mål – {d} dagar kvar.", {
      a: w.left,
      d: w.daysLeft,
    });
  const when = n.date === TODAY ? _("idag") : n.date === addD(TODAY, 1) ? _("i morgon") : nice(n.date);
  const dots = Array.from(
    { length: Math.max(w.target, w.done) },
    (_x, i) => `<i class="${i < w.done ? "on" : ""}"></i>`,
  ).join("");
  const mxw = Math.max(w.target + 1, ...s.weeks.map((x) => x.n));
  const dr = loadDraft();
  let h =
    homeScreenTip() +
    starterCard() +
    fbCard() +
    (dr
      ? `<div class="flash ok gymresume"><span>${_("Pågående pass ({d}): {n} set loggade.", { d: nice(dr.date), n: draftSets(dr) })}</span><a class="btn sm pri" href="#gym">${_("Fortsätt")}</a></div>`
      : "") +
    `<div class="hello"><h2>${_("Hej {name}!", { name: esc(S.me.firstName || "") })}</h2><p>${esc(nudge)}</p></div>
  <div class="hgrid">
    <section class="card"><span class="muted">${_("Veckans mål")}</span><div class="big">${w.done}<small> / ${w.target} ${_("pass")}</small></div><div class="dots">${dots}</div>
      <p class="muted">${w.met ? _("Klart den här veckan.") : _n(w.daysLeft, "{n} dag kvar av veckan.", "{n} dagar kvar av veckan.")}</p></section>
    <section class="card"><span class="muted">${_("Svit")}</span><div class="big">${s.streak.current}<small> ${_n(s.streak.current, "vecka i rad", "veckor i rad")}</small></div>
      <p class="muted">${_("Veckor med minst ett pass. Ditt rekord: {n}.", { n: s.streak.best })}</p></section>
    <section class="card next"><span class="muted">${_("Nästa pass, {when}", { when })}</span><div class="big">${chip(n.tag)} ${nextName(n)}</div>${typePicker(n)}${typeNote(n)}
      <p class="muted">${_("{e} övningar · cirka {m} min", { e: r.plan.length, m: r.plan.minutes })}</p>
      <div class="row"><button class="pri" data-act="cstart">${_("Starta passet")}</button><button data-act="cplan">${_("Lägg i planen")}</button>${copyBtn()}</div>
      ${!planned && !w.met ? `<p class="muted" style="margin:8px 0 0;font-size:14px">${_("Inget pass planerat resten av veckan.")} <a href="#plan">${_("Planera")}</a></p>` : ""}</section>
  </div>
  ${insightTeaser()}
  <section class="panel"><div class="row" style="justify-content:space-between;align-items:baseline"><h3 style="margin:0">${_("Senaste 12 veckorna")}</h3><span class="muted">${_("{a} av 12 veckor med träning", { a: s.activeWeeks12 })}</span></div>
    <div class="wstrip">${s.weeks.map((x, i) => `<div title="${_("v{w}: {n} pass", { w: isoWeek(x.start), n: x.n })}"><i style="height:${(x.n / mxw) * 100}%" class="${x.n >= w.target ? "ok" : x.n ? "some" : ""}${i === 11 ? " now" : ""}"></i><span>${isoWeek(x.start)}</span></div>`).join("")}<u style="bottom:${(w.target / mxw) * 100}%"></u></div>
    <p class="muted" style="margin:6px 0 0;font-size:14px">${_("Streckad linje = veckans mål. Du nådde målet {a} av de 11 senaste hela veckorna.", { a: s.goalWeeks12 })}</p></section>
  <div class="hgrid">
    <section class="card wide"><span class="muted">${s.gains.length ? _("Starkare") : _("Bästa lyft i år")}</span>
      <ul class="tl">${s.gains.length ? s.gains.map((g) => `<li><a href="#progress" data-ex="${esc(g.n)}">${esc(g.n)}</a><em class="up">+${Math.round(g.pct * 100)} %</em></li>`).join("") : s.bestLifts.map((b) => `<li><a href="#progress" data-ex="${esc(b.n)}">${esc(b.n)}</a><em>${b.top.r}@${fmt(b.top.w)}</em></li>`).join("")}</ul>
      ${s.gains.length ? `<p class="muted" style="font-size:13px;margin:4px 0 0">${_("Beräknat 1RM, senaste passen mot de första under året.")}</p>` : ""}</section>
    <section class="card"><span class="muted">${_("I år")}</span><div class="big">${s.year.n}<small> ${_("pass")}</small></div>
      <p class="muted">${_("{kg} lyft · {r} rekord", { kg: kg(s.yearKg), r: s.recordsYear })}${s.year.hasLastYear && s.year.n > s.year.lastYearSoFar ? " · " + _("{n} fler än i fjol vid samma tid", { n: s.year.n - s.year.lastYearSoFar }) : ""}</p></section>
    <section class="card"><span class="muted">${_("Nästa milstolpe")}</span><div class="big">${s.milestone.next}<small> ${_("pass")}</small></div>
      <div class="meter"><i style="width:${Math.min(100, (s.total / s.milestone.next) * 100)}%"></i></div>
      <p class="muted">${_n(s.milestone.left, "Ett pass kvar.", "{n} pass kvar.")} ${_("Du har loggat {t} totalt.", { t: s.total })}</p></section>
  </div>
  ${s.recentRecords.length ? `<section class="panel"><h3 style="margin:0 0 6px">${_("Nya rekord senaste 30 dagarna")}</h3><ul class="tl">${s.recentRecords.map((x) => `<li><a href="#progress" data-ex="${esc(x.n)}">${esc(x.n)}</a><em>${x.top.r}@${fmt(x.top.w)} · ${nice(x.date)}</em></li>`).join("")}</ul></section>` : ""}
  ${s.month.n ? `<p class="muted" style="margin:0 0 14px">${_("{n} pass och {kg} lyft hittills i {m}.", { n: s.month.n, kg: kg(s.month.kg), m: months()[pd(TODAY).getUTCMonth()] })}${s.month.n > s.month.prevSoFar ? " " + _("Fler pass än förra månaden vid samma tid.") : ""}</p>` : ""}`;
  h += `<details class="why"><summary>${_("Varför sidan ser ut så här")}</summary><p class="muted" style="margin:6px 0">${_("Sidan bygger på beteendeforskning: veckomål som syns, en svit räknad i veckor så att en missad dag inte förstör något, nystarter vid ny vecka och månad, en konkret plan för nästa pass och synliga framsteg.")}</p>${srcHTML(Object.keys(HOME_SOURCES))}</details>`;
  return h;
}

// ---- for new users: how to get going (until the third workout) ----
function starterCard() {
  const n = S.sessions.length;
  if (n >= 3) return "";
  return `<section class="panel starter"><h2 style="margin-top:0">${n ? _("Bra start!") : _("Kom igång")}</h2>
  <ol class="steps">
    <li class="${n ? "done" : ""}">${_("Tryck <b>Starta passet</b> nedan. Coachen har satt ihop ett helkroppspass åt dig.")}</li>
    <li class="${n ? "done" : ""}">${_("Hitta en vikt i varje övning som du klarar med 2–3 reps kvar, och tryck <b>Klart set</b> efter varje set.")}</li>
    <li class="${n >= 3 ? "done" : ""}">${_n(Math.max(0, 3 - n), "Efter {n} pass till tar coachen över: den föreslår vikter och reps och följer din utveckling.", "Efter {n} pass till tar coachen över: den föreslår vikter och reps och följer din utveckling.")}</li>
  </ol>
  ${n ? "" : `<p style="margin:10px 0 0">${_("Har du gamla träningsanteckningar?")} <button class="linkbtn" data-act="wopen">${_("Klistra in dem")}</button></p>`}</section>`;
}
// ---- add to home screen: shown once in the browser (not in the installed app) ----
function homeScreenTip() {
  let seen = false;
  try {
    seen = localStorage.getItem("hstip") === "1";
  } catch (e) {}
  const standalone = navigator.standalone || matchMedia("(display-mode: standalone)").matches;
  const ios =
    /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const android = /Android/.test(navigator.userAgent);
  if (seen || standalone || !(ios || android)) return "";
  return `<div class="flash ok hstip"><span>${
    ios
      ? _(
          "Tips: lägg appen på hemskärmen så öppnas den som en vanlig app. Tryck på <b>Dela</b> (rutan med pilen) och välj <b>Lägg till på hemskärmen</b>.",
        )
      : _(
          "Tips: lägg appen på startskärmen så öppnas den som en vanlig app. Tryck på menyn <b>⋮</b> och välj <b>Lägg till på startskärmen</b>.",
        )
  }</span><button class="sm" data-act="hstip" aria-label="${_("Stäng")}">✕</button></div>`;
}
