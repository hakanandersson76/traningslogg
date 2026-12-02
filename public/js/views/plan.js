import { getLang, months, t as _, tn as _n, weekdays } from "../../i18n.js";
import { S } from "../state.js";
import { TODAY, addD, chip, esc, exList, isoWeek, monday, nice, pd } from "../util.js";
import { taskBar } from "./admin.js";
import { editorHTML } from "./editor.js";

// The week plan, shown at the top of the Coach tab (also #plan).
export function renderWeek() {
  const ws = addD(monday(TODAY), S.weekOff * 7);
  let h = `<section class="weekplan"><div class="row week" style="margin-bottom:8px"><button data-act="wk" data-d="-1" aria-label="${_("Förra veckan")}">‹</button><h2>${_("Vecka {n}", { n: isoWeek(ws) })}</h2><button data-act="wk" data-d="1" aria-label="${_("Nästa vecka")}">›</button>${S.weekOff ? `<button class="sm" data-act="wk" data-d="0">${_("Denna vecka")}</button>` : ""}<span class="sp"></span><span class="muted">${nice(ws)} – ${nice(addD(ws, 6))}</span></div>`;
  h += taskBar();
  if (S.loaded && !S.sessions.length && S.me.role !== "admin")
    h += `<div class="ed"><h2>${S.me.firstName ? _("Välkommen, {name}!", { name: esc(S.me.firstName) }) : _("Välkommen!")}</h2><p>${_("Logga ditt första pass under <b>Logga pass</b>, eller klistra in pass du skrivit i Anteckningar. Coachen börjar ge förslag när du har några pass.")}</p></div>`;
  if (S.loaded && !S.sessions.length && S.me.role === "admin")
    h += `<div class="ed"><h2>${_("Databasen är tom")}</h2><p>${_("Importera dina 88 pass från v1 (januari–november 2026). Det körs en gång och bara mot en tom databas.")}</p><button class="pri" data-act="import">${_("Importera pass")}</button></div>`;
  h += editorHTML();
  for (let d = 0; d < 7; d++) {
    const day = addD(ws, d);
    const ss = S.sessions.filter((s) => s.date === day);
    const p = S.plans.find((x) => x.date === day);
    h += `<div class="day ${day === TODAY ? "today" : ""}"><div class="dn"><b>${weekdays()[d]}</b><span>${getLang() === "en" ? `${months()[pd(day).getUTCMonth()]} ${pd(day).getUTCDate()}` : `${pd(day).getUTCDate()} ${months()[pd(day).getUTCMonth()]}`}</span></div><div>`;
    for (const s of ss)
      h += `<div class="card"><h3>${chip(s.tag)} ${_("Genomfört")} ${s.note ? `<span class="muted">${esc(s.note)}</span>` : ""}<span class="sp"></span><button class="sm" data-act="edit" data-id="${s.id}">${_("Ändra")}</button></h3>${fold(s.ex)}</div>`;
    if (p && !p.done)
      h += `<div class="card plan"><h3>${chip(p.tag)} ${_("Planerat")}<span class="sp"></span><button class="sm" data-act="eplan" data-d="${day}">${_("Ändra")}</button><button class="sm pri" data-act="start" data-d="${day}">${_("Starta")}</button></h3>${fold(p.ex)}</div>`;
    if (!ss.length && !p)
      h +=
        day >= TODAY
          ? `<button class="sm" data-act="newplan" data-d="${day}">${_("+ Planera pass")}</button>`
          : `<span class="muted">${_("Vila")}</span>`;
    else if (!p && day >= TODAY)
      h += `<button class="sm" data-act="newplan" data-d="${day}">${_("+ Planera")}</button>`;
    h += `</div></div>`;
  }
  return h + `</section>`;
}
// Exercises folded away, so the week stays short above the coach's suggestion.
const fold = (ex) =>
  (ex || []).length
    ? `<details class="exfold"><summary>${_n(ex.length, "{n} övning", "{n} övningar")}</summary>${exList(ex)}</details>`
    : "";
