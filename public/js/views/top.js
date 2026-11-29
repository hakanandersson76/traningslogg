import { months, t as _, tagName, tagShort, weekdays } from "../../i18n.js";
import { S } from "../state.js";
import { $, TAGS, TODAY, addD, esc, fmt, monday, nice, pd } from "../util.js";

export function renderTop() {
  const y = S.sessions.filter((s) => s.date.startsWith(TODAY.slice(0, 4)));
  const m = S.sessions.filter((s) => s.date.startsWith(TODAY.slice(0, 7)));
  const from = addD(TODAY, -56);
  const w8 =
    S.sessions.filter((s) => s.date > from && s.date <= TODAY).length / 8;
  const last = [...S.sessions].sort((a, b) => (a.date < b.date ? 1 : -1))[0];
  const since = last ? Math.round((pd(TODAY) - pd(last.date)) / 864e5) : null;
  $("stats").innerHTML = [
    [y.length, _("pass {year}", { year: TODAY.slice(0, 4) })],
    [
      m.length,
      _("pass i {month}", { month: months()[pd(TODAY).getUTCMonth()] }),
    ],
    [fmt(Math.round(w8 * 10) / 10), _("pass/vecka, 8 v")],
    [
      since == null ? "–" : since === 0 ? _("Idag") : _("{n} d", { n: since }),
      _("sedan senaste"),
    ],
  ]
    .map(([b, s]) => `<div class="stat"><b>${b}</b><span>${s}</span></div>`)
    .join("");
  const first = S.sessions.length
    ? [...S.sessions].map((s) => s.date).sort()[0]
    : TODAY;
  const start = monday(
    first < `${TODAY.slice(0, 4)}-01-01` ? first : `${TODAY.slice(0, 4)}-01-01`,
  );
  const end = addD(monday(TODAY), 20);
  const byD = {};
  for (const s of S.sessions) (byD[s.date] = byD[s.date] || []).push(s);
  const pl = {};
  for (const p of S.plans) if (!p.done) pl[p.date] = p;
  const C = 15,
    G = 3,
    L = 34,
    T = 20;
  const weeks = Math.round((pd(end) - pd(start)) / 864e5 / 7) + 1;
  let out = "",
    lastM = -1;
  for (let w = 0; w < weeks; w++) {
    const ws = addD(start, w * 7);
    const x = L + w * (C + G);
    const mo = pd(addD(ws, 6)).getUTCMonth();
    if (mo !== lastM) {
      out += `<text x="${x}" y="13">${months()[mo]}</text>`;
      lastM = mo;
    }
    for (let d = 0; d < 7; d++) {
      const day = addD(ws, d);
      const y0 = T + d * (C + G);
      const s = byD[day];
      if (s) {
        const k = TAGS[s[0].tag] ? s[0].tag : "";
        out += `<rect x="${x}" y="${y0}" width="${C}" height="${C}" rx="3" fill="var(--${TAGS[k][1]})" data-go="${day}"><title>${nice(day)}: ${esc(s.map((z) => tagName(z.tag)).join(", "))}</title></rect>`;
      } else if (pl[day]) {
        const k = TAGS[pl[day].tag] ? pl[day].tag : "";
        out += `<rect x="${x + 1}" y="${y0 + 1}" width="${C - 2}" height="${C - 2}" rx="3" fill="none" stroke="var(--${TAGS[k][1]})" stroke-width="2" data-go="${day}"><title>${_("Planerat")} ${nice(day)}</title></rect>`;
      } else
        out += `<rect x="${x}" y="${y0}" width="${C}" height="${C}" rx="3" fill="${day > TODAY ? "#1f2023" : "var(--rub2)"}" data-go="${day}"/>`;
      if (day === TODAY)
        out += `<rect x="${x - 1.5}" y="${y0 - 1.5}" width="${C + 3}" height="${C + 3}" rx="4" fill="none" stroke="#fff" stroke-width="1.5"/>`;
    }
  }
  for (const d of [0, 2, 4, 6])
    out += `<text x="0" y="${T + d * (C + G) + 12}">${weekdays()[d]}</text>`;
  const W = L + weeks * (C + G),
    H = T + 7 * (C + G);
  $("gw").innerHTML =
    `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${_("Träningsdagar i år")}">${out}</svg>`;
  $("gw").scrollLeft = $("gw").scrollWidth;
  $("legend").innerHTML =
    ["ÖK", "NK", "HK"]
      .map(
        (t) =>
          `<span><i style="background:var(--${TAGS[t][1]})"></i>${tagShort(t)} ${tagName(t)}</span>`,
      )
      .join("") +
    `<span><i style="border:2px solid #b9bcc2"></i>${_("Planerat")}</span>`;
}
