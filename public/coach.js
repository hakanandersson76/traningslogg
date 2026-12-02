// Rule-based personal trainer. Pure functions over the session history, so
// they run in the browser and in tests. Texts go through t() (Swedish source,
// translated per locale in i18n.js).
// Every piece of advice carries `src`: ids into SOURCES, so the app can show
// what it is based on. Rules that are practical judgement rather than research
// point to "rule" and are shown as such.
import { parseSets } from "./parse.js";
import { t as tx, fmtNum, tagName } from "./i18n.js";
import { musclesOf, MUSCLES, MAIN, CATALOG } from "./muscles.js";

export const SOURCES = {
  plotkin2022: {
    s: "Plotkin 2022",
    t: "Plotkin m.fl. 2022 (PeerJ): att öka vikten eller öka antalet reps gav liknande ökning av styrka och muskler hos tränade.",
    u: "https://peerj.com/articles/14142",
  },
  ralston2017: {
    s: "Ralston 2017",
    t: "Ralston m.fl. 2017 (Sports Med): fler set per vecka ger mer styrka – ett dos–respons-samband.",
    u: "https://pubmed.ncbi.nlm.nih.gov/28755103/",
  },
  pelland2024: {
    s: "Pelland 2024",
    t: "Pelland m.fl. 2024 (preprint, SportRχiv): volym och frekvens har var sitt dos–respons-samband med muskeltillväxt och styrka.",
    u: "https://sportrxiv.org/index.php/server/preprint/download/460/967/908",
  },
  schoenfeld2016: {
    s: "Schoenfeld 2016",
    t: "Schoenfeld m.fl. 2016 (Sports Med): med samma volym gav två pass per muskelgrupp och vecka mer muskeltillväxt än ett.",
    u: "https://pubmed.ncbi.nlm.nih.gov/27102172/",
  },
  schoenfeld2019: {
    s: "Schoenfeld 2019",
    t: "Schoenfeld m.fl. 2019 (J Sports Sci): med samma volym spelar frekvensen liten roll – fler pass är främst ett sätt att få in mer volym.",
    u: "https://www.pubmed.gov/30558493/",
  },
  robinson2024: {
    s: "Robinson 2024",
    t: "Robinson m.fl. 2024 (Sports Med): att stoppa närmare failure ger mer muskeltillväxt, men spelar mindre roll för styrka.",
    u: "https://rke.abertay.ac.uk/en/publications/exploring-the-dose-response-relationship-between-estimated-resist/",
  },
  refalo2024: {
    s: "Refalo 2024",
    t: "Refalo m.fl. 2024 (J Sports Sci): set som avslutas med 1–2 reps kvar gav lika mycket muskeltillväxt som set till failure.",
    u: "https://pubmed.ncbi.nlm.nih.gov/38393985/",
  },
  remmert2025: {
    s: "Remmert 2025",
    t: "Remmert m.fl. 2025 (preprint, SportRχiv): fler set per pass ger mer, men med avtagande nytta – för styrka planar det ut redan vid ungefär 2 set per muskel och pass, för muskeltillväxt långt senare.",
    u: "https://sportrxiv.org/index.php/server/preprint/view/537",
  },
  krieger2010: {
    s: "Krieger 2010",
    t: "Krieger 2010 (J Strength Cond Res): 2–3 set per övning gav mer muskeltillväxt än 1 set.",
    u: "https://pubmed.ncbi.nlm.nih.gov/20300012/",
  },
  kassiano2022: {
    s: "Kassiano 2022",
    t: "Kassiano m.fl. 2022 (J Strength Cond Res): att variera övningar planerat kan ge mer jämn muskeltillväxt, men att byta för ofta kan hämma utvecklingen.",
    u: "https://pubmed.ncbi.nlm.nih.gov/35438660/",
  },
  currier2023: {
    s: "Currier 2023",
    t: "Currier m.fl. 2023 (BJSM): stor jämförelse av belastning, set och frekvens – tyngre belastning gynnar styrka, muskeltillväxt fås med många upplägg.",
    u: "https://pmc.ncbi.nlm.nih.gov/articles/PMC10579494/",
  },
  rule: { s: "Tumregel", t: "Tumregel – praktisk erfarenhet, inte en siffra hämtad direkt ur en studie.", u: null },
};

// Training goal decides rep ranges, how close to failure to go and the volume band.
export const GOALS = {
  strength: {
    label: "Styrka",
    comp: [4, 6],
    iso: [8, 12],
    rir: "2–3",
    band: [10, 20],
    src: ["currier2023", "robinson2024"],
  },
  muscle: {
    label: "Muskler",
    comp: [6, 10],
    iso: [8, 15],
    rir: "1–2",
    band: [10, 20],
    src: ["refalo2024", "robinson2024"],
  },
  health: { label: "Hälsa", comp: [8, 12], iso: [10, 15], rir: "2–3", band: [4, 10], src: ["rule"] },
};
const goalOf = (g) => GOALS[g] || GOALS.muscle;
// Progression rule: "twice" = repeat until done twice in a row, then +1 rep
// (chosen from a backtest on Håkan's log, see test/backtest.mjs); "each" = +1 rep every time.
export const PROGRESSION = "twice";
const FREQ_TARGET = 2; // times per muscle group and week
const MAX_SETS = 24; // working sets in one session, so it stays about an hour
const INTERVAL = 7 / FREQ_TARGET;

// ---- dates ----
const pd = (s) => {
  const [a, b, c] = s.split("-").map(Number);
  return Date.UTC(a, b - 1, c);
};
export const daysBetween = (a, b) => Math.round((pd(b) - pd(a)) / 864e5);
const addDays = (s, n) => new Date(pd(s) + n * 864e5).toISOString().slice(0, 10);
const mondayOf = (s) => addDays(s, -((new Date(pd(s)).getUTCDay() + 6) % 7));

// ---- muscle groups and exercise kinds ----
// Muscles come from muscles.js (rules on the free-text name, user overrides win).
// The coarse group (of the first primary muscle) is used for session types.
export const GROUP_NAMES = { bröst: "Bröst", rygg: "Rygg", axlar: "Axlar", armar: "Armar", ben: "Ben", core: "Bål" };
export const groupOf = (name) => MUSCLES[musclesOf(name).p[0]]?.group ?? null;
const UPPER = new Set(["bröst", "rygg", "axlar", "armar"]);
export const isCompound = (name) => musclesOf(name).c;
export const repRange = (name, goal) => (isCompound(name) ? goalOf(goal).comp : goalOf(goal).iso);
export { musclesOf, MUSCLES };

// Session type; untyped sessions get one inferred from their exercises.
export function effectiveTag(s) {
  if (s.tag) return s.tag;
  let up = 0,
    lo = 0;
  for (const e of s.ex || []) {
    const g = groupOf(e.n);
    if (g === "ben") lo++;
    else if (UPPER.has(g)) up++;
  }
  if (!up && !lo) return "";
  if (lo === 0) return "ÖK";
  if (up === 0) return "NK";
  return up >= 2 && lo >= 2 ? "HK" : up > lo ? "ÖK" : "NK";
}
const regions = (t) => (t === "ÖK" ? ["upper"] : t === "NK" ? ["lower"] : t === "HK" ? ["upper", "lower"] : []);

// ---- per-exercise history ----
const topSet = (sets) => {
  const ws = sets.filter((s) => s.w != null && s.r);
  return ws.length ? ws.reduce((a, b) => (b.w > a.w || (b.w === a.w && b.r > a.r) ? b : a)) : null;
};
export const e1rm = (s) => (s && s.w > 0 ? s.w * (1 + Math.min(s.r, 12) / 30) : null);

export function history(sessions) {
  const m = new Map();
  for (const s of [...sessions].sort((a, b) => (a.date < b.date ? -1 : 1))) {
    (s.ex || []).forEach((e, pos) => {
      if (!e.n) return;
      const sets = parseSets(e.s);
      if (!sets.length) return;
      const top = topSet(sets);
      const reps = sets.filter((x) => x.r && x.w == null).map((x) => x.r);
      const secs = sets.filter((x) => x.t).map((x) => x.t);
      if (!m.has(e.n)) m.set(e.n, []);
      m.get(e.n).push({
        date: s.date,
        pos,
        s: e.s,
        rir: e.r ?? null,
        sets,
        top,
        e1: e1rm(top),
        bw: reps.length ? Math.max(...reps) : 0,
        sec: secs.length ? Math.max(...secs) : 0,
      });
    });
  }
  return m;
}

const fmt = (w) => fmtNum(w);
const fmt1 = (x) => fmt(Math.round(x * 10) / 10);
const mmss = (t) => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
const roundTo = (w, st) => Math.round(w / st) * st;
const stepFor = (w) => (w >= 100 ? 5 : w >= 10 ? 2.5 : 1);
const list = (a) => (a.length <= 1 ? a.join("") : a.slice(0, -1).join(", ") + " " + tx("och") + " " + a.at(-1));
const gname = (g) => tx(GROUP_NAMES[g]);

// Trend of one exercise: compare best e1RM of the last 3 sessions with the 3 before.
export function trendOf(entries, today) {
  const w = entries.filter((e) => e.e1);
  if (w.length < 4) return null;
  const last = w.slice(-3),
    prev = w.slice(-6, -3).length ? w.slice(-6, -3) : w.slice(0, -3);
  const best = (a) => Math.max(...a.map((e) => e.e1));
  const r = best(last),
    p = best(prev);
  const delta = (r - p) / p;
  const tops = w.slice(-4).map((e) => e.e1);
  const flat = Math.max(...tops) / Math.min(...tops) < 1.025;
  const status = delta >= 0.025 ? "up" : delta <= -0.05 ? "down" : "flat";
  return {
    status: flat && status !== "down" ? "flat" : status,
    delta,
    recent: r,
    prev: p,
    lastDate: w.at(-1).date,
    since: daysBetween(w.at(-1).date, today),
    count: w.length,
    lastTop: w.at(-1).top,
  };
}

// Target for the next time this exercise is done: double progression inside the
// goal's rep range, adjusted by how hard the last time felt (reps in reserve).
export function nextTarget(entries, today, goal = "muscle", name = "", opts = {}) {
  const rule = opts.rule || PROGRESSION;
  const G = goalOf(goal);
  const [lo, hi] = repRange(name, goal);
  const effort = tx("Sikta på {rir} reps kvar i sista setet.", { rir: G.rir });
  const last = entries?.at(-1);
  if (!last)
    return {
      target: "",
      why: tx("Ny övning: välj en vikt du klarar {lo}–{hi} gånger med {rir} reps kvar.", { lo, hi, rir: G.rir }),
      kind: "new",
      src: [...G.src],
    };
  const gap = daysBetween(last.date, today);
  const rir = last.rir;
  // The set to build on: the heaviest set that reached the rep range. A heavier
  // set with fewer reps is an attempt, not the working weight (3@25 then 8@20
  // builds on 8@20). With no set in the range, the weight for `lo` reps comes
  // from the best estimated 1RM, rounded down.
  const refOf = (e) => {
    const ok = (e.sets || []).filter((x) => x.w > 0 && x.r >= lo);
    return ok.length ? ok.reduce((a, b) => (b.w > a.w || (b.w === a.w && b.r > a.r) ? b : a)) : null;
  };
  const top = last.top;
  const ref = top && top.w > 0 ? refOf(last) : null;
  const t = ref || top;
  const label = (s) => (s.wl ? s.wl.replace(/[.,]/g, fmtNum(0.5).charAt(1)) : fmt(s.w));
  const attempt =
    ref && top && top.w > ref.w
      ? tx("{try} var för tungt för intervallet – coachen utgår från {ref}.", {
          try: `${top.r}@${label(top)}`,
          ref: `${ref.r}@${label(ref)}`,
        }) + " "
      : "";
  if (t && t.w > 0) {
    const lbl = label(t);
    if (gap > 28) {
      const w = roundTo(t.w * 0.9, stepFor(t.w));
      return {
        target: `${Math.min(Math.max(t.r, lo), hi)}@${fmt(w)}`,
        why: tx("{gap} dagar sedan sist. Börja på ~90 % och bygg upp igen.", { gap }) + " " + effort,
        kind: "comeback",
        src: ["rule"],
      };
    }
    const tr = trendOf(entries, today);
    const sameTop =
      entries.slice(-3).filter((e) => {
        const r = refOf(e) || e.top;
        return r && r.w === t.w && r.r <= t.r;
      }).length === 3;
    if (tr && tr.status === "flat" && sameTop && entries.length >= 4 && !(rir !== null && rir >= 3)) {
      const w = roundTo(t.w * 0.9, stepFor(t.w));
      return {
        target: `${hi}@${fmt(w)}`,
        why: tx(
          "Stått still på {set} tre pass. Ge musklerna ett nytt stimulus: fler reps på ~90 % ett pass, eller byt variant.",
          { set: `${t.r}@${fmt(t.w)}` },
        ),
        kind: "plateau",
        src: ["plotkin2022", "rule"],
      };
    }
    const easy = rir !== null && rir >= 3,
      failed = rir === 0;
    if (t.r >= hi || (easy && t.r >= hi - 2)) {
      const w = t.w + stepFor(t.w);
      return {
        target: `${lo}@${fmt(w)}`,
        why:
          attempt +
          (easy
            ? tx(
                "Klarade {r} reps med {rir} kvar – toppen av ditt intervall {lo}–{hi}. Öka vikten och börja om på {lo}.",
                { r: t.r, rir, lo, hi },
              )
            : tx("Klarade {r} reps – toppen av ditt intervall {lo}–{hi}. Öka vikten och börja om på {lo}.", {
                r: t.r,
                lo,
                hi,
              })) +
          " " +
          effort,
        kind: "weight",
        src: ["plotkin2022", ...G.src],
      };
    }
    if (t.r === lo - 1 && !failed) {
      return {
        target: `${lo}@${lbl}`,
        why:
          attempt +
          tx("{r} reps är under ditt intervall {lo}–{hi}. Sikta på {lo} med samma vikt.", { r: t.r, lo, hi }) +
          " " +
          effort,
        kind: "reps",
        src: ["plotkin2022", ...G.src],
      };
    }
    if (t.r < lo) {
      // No set reached the range: pick a weight the best set says you can lift lo times.
      const best = Math.max(...last.sets.filter((x) => x.w > 0).map((x) => e1rm(x)));
      const st = stepFor(t.w);
      let w = Math.floor(best / (1 + Math.min(lo, 12) / 30) / st + 1e-9) * st;
      if (failed) w = Math.min(w, roundTo(t.w - st, st));
      w = Math.max(st, Math.min(w, t.w));
      return {
        target: `${lo}@${fmt(w)}`,
        why:
          (failed
            ? tx("Bara {r} reps och inget kvar – under intervallet {lo}–{hi}.", { r: t.r, lo, hi })
            : tx("{r} reps är under ditt intervall {lo}–{hi}.", { r: t.r, lo, hi })) +
          " " +
          tx("{w} kg bör räcka till {lo} reps. Bygg upp därifrån.", { w: fmt(w), lo }) +
          " " +
          effort,
        kind: "lower",
        src: ["rule", ...G.src],
      };
    }
    // Smoother progression: repeat the same reps at the same weight until they have
    // been done twice in a row, then add a rep. Easy sets (≥3 kvar) skip the wait.
    const prevRef = entries.length >= 2 ? refOf(entries.at(-2)) || entries.at(-2).top : null;
    const twice = prevRef && prevRef.w === t.w && prevRef.r >= t.r;
    if (rule === "twice" && !easy && !twice) {
      return {
        target: `${t.r}@${lbl}`,
        why:
          attempt +
          tx("Upprepa {set} – när du klarat det två pass i rad lägger du på en rep.", { set: `${t.r}@${lbl}` }) +
          " " +
          tx("Vid {hi} reps ökar du vikten.", { hi }) +
          " " +
          effort,
        kind: "repeat",
        src: ["plotkin2022", "rule", ...G.src],
      };
    }
    const add = easy ? 2 : 1;
    return {
      target: `${Math.min(t.r + add, hi)}@${lbl}`,
      why:
        attempt +
        (easy
          ? tx("Kändes lätt förra gången ({rir} kvar) – två reps till.", { rir })
          : tx("En rep till än förra gången ({set}).", { set: `${t.r}@${lbl}` })) +
        " " +
        tx("Vid {hi} reps ökar du vikten.", { hi }) +
        " " +
        effort,
      kind: "reps",
      src: ["plotkin2022", ...G.src],
    };
  }
  if (last.sec)
    return {
      target: mmss(last.sec + 15),
      why: tx("Förra gången {t}. Sikta på 15 s längre.", { t: mmss(last.sec) }),
      kind: "time",
      src: ["rule"],
    };
  if (last.bw)
    return {
      target: `${last.bw + (rir !== null && rir >= 3 ? 2 : 1)}`,
      why:
        (rir !== null
          ? tx("Förra gången {r} reps ({rir} kvar).", { r: last.bw, rir })
          : tx("Förra gången {r} reps.", { r: last.bw })) +
        " " +
        (rir !== null && rir >= 3 ? tx("Två till.") : tx("En till.")),
      kind: "reps",
      src: ["plotkin2022"],
    };
  return { target: "", why: "", kind: "none", src: [] };
}

// Times per week each muscle group was trained over the last `days` days.
export function groupFrequency(sessions, today, days = 28) {
  const cnt = Object.fromEntries(Object.keys(GROUP_NAMES).map((g) => [g, 0]));
  for (const s of sessions) {
    const d = daysBetween(s.date, today);
    if (d < 0 || d >= days) continue;
    const gs = new Set(
      (s.ex || [])
        .filter((e) => parseSets(e.s).length)
        .map((e) => groupOf(e.n))
        .filter(Boolean),
    );
    for (const g of gs) cnt[g]++;
  }
  return Object.entries(cnt).map(([g, n]) => ({ g, name: GROUP_NAMES[g], perWeek: (n * 7) / days }));
}

// Which session type is due, and why. Target: each region about twice a week.
export function nextType(sessions, today, goal = "muscle", mode = "ul") {
  const done = [...sessions].filter((s) => s.date <= today).sort((a, b) => (a.date < b.date ? 1 : -1));
  const src = ["schoenfeld2016", "schoenfeld2019", "pelland2024"];
  if (!done.length)
    return { tag: "HK", date: today, why: tx("Inga pass än. Börja med ett helkroppspass."), rest: false, src };
  const lastFor = (r) => done.find((s) => regions(effectiveTag(s)).includes(r))?.date;
  const lu = lastFor("upper"),
    ll = lastFor("lower");
  const gu = lu ? daysBetween(lu, today) : 99,
    gl = ll ? daysBetween(ll, today) : 99;
  const n7 = done.filter((s) => daysBetween(s.date, today) < 7).length;
  const doneToday = done[0].date === today;
  const in28 = done.filter((s) => daysBetween(s.date, today) < 28);
  const fu = in28.filter((s) => regions(effectiveTag(s)).includes("upper")).length / 4;
  const fl = in28.filter((s) => regions(effectiveTag(s)).includes("lower")).length / 4;
  const from8 = done.filter((s) => daysBetween(s.date, today) < 56);
  const hkShare = from8.length ? from8.filter((s) => effectiveTag(s) === "HK").length / from8.length : 0;
  const ru = gu / INTERVAL,
    rl = gl / INTERVAL;
  const dTxt = (g) =>
    g >= 99 ? tx("aldrig") : g === 0 ? tx("idag") : g === 1 ? tx("i går") : tx("för {n} dagar sedan", { n: g });
  let tag;
  if (ru >= 1 && rl >= 1) {
    const ratio = Math.max(ru, rl) / Math.min(ru, rl);
    tag = ratio >= 2 ? (rl > ru ? "NK" : "ÖK") : hkShare >= 0.2 ? "HK" : rl >= ru ? "NK" : "ÖK";
  } else tag = rl >= ru ? "NK" : "ÖK";
  if (mode === "ab") {
    tag = "HK";
    const f8 = from8.length / 8;
    const abWhy = tx(
      "Helkropp A/B: du tränar {f} pass i veckan (snitt 8 veckor). Med helkropp varje gång tränas varje muskel två gånger i veckan redan med två pass.",
      { f: fmt1(f8) },
    );
    const rest = doneToday || n7 >= 5 || (ru < 0.57 && rl < 0.57);
    const restWhy = doneToday
      ? tx("Du har redan tränat idag. Förslaget gäller i morgon.")
      : n7 >= 5
        ? tx("{n} pass senaste 7 dagarna. En vilodag gör mer nytta än ett pass till.", { n: n7 })
        : rest
          ? tx("Helkropp behöver ungefär 48 timmars återhämtning. Vila idag eller kör ett lätt pass.")
          : "";
    return {
      tag,
      date: doneToday ? addDays(today, 1) : today,
      why: abWhy,
      rest,
      restWhy,
      gu,
      gl,
      fu,
      fl,
      n7,
      mode,
      src: rest ? [...src, "rule"] : src,
    };
  }
  const why = tx(
    "Benen tränades senast {dl} ({fl} gånger/vecka senaste 4 veckorna), överkroppen {du} ({fu}/vecka). Målet är minst {n} gånger per muskelgrupp och vecka.",
    { dl: dTxt(gl), fl: fmt1(fl), du: dTxt(gu), fu: fmt1(fu), n: FREQ_TARGET },
  );
  const rest = doneToday || n7 >= 5 || (ru < 0.57 && rl < 0.57);
  const date = doneToday ? addDays(today, 1) : today;
  let restWhy = "";
  if (doneToday) restWhy = tx("Du har redan tränat idag. Förslaget gäller i morgon.");
  else if (n7 >= 5) restWhy = tx("{n} pass senaste 7 dagarna. En vilodag gör mer nytta än ett pass till.", { n: n7 });
  else if (rest) restWhy = tx("Allt är tränat de senaste två dagarna. Vila idag eller kör ett lätt pass.");
  return { tag, date, why, rest, restWhy, gu, gl, fu, fl, n7, mode, src: rest ? [...src, "rule"] : src };
}

// How many working sets (warm-ups not counted) each exercise gets in one session.
// Each muscle group should get about band/2 hard sets per session (two sessions a
// week reach the weekly band), spread over that group's exercises: 2–4 sets each.
export function allocSets(names, goal = "muscle") {
  const G = goalOf(goal);
  const perSession = Math.ceil(G.band[0] / FREQ_TARGET);
  const lo = 2,
    hi = goal === "health" ? 3 : 4;
  const byGroup = new Map();
  for (const n of names) {
    const g = groupOf(n) || "?";
    byGroup.set(g, (byGroup.get(g) || 0) + 1);
  }
  const sets = names.map((n) => {
    const g = groupOf(n) || "?";
    const want = g === "core" || g === "?" ? (goal === "health" ? 2 : 3) : Math.ceil(perSession / byGroup.get(g));
    return Math.max(lo, Math.min(hi, want));
  });
  // Keep the session a sensible length: trim the biggest counts first.
  while (sets.reduce((a, b) => a + b, 0) > MAX_SETS) {
    const i = sets.indexOf(Math.max(...sets));
    if (sets[i] <= lo) break;
    sets[i]--;
  }
  return sets;
}
// ---- session length ----
// Rough minutes of training: each working set incl. rest (compound 2,5 min,
// isolation 1,75 min, timed sets their duration + 1 min) and 1 min to change
// station. Warm-up is optional and not part of the session length.
// A rule of thumb, shown as such in the app.
const setMinutes = (name, one) => {
  const tm = String(one || "").match(/^(\d+):(\d\d)/);
  return tm ? (+tm[1] * 60 + +tm[2]) / 60 + 1 : isCompound(name) ? 2.5 : 1.75;
};
export const sessionMinutes = (items) => items.reduce((m, x) => m + x.sets * setMinutes(x.n, x.one ?? x.target) + 1, 0);

// Fit a proposal into the available time. items: priority order (most important
// first), each {n, sets (wanted), one}. Few sets on many exercises beats many sets
// on few: the first sets for a muscle in a session give the most (Remmert 2025),
// so it builds up instead of cutting down:
// 1. every exercise gets 1 set; if even that is too long, leave out exercises from
//    the least important end (core first, then a muscle another exercise also
//    trains, then isolation), keeping at least 3;
// 2. add sets round by round, most important first, so everyone gets a 2nd set
//    before anyone gets a 3rd, up to what was asked;
// 3. time left: more rounds up to `extra` sets.
export function fitToTime(items, minutes, extra = 3) {
  const want = new Map(items.map((x) => [x.n, x.sets]));
  if (!minutes) return { items: items.map((x) => ({ ...x })), dropped: [], minutes: Math.round(sessionMinutes(items)) };
  const list = items.map((x) => ({ ...x, sets: 1 }));
  const dropped = [];
  const fits = () => sessionMinutes(list) <= minutes;
  const prim = (x) => musclesOf(x.n).p[0] || x.n;
  while (!fits() && list.length > 3) {
    const covered = (x) => list.filter((y) => prim(y) === prim(x)).length > 1;
    const tests = [(x) => groupOf(x.n) === "core" || !groupOf(x.n), covered, (x) => !isCompound(x.n), () => true];
    let at = -1;
    for (const test of tests) {
      for (let i = list.length - 1; i >= 0 && at < 0; i--) if (test(list[i])) at = i;
      if (at >= 0) break;
    }
    dropped.push(list[at].n);
    list.splice(at, 1);
  }
  // One set at a time to the exercise with the fewest sets (most important first);
  // an exercise whose next set doesn't fit is done.
  const rounds = (cap) => {
    const done = new Set();
    for (;;) {
      const open = list.filter((x) => !done.has(x) && x.sets < cap(x));
      if (!open.length) return;
      const level = Math.min(...open.map((x) => x.sets));
      const x = open.find((y) => y.sets === level);
      x.sets++;
      if (!fits()) {
        x.sets--;
        done.add(x);
      }
    }
  };
  rounds((x) => want.get(x.n));
  rounds((x) => Math.max(want.get(x.n), extra));
  return { items: list, dropped, minutes: Math.round(sessionMinutes(list)) };
}

// ---- personal volume target ----
// 10–20 hard sets per muscle and week is near maximal growth, but needs far more
// time than two short sessions. The personal target is what the user's time allows:
// workouts per week (at least 2, more if they actually train more) × sets that fit
// in a session (about 2,4 min per working set incl. rest and changing station),
// spread over the 8 big muscles, where each set counts ~1,3 (primary + half for
// assisting muscles). Capped at the goal's lower band. A rule of thumb.
export const SET_MIN = 2.4;
export function volumeTarget(sessions, today, goal = "muscle", minutes = 40, weekGoal = 2) {
  const G = goalOf(goal);
  const n8 =
    sessions.filter((s) => {
      const d = daysBetween(s.date, today);
      return d >= 0 && d < 56;
    }).length / 8;
  // Workouts per week: the user's weekly goal (at least 1), or what they actually do if more.
  const freq = Math.max(Math.max(1, weekGoal || 2), Math.round(n8 * 2) / 2);
  const perSession = Math.max(1, Math.floor((minutes || 40) / SET_MIN));
  const budget = freq * perSession;
  const target = Math.max(Math.min(3, G.band[0]), Math.min(G.band[0], Math.round((budget * 1.3) / MAIN.length)));
  return { target, freq, perSession, budget, minutes: minutes || 40, band: G.band };
}

// "9@25" + 3 sets → "9@25 x3" (Håkan's own notation for identical sets).
export const withSets = (target, n) => (target && n > 1 ? `${target} x${n}` : target);

// Other exercises for the same main muscle: the user's own first (most done),
// then catalog suggestions. Used for the swap button and to vary on a plateau.
const norm = (n) => String(n).toLowerCase().replace(/\s+/g, " ").trim();
export function alternativesFor(name, hist, exclude = []) {
  const m = musclesOf(name).p[0];
  if (!m) return [];
  const c = isCompound(name);
  const skip = new Set([name, ...exclude].map(norm));
  const own = [...hist]
    .filter(([n, e]) => !skip.has(norm(n)) && musclesOf(n).p[0] === m && e.some((x) => x.top || x.sec || x.bw))
    .sort(
      (a, b) =>
        +(isCompound(b[0]) === c) - +(isCompound(a[0]) === c) ||
        b[1].length - a[1].length ||
        (a[1].at(-1).date < b[1].at(-1).date ? 1 : -1),
    )
    .map(([n]) => n);
  const known = new Set([...hist.keys()].map(norm));
  const cat = CATALOG.filter((n) => musclesOf(n).p[0] === m && !skip.has(norm(n)) && !known.has(norm(n))).sort(
    (a, b) => +(isCompound(b) === c) - +(isCompound(a) === c),
  );
  return [...own, ...cat];
}

const REGION_MUSCLES = {
  ÖK: ["bröst", "rygg", "axlar", "biceps", "triceps"],
  NK: ["framlår", "baklår", "säte"],
  HK: ["bröst", "rygg", "axlar", "framlår", "baklår", "säte"],
};

// A ready-made session for a type the user hasn't done before: one exercise per
// muscle in the template, preferring the user's own most-done exercise for it
// (compound first for big muscles), otherwise a common one from the catalog.
const TEMPLATES = {
  HK: ["framlår", "bröst", "rygg", "baklår", "axlar", "bål"],
  ÖK: ["bröst", "rygg", "axlar", "biceps", "triceps", "bakaxlar"],
  NK: ["framlår", "baklår", "säte", "höft", "vader", "bål"],
};
function templateFor(tag, hist, date) {
  const used = new Set();
  const out = [];
  (TEMPLATES[tag] || TEMPLATES.HK).forEach((m, i) => {
    const big = MAIN.includes(m);
    const score = ([n, e]) =>
      e.filter((x) => daysBetween(x.date, date) <= 180).length * 3 + e.length + (big && isCompound(n) ? 100 : 0);
    const own = [...hist]
      .filter(([n]) => musclesOf(n).p[0] === m && !used.has(n))
      .sort((a, b) => score(b) - score(a))[0]?.[0];
    const pick =
      own ||
      CATALOG.filter((n) => musclesOf(n).p[0] === m && !used.has(n)).sort(
        (a, b) => +(big && isCompound(b)) - +(big && isCompound(a)),
      )[0];
    if (pick) {
      used.add(pick);
      out.push({ n: pick, prio: 10 - i, pos: i });
    }
  });
  return out;
}

// ---- full body A/B ----
// With about two sessions a week, full body every time trains each muscle twice a
// week (Schoenfeld 2016). A and B alternate exercises: a muscle in both gets the
// user's most-done exercise in A and the second one in B, so it is trained with two
// different exercises a week. Leg focus differs: A starts with the front of the
// thighs, B with the glutes/hamstrings.
export const AB = {
  A: ["framlår", "bröst", "rygg", "baklår", "axlar", "bål"],
  B: ["säte", "rygg", "axlar", "framlår", "bröst", "triceps", "biceps"],
};
// "auto": A/B when training under ~2,75 sessions a week (last 8 weeks), else upper/lower.
export function splitMode(sessions, today, split = "auto") {
  if (split === "ab" || split === "ul") return split;
  const n8 =
    sessions.filter((s) => {
      const d = daysBetween(s.date, today);
      return d >= 0 && d < 56;
    }).length / 8;
  return n8 < 2.75 ? "ab" : "ul";
}
export function abTemplates(hist, date) {
  const ranked = (m) => {
    const big = MAIN.includes(m);
    const score = ([n, e]) =>
      e.filter((x) => daysBetween(x.date, date) <= 180).length * 3 + e.length + (big && isCompound(n) ? 100 : 0);
    const own = [...hist]
      .filter(
        ([n, e]) =>
          musclesOf(n).p[0] === m && daysBetween(e.at(-1).date, date) <= 365 && e.some((x) => x.top || x.sec || x.bw),
      )
      .sort((a, b) => score(b) - score(a))
      .map(([n]) => n);
    const cat = CATALOG.filter((n) => musclesOf(n).p[0] === m && !own.includes(n)).sort(
      (a, b) => +(big && isCompound(b)) - +(big && isCompound(a)),
    );
    return [...own, ...cat];
  };
  const out = { A: [], B: [] };
  const usedA = new Set();
  for (const v of ["A", "B"]) {
    const used = new Set();
    AB[v].forEach((m, i) => {
      const r = ranked(m).filter((n) => !used.has(n));
      const inBoth = AB.A.includes(m) && AB.B.includes(m);
      const pick = v === "B" && inBoth ? r.find((n) => !usedA.has(n)) || r[0] : r[0];
      if (!pick) return;
      used.add(pick);
      if (v === "A") usedA.add(pick);
      out[v].push({ n: pick, prio: 10 - i, pos: i });
    });
  }
  return out;
}
// Which one is next: the opposite of the last full body session (by its exercises).
export function abVariant(sessions, date, hist = history(sessions)) {
  const last = [...sessions]
    .filter((s) => s.date < date && effectiveTag(s) === "HK")
    .sort((a, b) => (a.date < b.date ? 1 : -1))[0];
  if (!last) return "A";
  const t = abTemplates(hist, date);
  const names = new Set((last.ex || []).map((e) => norm(e.n)));
  const ov = (v) => t[v].filter((x) => names.has(norm(x.n))).length;
  return ov("A") > ov("B") ? "B" : "A";
}

// A concrete session of the given type: the exercises he usually does, with targets.
// opts.swaps {from: to} replaces exercises the user swapped in the app.
// Variation: an exercise that has stalled is swapped for one of his other exercises
// for the same muscle, and a main muscle with too little weekly volume that the
// session doesn't train gets an exercise added (at most two).
export function proposeSession(sessions, tag, date, goal = "muscle", minutes = 0, opts = {}) {
  const G = goalOf(goal);
  const hist = history(sessions);
  const same = [...sessions]
    .filter((s) => effectiveTag(s) === tag && s.date < date)
    .sort((a, b) => (a.date < b.date ? 1 : -1));
  const recent = same.filter((s) => daysBetween(s.date, date) <= 60);
  const pool = (recent.length >= 2 ? recent : same).slice(0, 4);
  const score = new Map();
  pool.forEach((s, i) =>
    (s.ex || []).forEach((e, pos) => {
      if (!e.n || !parseSets(e.s).length) return;
      const c = score.get(e.n) || { n: e.n, w: 0, pos: 0, k: 0 };
      c.w += 4 - i;
      c.pos += pos;
      c.k++;
      score.set(e.n, c);
    }),
  );
  const sizes = pool.map((s) => (s.ex || []).length).sort((a, b) => a - b);
  const size = Math.max(3, Math.min(8, sizes[Math.floor(sizes.length / 2)]));
  let chosen = [...score.values()]
    .sort((a, b) => b.w - a.w)
    .slice(0, size)
    .sort((a, b) => a.pos / a.k - b.pos / b.k)
    .map((c) => ({ n: c.n, prio: c.w, pos: c.pos / c.k }));
  // Full body A/B: the variant's exercises instead of the usual ones.
  if (tag === "HK" && (opts.variant === "A" || opts.variant === "B")) chosen = abTemplates(hist, date)[opts.variant];
  // No earlier workout of this type: build one so all three types are always ready.
  if (!chosen.length) chosen = templateFor(tag, hist, date);
  if (!chosen.length) return Object.assign([], { dropped: [], minutes: 0 });
  const swaps = opts.swaps || {};
  const names = () => chosen.map((c) => c.n);
  const items = [];
  for (const c of chosen) {
    let n = swaps[c.n] || c.n;
    let nt = nextTarget(hist.get(n), date, goal, n);
    let kind = nt.kind,
      why = nt.why,
      src = nt.src,
      from = null;
    if (n !== c.n) {
      from = c.n;
      why = tx("Du bytte från {old}.", { old: c.n }) + " " + why;
    } else if (nt.kind === "plateau" && !(c.n in swaps)) {
      const alt = alternativesFor(n, hist, names()).find(
        (a) => hist.has(a) && daysBetween(hist.get(a).at(-1).date, date) <= 365,
      );
      if (alt) {
        const at = nextTarget(hist.get(alt), date, goal, alt);
        from = n;
        n = alt;
        nt = at;
        kind = "variant";
        why =
          tx("{old} har stått still i tre pass. Byt till {new} några veckor för ett nytt stimulus.", {
            old: from,
            new: alt,
          }) +
          " " +
          at.why;
        src = ["kassiano2022", ...at.src];
      }
    }
    items.push({ n, ...nt, kind, why, src, from, prio: c.prio, pos: c.pos, last: hist.get(n)?.at(-1) });
  }
  // Fill gaps: main muscles of this session type with too little weekly volume
  // that no proposed exercise trains as a primary muscle.
  const vol = new Map(weeklyVolume(sessions, date, 4).muscles.map((v) => [v.g, v.perWeek]));
  const vt = volumeTarget(sessions, date, goal, minutes || 40, opts.weekGoal);
  const covered = new Set(items.flatMap((x) => musclesOf(x.n).p));
  let added = 0;
  // Focus muscles the user switched on from the weekly AI insight come first, when
  // they belong to this session type (core fits any day).
  const regionOf = (m) =>
    MUSCLES[m]?.group === "ben" ? ["NK", "HK"] : MUSCLES[m]?.group === "core" ? ["ÖK", "NK", "HK"] : ["ÖK", "HK"];
  const focus = (opts.focus || []).filter((m) => MUSCLES[m] && regionOf(m).includes(tag));
  for (const m of [...focus, ...(REGION_MUSCLES[tag] || [])]) {
    const isFocus = focus.includes(m);
    if (added >= 2 || covered.has(m) || (!isFocus && (vol.get(m) ?? 0) >= vt.target)) continue;
    const pick =
      [...hist]
        .filter(([n]) => musclesOf(n).p[0] === m && !items.some((x) => x.n === n))
        .sort((a, b) => b[1].length - a[1].length)[0]?.[0] || CATALOG.find((n) => musclesOf(n).p[0] === m);
    if (!pick) continue;
    const nt = nextTarget(hist.get(pick), date, goal, pick);
    items.push({
      n: pick,
      ...nt,
      kind: hist.has(pick) ? nt.kind : "new",
      added: true,
      why:
        (isFocus
          ? tx("Tillagd för {muscle}: veckans fokus från AI-insikten.", { muscle: tx(MUSCLES[m].name).toLowerCase() })
          : tx("Tillagd för {muscle}: {v} tunga set i veckan senaste 4 veckorna, ditt mål är {t}.", {
              muscle: tx(MUSCLES[m].name).toLowerCase(),
              v: fmt1(vol.get(m) ?? 0),
              t: vt.target,
            })) +
        " " +
        nt.why,
      src: isFocus ? nt.src : ["pelland2024", ...nt.src],
      focus: isFocus,
      prio: isFocus ? 1 : 0,
      pos: 99,
      last: hist.get(pick)?.at(-1),
    });
    covered.add(m);
    added++;
  }
  const want = allocSets(
    items.map((x) => x.n),
    goal,
  );
  items.forEach((x, i) => {
    x.sets = want[i];
    x.one = x.target;
  });
  const byPrio = [...items].sort((a, b) => b.prio - a.prio);
  const fit = fitToTime(byPrio, minutes, goal === "health" ? 2 : 3);
  const keep = new Map(fit.items.map((x) => [x.n, x.sets]));
  const all = items.map((x) => x.n);
  const plan = items
    .filter((x) => keep.has(x.n))
    .map((x) => ({
      ...x,
      sets: keep.get(x.n),
      target: withSets(x.one, keep.get(x.n)),
      alts: alternativesFor(x.from || x.n, hist, all).slice(0, 5),
      orig: x.from || x.n,
    }));
  plan.dropped = fit.dropped;
  plan.minutes = fit.minutes;
  return plan;
}

// Weekly hard sets per muscle over the last 4 weeks. Working sets are those at
// ≥80 % of the day's top weight (warm-ups excluded), plus bodyweight/timed sets.
// A set counts 1 for the exercise's primary muscles and 0,5 for secondary ones
// ("fractional" counting, Pelland 2024). With "reps kvar" logged: 0–3 counts fully,
// 4 counts half, 5+ not at all. `groups` sums the coarse groups (primary only).
export function weeklyVolume(sessions, today, weeks = 4) {
  const vol = Object.fromEntries(Object.keys(MUSCLES).map((m) => [m, 0]));
  const grp = Object.fromEntries(Object.keys(GROUP_NAMES).map((g) => [g, 0]));
  let withRir = 0,
    total = 0;
  const unknown = new Map();
  for (const s of sessions) {
    const d = daysBetween(s.date, today);
    if (d < 0 || d >= weeks * 7) continue;
    for (const e of s.ex || []) {
      const sets = parseSets(e.s);
      if (!sets.length) continue;
      total++;
      if (e.r !== undefined && e.r !== null) withRir++;
      const mu = musclesOf(e.n);
      if (!mu.known) {
        unknown.set(e.n, (unknown.get(e.n) || 0) + 1);
        continue;
      }
      const top = Math.max(0, ...sets.filter((x) => x.w > 0).map((x) => x.w));
      const work = sets.filter((x) => (x.w > 0 ? x.w >= top * 0.8 : true)).length;
      const k = e.r === undefined || e.r === null ? 1 : e.r <= 3 ? 1 : e.r === 4 ? 0.5 : 0;
      for (const m of mu.p) vol[m] += work * k;
      for (const m of mu.s) if (!mu.p.includes(m)) vol[m] += work * k * 0.5;
      const g = MUSCLES[mu.p[0]]?.group;
      if (g) grp[g] += work * k;
    }
  }
  return {
    muscles: Object.entries(vol).map(([m, n]) => ({
      g: m,
      name: MUSCLES[m].name,
      main: MAIN.includes(m),
      perWeek: n / weeks,
    })),
    groups: Object.entries(grp).map(([g, n]) => ({ g, name: GROUP_NAMES[g], perWeek: n / weeks })),
    unknown: [...unknown.keys()],
    rirShare: total ? withRir / total : 0,
    exercises: total,
  };
}

// Sessions per ISO week, split by type, for the last n weeks.
export function weeklyCounts(sessions, today, n = 12) {
  const start = addDays(mondayOf(today), -7 * (n - 1));
  const weeks = Array.from({ length: n }, (_, i) => ({
    start: addDays(start, 7 * i),
    ÖK: 0,
    NK: 0,
    HK: 0,
    "": 0,
    total: 0,
  }));
  for (const s of sessions) {
    if (s.date < start || s.date > today) continue;
    const w = weeks[Math.floor(daysBetween(start, s.date) / 7)];
    w[effectiveTag(s)]++;
    w.total++;
  }
  return weeks;
}

// Everything the coach view shows.
// ---- weekly experiment ----
export const EXPERIMENTS = ["extra_set", "add_exercise", "deload"];
export function applyExperiment(plan, exp) {
  if (!exp || !plan.length) return plan;
  if (exp.kind === "extra_set" && MUSCLES[exp.muscle]) {
    let n = 0;
    for (const x of plan) {
      if (n >= 2 || musclesOf(x.n).p[0] !== exp.muscle) continue;
      x.sets += 1;
      x.target = withSets(x.one, x.sets);
      x.exp = true;
      x.why =
        tx("Veckans experiment: ett extra set för {muscle}.", { muscle: tx(MUSCLES[exp.muscle].name).toLowerCase() }) +
        " " +
        x.why;
      n++;
    }
  }
  if (exp.kind === "deload" && exp.exercise) {
    for (const x of plan) {
      if (norm(x.n) !== norm(exp.exercise)) continue;
      const m = String(x.one).match(/^(\d+)@([\d.,]+)/);
      if (!m) continue;
      const w = +m[2].replace(",", ".");
      x.one = `${m[1]}@${fmt(roundTo(w * 0.9, stepFor(w)))}`;
      x.target = withSets(x.one, x.sets);
      x.kind = "deload";
      x.exp = true;
      x.why = tx("Veckans experiment: en lättare vecka med cirka 90 % av vikten och samma reps.") + " " + x.why;
    }
  }
  plan.minutes = Math.round(sessionMinutes(plan));
  return plan;
}

export function coachReport(sessions, today, goal = "muscle", minutes = 0, opts = {}) {
  const G = goalOf(goal);
  const hist = history(sessions);
  // The user can choose the type themselves; the coach's own choice is kept as "suggested".
  const mode = splitMode(sessions, today, opts.split || "auto");
  const auto = nextType(sessions, today, goal, mode);
  const next =
    opts.tag && opts.tag !== auto.tag && ["ÖK", "NK", "HK"].includes(opts.tag)
      ? {
          ...auto,
          tag: opts.tag,
          chosen: true,
          suggested: auto.tag,
          rest: false,
          why: tx("Du valde själv typ av pass. Coachens förslag var {t}.", { t: tagName(auto.tag).toLowerCase() }),
        }
      : { ...auto, suggested: auto.tag };
  next.mode = mode;
  // The first workouts: no history to build on, so the job is to find starting weights.
  if (sessions.filter((s) => s.date <= today).length < 3)
    next.starterWhy = tx(
      "De första passen handlar om att hitta startvikter: välj en vikt du klarar med 2–3 reps kvar, hellre för lätt än för tungt. Skriv upp vad du gjorde, så tar coachen över ökningen efter några pass.",
    );
  // The first workouts: no history to build on, so the job is to find starting weights.
  if (sessions.filter((s) => s.date <= today).length < 3)
    next.starterWhy = tx(
      "De första passen handlar om att hitta startvikter: välj en vikt du klarar med 2–3 reps kvar, hellre för lätt än för tungt. Skriv upp vad du gjorde, så tar coachen över ökningen efter några pass.",
    );
  if (mode === "ab" && next.tag === "HK") {
    next.variant = opts.variant === "A" || opts.variant === "B" ? opts.variant : abVariant(sessions, next.date, hist);
    const o = next.variant === "A" ? "B" : "A";
    next.abWhy = tx("Pass {v} växlar övningar med pass {o}, så varje muskel tränas med två olika övningar i veckan.", {
      v: next.variant,
      o,
    });
  }
  // The weekly experiment (from the AI review, switched on by the user): an added
  // exercise works like a focus muscle; extra sets and a lighter week adjust the plan.
  const exp = opts.experiment || null;
  const focus = [...(opts.focus || [])];
  if (exp?.kind === "add_exercise" && exp.muscle && !focus.includes(exp.muscle)) focus.push(exp.muscle);
  const plan = applyExperiment(
    proposeSession(sessions, next.tag, next.date, goal, minutes, { ...opts, focus, variant: next.variant }),
    exp,
  );
  const trends = [];
  for (const [n, entries] of hist) {
    const t = trendOf(entries, today);
    if (t && t.since <= 60) trends.push({ n, ...t });
  }
  const up = trends.filter((t) => t.status === "up").sort((a, b) => b.delta - a.delta);
  const flat = trends.filter((t) => t.status === "flat").sort((a, b) => b.count - a.count);
  const down = trends.filter((t) => t.status === "down").sort((a, b) => a.delta - b.delta);
  const prs = [];
  for (const [n, entries] of hist) {
    const w = entries.filter((e) => e.e1);
    const before = w.filter((e) => daysBetween(e.date, today) > 30);
    const recent = w.filter((e) => daysBetween(e.date, today) <= 30);
    if (before.length >= 3 && recent.length) {
      const b = recent.reduce((a, e) => (e.e1 > a.e1 ? e : a));
      const old = Math.max(...before.map((e) => e.e1));
      if (b.e1 > old * 1.005) prs.push({ n, date: b.date, top: b.top, gain: b.e1 / old - 1 });
    }
  }
  prs.sort((a, b) => (a.date < b.date ? 1 : -1));
  const neglected = [...hist]
    .filter(([, e]) => e.length >= 5 && daysBetween(e.at(-1).date, today) > 45)
    .map(([n, e]) => ({ n, count: e.length, since: daysBetween(e.at(-1).date, today), last: e.at(-1) }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);
  const weeks = weeklyCounts(sessions, today, 12);
  const last4 = weeks.slice(-4).reduce((a, w) => a + w.total, 0) / 4;
  const prev4 = weeks.slice(-8, -4).reduce((a, w) => a + w.total, 0) / 4;
  const volume = weeklyVolume(sessions, today, 4);
  const freq = groupFrequency(sessions, today, 28);
  const hasData = sessions.some((s) => daysBetween(s.date, today) < 28 && daysBetween(s.date, today) >= 0);

  // Short list of the most useful observations, most important first.
  const notes = [];
  const lowF = freq.filter((f) => f.g !== "core" && f.perWeek < FREQ_TARGET - 0.25);
  if (hasData && lowF.length)
    notes.push({
      k: "warn",
      t: tx(
        "{groups} tränas under {n} gånger i veckan (snitt senaste 4 veckorna). Forskningen talar för minst två gånger per muskelgrupp och vecka – det är också det enklaste sättet att få in tillräcklig volym.",
        { groups: list(lowF.map((f) => gname(f.g))), n: FREQ_TARGET },
      ),
      src: ["schoenfeld2016", "schoenfeld2019", "pelland2024"],
    });
  // Personal target from the user's own time, and the trend against the 4 weeks before.
  const vt = volumeTarget(sessions, today, goal, minutes || 40, opts.weekGoal);
  const prevVol = new Map(weeklyVolume(sessions, addDay(today, -28), 4).muscles.map((v) => [v.g, v.perWeek]));
  for (const v of volume.muscles) {
    v.prev = prevVol.get(v.g) ?? 0;
    v.delta = v.perWeek - v.prev;
  }
  const lowV = volume.muscles.filter((v) => v.main && v.perWeek < vt.target - 0.5);
  if (hasData && lowV.length)
    notes.push({
      k: "warn",
      t: tx(
        "Under ditt mål på {t} tunga set i veckan: {groups}. Målet är vad {f} pass × {m} min räcker till; {lo}–{hi} set ger nära maximal tillväxt men kräver fler eller längre pass.",
        {
          groups: list(lowV.map((v) => tx(v.name).toLowerCase())),
          t: vt.target,
          f: fmt(vt.freq),
          m: vt.minutes,
          lo: G.band[0],
          hi: G.band[1],
        },
      ),
      src: goal === "health" ? ["rule"] : ["ralston2017", "pelland2024"],
    });
  if (hasData && volume.exercises >= 5 && volume.rirShare < 0.3)
    notes.push({
      k: "info",
      t: tx(
        'Logga "reps kvar" (RIR) när du loggar pass. Då vet coachen vilka set som var tunga på riktigt och kan öka snabbare när det känns lätt. För {goal}: sikta på {rir} reps kvar.',
        { goal: tx(G.label).toLowerCase(), rir: G.rir },
      ),
      src: ["robinson2024", "refalo2024"],
    });
  if (last4 < prev4 - 0.4)
    notes.push({
      k: "warn",
      t: tx("Färre pass: {a} per vecka senaste 4 veckorna mot {b} veckorna innan.", { a: fmt1(last4), b: fmt1(prev4) }),
      src: [],
    });
  else if (last4 > prev4 + 0.4)
    notes.push({
      k: "good",
      t: tx("Fler pass: {a} per vecka senaste 4 veckorna mot {b} innan.", { a: fmt1(last4), b: fmt1(prev4) }),
      src: [],
    });
  if (down.length)
    notes.push({
      k: "warn",
      t: tx("Tappat i {list}. Kolla sömn och återhämtning, eller kör ett par pass lite lättare.", {
        list: list(down.slice(0, 3).map((d) => d.n)),
      }),
      src: ["rule"],
    });
  if (flat.length >= 3)
    notes.push({
      k: "info",
      t: tx(
        "{n} övningar står still. Variera reps (t.ex. fler reps på lägre vikt) eller byt variant under några veckor.",
        { n: flat.length },
      ),
      src: ["plotkin2022", "rule"],
    });
  const upV = volume.muscles.filter((v) => v.main && v.delta >= 1).sort((a, b) => b.delta - a.delta);
  if (hasData && upV.length)
    notes.push({
      k: "good",
      t: tx("Mer volym än de 4 veckorna innan: {list}.", {
        list: list(upV.slice(0, 3).map((v) => `${tx(v.name).toLowerCase()} +${fmt1(v.delta)}`)),
      }),
      src: [],
    });
  if (prs.length)
    notes.push({
      k: "good",
      t: tx("Nya rekord senaste månaden: {list}.", { list: list(prs.slice(0, 3).map((p) => p.n)) }),
      src: [],
    });
  return {
    goal,
    G,
    minutes,
    mode,
    volTarget: vt,
    next,
    plan,
    up,
    flat,
    down,
    prs,
    neglected,
    weeks,
    last4,
    prev4,
    vol: volume.muscles.filter((v) => v.main || v.perWeek > 0),
    unknown: volume.unknown,
    rirShare: volume.rirShare,
    freq,
    notes,
  };
}

// ---- feedback on a saved session ----
// Compares each exercise with what the coach would have suggested that day from
// the history before it (so it works without a plan), and says what's next.
// status: pr (record) · beat · hit · close · under · new · done (no target to compare)
const addDay = (d, n) => new Date(Date.parse(d + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
export function sessionFeedback(sessions, sessionId, goal = "muscle") {
  const s = sessions.find((x) => x.id === sessionId);
  if (!s) return null;
  const before = sessions.filter((x) => x.id !== sessionId && (x.date < s.date || (x.date === s.date && x.id < s.id)));
  const histBefore = history(before);
  const histAfter = history([...before, s]);
  const items = [];
  for (const e of s.ex || []) {
    const sets = parseSets(e.s);
    if (!e.n || !sets.length) continue;
    const prev = histBefore.get(e.n);
    const nt = prev ? nextTarget(prev, s.date, goal, e.n) : null;
    const next = nextTarget(histAfter.get(e.n), addDay(s.date, 2), goal, e.n);
    const [lo] = repRange(e.n, goal);
    const weighted = sets.filter((x) => x.w > 0);
    const inRange = weighted.filter((x) => x.r >= lo);
    const ref = (inRange.length ? inRange : weighted).reduce(
      (a, b) => (!a || b.w > a.w || (b.w === a.w && b.r > a.r) ? b : a),
      null,
    );
    const bestE1 = weighted.length ? Math.max(...weighted.map(e1rm)) : 0;
    const prevBest = prev ? Math.max(0, ...prev.filter((x) => x.e1).map((x) => x.e1)) : 0;
    let status = "done",
      got = "",
      want = nt?.target || "";
    if (!prev) status = "new";
    else if (ref) {
      got = `${ref.r}@${fmt(ref.w)}`;
      const tg = parseSets(String(want).replace(/\s+x\d+$/, ""))[0];
      if (bestE1 > prevBest * 1.005 && prev.filter((x) => x.e1).length >= 3) status = "pr";
      else if (tg && tg.w > 0) {
        const te = e1rm(tg),
          ge = e1rm(ref);
        status =
          ref.w >= tg.w && ref.r >= tg.r ? (ge > te * 1.02 ? "beat" : "hit") : ge >= te * 0.95 ? "close" : "under";
      }
    } else {
      const reps = Math.max(0, ...sets.filter((x) => x.r && x.w == null).map((x) => x.r));
      const secs = Math.max(0, ...sets.filter((x) => x.t).map((x) => x.t));
      got = secs ? mmss(secs) : reps ? String(reps) : "";
      const tm = String(want).match(/^(\d+):(\d\d)/),
        tr = String(want).match(/^(\d+)$/);
      if (secs && tm) {
        const t = +tm[1] * 60 + +tm[2];
        status = secs > t ? "beat" : secs >= t ? "hit" : secs >= t - 15 ? "close" : "under";
      } else if (reps && tr) {
        const t = +tr[1];
        status = reps > t ? "beat" : reps >= t ? "hit" : reps >= t - 1 ? "close" : "under";
      }
    }
    const mu = musclesOf(e.n);
    items.push({
      n: e.n,
      s: e.s,
      r: e.r ?? null,
      status,
      got,
      want: want ? String(want).replace(/\s+x\d+$/, "") : "",
      next: String(next.target || "").replace(/\s+x\d+$/, ""),
      sets: sets.length,
      p: mu.p,
      sec: mu.s,
    });
  }
  const vol = {};
  for (const it of items) {
    const work = it.sets;
    for (const m of it.p) vol[m] = (vol[m] || 0) + work;
    for (const m of it.sec) if (!it.p.includes(m)) vol[m] = (vol[m] || 0) + work * 0.5;
  }
  const count = (k) => items.filter((x) => x.status === k).length;
  const records = count("pr"),
    beat = count("beat") + records,
    hit = count("hit"),
    under = count("under");
  const compared = items.filter((x) => !["new", "done"].includes(x.status)).length;
  const headline = records
    ? "pr"
    : compared && beat + hit >= compared * 0.75
      ? "strong"
      : compared && under > compared / 2
        ? "tough"
        : "solid";
  return {
    id: s.id,
    date: s.date,
    tag: effectiveTag(s),
    note: s.note || "",
    headline,
    records,
    totalSets: items.reduce((a, x) => a + x.sets, 0),
    minutes: Math.round(sessionMinutes(items.map((x) => ({ n: x.n, sets: x.sets, one: x.got })))),
    muscles: Object.entries(vol)
      .map(([m, v]) => ({ m, v: Math.round(v * 2) / 2 }))
      .sort((a, b) => b.v - a.v),
    items,
  };
}
