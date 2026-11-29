import { t as _ } from "../i18n.js";
import { setMuscleOverrides } from "../muscles.js";
import { S } from "./state.js";
import { loadSwaps } from "./data.js";
import { render } from "./main.js";
import { $, normTag } from "./util.js";
import { syncEd } from "./views/editor.js";

export const cacheKey = () => (S.me ? "gymlog-cache-" + S.me.id : null);
export function save() {
  try {
    if (cacheKey()) localStorage.setItem(cacheKey(), JSON.stringify({ s: S.sessions, p: S.plans, m: S.muscles }));
  } catch (e) {}
}
export function restoreCache() {
  try {
    localStorage.removeItem("gymlog-cache");
    const c = JSON.parse(localStorage.getItem(cacheKey()) || "null");
    if (c) {
      S.sessions = (c.s || []).map((x) => ({ ...x, tag: normTag(x.tag) }));
      S.plans = (c.p || []).map((x) => ({ ...x, tag: normTag(x.tag) }));
      S.muscles = c.m || {};
      setMuscleOverrides(S.muscles);
    }
  } catch (e) {}
}
export const setSync = (t) => {
  S.syncKey = t || "";
  $("sync").textContent = t ? _(t) : "";
  // Routine states stay quiet on a phone; messages that need attention show.
  $("sync").classList.toggle("quiet", !t || ["Synkat", "Sparat", "Sparar…"].includes(t));
};
export async function api(path, opt = {}) {
  const r = await fetch("/api/" + path, {
    headers: { "content-type": "application/json" },
    credentials: "same-origin",
    ...opt,
  });
  if (r.redirected || r.type === "opaqueredirect" || !(r.headers.get("content-type") || "").includes("json"))
    throw { code: "auth" };
  const j = await r.json();
  if (r.status === 401 && j.auth) {
    if (S.me) {
      S.me = null;
      S.sessions = [];
      S.plans = [];
      S.feedback = {};
      S.fbNow = null;
      S.muscles = {};
      S.swaps = {};
      S.ins = { state: "", data: null, error: "" };
      setMuscleOverrides({});
      S.authMode = "login";
      S.authMsg = { k: "err", t: "Du har loggats ut. Logga in igen." };
      render();
    }
    throw { code: "auth", message: j.error };
  }
  if (!r.ok) throw { code: r.status, message: j.error, body: j };
  return j;
}
export async function load() {
  if (S.me?.role === "admin")
    api("admin/tasks")
      .then((t) => {
        if (S.me) {
          S.me.tasks = t;
          render();
        }
      })
      .catch(() => {});
  try {
    const d = await api("data");
    S.sessions = d.sessions.map((x) => ({ ...x, tag: normTag(x.tag) }));
    S.plans = d.plans.map((x) => ({ ...x, tag: normTag(x.tag) }));
    S.feedback = d.feedback || {};
    S.muscles = d.muscles || {};
    setMuscleOverrides(S.muscles);
    loadSwaps();
    S.loaded = true;
    save();
    setSync("Synkat");
    if (S.ed) syncEd();
    render();
    return true;
  } catch (e) {
    setSync(e.code === "auth" ? "" : S.sessions.length ? "Offline: visar sparad kopia" : "Når inte servern");
    return false;
  }
}
export async function write(path, data, reload = true) {
  try {
    setSync("Sparar…");
    await api(path, data === null ? { method: "DELETE" } : { method: "PUT", body: JSON.stringify(data) });
    if (reload) await load();
    setSync("Sparat");
    return true;
  } catch (e) {
    setSync(e.code === "auth" ? "" : e.message || "Kunde inte spara, försök igen");
    return false;
  }
}
export async function runImport(btn) {
  btn.disabled = true;
  let next = 0;
  try {
    while (next != null) {
      const r = await api("import?offset=" + next, { method: "POST" });
      btn.textContent = _("Importerar… {a}/{b}", { a: r.imported, b: r.total });
      next = r.next;
    }
    await load();
    setSync("Import klar");
  } catch (e) {
    btn.disabled = false;
    btn.textContent = _("Försök igen");
    setSync(e.message || "Importen misslyckades");
  }
}
