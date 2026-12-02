import { GOALS } from "../coach.js";
import { getLang, t as _, tagShort, tn as _n } from "../i18n.js";
import { musclesOf, setMuscleOverrides } from "../muscles.js";
import { parseSessionText, parseSets } from "../parse.js";
import { S } from "./state.js";
import { api, cacheKey, load, runImport, setSync, write } from "./api.js";
import { canon, coachNow, coachText, copyText, fromTag, pickType, sameSession, saveSwaps } from "./data.js";
import { afterLogin, render } from "./main.js";
import { $, TODAY, esc, monday, nice, pd } from "./util.js";
import { aiSuggest, loadAdmin } from "./views/admin.js";
import { rulesHTML } from "./views/auth.js";
import { saveMuscles } from "./views/coach.js";
import { applyPaste, edToText, rerow, syncEd, textToEd } from "./views/editor.js";
import { requestFeedback } from "./views/feedback.js";
import { GYM_ACTIONS, clearDraft } from "./views/gym.js";
import { WELCOME_ACTIONS } from "./views/welcome.js";
import { loadInsight } from "./views/insight.js";
import { chooseLang, rememberLang } from "./views/settings.js";

document.addEventListener("submit", async (ev) => {
  const f = ev.target.closest("form[data-form]");
  if (!f) return;
  ev.preventDefault();
  const k = f.dataset.form,
    v = Object.fromEntries(new FormData(f));
  const btn = f.querySelector("button.pri");
  if (btn) btn.disabled = true;
  const done = () => {
    if (btn) btn.disabled = false;
  };
  const setA = (kk, t, extra = {}) => {
    S.authMsg = { k: kk, t, ...extra };
    render();
  };
  try {
    if (k === "login") {
      const r = await api("auth/login", {
        method: "POST",
        body: JSON.stringify({ email: v.email, password: v.password }),
      });
      await afterLogin(r.user);
      return;
    }
    if (k === "register") {
      if (v.password !== v.password2) {
        setA("err", "Lösenorden är inte lika.");
        return;
      }
      const r = await api("auth/register", {
        method: "POST",
        body: JSON.stringify({ ...v, lang: getLang(), ...(S.invite ? { invite: S.invite } : {}) }),
      });
      if (r.active) {
        S.invite = "";
        await afterLogin(r.user);
        return;
      }
      S.authMode = "login";
      setA("ok", r.message);
      return;
    }
    if (k === "forgot") {
      const r = await api("auth/forgot", {
        method: "POST",
        body: JSON.stringify({ email: v.email }),
      });
      S.authMode = "login";
      setA("ok", r.message);
      return;
    }
    if (k === "reset") {
      if (v.password !== v.password2) {
        setA("err", "Lösenorden är inte lika.");
        return;
      }
      const r = await api("auth/reset", {
        method: "POST",
        body: JSON.stringify({ token: S.resetToken, password: v.password }),
      });
      S.resetToken = null;
      S.authMode = "login";
      setA("ok", r.message);
      return;
    }
    if (k === "lang") {
      const r = await api("account/lang", {
        method: "PUT",
        body: JSON.stringify({ lang: v.lang }),
      });
      S.me = r.user;
      rememberLang(S.me.lang);
      chooseLang();
      S.flash = { k: "ok", t: "Språket är sparat." };
      render();
      return;
    }
    if (k === "muscles") {
      const fd = new FormData(f);
      const pm = fd.getAll("p"),
        sm = fd.getAll("s").filter((x) => !pm.includes(x));
      if (!pm.length) {
        S.flash = {
          k: "err",
          t: _("Välj minst en huvudmuskel, eller tryck Automatiskt."),
        };
        done();
        render();
        return;
      }
      await saveMuscles(f.dataset.n, pm, sm, S.aiSug[f.dataset.n]?.c);
      return;
    }
    if (k === "sessionlen") {
      const r = await api("account/session-length", {
        method: "PUT",
        body: JSON.stringify({ minutes: +v.minutes }),
      });
      S.me = r.user;
      S.flash = {
        k: "ok",
        t: _("Passlängden är sparad: {n} min. Coachen anpassar sina förslag.", {
          n: S.me.sessionMin,
        }),
      };
      render();
      return;
    }
    if (k === "delacct") {
      if (S.armed !== "delacct") {
        S.armed = "delacct";
        const pw = v.password;
        render();
        const el = $("d-pw");
        if (el) el.value = pw;
        return;
      }
      S.armed = null;
      await api("account/delete", { method: "POST", body: JSON.stringify({ password: v.password }) });
      try {
        localStorage.clear();
      } catch (e) {}
      location.replace("/");
      return;
    }
    if (k === "split") {
      const r = await api("account/split", {
        method: "PUT",
        body: JSON.stringify({ split: v.split }),
      });
      S.me = r.user;
      S.flash = { k: "ok", t: _("Upplägget är sparat. Coachen anpassar sina förslag.") };
      render();
      return;
    }
    if (k === "goal") {
      const r = await api("account/goal", {
        method: "PUT",
        body: JSON.stringify({ goal: v.goal }),
      });
      S.me = r.user;
      S.flash = {
        k: "ok",
        t: _("Målet är sparat: {g}. Coachen räknar om sina förslag.", {
          g: _(GOALS[S.me.goal].label),
        }),
      };
      render();
      return;
    }
    if (k === "name") {
      const r = await api("account/name", {
        method: "PUT",
        body: JSON.stringify(v),
      });
      S.me = r.user;
      S.flash = { k: "ok", t: "Namnet är sparat." };
      render();
      return;
    }
    if (k === "password") {
      if (v.password !== v.password2) {
        S.flash = { k: "err", t: "De nya lösenorden är inte lika." };
        render();
        return;
      }
      const r = await api("account/password", {
        method: "POST",
        body: JSON.stringify({ current: v.current, password: v.password }),
      });
      S.flash = { k: "ok", t: r.message };
      render();
      return;
    }
  } catch (e) {
    if (S.me) {
      S.flash = { k: "err", t: e.message || "Något gick fel." };
      render();
    } else setA(e.body?.status === "pending" ? "ok" : "err", e.message || "Något gick fel. Försök igen.");
  } finally {
    done();
  }
});
document.addEventListener(
  "input",
  (ev) => {
    if (ev.target.matches("input[data-rules]")) {
      const p = ev.target.value;
      const ul = ev.target.parentElement.querySelector("#pwrules");
      if (ul) ul.outerHTML = rulesHTML(p).split("</ul>")[0] + "</ul>";
    }
  },
  true,
);
document.addEventListener("click", async (ev) => {
  const a = ev.target.closest("[data-auth]");
  if (a) {
    ev.preventDefault();
    S.authMode = a.dataset.auth;
    S.authMsg = null;
    render();
    setTimeout(() => $("a-email")?.focus(), 0);
    return;
  }
  const lg = ev.target.closest("[data-lang]");
  if (lg) {
    ev.preventDefault();
    rememberLang(lg.dataset.lang);
    chooseLang();
    render();
    return;
  }
  const b = ev.target.closest("[data-act]");
  if (!b) return;
  const act = b.dataset.act;
  if (act === "logout" || act === "logoutall") {
    try {
      await api(act === "logout" ? "auth/logout" : "account/logout-all", {
        method: "POST",
        body: "{}",
      });
    } catch (e) {}
    try {
      localStorage.removeItem(cacheKey());
    } catch (e) {}
    S.me = null;
    S.sessions = [];
    S.plans = [];
    S.feedback = {};
    S.fbNow = null;
    S.muscles = {};
    S.swaps = {};
    S.ins = { state: "", data: null, error: "" };
    setMuscleOverrides({});
    S.loaded = false;
    S.authMode = "login";
    S.authMsg = {
      k: "ok",
      t: act === "logout" ? "Du är utloggad." : "Du är utloggad på alla enheter.",
    };
    chooseLang();
    history.replaceState(null, "", location.pathname);
    render();
    return;
  }
  if (act === "admin") {
    const id = b.dataset.id,
      a = b.dataset.a,
      key = a + ":" + id;
    if ((a === "ban" || a === "reject") && S.armed !== key) {
      S.armed = key;
      render();
      return;
    }
    S.armed = null;
    const x = S.adminData?.users?.find((u) => u.id === id);
    try {
      const r = await api(`admin/users/${id}/${a}`, {
        method: "POST",
        body: JSON.stringify(a === "role" ? { role: b.dataset.role } : {}),
      });
      if (a === "reset-link")
        S.resetLink = {
          link: r.link,
          hours: r.hours,
          name: x ? `${x.first_name} ${x.last_name}` : "",
        };
      S.flash = null;
      await loadAdmin();
    } catch (e) {
      S.flash = { k: "err", t: e.message };
      render();
    }
    return;
  }
  if (act === "invite") {
    try {
      const r = await api("admin/invites", { method: "POST", body: "{}" });
      S.inviteLink = r.link;
    } catch (e) {
      S.flash = { k: "err", t: e.message || "Något gick fel." };
    }
    render();
    return;
  }
  if (act === "copylink") {
    try {
      await navigator.clipboard.writeText(b.dataset.link);
      b.textContent = _("Kopierad");
    } catch (e) {
      prompt?.(_("Kopiera länken:"), b.dataset.link);
    }
    return;
  }
});
document.addEventListener("click", async (ev) => {
  const exa = ev.target.closest("a[data-ex]");
  if (exa) {
    S.progEx = exa.dataset.ex;
    return;
  }
  const go = ev.target.closest("[data-go]");
  if (go) {
    S.weekOff = Math.round((pd(monday(go.dataset.go)) - pd(monday(TODAY))) / 864e5 / 7);
    S.ed = null;
    if (location.hash !== "#plan") location.hash = "plan";
    else render();
    return;
  }
  const b = ev.target.closest("[data-act]");
  if (!b) return;
  const a = b.dataset.act;
  syncEd();
  if (a !== "del" && a !== "admin" && a !== "gquit") S.armed = null;
  if (GYM_ACTIONS[a]) {
    await GYM_ACTIONS[a](b, { render, canon });
    return;
  }
  if (WELCOME_ACTIONS[a]) {
    await WELCOME_ACTIONS[a](b, { render });
    return;
  }
  if (a === "import") {
    runImport(b);
    return;
  }
  if (a === "cstart" || a === "cplan") {
    const r = coachNow();
    const n = r.next;
    const ex = r.plan.map((p) => ({ n: p.n, s: p.target }));
    if (a === "cstart") {
      S.ed = {
        kind: "log",
        date: n.date,
        tag: n.tag,
        variant: n.variant || "",
        note: "",
        ex: ex.map((e) => ({ n: e.n, s: "", goal: e.s })),
      };
      location.hash = "gym";
      return;
    }
    if (
      await write("plans/" + n.date, {
        date: n.date,
        tag: n.tag,
        note: "",
        ex,
        done: null,
      })
    ) {
      S.weekOff = Math.round((pd(monday(n.date)) - pd(monday(TODAY))) / 864e5 / 7);
      location.hash = "plan";
    }
    return;
  }
  if (a === "pastetoggle") {
    S.ed.paste = !S.ed.paste;
    S.ed.pasteMsg = "";
    render();
    if (S.ed.paste) setTimeout(() => $("pastetxt")?.focus(), 0);
    return;
  }
  if (a === "clip") {
    try {
      const t = await navigator.clipboard.readText();
      S.ed.pasteText = t;
      S.ed.pasteMsg = _("Hämtat från urklipp. Tryck Fyll i.");
    } catch (e) {
      S.ed.pasteMsg = _("Kunde inte läsa urklipp. Håll fingret i rutan och välj Klistra in.");
    }
    render();
    return;
  }
  if (a === "pastefill") {
    const found = parseSessionText(S.ed.pasteText || "", TODAY).map((p) => ({
      ...p,
      ex: p.ex.map((e) => ({ n: canon(e.n), s: e.s, r: e.r ?? null })),
    }));
    found.forEach((p) => (p.dup = !!(p.date && sameSession(p))));
    S.ed.pasteFound = found;
    if (!found.length) {
      S.ed.pasteMsg = _("Hittade inga övningar i texten.");
      render();
      return;
    }
    applyPaste(found[0]);
    const nEx = found[0].ex.length,
      nSets = found[0].ex.reduce((a, e) => a + parseSets(e.s).length, 0);
    S.ed.pasteMsg =
      found.length > 1
        ? _("Hittade {n} pass. Det första ({d}) är ifyllt nedan.", {
            n: found.length,
            d: found[0].date ? nice(found[0].date) : _("utan datum"),
          }) +
          (found.some((x) => x.dup)
            ? " " +
              _("{n} finns redan och hoppas över.", {
                n: found.filter((x) => x.dup).length,
              })
            : "")
        : found[0].date
          ? _("Fyllde i {e} övningar och {s} set. Kontrollera och tryck Spara pass.", { e: nEx, s: nSets })
          : _(
              "Fyllde i {e} övningar och {s} set (inget datum i texten, behåller {d}). Kontrollera och tryck Spara pass.",
              { e: nEx, s: nSets, d: nice(S.ed.date) },
            );
    if (found.length === 1) {
      S.ed.paste = false;
      S.ed.pasteText = "";
      setSync(S.ed.pasteMsg);
    }
    render();
    return;
  }
  if (a === "pastesaveall") {
    const todo = (S.ed.pasteFound || []).filter((x) => x.date && !x.dup);
    b.disabled = true;
    let n = 0;
    for (const p of todo) {
      b.textContent = _("Sparar {a}/{b}…", { a: n + 1, b: todo.length });
      const id = `${p.date}-${Date.now().toString(36)}${n}`;
      if (
        !(await write(
          "sessions/" + id,
          {
            date: p.date,
            tag: p.tag,
            note: p.note,
            ex: p.ex.filter((e) => e.s),
          },
          false,
        ))
      )
        break;
      n++;
    }
    await load();
    setSync(_n(n, "Sparade {n} pass", "Sparade {n} pass"));
    S.ed = null;
    location.hash = "history";
    if (S.view === "history") render();
    return;
  }
  if (a === "musedit") {
    S.musEdit = b.dataset.n || null;
    render();
    return;
  }
  if (a === "musall") {
    S.musAll = !S.musAll;
    render();
    return;
  }
  if (a === "fbclose") {
    S.fbNow = null;
    render();
    return;
  }
  if (a === "fbretry") {
    const id = b.dataset.id;
    if (S.fbNow?.id === id) requestFeedback(id, true);
    else {
      b.disabled = true;
      b.textContent = _("Skapar…");
      requestFeedback(id, false);
    }
    render();
    return;
  }
  if (a === "ctype") {
    pickType(b.dataset.t, b.dataset.s);
    S.swaps = {};
    saveSwaps();
    render();
    return;
  }
  if (a === "fbmake") {
    requestFeedback(b.dataset.id, false);
    b.disabled = true;
    b.textContent = _("Skapar…");
    return;
  }
  if (a === "insnew") {
    if (confirm(_("Skapa en ny insikt nu? Nästa automatiska kommer då om en vecka."))) loadInsight(true);
    return;
  }
  if (a === "weekgoal") {
    const r = await api("account/week-goal", { method: "PUT", body: JSON.stringify({ n: +b.dataset.n }) });
    S.me = r.user;
    S.flash = { k: "ok", t: _("Veckans mål är sparat: {n} pass.", { n: S.me.weekGoal }) };
    render();
    return;
  }
  if (a === "insexp") {
    try {
      const r = await api("ai/insight/experiment", {
        method: "POST",
        body: JSON.stringify({ on: b.dataset.on === "1" }),
      });
      S.ins.data = r.insight;
      S.flash = {
        k: "ok",
        t: r.insight.expOn ? _("Experimentet är på. Coachens förslag tar med det.") : _("Experimentet är avslutat."),
      };
      render();
    } catch (e) {
      S.flash = { k: "err", t: e.message || "Något gick fel." };
      render();
    }
    return;
  }
  if (a === "insfocus") {
    try {
      const r = await api("ai/insight/focus", {
        method: "POST",
        body: JSON.stringify({ on: b.dataset.on === "1" }),
      });
      S.ins.data = r.insight;
      render();
    } catch (e) {
      S.flash = { k: "err", t: e.message || "Något gick fel." };
      render();
    }
    return;
  }
  if (a === "aimus") {
    const names = [...new Set(S.sessions.flatMap((s) => (s.ex || []).map((e) => e.n)).filter(Boolean))]
      .filter((n) => !musclesOf(n).known && !S.aiSug[n])
      .slice(0, 25);
    if (names.length) aiSuggest(names);
    return;
  }
  if (a === "musok") {
    const g = S.aiSug[b.dataset.n];
    if (g) await saveMuscles(b.dataset.n, g.p, g.s, g.c);
    return;
  }
  if (a === "musauto") {
    await saveMuscles(b.dataset.n, [], []);
    return;
  }
  if (a === "wk") {
    S.weekOff = b.dataset.d === "0" ? 0 : S.weekOff + +b.dataset.d;
    render();
  } else if (a === "newplan") {
    S.ed = {
      kind: "plan",
      date: b.dataset.d,
      tag: "ÖK",
      note: "",
      ex: fromTag("ÖK", b.dataset.d),
    };
    render();
    $("edbox")?.scrollIntoView({ block: "start" });
  } else if (a === "eplan") {
    const p = S.plans.find((x) => x.date === b.dataset.d);
    S.ed = {
      kind: "plan",
      id: p.id,
      date: p.date,
      tag: p.tag,
      note: p.note || "",
      ex: JSON.parse(JSON.stringify(p.ex || [])),
    };
    render();
    $("edbox")?.scrollIntoView({ block: "start" });
  } else if (a === "start") {
    const p = S.plans.find((x) => x.date === b.dataset.d);
    S.ed = {
      kind: "log",
      planId: p.id,
      date: p.date,
      tag: p.tag,
      note: p.note || "",
      ex: (p.ex || []).map((e) => ({ n: e.n, s: "", goal: e.s })),
    };
    location.hash = "gym";
    if (S.view === "gym") render();
  } else if (a === "edit") {
    const s = S.sessions.find((x) => x.id === b.dataset.id);
    S.ed = {
      kind: "log",
      id: s.id,
      date: s.date,
      tag: s.tag,
      note: s.note || "",
      ex: JSON.parse(JSON.stringify(s.ex || [])),
    };
    render();
    $("edbox")?.scrollIntoView({ block: "start" });
  } else if (a === "fill") {
    S.ed.tag = b.dataset.t;
    S.ed.ex = fromTag(b.dataset.t, S.ed.date);
    if (S.ed.kind === "log") S.ed.ex = S.ed.ex.map((e) => ({ n: e.n, s: "", goal: e.s }));
    render();
  } else if (a === "addrow") {
    S.ed.ex.push({ n: "", s: "" });
    rerow();
    document.querySelector(`.er[data-i="${S.ed.ex.length - 1}"] input`)?.focus();
  } else if (a === "rmrow") {
    S.ed.ex.splice(+b.closest(".er").dataset.i, 1);
    rerow();
  } else if (a === "use") {
    const i = +b.closest(".er").dataset.i;
    S.ed.ex[i].s = S.ed.ex[i].s ? S.ed.ex[i].s + ", " + b.dataset.sg : b.dataset.sg;
    rerow();
  } else if (a === "cancel") {
    if (S.ed?.kind === "log" && !S.ed.id) clearDraft();
    S.ed = null;
    if (S.view === "log") location.hash = "plan";
    else render();
  } else if (a === "copyclose") {
    S.copyBox = null;
    render();
    return;
  } else if (a === "edmode") {
    const m = b.dataset.m;
    if (m === S.ed.mode || (m === "form" && S.ed.mode !== "text")) return;
    if (m === "text") {
      edToText();
      S.ed.mode = "text";
      S.ed.textMsg = "";
    } else {
      if (!textToEd()) {
        render();
        return;
      }
      S.ed.mode = "form";
    }
    render();
    return;
  } else if (a === "edcopy") {
    copyText(S.ed.text || "", _("Kopierat – klistra in i Anteckningar."));
    return;
  } else if (a === "ccopy") {
    copyText(coachText(coachNow()), _("Coachens förslag är kopierat – klistra in i Anteckningar."));
    return;
  } else if (a === "save") {
    if (S.ed.mode === "text") {
      if (!textToEd()) {
        render();
        return;
      }
      if (S.ed.kind === "log") S.ed.ex = S.ed.ex.filter((e) => e.s);
    }
    const ex = S.ed.ex.filter((e) => e.n);
    if (!ex.length) {
      setSync("Lägg till minst en övning");
      return;
    }
    if (S.ed.kind === "plan") {
      const id = S.ed.date;
      if (S.ed.id && S.ed.id !== id) await write("plans/" + S.ed.id, null);
      if (
        await write("plans/" + id, {
          date: S.ed.date,
          tag: S.ed.tag,
          note: S.ed.note,
          ex,
          done: null,
        })
      ) {
        S.ed = null;
        render();
      }
    } else {
      const id = S.ed.id || `${S.ed.date}-${Date.now().toString(36)}`;
      const isNewSession = !S.ed.id;
      if (
        await write("sessions/" + id, {
          date: S.ed.date,
          tag: S.ed.tag,
          note: S.ed.note,
          ex: ex.filter((e) => e.s).map((e) => ({ n: e.n, s: e.s, r: e.r ?? null })),
        })
      ) {
        if (S.ed.planId) {
          const p = S.plans.find((x) => x.id === S.ed.planId);
          if (p)
            await write("plans/" + p.id, {
              date: p.date,
              tag: p.tag,
              note: p.note || "",
              ex: p.ex || [],
              done: id,
            });
        }
        // A new workout lands on Home, where the weekly goal and streak move (positive feedback).
        requestFeedback(id, isNewSession);
        if (isNewSession) clearDraft();
        const d = S.ed.date,
          isNew = !S.ed.id;
        S.ed = null;
        S.weekOff = Math.round((pd(monday(d)) - pd(monday(TODAY))) / 864e5 / 7);
        location.hash = isNew ? "home" : "plan";
        render();
      }
    }
  } else if (a === "del") {
    if (S.armed !== "del") {
      S.armed = "del";
      render();
      return;
    }
    S.armed = null;
    if (await write((S.ed.kind === "plan" ? "plans/" : "sessions/") + S.ed.id, null)) {
      S.ed = null;
      render();
    }
  } else if (a === "ft") {
    S.filt.tag = b.dataset.t;
    render();
  } else if (a === "copy") {
    const txt = [...S.sessions]
      .sort((x, y) => (x.date < y.date ? -1 : 1))
      .map(
        (s) =>
          `${s.date.slice(2).replace(/-/g, "")}${s.tag ? " " + tagShort(s.tag) : ""}${s.note ? ` (${s.note})` : ""}\n` +
          (s.ex || []).map((e) => `${e.n} ${e.s}${e.r !== null && e.r !== undefined ? " RIR " + e.r : ""}`).join("\n"),
      )
      .join("\n\n");
    try {
      await navigator.clipboard.writeText(txt);
      setSync("Kopierat");
    } catch (e) {
      $("copyout").innerHTML =
        `<label for="cpt">${_("Markera och kopiera")}</label><textarea id="cpt">${esc(txt)}</textarea>`;
    }
  }
});
document.addEventListener("input", (ev) => {
  if (ev.target.id === "pastetxt" && S.ed) {
    S.ed.pasteText = ev.target.value;
    return;
  }
  if (ev.target.id === "hq") {
    S.filt.q = ev.target.value;
    const p = ev.target.selectionStart;
    render();
    const i = $("hq");
    i.focus();
    i.setSelectionRange(p, p);
  }
});
document.addEventListener("change", (ev) => {
  const t = ev.target;
  if (t.id === "pex") {
    S.progEx = t.value.replace(/ \(\d+\)$/, "");
    render();
  } else if (t.dataset.swap) {
    S.swaps[t.dataset.swap] = t.value;
    saveSwaps();
    render();
  } else if (t.dataset.f === "n" || t.id === "e-date") {
    syncEd();
    rerow();
  }
});
