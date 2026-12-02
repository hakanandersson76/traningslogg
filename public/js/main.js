import { t as _ } from "../i18n.js";
import { S } from "./state.js";
import { load, restoreCache, setSync } from "./api.js";
import { $, esc } from "./util.js";
import { loadAdmin, renderAdmin } from "./views/admin.js";
import { renderAuth } from "./views/auth.js";
import { renderCoach } from "./views/coach.js";
import { renderLog } from "./views/editor.js";
import { keepAwake, loadDraft, renderGym } from "./views/gym.js";
import { renderHistory } from "./views/history.js";
import { renderHome } from "./views/home.js";
import { renderInsights } from "./views/insights.js";
import { renderProgress } from "./views/progress.js";
import { chooseLang, rememberLang, renderSettings } from "./views/settings.js";
import { renderTop } from "./views/top.js";
import "./actions.js";

export async function boot() {
  chooseLang();
  const q = new URLSearchParams(location.search);
  if (q.get("reset")) {
    S.resetToken = q.get("reset");
    S.authMode = "reset";
  }
  // An invite link from an admin opens the sign-up form; the account is active at once.
  if (q.get("invite")) {
    S.invite = q.get("invite");
    S.authMode = "register";
  }
  if (q.toString()) history.replaceState(null, "", location.pathname + location.hash);
  try {
    const r = await fetch("/api/me", { credentials: "same-origin" });
    if (r.ok) {
      const j = await r.json();
      S.me = j.user;
      S.aiOn = !!j.ai;
    } else S.me = null;
  } catch (e) {
    S.me = null;
    S.authMsg = { k: "err", t: "Når inte servern. Kontrollera uppkopplingen." };
  }
  if (S.me && S.resetToken) {
    S.me = null;
  }
  chooseLang();
  if (S.me) {
    restoreCache();
    route();
    load();
  } else {
    setSync("");
    render();
  }
}
export async function afterLogin(u) {
  S.me = u;
  S.authMsg = null;
  if (S.me.lang) rememberLang(S.me.lang);
  chooseLang();
  restoreCache();
  location.hash = location.hash || "#home";
  route();
  await load();
}
export function render() {
  document.body.classList.toggle("out", !S.me);
  document.body.classList.toggle("gymmode", !!S.me && S.view === "gym");
  if (!S.me) {
    $("main").innerHTML = renderAuth();
    return;
  }
  const tn = S.me.tasks?.total || 0;
  $("adminbadge").hidden = !tn;
  $("adminbadge").textContent = tn;
  $("username").textContent = S.me.firstName || _("Inställningar");
  renderTop();
  for (const a of document.querySelectorAll("#tabs a"))
    a.classList.toggle("on", a.dataset.v === S.view || (a.dataset.also || "").split(" ").includes(S.view));
  const f =
    {
      home: renderHome,
      plan: renderCoach,
      coach: renderCoach,
      insights: renderInsights,
      log: renderLog,
      gym: renderGym,
      history: renderHistory,
      progress: renderProgress,
      settings: renderSettings,
      admin: renderAdmin,
    }[S.view] || renderHome;
  $("main").innerHTML =
    (S.flash ? `<div class="flash ${S.flash.k}">${esc(_(S.flash.t))}</div>` : "") +
    (S.copyBox !== null
      ? `<div class="copybox"><label for="copybox">${_("Markera och kopiera")}</label><textarea id="copybox" readonly>${esc(S.copyBox)}</textarea><button class="sm" data-act="copyclose">${_("Stäng")}</button></div>`
      : "") +
    f();
}
export function route() {
  const h = location.hash.slice(1);
  S.view = ["home", "plan", "coach", "insights", "log", "gym", "history", "progress", "settings", "admin"].includes(h)
    ? h
    : "home";
  if (S.view !== "admin") S.resetLink = null;
  if (S.view === "admin" && S.me?.role !== "admin") S.view = "home";
  if (S.view !== "log" && S.view !== "gym") S.ed = null;
  // Gym mode: continue the workout in progress (kept on the device) if there is one.
  if (S.view === "gym" && !S.ed) S.ed = loadDraft();
  if (S.view === "gym" && !S.ed) S.view = "home";
  if (S.view !== "gym") keepAwake(false);
  S.armed = null;
  S.flash = null;
  S.copyBox = null;
  if (S.view === "admin") loadAdmin();
  render();
  window.scrollTo(0, 0);
}
window.addEventListener("hashchange", route);
boot();
