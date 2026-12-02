import { t as _, tagShort, tn as _n } from "../../i18n.js";
import { S } from "../state.js";
import { chip, esc, exList, isoWeek, nice } from "../util.js";
import { editorHTML } from "./editor.js";
import { feedbackHTML } from "./feedback.js";

export function renderHistory() {
  const q = S.filt.q.toLowerCase();
  const list = [...S.sessions]
    .sort((a, b) => (a.date < b.date ? 1 : -1))
    .filter(
      (s) =>
        (S.filt.tag === "*" || s.tag === S.filt.tag) && (!q || (s.ex || []).some((e) => e.n.toLowerCase().includes(q))),
    );
  let h =
    editorHTML() +
    `<div class="fil">${["*", "ÖK", "NK", "HK", ""].map((t) => `<button class="sm ${S.filt.tag === t ? "on" : ""}" data-act="ft" data-t="${t}">${t === "*" ? _("Alla") : t ? tagShort(t) : _("Utan typ")}</button>`).join("")}<input id="hq" value="${esc(S.filt.q)}" placeholder="${_("Sök övning")}" style="max-width:16em" aria-label="${_("Sök övning")}"><span class="sp"></span><button class="sm" data-act="copy">${_("Kopiera som text")}</button></div>`;
  h += `<p class="muted">${_n(list.length, "{n} pass", "{n} pass")}</p>`;
  h +=
    list
      .map(
        (s) =>
          `<div class="card"><h3>${chip(s.tag)} ${nice(s.date)} <span class="muted">${_("v{w}", { w: isoWeek(s.date) })}${s.note ? " · " + esc(s.note) : ""}</span><span class="sp"></span><button class="sm" data-act="edit" data-id="${s.id}">${_("Ändra")}</button></h3>${exList(q ? (s.ex || []).filter((e) => e.n.toLowerCase().includes(q)) : s.ex)}${S.feedback[s.id] ? `<details class="fbd"><summary>${_("Coachens feedback")}${S.feedback[s.id].ai ? " · " + esc(S.feedback[s.id].ai.headline) : ""}</summary>${feedbackHTML(S.feedback[s.id])}</details>` : `<div style="margin-top:8px"><button class="sm" data-act="fbmake" data-id="${s.id}">${_("Skapa coachens feedback")}</button></div>`}</div>`,
      )
      .join("") ||
    (S.sessions.length
      ? `<p class="empty">${_("Inga pass matchar.")}</p>`
      : `<section class="panel"><p style="margin:0">${_("Här hamnar dina pass när du sparar dem. Du kan ändra dem, filtrera på typ och kopiera allt som text.")}</p><div class="row" style="margin-top:10px"><a class="btn sm pri" href="#coach">${_("Till coachens första pass")}</a><a class="btn sm" href="#log">${_("Logga ett pass")}</a></div></section>`);
  return h + `<div id="copyout"></div>`;
}
