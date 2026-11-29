import { getLang, months, t as _ } from "../../i18n.js";
import { parseSets } from "../../parse.js";
import { S } from "../state.js";
import { exIndex } from "../data.js";
import { $, ds, e1rm, esc, fmt, mmss, nice, pd, topSet } from "../util.js";

export function renderProgress() {
  // A–Z in the app language's order (å, ä, ö last in Swedish), case-insensitive.
  const idx = exIndex();
  const names = [...idx.keys()].sort((a, b) =>
    a.localeCompare(b, getLang(), { sensitivity: "base" }),
  );
  if (!names.length) return `<p class="empty">${_("Inga pass än.")}</p>`;
  // Default: the exercise done most often.
  if (!S.progEx || !idx.has(S.progEx))
    S.progEx = names.includes("Bänkpress (incline)")
      ? "Bänkpress (incline)"
      : [...names].sort((a, b) => idx.get(b).length - idx.get(a).length)[0];
  const rows = idx.get(S.progEx).map((e) => {
    const s = parseSets(e.s);
    const t = topSet(s);
    return {
      ...e,
      t,
      e1: e1rm(t),
      bw: s
        .filter((x) => x.r && x.w == null)
        .reduce((a, x) => Math.max(a, x.r), 0),
      tm: s.filter((x) => x.t).reduce((a, x) => Math.max(a, x.t), 0),
    };
  });
  const wt = rows.filter((r) => r.t);
  const first = wt[0],
    last = wt[wt.length - 1];
  const best = wt.reduce(
    (a, r) =>
      !a || r.t.w > a.t.w || (r.t.w === a.t.w && r.t.r > a.t.r) ? r : a,
    null,
  );
  let h = `<div class="row"><div style="flex:1 1 18em"><label for="pex">${_("Övning")}</label><select id="pex">${names.map((n) => `<option ${n === S.progEx ? "selected" : ""}>${esc(n)} (${idx.get(n).length})</option>`).join("")}</select></div></div>`;
  if (wt.length) {
    const ch = last.t.w - first.t.w;
    h += `<div class="prog"><div><b>${last.t.r}@${fmt(last.t.w)}</b><span class="muted">${_("Senaste toppset, {d}", { d: nice(last.date) })}</span></div><div><b>${best.t.r}@${fmt(best.t.w)}</b><span class="muted">${_("Bästa, {d}", { d: nice(best.date) })}</span></div><div><b>${ch >= 0 ? "+" : "−"}${fmt(Math.abs(ch))} kg</b><span class="muted">${_("Sedan {d}", { d: nice(first.date) })}</span></div><div><b>${fmt(Math.round(last.e1 * 10) / 10)} kg</b><span class="muted">${_("Beräknat 1RM (Epley)")}</span></div></div>
    <h3 style="font-size:22px">${_("Toppset per pass")}${wt.length > 1 ? (ch > 0 ? _(": uppåt") : ch < 0 ? _(": nedåt") : _(": stilla")) : ""}</h3><div class="fig" id="chart"><svg id="csvg"></svg></div>`;
  } else {
    const b = rows.reduce((a, r) => Math.max(a, r.bw), 0),
      t = rows.reduce((a, r) => Math.max(a, r.tm), 0);
    h += `<div class="prog"><div><b>${t ? mmss(t) : b}</b><span class="muted">${t ? _("Bästa tid") : _("Bästa reps")}</span></div><div><b>${rows.length}</b><span class="muted">${_("Pass")}</span></div></div>`;
  }
  h += `<div class="scroll"><table><thead><tr><th>${_("Datum")}</th><th>${_("Set")}</th><th style="text-align:right">${_("Topp")}</th><th style="text-align:right">1RM</th></tr></thead><tbody>${[
    ...rows,
  ]
    .reverse()
    .map(
      (r) =>
        `<tr><td style="white-space:nowrap">${nice(r.date)}</td><td>${esc(r.s)}</td><td class="n">${r.t ? `${r.t.r}@${fmt(r.t.w)}` : r.tm ? mmss(r.tm) : r.bw || "–"}</td><td class="n">${r.e1 ? fmt(Math.round(r.e1)) : "–"}</td></tr>`,
    )
    .join("")}</tbody></table></div>`;
  setTimeout(() => drawChart(wt), 0);
  return h;
}
export function drawChart(wt) {
  const s = $("csvg");
  if (!s || wt.length < 1) return;
  const draw = () => {
    const W = s.clientWidth,
      H = s.clientHeight;
    if (!W) return;
    const m = { l: 44, r: 58, t: 14, b: 28 };
    const t0 = pd(wt[0].date).getTime(),
      t1 = Math.max(pd(wt[wt.length - 1].date).getTime(), t0 + 864e5 * 7);
    const vals = wt.flatMap((r) => [r.t.w, r.e1 || r.t.w]);
    let lo = Math.min(...vals),
      hi = Math.max(...vals);
    const pd2 = (hi - lo) * 0.12 || 5;
    lo = Math.max(lo < 0 ? lo - pd2 : 0, lo - pd2);
    hi += pd2;
    const X = (d) =>
        m.l + ((pd(d).getTime() - t0) / (t1 - t0)) * (W - m.l - m.r),
      Y = (v) => m.t + ((hi - v) / (hi - lo)) * (H - m.t - m.b);
    const stp =
      [1, 2.5, 5, 10, 20, 25, 50].find((k) => (hi - lo) / k <= 5) || 100;
    let g = "";
    for (let v = Math.ceil(lo / stp) * stp; v <= hi; v += stp)
      g += `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="${m.l - 8}" y="${Y(v) + 4}" text-anchor="end">${fmt(v)}</text>`;
    const d0 = pd(wt[0].date);
    let mo = new Date(Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth() + 1, 1)),
      k = 0;
    while (mo.getTime() <= t1) {
      if (W >= 520 || k % 2 === 0)
        g += `<text x="${X(ds(mo))}" y="${H - 8}" text-anchor="middle">${months()[mo.getUTCMonth()]}</text>`;
      mo = new Date(Date.UTC(mo.getUTCFullYear(), mo.getUTCMonth() + 1, 1));
      k++;
    }
    const e = wt.filter((r) => r.e1);
    const ln = (a, f) =>
      a
        .map(
          (r, i) =>
            `${i ? "L" : "M"}${X(r.date).toFixed(1)},${Y(f(r)).toFixed(1)}`,
        )
        .join("");
    g += `<path d="${ln(e, (r) => r.e1)}" fill="none" stroke="var(--soft)" stroke-width="1.5" stroke-dasharray="4 4"/>`;
    g += `<path d="${ln(wt, (r) => r.t.w)}" fill="none" stroke="var(--red)" stroke-width="2.5" stroke-linejoin="round"/>`;
    g += wt
      .map(
        (r) =>
          `<circle cx="${X(r.date)}" cy="${Y(r.t.w)}" r="4" fill="var(--red)"><title>${nice(r.date)}: ${r.t.r}@${fmt(r.t.w)}</title></circle>`,
      )
      .join("");
    const L = wt[wt.length - 1];
    g += `<text x="${X(L.date) + 8}" y="${Y(L.t.w) + 4}" style="fill:var(--red);font-weight:600">${_("Toppset")}</text>`;
    if (L.e1)
      g += `<text x="${X(L.date) + 8}" y="${Y(L.e1) + (Math.abs(Y(L.e1) - Y(L.t.w)) < 16 ? -12 : 4)}">1RM</text>`;
    s.innerHTML = g;
  };
  if (S.ro) S.ro.disconnect();
  S.ro = new ResizeObserver(draw);
  S.ro.observe(s);
  draw();
}
