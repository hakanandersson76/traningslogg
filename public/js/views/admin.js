import { t as _, tn as _n } from "../../i18n.js";
import { S } from "../state.js";
import { api } from "../api.js";
import { render } from "../main.js";
import { esc, fmt, nice } from "../util.js";

export function taskText(t) {
  const p = [];
  if (t.pending) p.push(_n(t.pending, "{n} konto som väntar på godkännande", "{n} konton som väntar på godkännande"));
  if (t.resets) p.push(_n(t.resets, "{n} begäran om nytt lösenord", "{n} begäranden om nytt lösenord"));
  return p.join(_(" och "));
}
export function taskBar() {
  const t = S.me?.tasks;
  if (S.me?.role !== "admin" || !t?.total) return "";
  return `<div class="taskbar"><span><b>${_("Att göra som admin:")}</b> ${esc(taskText(t))}.</span><span class="sp"></span><a class="btn sm" href="#admin" style="display:inline-flex;align-items:center;text-decoration:none">${_("Öppna admin")}</a></div>`;
}
export async function loadAdmin() {
  api("admin/ai")
    .then((a) => {
      S.aiData = a;
      if (S.view === "admin") render();
    })
    .catch(() => {});
  try {
    const u = await api("admin/users");
    S.adminData = u;
    if (S.me) S.me.tasks = u.tasks;
    if (S.view === "admin") render();
  } catch (e) {
    S.adminData = { error: e.message || "Kunde inte hämta" };
    if (S.view === "admin") render();
  }
}
export const STATUS = {
  pending: ["Väntar", "y"],
  active: ["Aktiv", "g"],
  frozen: ["Fryst", ""],
  banned: ["Spärrad", "r"],
};
export function renderAdmin() {
  if (!S.adminData) return `<p class="muted">${_("Hämtar…")}</p>`;
  if (S.adminData.error) return `<p class="flash err">${esc(_(S.adminData.error))}</p>`;
  const dt = (s) => (s ? s.slice(0, 16).replace("T", " ") : "–");
  const u = S.adminData.users,
    t = S.adminData.tasks || {};
  const btn = (act, x, label, cls = "") => {
    const key = act + ":" + x.id;
    const danger = act === "ban" || act === "reject";
    return `<button class="sm ${cls}" data-act="admin" data-a="${act}" data-id="${x.id}"${act === "role" ? ` data-role="${x.role === "admin" ? "user" : "admin"}"` : ""}>${danger && S.armed === key ? _("Tryck igen") : _(label)}</button>`;
  };
  let h = S.resetLink
    ? `<div class="linkbox"><span>${_("Länk för nytt lösenord till <b>{name}</b> (gäller {h} timmar, kan användas en gång):", { name: esc(S.resetLink.name), h: S.resetLink.hours })}</span><code>${esc(S.resetLink.link)}</code><button class="sm pri" data-act="copylink" data-link="${esc(S.resetLink.link)}">${_("Kopiera")}</button></div><p class="muted" style="margin-top:-6px">${_("Skicka länken direkt till personen, t.ex. via sms. Den ger tillgång till kontot.")}</p>`
    : "";
  h += `<section class="panel"><div class="row" style="justify-content:space-between;align-items:center"><h2 style="margin:0">${_("Bjud in")}</h2><button class="sm pri" data-act="invite">${_("Skapa inbjudningslänk")}</button></div>
  <p class="muted" style="margin:8px 0 0">${_("Den som registrerar sig via länken blir godkänd direkt. Länken gäller i 7 dagar och kan användas en gång.")}</p>
  ${S.inviteLink ? `<div class="linkbox" style="margin-top:10px"><code>${esc(S.inviteLink)}</code><button class="sm pri" data-act="copylink" data-link="${esc(S.inviteLink)}">${_("Kopiera")}</button></div><p class="muted" style="margin:0">${_("Skicka länken bara till den du vill bjuda in, t.ex. via sms.")}</p>` : ""}</section>`;
  h += `<section class="panel"><h2>${_("Att göra")}</h2>${t.total ? `<p style="margin:0">${esc(taskText(t))}. ${_("Markerade rader nedan.")}</p>` : `<p class="muted" style="margin:0">${_("Inget att göra just nu.")}</p>`}</section>`;
  h += `<section class="panel"><h2>${_("Användare ({n})", { n: u.length })}</h2><div class="scroll"><table class="stack"><thead><tr><th>${_("Namn")}</th><th>${_("E-post")}</th><th>${_("Status")}</th><th style="text-align:right">${_("Pass")}</th><th>${_("Senaste pass")}</th><th>${_("Senast inloggad")}</th><th>${_("Registrerad")}</th><th>${_("Åtgärder")}</th></tr></thead><tbody>
  ${u
    .map((x) => {
      const s = STATUS[x.status] || [x.status, ""];
      const task = x.status === "pending" || x.reset_requested_at;
      let acts = "";
      if (x.id === S.adminData.me) acts = `<span class="muted">${_("Du")}</span>`;
      else if (x.status === "pending")
        acts = btn("approve", x, "Godkänn", "pri") + btn("reject", x, "Avslå") + btn("ban", x, "Spärra", "dan");
      else if (x.status === "active")
        acts =
          btn(
            "reset-link",
            x,
            x.reset_requested_at ? "Skapa lösenordslänk" : "Lösenordslänk",
            x.reset_requested_at ? "pri" : "",
          ) +
          btn("freeze", x, "Frys") +
          btn("ban", x, "Spärra", "dan") +
          btn("role", x, x.role === "admin" ? "Ta bort admin" : "Gör till admin");
      else if (x.status === "frozen") acts = btn("unfreeze", x, "Aktivera", "pri") + btn("ban", x, "Spärra", "dan");
      else if (x.status === "banned") acts = btn("unban", x, "Häv spärr");
      return `<tr class="${task ? "hl" : ""}"><td>${esc(x.first_name + " " + x.last_name)}</td><td>${esc(x.email)}</td>
    <td>${x.role === "admin" ? `<span class="tag2 y">${_("Admin")}</span> ` : ""}<span class="tag2 ${s[1]}">${_(s[0])}</span>${x.reset_requested_at ? ` <span class="tag2 r">${_("Vill ha nytt lösenord")}</span>` : ""}</td>
    <td class="n">${x.sessions}</td><td>${x.last_session ? nice(x.last_session) : "–"}</td><td>${dt(x.last_login_at)}</td><td>${dt(x.created_at)}</td>
    <td><div class="row">${acts}</div></td></tr>`;
    })
    .join("")}
  </tbody></table></div>
  <p class="muted">${_("<b>Godkänn</b> ger kontot tillgång. <b>Avslå</b> tar bort en registrering som väntar. <b>Frys</b> stänger av inloggning tillfälligt; data sparas och kontot kan aktiveras igen. <b>Spärra</b> stänger av kontot och adressen kan inte registreras på nytt; spärren kan hävas.")}</p></section>`;
  h += aiPanel();
  return h;
}
// AI cost this month, against the caps (admin page).
export function aiPanel() {
  if (!S.aiData) return "";
  const a = S.aiData,
    kr = (x) => _("{n} kr", { n: fmt(Math.round(x * 100) / 100) });
  if (!a.enabled)
    return `<section class="panel"><h2>${_("AI")}</h2><p class="muted" style="margin:0">${_("AI är inte aktiverat. Lägg in ANTHROPIC_API_KEY som hemlighet i Cloudflare för att slå på det.")}</p></section>`;
  const pct = Math.min(100, (a.total / a.totalCap) * 100);
  return `<section class="panel"><h2>${_("AI den här månaden")}</h2>
  <p style="margin:0 0 6px"><b>${kr(a.total)}</b> ${_("av {cap} totalt", { cap: kr(a.totalCap) })} · ${_("tak per användare {cap}", { cap: kr(a.userCap) })} · <span class="muted">${esc(a.model)}</span></p>
  <div class="bar" style="height:8px;margin-bottom:10px"><i style="width:${pct}%;background:${pct >= 80 ? "var(--red)" : "var(--ink)"}"></i></div>
  ${a.users.length ? `<ul class="tl">${a.users.map((u) => `<li><span>${esc(u.first_name + " " + u.last_name)}</span><em>${kr(u.sek)} · ${_n(u.calls, "{n} anrop", "{n} anrop")}</em></li>`).join("")}</ul>` : `<p class="muted" style="margin:0">${_("Inga AI-anrop än den här månaden.")}</p>`}
  <p class="muted" style="margin:8px 0 0;font-size:14px">${_("Kostnaden räknas från antalet tokens i varje svar. När ett tak är nått slutar appen fråga AI:n resten av månaden; allt annat fungerar som vanligt.")}</p></section>`;
}
export async function aiSuggest(names) {
  S.aiBusy = true;
  render();
  try {
    const r = await api("ai/muscles", {
      method: "POST",
      body: JSON.stringify({ names }),
    });
    Object.assign(S.aiSug, r.suggestions);
    const miss = names.filter((n) => !r.suggestions[n]);
    S.flash = {
      k: "ok",
      t:
        _n(
          Object.keys(r.suggestions).length,
          "AI föreslog muskler för {n} övning. Kontrollera och godkänn.",
          "AI föreslog muskler för {n} övningar. Kontrollera och godkänn.",
        ) + (miss.length ? " " + _("Ingen gissning för: {list}.", { list: miss.join(", ") }) : ""),
    };
  } catch (e) {
    S.flash = { k: "err", t: e.message || "Något gick fel." };
  }
  S.aiBusy = false;
  render();
}
