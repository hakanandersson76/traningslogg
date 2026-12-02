import { sessionFeedback } from "../../coach.js";
import { homeStats } from "../../home.js";
import { getLang, t as _, tn as _n } from "../../i18n.js";
import { MUSCLES } from "../../muscles.js";
import { S } from "../state.js";
import { api } from "../api.js";
import { goalNow } from "../data.js";
import { render } from "../main.js";
import { TODAY, esc, fmt, nice } from "../util.js";

// ---- Coach feedback on a saved session (rules + AI comment, stored with the session) ----
export function requestFeedback(id, show) {
  if (show)
    S.fbNow = {
      id,
      state: "busy",
      rules: sessionFeedback(S.sessions, id, goalNow()),
      ai: null,
      error: "",
    };
  api(`sessions/${encodeURIComponent(id)}/feedback?lang=${getLang()}`, {
    method: "POST",
  })
    .then((r) => {
      S.feedback[id] = r.feedback;
      if (S.fbNow?.id === id)
        Object.assign(S.fbNow, {
          state: "done",
          rules: r.feedback.rules,
          ai: r.feedback.ai,
          error: r.aiError || "",
        });
      if (S.view === "home" || S.view === "history") render();
    })
    .catch((e) => {
      if (S.fbNow?.id === id) {
        S.fbNow.state = "done";
        S.fbNow.error = e.message || "";
      }
      if (S.view === "home") render();
    });
}
export const FB_ICON = {
  pr: "★",
  beat: "↑",
  hit: "✓",
  close: "≈",
  under: "↓",
  new: "✦",
  done: "•",
};
export function fbHead(r) {
  return r.headline === "pr"
    ? _n(r.records, "Nytt rekord!", "{n} nya rekord!")
    : r.headline === "strong"
      ? _("Starkt pass!")
      : r.headline === "tough"
        ? _("Ett tyngre pass – det händer.")
        : _("Bra pass!");
}
export function fbItem(i) {
  const res =
    i.status === "new"
      ? _("Ny övning – nu har coachen en startpunkt.")
      : i.status === "pr"
        ? _("Nytt rekord: {got}.", { got: i.got })
        : i.status === "beat"
          ? _("{got} – över målet {want}.", { got: i.got, want: i.want })
          : i.status === "hit"
            ? _("{got} – på målet.", { got: i.got })
            : i.status === "close"
              ? _("{got} – nära målet {want}.", { got: i.got, want: i.want })
              : i.status === "under"
                ? _("{got} mot målet {want}. Dagsform varierar.", {
                    got: i.got,
                    want: i.want,
                  })
                : esc(i.s);
  return `<li class="fb-${i.status}"><b class="ic" aria-hidden="true">${FB_ICON[i.status] || "•"}</b><span><b>${esc(i.n)}</b> ${res}${i.next ? ` <span class="muted">${_("Nästa gång: {t}", { t: i.next })}</span>` : ""}</span></li>`;
}
export function feedbackHTML(f, opts = {}) {
  const r = f.rules;
  if (!r) return "";
  const ai = f.ai;
  const mus = r.muscles
    .filter((m) => m.v >= 1)
    .slice(0, 6)
    .map((m) => `${_(MUSCLES[m.m]?.name || m.m)} ${fmt(m.v)}`)
    .join(" · ");
  return `${opts.card ? `<div class="row" style="justify-content:space-between;align-items:baseline"><span class="muted">${_("Coachens feedback, {d}", { d: nice(r.date) })}</span><button class="linkbtn" data-act="fbclose" aria-label="${_("Stäng")}">✕</button></div>` : ""}
  <h3 style="margin:4px 0 2px">${esc(ai?.headline || fbHead(r))}</h3>
  <p class="muted" style="margin:0 0 8px">${_("{e} övningar · {s} set · cirka {m} min", { e: r.items.length, s: r.totalSets, m: r.minutes })}${opts.week ? " · " + opts.week : ""}</p>
  ${ai ? `<div class="fbai"><span class="tag2 y">${_("AI")}</span><p>${esc(ai.comment)}</p>${ai.conclusion ? `<p><b>${_("Till nästa pass:")}</b> ${esc(ai.conclusion)}</p>` : ""}</div>` : opts.busy ? `<p class="muted fbai">${_("Coachen skriver en kommentar…")}</p>` : ""}
  ${opts.error ? `<p class="muted" style="font-size:13px">${esc(_(opts.error))}</p>` : ""}
  ${S.aiOn && !ai && !opts.busy && f.rules?.id ? `<button class="sm" data-act="fbretry" data-id="${esc(f.rules.id)}" style="margin:0 0 8px">${_("Hämta AI-kommentar")}</button>` : ""}
  <ul class="fblist">${r.items.map(fbItem).join("")}</ul>
  ${mus ? `<p class="muted" style="margin:6px 0 0;font-size:13px">${_("Tunga set per muskel:")} ${mus}</p>` : ""}`;
}
export function fbCard() {
  if (!S.fbNow || !S.fbNow.rules) return "";
  const s = homeStats(S.sessions, TODAY, S.me.weekGoal || 2);
  const week =
    _("veckans mål {a}/{b}", { a: s.week.done, b: s.week.target }) +
    (s.streak.current ? " · " + _n(s.streak.current, "svit {n} vecka", "svit {n} veckor") : "");
  return `<section class="panel fbcard">${feedbackHTML(S.fbNow, { card: true, busy: S.fbNow.state === "busy", error: S.fbNow.error, week })}</section>`;
}
