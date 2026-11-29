import { SOURCES } from "../../coach.js";
import { t as _, tagName, tagShort, tn as _n } from "../../i18n.js";
import { MUSCLES, musclesOf, setMuscleOverrides } from "../../muscles.js";
import { S } from "../state.js";
import { api, save } from "../api.js";
import { coachNow, focusNow, goalNow, typeNote, typePicker } from "../data.js";
import { render } from "../main.js";
import {
  TAGS,
  TODAY,
  addD,
  chip,
  copyBtn,
  esc,
  fmt,
  isoWeek,
  nice,
  rirTxt,
  srcHTML,
} from "../util.js";

export function renderCoach() {
  if (!S.sessions.length)
    return `<p class="empty">${_("Inga pass än. Importera eller logga ett pass först.")}</p>`;
  const r = coachNow();
  const n = r.next,
    G = r.G;
  const when =
    n.date === TODAY
      ? _("idag")
      : n.date === addD(TODAY, 1)
        ? _("i morgon")
        : nice(n.date);
  const hasPlan = S.plans.find((p) => p.date === n.date && !p.done);
  const kindTxt = {
    weight: _("Öka vikt"),
    reps: _("Fler reps"),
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
  let h = `<div class="row" style="margin-bottom:12px"><span class="muted">${_("Ditt mål:")}</span><b>${_(G.label)}</b><span class="muted">· ${_("{a} reps i basövningar, {b} i isolationsövningar, {r} reps kvar", { a: `${G.comp[0]}–${G.comp[1]}`, b: `${G.iso[0]}–${G.iso[1]}`, r: G.rir })}</span><a href="#settings" class="linkbtn" style="font-size:15px">${_("Ändra")}</a></div>
  <section class="hero"><div><span class="muted">${_("Nästa pass, {when}", { when })}</span><h2>${chip(n.tag)} ${tagName(n.tag)}</h2>${typePicker(n)}${typeNote(n)}<p style="margin:10px 0 6px">${esc(n.why)}</p>
  ${n.restWhy ? `<div class="warnbox">${esc(n.restWhy)}</div>` : ""}${srcHTML(n.src)}
  <div class="row" style="margin-top:12px"><button class="pri" data-act="cstart">${_("Starta passet")}</button><button data-act="cplan">${hasPlan ? _("Ersätt planen") : _("Lägg i planen")}</button>${copyBtn()}</div></div>
  <div><ul class="pl">${r.plan.map((p) => `<li><span>${esc(p.n)}<span class="k ${p.kind}">${p.focus ? _("Fokus") : p.added ? _("Tillagd") : kindTxt[p.kind] || ""}</span>${swapSel(p)}</span><b>${esc(p.target) || "–"}</b><small>${esc(p.why)}${p.last ? ` ${_("Senast {d}", { d: nice(p.last.date) })}: ${esc(p.last.s)}${rirTxt(p.last.rir)}.` : ""}</small>${srcHTML(p.src)}</li>`).join("") || `<li><span class="muted">${_("Inga tidigare {t}-pass att utgå från.", { t: tagShort(n.tag) })}</span></li>`}</ul>${r.plan.length ? `<p class="muted" style="margin:8px 0 0;font-size:14px">${_("Cirka {m} min av dina {t} min, {n} arbetsset (x3 = tre likadana set), uppvärmning ej inräknad.", { m: r.plan.minutes, t: r.minutes, n: r.plan.reduce((a, p) => a + (p.sets || 0), 0) })}${r.plan.dropped?.length ? " " + _("Fick inte plats: {list}.", { list: r.plan.dropped.map(esc).join(", ") }) : ""} <a href="#settings">${_("Ändra passlängd")}</a></p>${srcHTML(["rule"])}` : ""}</div></section>`;
  if (S.aiOn)
    h += `<p class="muted" style="margin:0 0 12px">${_('Veckans AI-insikt finns på <a href="#home">Hem</a>.')}${focusNow().length ? " " + _("Fokus från insikten används i förslaget.") : ""}</p>`;
  if (r.notes.length)
    h += `<h3 style="font-size:24px;margin-bottom:4px">${_("Att tänka på")}</h3><ul class="notes">${r.notes.map((x) => `<li class="${x.k}">${esc(x.t)}${srcHTML(x.src)}</li>`).join("")}</ul>`;
  const mx = Math.max(3, ...r.weeks.map((w) => w.total));
  const B = G.band,
    VT = r.volTarget,
    SC = Math.max(
      B[0] * 1.25,
      VT.target * 2,
      ...r.vol.map((v) => v.perWeek + 1),
    ); // scale: your level and target readable; the band runs on past the edge
  const dl = (v) => {
    const d = Math.round(v.delta * 10) / 10;
    return Math.abs(d) < 0.5
      ? `<small class="muted">±0</small>`
      : `<small class="${d > 0 ? "up" : "muted"}">${d > 0 ? "+" : "−"}${fmt(Math.abs(d))}</small>`;
  };
  h += `<div class="cols"><div><h3>${_("Gånger per vecka och muskelgrupp")}</h3><p class="muted" style="margin:0 0 10px">${_("Snitt senaste 4 veckorna. Streckad linje = målet 2 gånger.")}</p>
  <div class="freq">${r.freq.map((f) => `<span>${_(f.name)}</span><span class="bar"><u style="left:${(2 / 4) * 100}%"></u><i style="width:${(Math.min(f.perWeek, 4) / 4) * 100}%;background:${f.g !== "core" && f.perWeek < 1.75 ? "var(--red)" : "var(--ink)"}"></i></span><b>${fmt(Math.round(f.perWeek * 10) / 10)}</b>`).join("")}</div>${srcHTML(["schoenfeld2016", "schoenfeld2019"])}</div>
  <div><h3>${_("Tunga set per vecka")}</h3><p class="muted" style="margin:0 0 10px">${_("Snitt senaste 4 veckorna. Svart streck = ditt mål, {t} set – vad {f} pass × {m} min räcker till. Ljust band = {a}–{b} set, nära maximal tillväxt.", { t: VT.target, f: fmt(VT.freq), m: VT.minutes, a: B[0], b: B[1] })} ${_("Siffran efter stapeln är förändringen mot de 4 veckorna innan.")} ${_("Gråa muskler är mindre och har inget eget mål.")} ${r.rirShare < 0.3 ? _("Utan loggade reps kvar räknas alla arbetsset som tunga.") : _("Set med 4+ reps kvar räknas som halva eller inget.")}</p>
  <div class="vol">${r.vol.map((v) => `<span${v.main ? "" : ` class="muted" title="${_("Mindre muskel, inget volymmål")}"`}>${_(v.name)}</span><span class="bar"><u style="left:${(Math.min(B[0], SC) / SC) * 100}%;right:${Math.max(0, 100 - (B[1] / SC) * 100)}%${B[1] > SC ? ";border-right:0;border-radius:0" : ""}"></u>${v.main ? `<s style="left:${(VT.target / SC) * 100}%"></s>` : ""}<i class="${v.main && v.perWeek >= VT.target - 0.5 ? "ok" : ""}" style="width:${(Math.min(v.perWeek, SC) / SC) * 100}%"></i></span><b>${fmt(Math.round(v.perWeek * 10) / 10)} ${dl(v)}</b>`).join("")}</div>${srcHTML(goalNow() === "health" ? ["rule"] : ["ralston2017", "pelland2024"])}</div></div>
  <div class="cols"><div><h3>${_("Pass per vecka")}</h3><p class="muted" style="margin:0">${_("Snitt {a} senaste 4 veckorna ({b} innan). Otaggade pass färgas efter övningarna.", { a: fmt(Math.round(r.last4 * 10) / 10), b: fmt(Math.round(r.prev4 * 10) / 10) })}</p>
  <div class="wk" style="margin-bottom:26px">${r.weeks.map((w) => `<div title="${_("v{w}: {n} pass", { w: isoWeek(w.start), n: w.total })}">${["ÖK", "NK", "HK", ""].map((t) => (w[t] ? `<i style="height:${(w[t] / mx) * 100}%;background:var(--${TAGS[t][1]})"></i>` : "")).join("")}<span>${isoWeek(w.start)}</span></div>`).join("")}</div></div></div>`;
  const li = (arr, f) =>
    arr.length
      ? `<ul class="tl">${arr.map(f).join("")}</ul>`
      : `<p class="muted">${_("Inget just nu.")}</p>`;
  const exl = (n) => `<a href="#progress" data-ex="${esc(n)}">${esc(n)}</a>`;
  const dp = (t) =>
    `${t.delta > 0 ? "+" : "−"}${Math.abs(Math.round(t.delta * 100))} %`;
  h += `<div class="cols"><div><h3>${_("Framsteg")}</h3><p class="muted" style="margin:0 0 6px">${_("Beräknat 1RM, senaste 3 passen mot de 3 innan.")}</p>${li(r.up.slice(0, 8), (t) => `<li>${exl(t.n)}<em>${dp(t)}</em></li>`)}</div>
  <div><h3>${_("Står still")}</h3><p class="muted" style="margin:0 0 6px">${_("Ingen ökning senaste 4 passen. Byt repsintervall eller variant.")}</p>${li(r.flat.slice(0, 8), (t) => `<li>${exl(t.n)}<em>${t.lastTop.r}@${fmt(t.lastTop.w)}</em></li>`)}</div>
  <div><h3>${_("Tappat")}</h3><p class="muted" style="margin:0 0 6px">${_("Kan vara medvetet (djupare, bättre teknik) – kolla anteckningarna.")}</p>${li(r.down.slice(0, 8), (t) => `<li>${exl(t.n)}<em>${dp(t)}</em></li>`)}</div></div>
  <div class="cols"><div><h3>${_("Nya rekord, 30 dagar")}</h3>${li(r.prs, (p) => `<li>${exl(p.n)}<em>${p.top.r}@${fmt(p.top.w)} · ${nice(p.date)}</em></li>`)}</div>
  <div><h3>${_("Bortglömda övningar")}</h3><p class="muted" style="margin:0 0 6px">${_("Gjorda ofta förut, inte senaste 45 dagarna.")}</p>${li(r.neglected, (x) => `<li>${exl(x.n)}<em>${_("{d} d sedan · {n} pass", { d: x.since, n: x.count })}</em></li>`)}</div></div>
  ${musclePanel(r)}
  <section class="panel"><h2>${_("Så tänker coachen")}</h2>
  <ul class="refs"><li>${_("<b>Ökning:</b> dubbel progression – fler reps inom ditt intervall, sedan mer vikt. Kändes det lätt (3+ reps kvar) ökar den snabbare.")}</li>
  <li>${_("<b>Hur nära failure:</b> {r} reps kvar i sista setet för målet {g}.", { r: G.rir, g: _(G.label).toLowerCase() })}</li>
  <li>${_("<b>Vilket set räknas:</b> det tyngsta setet som nådde ditt repsintervall. Ett tyngre set med för få reps räknas som ett försök. Nådde inget set intervallet räknar coachen fram en vikt från ditt bästa set.")}</li>
  <li>${_("<b>Frekvens:</b> varje muskelgrupp minst två gånger i veckan.")}</li>
  <li>${_("<b>Volym:</b> ditt mål är {t} tunga set per stor muskel och vecka – vad {f} pass × {m} min räcker till. {a}–{b} set ger nära maximal tillväxt men kräver mer tid. Nyttan per set är störst i början, så även en lägre nivå ger mycket.", { t: r.volTarget.target, f: fmt(r.volTarget.freq), m: r.volTarget.minutes, a: B[0], b: B[1] })} ${_("Ett set räknas helt för övningens huvudmuskler och som ett halvt för muskler som hjälper till.")}</li>
  <li>${_("<b>Få set, fler övningar:</b> de första seten för en muskel i ett pass ger mest, sedan avtar nyttan. När tiden är kort får alla övningar ett set innan någon får ett andra.")}</li>
  <li>${_("<b>Variation:</b> en övning som stått still byts mot en av dina andra övningar för samma muskel, och en stor muskel med för lite volym får en övning tillagd. Du kan alltid byta själv.")}</li>
  <li>${_("<b>Passlängd:</b> uppskattad tid per set inklusive vila (basövning 2,5 min, isolation 1,75 min) plus byten mellan övningar. Uppvärmning ingår inte. Räcker inte tiden ens till ett set per övning tas bål bort först, sedan en andra övning för samma muskel.")}</li><li>${_("<b>Tumregler</b> (inte direkt från studier): 90 % efter mer än 4 veckors uppehåll, platå när toppsetet stått still tre pass, steg på 2,5 kg (5 kg från 100 kg, 1 kg under 10 kg).")}</li></ul>
  <h3 style="font-size:20px;margin:12px 0 6px">${_("Källor")}</h3><ul class="refs">${Object.entries(
    SOURCES,
  )
    .filter(([k]) => k !== "rule")
    .map(
      ([, s]) =>
        `<li>${esc(_(s.t))} <a href="${s.u}" target="_blank" rel="noopener">${_("Läs mer")}</a></li>`,
    )
    .join("")}</ul></section>`;
  return h;
}
// Which muscles each exercise trains: read from the name, the user can correct it.

export function musclePanel(r) {
  const names = [
    ...new Set(
      S.sessions.flatMap((s) => (s.ex || []).map((e) => e.n)).filter(Boolean),
    ),
  ];
  const cnt = (n) =>
    S.sessions.filter((s) => (s.ex || []).some((e) => e.n === n)).length;
  const unk = names
    .filter((n) => !musclesOf(n).known)
    .sort((a, b) => cnt(b) - cnt(a));
  const chips = (n) => {
    const m = musclesOf(n);
    return m.known
      ? m.p
          .map((x) => `<b>${_(MUSCLES[x].name)}</b>`)
          .concat(
            m.s.map((x) => `<span class="muted">${_(MUSCLES[x].name)}</span>`),
          )
          .join(", ") +
          (m.own ? ` <small class="muted">· ${_("ditt val")}</small>` : "")
      : `<span class="muted">${_("okänd")}</span>`;
  };
  const sugTxt = (n) => {
    const g = S.aiSug[n];
    return (
      `<span class="tag2 y">${_("AI-förslag")}</span> ` +
      g.p
        .map((x) => `<b>${_(MUSCLES[x].name)}</b>`)
        .concat(
          g.s.map((x) => `<span class="muted">${_(MUSCLES[x].name)}</span>`),
        )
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
  const shown = S.musAll
    ? [...names].sort((a, b) => a.localeCompare(b))
    : unk.slice(0, 10);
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
  <p class="muted" style="margin:6px 0 2px">${_("Huvudmuskler")}</p><div class="chks">${Object.keys(
    MUSCLES,
  )
    .map((x) => box("p", x, m.p.includes(x)))
    .join("")}</div>
  <p class="muted" style="margin:8px 0 2px">${_("Hjälper till")}</p><div class="chks">${Object.keys(
    MUSCLES,
  )
    .map((x) => box("s", x, m.s.includes(x)))
    .join("")}</div>
  <div class="row" style="margin-top:8px"><button class="pri">${_("Spara")}</button>${m.own ? `<button type="button" data-act="musauto" data-n="${esc(n)}">${_("Automatiskt")}</button>` : ""}<button type="button" data-act="musedit" data-n="">${_("Avbryt")}</button></div></form></li>`;
}
export async function saveMuscles(n, p, s, c) {
  try {
    await api("muscles", {
      method: "PUT",
      body: JSON.stringify(
        typeof c === "boolean" ? { name: n, p, s, c } : { name: n, p, s },
      ),
    });
    if (p.length)
      S.muscles[n] = typeof c === "boolean" ? { p, s, c } : { p, s };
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
