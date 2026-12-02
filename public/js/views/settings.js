import { GOALS } from "../../coach.js";
import { LANGS, detectLang, setLang, t as _ } from "../../i18n.js";
import { S } from "../state.js";
import { setSync } from "../api.js";
import { goalNow, minNow } from "../data.js";
import { applyStatic, esc } from "../util.js";
import { rulesHTML } from "./auth.js";

export function renderSettings() {
  const g = goalNow();
  const lp = S.me.lang || "";
  const tn = S.me.tasks?.total || 0;
  const adm =
    S.me.role === "admin"
      ? `<section class="panel"><div class="row" style="justify-content:space-between;align-items:center"><h2 style="margin:0">${_("Admin")}${tn ? ` <span class="badge">${tn}</span>` : ""}</h2><a class="btn pri" href="#admin">${_("Öppna admin")}</a></div><p class="muted" style="margin:8px 0 0">${_("Användare, godkännanden, lösenordslänkar och AI-kostnad.")}</p></section>`
      : "";
  return `${adm}<section class="panel"><h2>${_("Språk")}</h2><form data-form="lang">
    <div style="max-width:320px"><label for="s-lang">${_("Språk i appen")}</label><select id="s-lang" name="lang"><option value="" ${lp === "" ? "selected" : ""}>${_("Automatiskt (enhetens språk: {l})", { l: LANGS[detectLang()] })}</option>${Object.entries(
      LANGS,
    )
      .map(([k, v]) => `<option value="${k}" ${lp === k ? "selected" : ""}>${v}</option>`)
      .join("")}</select></div>
    <div><button class="pri">${_("Spara språk")}</button></div></form></section>
  <section class="panel"><h2>${_("Veckans mål")}</h2><p class="muted" style="margin-top:0">${_("Hur många pass i veckan du siktar på. Används för veckomålet på Hem och för hur mycket volym coachen räknar med.")}</p>
    <div class="seg" role="group" aria-label="${_("Pass per vecka")}">${[1, 2, 3, 4, 5, 6, 7].map((k) => `<button class="${k === (S.me.weekGoal || 2) ? "on" : ""}" data-act="weekgoal" data-n="${k}">${k}</button>`).join("")}</div></section>
  <section class="panel"><h2>${_("Passlängd")}</h2><p class="muted" style="margin-top:0">${_("Hur lång tid ett vanligt pass får ta, uppvärmning inte medräknad. Coachen anpassar antal set och övningar efter det.")}</p>
    <form data-form="sessionlen" class="row" style="align-items:flex-end"><div style="max-width:160px"><label for="s-min">${_("Minuter")}</label><input id="s-min" name="minutes" type="number" inputmode="numeric" min="15" max="180" step="5" value="${minNow()}" required></div>
    <div><button class="pri">${_("Spara passlängd")}</button></div></form></section>
  <section class="panel"><h2>${_("Upplägg")}</h2><p class="muted" style="margin-top:0">${_("Hur coachen delar upp veckan. Varje muskel bör tränas minst två gånger i veckan.")}</p>
    <form data-form="split">${[
      [
        "auto",
        _("Automatiskt"),
        _("Helkropp A/B när du tränar ungefär två gånger i veckan eller mindre, annars över- och underkropp."),
      ],
      [
        "ab",
        _("Helkropp A/B"),
        _(
          "Hela kroppen varje pass. A och B växlar övningar, så två pass räcker för att träna varje muskel två gånger i veckan.",
        ),
      ],
      [
        "ul",
        _("Över- och underkropp"),
        _("Överkropp och underkropp på olika dagar. Passar bäst med tre eller fler pass i veckan."),
      ],
    ]
      .map(
        ([k, l, d]) =>
          `<label class="goalopt"><input type="radio" name="split" value="${k}" ${k === (S.me.split ?? "auto") ? "checked" : ""}><b>${l}</b><span>${d}</span></label>`,
      )
      .join("")}
    <div style="margin-top:10px"><button class="pri">${_("Spara upplägg")}</button></div></form></section>
  <section class="panel"><h2>${_("Träningsmål")}</h2><p class="muted" style="margin-top:0">${_("Styr coachens repsintervall, hur nära failure den föreslår och hur mycket volym den siktar på.")}</p>
    <form data-form="goal">${Object.entries(GOALS)
      .map(
        ([k, G]) =>
          `<label class="goalopt"><input type="radio" name="goal" value="${k}" ${k === g ? "checked" : ""}><b>${_(G.label)}</b><span>${_("{a} reps i basövningar, {b} i isolationsövningar, {r} reps kvar, {v} tunga set per muskelgrupp och vecka.", { a: `${G.comp[0]}–${G.comp[1]}`, b: `${G.iso[0]}–${G.iso[1]}`, r: G.rir, v: `${G.band[0]}–${G.band[1]}` })}${k === "health" ? " " + _("Lugnare tempo, fokus på att träna regelbundet.") : ""}</span></label>`,
      )
      .join("")}
    <div style="margin-top:10px"><button class="pri">${_("Spara mål")}</button></div></form></section>
  <section class="panel"><h2>${_("Profil")}</h2><form data-form="name">
    <div class="f3" style="margin:0"><div><label for="s-first">${_("Förnamn")}</label><input id="s-first" name="firstName" value="${esc(S.me.firstName)}" autocomplete="given-name" required></div>
    <div><label for="s-last">${_("Efternamn")}</label><input id="s-last" name="lastName" value="${esc(S.me.lastName)}" autocomplete="family-name" required></div></div>
    <div><label>${_("E-post")}</label><div>${esc(S.me.email)}</div></div>
    <div><button class="pri">${_("Spara namn")}</button></div></form></section>
  <section class="panel"><h2>${_("Byt lösenord")}</h2><p class="muted" style="margin-top:0">${_("Du behöver ditt nuvarande lösenord. När lösenordet är bytt loggas alla andra enheter ut, så en inloggning någon annan kommit åt slutar fungera.")}</p>
    <form data-form="password"><div><label for="s-cur">${_("Nuvarande lösenord")}</label><input id="s-cur" name="current" type="password" autocomplete="current-password" required></div>
    <div><label for="s-new">${_("Nytt lösenord")}</label><input id="s-new" name="password" type="password" autocomplete="new-password" data-rules required>${rulesHTML()}</div>
    <div><label for="s-new2">${_("Upprepa nytt lösenord")}</label><input id="s-new2" name="password2" type="password" autocomplete="new-password" required></div>
    <div><button class="pri">${_("Byt lösenord")}</button></div></form></section>
  <section class="panel"><h2>${_("Inloggning")}</h2><div class="row"><button data-act="logout">${_("Logga ut")}</button><button data-act="logoutall">${_("Logga ut på alla enheter")}</button></div></section>
  <section class="panel danger"><h2>${_("Radera mitt konto")}</h2><p class="muted" style="margin-top:0">${_("Tar bort ditt konto och alla dina pass, planer och coachens anteckningar. Det går inte att ångra. Vill du spara något, kopiera först dina pass som text under Historik.")}</p>
    <form data-form="delacct" class="row" style="align-items:flex-end"><div style="flex:1;min-width:200px"><label for="d-pw">${_("Ditt lösenord")}</label><input id="d-pw" name="password" type="password" autocomplete="current-password" required></div><button class="dan">${S.armed === "delacct" ? _("Tryck igen för att radera allt") : _("Radera kontot")}</button></form></section>`;
}
// Language: the user's saved choice, else a choice made on this device before login,
// else the iPhone/browser language (Swedish or English), else English.
export function chooseLang() {
  let l = "";
  try {
    l = localStorage.getItem("lang") || "";
  } catch (e) {}
  if (S.me?.lang) l = S.me.lang;
  setLang(l || detectLang());
  applyStatic();
  if (S.syncKey) setSync(S.syncKey);
}
export function rememberLang(l) {
  try {
    if (l) localStorage.setItem("lang", l);
    else localStorage.removeItem("lang");
  } catch (e) {}
}
