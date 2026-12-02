// Welcome flow for a new user with no workouts: goal, how often and how long,
// and an optional import of old training notes. Every step can be skipped; the
// answers are ordinary settings that can be changed later in Inställningar.
import { t as _, tagName, tn as _n } from "../../i18n.js";
import { parseSessionText, parseSets } from "../../parse.js";
import { S } from "../state.js";
import { api, load, write } from "../api.js";
import { canon } from "../data.js";
import { $, TODAY, esc, nice } from "../util.js";

const GOALS = [
  ["strength", "Styrka", "Bli starkare i basövningarna. Färre reps, tyngre vikter."],
  ["muscle", "Muskler", "Bygga muskler. Medeltunga vikter, 6–12 reps. Ett bra val för de flesta."],
  ["health", "Hälsa", "Hålla dig stark och frisk. Lättare vikter, fler reps."],
];
const EXAMPLE = "261122 ÖK\nBänkpress 8@60, 8@60\nKabelrodd 10@50 x3\n\n261125 NK\nKnäböj 5@80 x3\nPlankan 2:30";

export const showWelcome = () => S.me && !S.sessions.length && (!S.me.onboarded || S.wel.open);

export function renderWelcome() {
  const w = S.wel;
  const steps = 3;
  const head = `<div class="welhead"><span class="muted">${_("Steg {a} av {b}", { a: w.step + 1, b: steps })}</span><div class="weldots">${[0, 1, 2].map((i) => `<i class="${i <= w.step ? "on" : ""}"></i>`).join("")}</div></div>`;
  const skip = `<button class="linkbtn" data-act="wskip">${_("Hoppa över och börja direkt")}</button>`;
  let body = "";
  if (w.step === 0) {
    const g = w.goal || S.me.goal || "muscle";
    body = `<h2>${S.me.firstName ? _("Välkommen, {name}!", { name: esc(S.me.firstName) }) : _("Välkommen!")}</h2>
    <p>${_("Tre snabba frågor så att coachen kan föreslå rätt pass från början.")}</p>
    <h3>${_("Vad vill du främst?")}</h3>
    ${GOALS.map(([k, l, d]) => `<label class="goalopt"><input type="radio" name="wgoal" value="${k}" ${k === g ? "checked" : ""}><b>${_(l)}</b><span>${_(d)}</span></label>`).join("")}
    <div class="row welnav"><span class="sp"></span><button class="pri" data-act="wnext">${_("Nästa")} →</button></div>`;
  } else if (w.step === 1) {
    const n = w.n || S.me.weekGoal || 2,
      m = w.min || S.me.sessionMin || 40;
    body = `<h2>${_("Hur ofta och hur länge?")}</h2>
    <h3>${_("Pass per vecka")}</h3><div class="seg big" role="group">${[1, 2, 3, 4, 5].map((k) => `<button class="${k === n ? "on" : ""}" data-act="wset" data-f="n" data-v="${k}">${k}</button>`).join("")}</div>
    <p class="muted">${_("Två pass i veckan räcker långt: coachen kör då helkropp, så varje muskel tränas två gånger i veckan.")}</p>
    <h3>${_("Minuter per pass")}</h3><div class="seg big" role="group">${[30, 40, 50, 60, 75].map((k) => `<button class="${k === m ? "on" : ""}" data-act="wset" data-f="min" data-v="${k}">${k}</button>`).join("")}</div>
    <p class="muted">${_("Uppvärmning räknas inte in. Du kan ändra båda under Inställningar.")}</p>
    <div class="row welnav"><button data-act="wback">← ${_("Tillbaka")}</button><span class="sp"></span><button class="pri" data-act="wnext">${_("Nästa")} →</button></div>`;
  } else {
    const f = w.found;
    const ok = f ? f.filter((p) => p.date && p.ex.some((e) => e.s)) : [];
    const noDate = f ? f.filter((p) => !p.date).length : 0;
    const unread = f ? f.flatMap((p) => p.ex.filter((e) => !e.s).map((e) => e.n)) : [];
    const dates = ok.map((p) => p.date).sort();
    body = `<h2>${_("Har du gamla träningsanteckningar?")}</h2>
    <p>${_("Har du skrivit dina pass i till exempel Anteckningar kan du klistra in dem här, så har coachen något att bygga på direkt. Det är frivilligt.")}</p>
    ${
      w.paste
        ? `<label for="weltext">${_("Klistra in ett eller flera pass. Varje pass börjar med en rad med datum och gärna typ, sedan en övning per rad med seten.")}</label>
      <textarea id="weltext" rows="9" placeholder="${esc(EXAMPLE)}">${esc(w.text || "")}</textarea>
      <details class="gymmore"><summary>${_("Så ska texten se ut")}</summary><pre class="welex">${esc(EXAMPLE)}</pre><p class="muted" style="margin:4px 0 0">${_("Datum som 261122, 2026-11-22 eller 22/11. Typ: ÖK (överkropp), NK (nederkropp) eller HK (helkropp). Set: 8@60 betyder 8 reps med 60 kg, x3 betyder tre likadana set, 2:30 är tid och 10, 8 är reps utan vikt.")}</p></details>
      <div class="row" style="margin-top:8px"><button class="sm" data-act="wclip">${_("Hämta från urklipp")}</button><span class="sp"></span><button class="sm pri" data-act="wparse">${_("Förhandsgranska")}</button></div>
      ${
        f
          ? `<div class="welprev">${
              ok.length
                ? `<p><b>${_n(ok.length, "{n} pass hittat", "{n} pass hittade")}</b>, ${nice(dates[0])} – ${nice(dates.at(-1))}, ${_n(
                    ok.reduce((a, p) => a + p.ex.reduce((b, e) => b + parseSets(e.s).length, 0), 0),
                    "{n} set",
                    "{n} set",
                  )}.</p>
                <ul class="tl">${ok
                  .slice(-5)
                  .reverse()
                  .map(
                    (p) =>
                      `<li><span>${nice(p.date)} ${p.tag ? tagName(p.tag) : ""}</span><em>${_n(p.ex.filter((e) => e.s).length, "{n} övning", "{n} övningar")}</em></li>`,
                  )
                  .join(
                    "",
                  )}</ul>${ok.length > 5 ? `<p class="muted" style="margin:4px 0">${_("… och {n} till.", { n: ok.length - 5 })}</p>` : ""}`
                : `<p>${_("Hittade inga pass med datum i texten. Börja varje pass med en datumrad, se exemplet ovan.")}</p>`
            }
            ${noDate ? `<p class="muted">${_n(noDate, "{n} pass saknar datum och hoppas över.", "{n} pass saknar datum och hoppas över.")}</p>` : ""}
            ${unread.length ? `<p class="muted">${_("Rader utan set hoppas över: {list}", { list: unread.slice(0, 6).map(esc).join(", ") + (unread.length > 6 ? " …" : "") })}</p>` : ""}
            ${ok.length ? `<button class="pri" data-act="wimport" ${w.busy ? "disabled" : ""}>${w.busy ? esc(w.msg) : _n(ok.length, "Importera {n} pass", "Importera {n} pass")}</button>` : ""}</div>`
          : ""
      }`
        : `<div class="welchoice"><button class="pri big" data-act="wpaste">${_("Ja, klistra in")}</button><button class="big" data-act="wdone">${_("Nej, börja från noll")}</button></div>`
    }
    ${w.msg && !w.busy ? `<p class="flash err">${esc(w.msg)}</p>` : ""}
    <div class="row welnav"><button data-act="wback">← ${_("Tillbaka")}</button><span class="sp"></span>${w.paste ? `<button data-act="wdone">${_("Klar utan import")}</button>` : ""}</div>`;
  }
  return `<section class="panel welcome">${head}${body}<p style="margin:14px 0 0">${skip}</p></section>`;
}

// Save the answers (goal, weekly goal, length) and mark the welcome flow as done.
async function finish(render) {
  const w = S.wel;
  try {
    if (w.goal && w.goal !== S.me.goal)
      S.me = (await api("account/goal", { method: "PUT", body: JSON.stringify({ goal: w.goal }) })).user;
    if (w.n && w.n !== S.me.weekGoal)
      S.me = (await api("account/week-goal", { method: "PUT", body: JSON.stringify({ n: w.n }) })).user;
    if (w.min && w.min !== S.me.sessionMin)
      S.me = (await api("account/session-length", { method: "PUT", body: JSON.stringify({ minutes: w.min }) })).user;
    if (!S.me.onboarded) S.me = (await api("account/onboarded", { method: "POST", body: "{}" })).user;
  } catch (e) {
    S.flash = { k: "err", t: e.message || "Något gick fel." };
  }
  S.wel = { step: 0 };
  render();
}

export const WELCOME_ACTIONS = {
  wopen(b, { render }) {
    S.wel = { step: 2, paste: true, open: true };
    render();
    window.scrollTo(0, 0);
  },
  hstip(b, { render }) {
    try {
      localStorage.setItem("hstip", "1");
    } catch (e) {}
    render();
  },
  wnext(b, { render }) {
    if (S.wel.step === 0) S.wel.goal = document.querySelector('input[name="wgoal"]:checked')?.value || "muscle";
    S.wel.step = Math.min(2, S.wel.step + 1);
    render();
  },
  wback(b, { render }) {
    S.wel.step = Math.max(0, S.wel.step - 1);
    S.wel.msg = "";
    render();
  },
  wset(b, { render }) {
    S.wel[b.dataset.f] = +b.dataset.v;
    render();
  },
  wpaste(b, { render }) {
    S.wel.paste = true;
    render();
  },
  async wclip(b, { render }) {
    try {
      S.wel.text = await navigator.clipboard.readText();
      S.wel.found = null;
      render();
    } catch (e) {
      S.wel.msg = _("Kunde inte läsa urklipp. Håll fingret i rutan och välj Klistra in.");
      render();
    }
  },
  wparse(b, { render }) {
    S.wel.text = $("weltext")?.value || "";
    S.wel.msg = "";
    S.wel.found = parseSessionText(S.wel.text, TODAY).map((p) => ({
      ...p,
      ex: p.ex.map((e) => ({ n: e.s ? canon(e.n) : e.n, s: e.s, r: e.r ?? null })),
    }));
    render();
  },
  async wimport(b, { render }) {
    const todo = (S.wel.found || []).filter((p) => p.date && p.ex.some((e) => e.s));
    S.wel.busy = true;
    let n = 0;
    for (const p of todo) {
      S.wel.msg = _("Importerar {a} av {b}…", { a: n + 1, b: todo.length });
      render();
      const id = `${p.date}-${Date.now().toString(36)}${n}`;
      const ok = await write(
        "sessions/" + id,
        { date: p.date, tag: p.tag, note: p.note, ex: p.ex.filter((e) => e.s) },
        false,
      );
      if (!ok) break;
      n++;
    }
    S.wel.busy = false;
    S.wel.msg = "";
    await load();
    S.flash = { k: "ok", t: _n(n, "Importerade {n} pass. Välkommen in!", "Importerade {n} pass. Välkommen in!") };
    await finish(render);
  },
  async wdone(b, { render }) {
    await finish(render);
  },
  async wskip(b, { render }) {
    await finish(render);
  },
};
