// Insikter: the detailed view of how training is going. Pure functions on the
// sessions (no DOM), used by the Insikter tab and by the Worker for the AI facts.
// The numbers here are rule-based; the AI only explains and prioritises them.
import {
  abTemplates,
  e1rm,
  effectiveTag,
  history,
  isCompound,
  sessionFeedback,
  sessionMinutes,
  volumeTarget,
  weeklyVolume,
} from "./coach.js";
import { MAIN } from "./muscles.js";
import { parseSets } from "./parse.js";

const pd = (s) => new Date(s + "T00:00:00Z");
const addDays = (s, n) => new Date(pd(s).getTime() + n * 864e5).toISOString().slice(0, 10);
const daysBetween = (a, b) => Math.round((pd(b) - pd(a)) / 864e5);
export const mondayOf = (s) => addDays(s, -((pd(s).getUTCDay() + 6) % 7));
const r1 = (x) => Math.round(x * 10) / 10;
const norm = (n) => String(n).toLowerCase().replace(/\s+/g, " ").trim();

// Working sets of one exercise: sets at ≥80 % of that day's top weight, plus
// bodyweight and timed sets (same rule as the coach's volume count).
function workSets(sets) {
  const top = Math.max(0, ...sets.map((x) => x.w || 0));
  return sets.filter((x) => (x.w > 0 ? x.w >= top * 0.8 : x.r || x.t));
}
// Totals for a group of sessions: workouts, working sets, tonnes lifted (reps × kg).
export function totals(list) {
  let sets = 0,
    kg = 0;
  for (const s of list)
    for (const e of s.ex || []) {
      const ps = parseSets(e.s);
      sets += workSets(ps).length;
      for (const x of ps) if (x.w > 0 && x.r) kg += x.w * x.r;
    }
  return { sessions: list.length, sets, tonnes: r1(kg / 1000) };
}
// Target hit rate from the coach's own per-session comparison (sessionFeedback):
// record/above/on target count as hit; close/under as miss; new exercises are left out.
export function hitStats(sessions, list, goal = "muscle") {
  let hit = 0,
    n = 0;
  for (const s of list) {
    const f = sessionFeedback(sessions, s.id, goal);
    for (const i of f?.items || []) {
      if (!["pr", "beat", "hit", "close", "under"].includes(i.status)) continue;
      n++;
      if (["pr", "beat", "hit"].includes(i.status)) hit++;
    }
  }
  return { hit, n, rate: n ? hit / n : null };
}

// ---- weekly review: this week so far, last week, and the 4 weeks before ----
export function weeklyReview(sessions, today, goal = "muscle") {
  const mon = mondayOf(today);
  const inRange = (a, b) => sessions.filter((s) => s.date >= a && s.date < b);
  const thisW = inRange(mon, addDays(today, 1));
  const lastW = inRange(addDays(mon, -7), mon);
  const prev4 = inRange(addDays(mon, -35), addDays(mon, -7));
  const t = totals(thisW),
    l = totals(lastW),
    p = totals(prev4);
  const avg = { sessions: r1(p.sessions / 4), sets: r1(p.sets / 4), tonnes: r1(p.tonnes / 4) };
  return {
    weekStart: mon,
    daysIn: daysBetween(mon, today) + 1,
    thisWeek: { ...t, hit: hitStats(sessions, thisW, goal) },
    lastWeek: { ...l, hit: hitStats(sessions, lastW, goal) },
    avg4: { ...avg, hit: hitStats(sessions, prev4, goal) },
  };
}

// Hit rate and workouts per week for the last `weeks` weeks (oldest first).
export function weeklySeries(sessions, today, goal = "muscle", weeks = 12) {
  const mon = mondayOf(today);
  const out = [];
  for (let i = weeks - 1; i >= 0; i--) {
    const a = addDays(mon, -7 * i),
      b = addDays(a, 7);
    const list = sessions.filter((s) => s.date >= a && s.date < b && s.date <= today);
    const h = hitStats(sessions, list, goal);
    out.push({ start: a, sessions: list.length, ...totals(list), hitRate: h.rate, hitN: h.n });
  }
  return out;
}

// ---- strength trend per key lift ----
// Key lifts: the most-done weighted exercises (4+ times in the last 16 weeks).
// Each point is that day's best estimated 1RM (Epley, reps capped at 12). The trend
// is a least-squares line over the last 12 weeks, as % per month of the average.
export function strengthTrends(sessions, today, max = 6) {
  const hist = history(sessions.filter((s) => s.date <= today));
  const out = [];
  for (const [n, ents] of hist) {
    const recent = ents.filter((e) => daysBetween(e.date, today) <= 112);
    const pts = ents
      .filter((e) => daysBetween(e.date, today) <= 84)
      .map((e) => {
        const best = Math.max(0, ...(e.sets || []).map((x) => e1rm(x) || 0));
        return best ? { date: e.date, v: Math.round(best * 10) / 10 } : null;
      })
      .filter(Boolean);
    if (recent.length < 4 || pts.length < 3) continue;
    const xs = pts.map((p) => daysBetween(pts[0].date, p.date)),
      ys = pts.map((p) => p.v);
    const mx = xs.reduce((a, b) => a + b, 0) / xs.length,
      my = ys.reduce((a, b) => a + b, 0) / ys.length;
    const sxx = xs.reduce((a, x) => a + (x - mx) ** 2, 0);
    const slope = sxx ? xs.reduce((a, x, i) => a + (x - mx) * (ys[i] - my), 0) / sxx : 0;
    const pctMonth = my ? (slope * 30) / my : 0;
    out.push({
      n,
      count: recent.length,
      points: pts,
      first: pts[0].v,
      last: pts.at(-1).v,
      pctMonth: Math.round(pctMonth * 1000) / 1000,
      status: pctMonth > 0.01 ? "up" : pctMonth < -0.01 ? "down" : "flat",
    });
  }
  // Compound lifts first (they carry most of the strength), then the most-done ones.
  return out
    .sort((a, b) => +isCompound(b.n) - +isCompound(a.n) || b.count - a.count || a.n.localeCompare(b.n, "sv"))
    .slice(0, max)
    .map((x) => ({ ...x, compound: isCompound(x.n) }));
}

// ---- volume heatmap: hard sets per muscle and week, against the personal target ----
export function volumeHeatmap(sessions, today, goal = "muscle", minutes = 40, weeks = 8, weekGoal = 2) {
  const mon = mondayOf(today);
  const cols = [];
  for (let i = weeks - 1; i >= 0; i--) {
    const start = addDays(mon, -7 * i);
    const end = i === 0 ? today : addDays(start, 6);
    const v = weeklyVolume(
      sessions.filter((s) => s.date >= start && s.date <= end),
      end,
      1,
    );
    cols.push({ start, partial: i === 0, vol: Object.fromEntries(v.muscles.map((m) => [m.g, r1(m.perWeek)])) });
  }
  const target = volumeTarget(sessions, today, goal, minutes, weekGoal).target;
  return { target, muscles: MAIN, weeks: cols };
}

// ---- consistency ----
// Which full body variant a session was: the template it shares more exercises with.
export function abOf(sessions, s) {
  if (effectiveTag(s) !== "HK") return "";
  const t = abTemplates(history(sessions.filter((x) => x.date < s.date)), s.date);
  const names = new Set((s.ex || []).map((e) => norm(e.n)));
  const ov = (v) => t[v].filter((x) => names.has(norm(x.n))).length;
  const a = ov("A"),
    b = ov("B");
  return a === b ? "" : a > b ? "A" : "B";
}
// Estimated minutes of a logged session (same rule of thumb as the coach's planning).
export const loggedMinutes = (s) =>
  Math.round(
    sessionMinutes((s.ex || []).map((e) => ({ n: e.n, sets: parseSets(e.s).length, one: e.s })).filter((x) => x.sets)),
  );
export function consistency(sessions, today, minutes = 40) {
  const from = addDays(today, -55);
  const recent = sessions.filter((s) => s.date >= from && s.date <= today);
  const types = { HK: 0, ÖK: 0, NK: 0, A: 0, B: 0 };
  for (const s of recent) {
    const t = effectiveTag(s);
    if (t) types[t] = (types[t] || 0) + 1;
    const v = abOf(sessions, s);
    if (v) types[v]++;
  }
  const mins = recent.map(loggedMinutes).filter((m) => m > 0);
  const avgMin = mins.length ? Math.round(mins.reduce((a, b) => a + b, 0) / mins.length) : null;
  return { perWeek: r1(recent.length / 8), types, avgMin, planned: minutes };
}

// ---- experiment check: how the week went for what the AI suggested trying ----
// exp: {kind: "extra_set"|"add_exercise"|"deload", muscle?, exercise?}, from: date it started.
export function experimentCheck(sessions, exp, from, today) {
  if (!exp || !exp.kind || !from) return null;
  const before = sessions.filter((s) => s.date < from && daysBetween(s.date, from) <= 28);
  const after = sessions.filter((s) => s.date >= from && s.date <= today);
  const days = Math.max(1, daysBetween(from, today) + 1);
  const out = { kind: exp.kind, sessionsAfter: after.length, days };
  if (exp.muscle) {
    const vb = weeklyVolume(before, addDays(from, -1), 4).muscles.find((m) => m.g === exp.muscle);
    const va = weeklyVolume(after, today, Math.max(1, Math.ceil(days / 7))).muscles.find((m) => m.g === exp.muscle);
    out.muscle = exp.muscle;
    out.setsPerWeekBefore = r1(vb?.perWeek || 0);
    out.setsPerWeekAfter = r1(va?.perWeek || 0);
  }
  if (exp.exercise) {
    const best = (list) =>
      Math.max(
        0,
        ...list.flatMap((s) =>
          (s.ex || [])
            .filter((e) => norm(e.n) === norm(exp.exercise))
            .flatMap((e) => parseSets(e.s).map((x) => e1rm(x) || 0)),
        ),
      );
    out.exercise = exp.exercise;
    out.e1rmBefore = r1(best(before)) || null;
    out.e1rmAfter = r1(best(after)) || null;
  }
  out.hitBefore = hitStats(sessions, before).rate;
  out.hitAfter = hitStats(sessions, after).rate;
  return out;
}

// ---- month summary numbers (for the AI monthly summary) ----
export function monthStats(sessions, month) {
  const list = sessions.filter((s) => s.date.slice(0, 7) === month);
  const prevMonth = (() => {
    const d = pd(month + "-01");
    d.setUTCMonth(d.getUTCMonth() - 1);
    return d.toISOString().slice(0, 7);
  })();
  const prev = sessions.filter((s) => s.date.slice(0, 7) === prevMonth);
  const end = addDays(addDays(month + "-01", 32).slice(0, 7) + "-01", -1);
  return {
    month,
    ...totals(list),
    hit: hitStats(sessions, list),
    previous: { month: prevMonth, ...totals(prev) },
    trends: strengthTrends(sessions, end).map((t) => ({
      n: t.n,
      pct_per_month: Math.round(t.pctMonth * 100),
      status: t.status,
    })),
  };
}
