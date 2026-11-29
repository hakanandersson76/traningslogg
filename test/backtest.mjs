// Backtest of the progression rules on the logged sessions (data/sessions.json).
// For every exercise and every time it was done (except the first), it asks the coach
// what it would have suggested from the history before that day, and checks the log:
//   hit   – a set at the target weight (or heavier) with at least the target reps
//   easy  – beaten by 2+ reps at the target weight, or the target reps at a heavier weight
//   miss  – not reached
// Run: node test/backtest.mjs [goal]
import { readFile } from "node:fs/promises";
import { history, nextTarget } from "../public/coach.js";

const goal = process.argv[2] || "muscle";
const raw = JSON.parse(await readFile(new URL("../data/sessions.json", import.meta.url), "utf8")).sessions;
const sessions = raw.map((s) => ({
  id: s.id,
  date: s.date,
  tag: s.tag,
  ex: s.exercises.map((e) => ({ n: e.name, s: e.sets })),
}));
const hist = history(sessions);
const parseT = (t) => {
  const m = String(t).match(/^(\d+)@([\d.,]+)/);
  return m ? { r: +m[1], w: +m[2].replace(",", ".") } : null;
};

export function backtest(rule) {
  const out = { n: 0, hit: 0, easy: 0, miss: 0, byKind: {} };
  for (const [name, ents] of hist) {
    for (let i = 1; i < ents.length; i++) {
      const nt = nextTarget(ents.slice(0, i), ents[i].date, goal, name, { rule });
      const t = parseT(nt.target);
      if (!t || !t.w) continue;
      const sets = ents[i].sets.filter((x) => x.w > 0 && x.r);
      if (!sets.length) continue;
      const hit = sets.some((x) => x.w >= t.w - 1e-9 && x.r >= t.r);
      const easy = sets.some((x) => (Math.abs(x.w - t.w) < 1e-9 && x.r >= t.r + 2) || (x.w > t.w + 1e-9 && x.r >= t.r));
      out.n++;
      const k = (out.byKind[nt.kind] ||= { n: 0, hit: 0 });
      k.n++;
      if (hit) {
        out.hit++;
        k.hit++;
      } else out.miss++;
      if (easy) out.easy++;
    }
  }
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const pct = (a, b) => `${Math.round((100 * a) / b)} %`;
  for (const rule of ["each", "twice"]) {
    const r = backtest(rule);
    console.log(
      `${rule.padEnd(6)} n=${r.n}  hit ${pct(r.hit, r.n)}  miss ${pct(r.miss, r.n)}  beaten easily ${pct(r.easy, r.n)}`,
    );
    for (const [k, v] of Object.entries(r.byKind))
      console.log(`        ${k.padEnd(9)} ${v.n} suggestions, hit ${pct(v.hit, v.n)}`);
  }
}
