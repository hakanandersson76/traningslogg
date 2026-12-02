// Local tests: run the Worker against a fake D1 (node:sqlite) and check the API,
// accounts, the migration from the single-user database, the parser and the coach.
// Usage: npm test   (or: node --experimental-sqlite test/run.mjs [--serve PORT [--empty]])
import { DatabaseSync } from "node:sqlite";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join } from "node:path";
import worker from "../src/worker.js";
import { _resetForTests } from "../src/schema.js";
import { hashPassword } from "../src/auth.js";
import { parseSessionText, parseSets } from "../public/parse.js";
import { coachReport, splitMode, abTemplates, abVariant, nextType, nextTarget, history, groupOf, effectiveTag, isCompound, SOURCES, weeklyVolume, allocSets, proposeSession, sessionMinutes, sessionFeedback, volumeTarget } from "../public/coach.js";
import { setLang, detectLang, t as tr, tn, fmtNum, LANGS, _dicts } from "../public/i18n.js";
import { collectKeys } from "./i18n-keys.mjs";
import { homeStats } from "../public/home.js";
import { musclesOf as _mo } from "../public/muscles.js";
const musclesOf0 = (n) => _mo(n).p[0];

class Stmt {
  constructor(db, sql, args = []) { this.db = db; this.sql = sql; this.args = args; }
  bind(...args) { return new Stmt(this.db, this.sql, args); }
  _p() { return this.db.prepare(this.sql); }
  async all() { return { results: this._p().all(...this.args) }; }
  async first() { return this._p().get(...this.args) ?? null; }
  async run() { this._p().run(...this.args); return { success: true }; }
  _sync() { const p = this._p(); return /^\s*select/i.test(this.sql) ? { results: p.all(...this.args) } : (p.run(...this.args), { results: [] }); }
}
class FakeD1 {
  constructor() { this.db = new DatabaseSync(":memory:"); this.count = 0; }
  prepare(sql) { return new Stmt(this.db, sql); }
  async batch(stmts) {
    this.count += stmts.length;
    this.db.exec("BEGIN");
    try { const r = stmts.map((s) => s._sync()); this.db.exec("COMMIT"); return r; }
    catch (e) { this.db.exec("ROLLBACK"); throw e; }
  }
}

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css; charset=utf-8", ".png": "image/png", ".webmanifest": "application/manifest+json" };
const ASSETS = {
  async fetch(req) {
    const p = new URL(req.url).pathname;
    const f = join("public", p === "/" ? "index.html" : p);
    try { return new Response(await readFile(f), { headers: { "content-type": TYPES[extname(f)] || "application/octet-stream" } }); }
    catch { return new Response("not found", { status: 404 }); }
  },
};

const ADMIN_PW = "Test-admin-Lösen#2026";
const env = {
  DB: new FakeD1(), ASSETS,
  ADMIN_EMAIL: "Admin@Example.com", ADMIN_FIRST_NAME: "Håkan", ADMIN_LAST_NAME: "Andersson",
  ADMIN_PASSWORD_HASH: await hashPassword(ADMIN_PW),
};
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exitCode = 1; } else console.log("ok  ", m); };

// A tiny browser: keeps the session cookie per client.
function client() {
  let cookie = "";
  return async (path, opt = {}) => {
    const headers = { "content-type": "application/json", ...(cookie ? { cookie } : {}), ...(opt.headers || {}) };
    const r = await worker.fetch(new Request("https://app.test" + path, { ...opt, headers, redirect: "manual" }), env);
    const sc = r.headers.get("set-cookie");
    if (sc) cookie = /Max-Age=0/.test(sc) ? "" : sc.split(";")[0];
    const ct = r.headers.get("content-type") || "";
    return { status: r.status, body: ct.includes("json") ? await r.json() : null, location: r.headers.get("location") };
  };
}
const post = (c, p, b) => c(p, { method: "POST", body: JSON.stringify(b) });
const put = (c, p, b) => c(p, { method: "PUT", body: JSON.stringify(b) });
const lastLink = (kind) => env.DB.db.prepare("SELECT link FROM outbox WHERE kind = ? ORDER BY id DESC LIMIT 1").get(kind)?.link;
const pathOf = (link) => link.replace("https://app.test", "");

// ---- 1. Migration: the live database (single user, no accounts) ----
{
  const old = env.DB.db;
  old.exec(`CREATE TABLE sessions ( id TEXT PRIMARY KEY, date TEXT NOT NULL, tag TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '', updated_at TEXT NOT NULL DEFAULT (datetime('now')) );
    CREATE TABLE exercises ( session_id TEXT NOT NULL, pos INTEGER NOT NULL, name TEXT NOT NULL, sets_text TEXT NOT NULL DEFAULT '', PRIMARY KEY (session_id, pos) );
    CREATE TABLE sets ( session_id TEXT NOT NULL, ex_pos INTEGER NOT NULL, pos INTEGER NOT NULL, reps REAL, weight_kg REAL, weight_label TEXT, seconds INTEGER, PRIMARY KEY (session_id, ex_pos, pos) );
    CREATE TABLE plans ( date TEXT PRIMARY KEY, tag TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '', done_session_id TEXT );
    CREATE TABLE plan_exercises ( plan_date TEXT NOT NULL, pos INTEGER NOT NULL, name TEXT NOT NULL, target TEXT NOT NULL DEFAULT '', PRIMARY KEY (plan_date, pos) );
    CREATE TABLE runs ( id TEXT PRIMARY KEY, start_time TEXT NOT NULL, distance_m REAL, duration_s INTEGER, avg_hr INTEGER, source TEXT NOT NULL DEFAULT 'garmin' );`);
  const seed = JSON.parse(await readFile("data/sessions.json", "utf8")).sessions;
  const ins = old.prepare("INSERT INTO sessions (id, date, tag, note) VALUES (?, ?, ?, ?)");
  const insE = old.prepare("INSERT INTO exercises (session_id, pos, name, sets_text) VALUES (?, ?, ?, ?)");
  for (const s of seed) { ins.run(s.id, s.date, s.tag, s.note); s.exercises.forEach((e, i) => insE.run(s.id, i, e.name, e.sets)); }
  old.exec("INSERT INTO plans VALUES ('2026-11-24','ÖK','',NULL); INSERT INTO plan_exercises VALUES ('2026-11-24',0,'Kabelrodd','7@33,5');");
}
const admin = client();
assert((await admin("/api/data")).status === 401, "data requires login");
let r = await post(admin, "/api/auth/login", { email: "admin@example.com", password: "wrong-password-123" });
assert(r.status === 401 && !r.body.user, "wrong password refused");
r = await post(admin, "/api/auth/login", { email: " ADMIN@example.com ", password: ADMIN_PW });
assert(r.status === 200 && r.body.user.role === "admin" && r.body.user.firstName === "Håkan" && r.body.user.tasks.total === 0, "admin bootstrapped from settings and can log in");
let d = (await admin("/api/data")).body;
assert(d.sessions.length === 88 && d.plans.length === 1 && d.plans[0].ex[0].n === "Kabelrodd", "migration: existing 88 sessions and plan now belong to admin");
const stored = env.DB.db.prepare("SELECT pw_hash FROM users").get().pw_hash;
assert(stored.startsWith("pbkdf2$100000$") && !stored.includes(ADMIN_PW), "password stored only as PBKDF2 hash");

// ---- 2. Registration and approval by admin ----
const anna = client();
r = await post(anna, "/api/auth/register", { email: "anna@example.com", password: "kort", firstName: "Anna", lastName: "Berg" });
assert(r.status === 400 && /12 tecken/.test(r.body.error), "weak password refused (length)");
r = await post(anna, "/api/auth/register", { email: "anna@example.com", password: "annaberg-Hej123!", firstName: "Anna", lastName: "Berg" });
assert(r.status === 400 && /namn/.test(r.body.error), "password containing the name refused");
r = await post(anna, "/api/auth/register", { email: "anna@example.com", password: "Gröna-Hästar-91", firstName: "Anna", lastName: "Berg" });
assert(r.status === 200 && /godkänner/.test(r.body.message), "registration accepted, waiting for approval");
r = await post(anna, "/api/auth/login", { email: "anna@example.com", password: "Gröna-Hästar-91" });
assert(r.status === 401 && r.body.status === "pending", "cannot log in before approval");
r = await post(anna, "/api/auth/login", { email: "anna@example.com", password: "wrong-Pass-1234" });
assert(r.status === 401 && !r.body.status, "status not revealed with a wrong password");
r = await admin("/api/me");
assert(r.body.user.tasks.pending === 1 && r.body.user.tasks.total === 1, "admin sees 1 task: account to approve");
r = await post(client(), "/api/auth/register", { email: "anna@example.com", password: "Andra-Lösen-77x", firstName: "X", lastName: "Y" });
assert(r.status === 200 && env.DB.db.prepare("SELECT COUNT(*) n FROM users").get().n === 2, "duplicate email: same answer, no new account");
let users = (await admin("/api/admin/users")).body.users;
const annaId = users.find((u) => u.email === "anna@example.com").id;
assert(users[0].id === annaId, "pending accounts listed first");
r = await post(admin, `/api/admin/users/${annaId}/approve`, {});
assert(r.status === 200, "admin approves");
r = await post(anna, "/api/auth/login", { email: "anna@example.com", password: "Gröna-Hästar-91" });
assert(r.status === 200 && r.body.user.role === "user" && !r.body.user.tasks, "approved user logs in (no admin tasks)");
assert((await anna("/api/data")).body.sessions.length === 0, "new user sees no one else's data");
assert((await admin("/api/me")).body.user.tasks.total === 0, "no admin tasks left");
// reject a pending registration
await post(client(), "/api/auth/register", { email: "spam@example.com", password: "Gul-Ko-Hoppar-9", firstName: "S", lastName: "P" });
const spamId = (await admin("/api/admin/users")).body.users.find((u) => u.email === "spam@example.com").id;
r = await post(admin, `/api/admin/users/${spamId}/reject`, {});
assert(r.status === 200 && !env.DB.db.prepare("SELECT 1 FROM users WHERE id = ?").get(spamId), "admin rejects (deletes) a pending registration");
assert((await post(admin, `/api/admin/users/${annaId}/reject`, {})).status === 400, "cannot reject an active account");

// ---- 3. Data is private per user ----
r = await put(anna, "/api/sessions/2026-11-23-a", { date: "2026-11-23", tag: "NK", note: "", ex: [{ n: "Squats", s: "8@60" }] });
assert(r.status === 200 && (await anna("/api/data")).body.sessions.length === 1, "user saves own session");
assert((await admin("/api/data")).body.sessions.length === 88, "admin does not see Anna's session");
r = await put(anna, "/api/sessions/2026-01-02-00", { date: "2026-01-02", tag: "", note: "", ex: [{ n: "X", s: "1@1" }] });
assert(r.status === 404, "cannot overwrite another user's session");
r = await anna("/api/sessions/2026-01-02-00", { method: "DELETE" });
assert(r.status === 404 && (await admin("/api/data")).body.sessions.length === 88, "cannot delete another user's session");
await put(anna, "/api/plans/2026-11-24", { tag: "HK", note: "", ex: [{ n: "Squats", s: "9@60" }], done: null });
d = (await admin("/api/data")).body;
assert(d.plans[0].tag === "ÖK" && (await anna("/api/data")).body.plans[0].tag === "HK", "plans on the same date are separate per user");
assert((await post(anna, "/api/import", {})).status === 403, "only admin may import");

// ---- 3b. Effort (RIR) and training goal ----
r = await put(anna, "/api/sessions/2026-11-25-r", { date: "2026-11-25", tag: "ÖK", note: "", ex: [{ n: "Bänkpress", s: "8@60", r: 2 }, { n: "Rodd", s: "10@50", r: 9 }, { n: "Dips", s: "10", r: "x" }] });
const rs = (await anna("/api/data")).body.sessions.find((s) => s.id === "2026-11-25-r");
assert(rs.ex[0].r === 2 && rs.ex[1].r === 5 && rs.ex[2].r === undefined, "RIR stored, clamped to 0–5, invalid ignored");
assert((await anna("/api/me")).body.user.goal === "muscle", "default goal is muscle");
r = await put(anna, "/api/account/goal", { goal: "strength" });
assert(r.status === 200 && r.body.user.goal === "strength" && (await anna("/api/me")).body.user.goal === "strength", "goal can be changed");
assert((await put(anna, "/api/account/goal", { goal: "bulk" })).status === 400, "unknown goal refused");
await anna("/api/sessions/2026-11-25-r", { method: "DELETE" });
// AI muscle suggestions: fake Anthropic API, cost log, cache, caps
{
  assert((await post(anna, "/api/ai/muscles", { names: ["Konstig maskin"] })).status === 503 && (await anna("/api/me")).body.ai === false, "ai: off without an API key");
  const realFetch = globalThis.fetch;
  let calls = 0, sent = null;
  globalThis.fetch = async (url, opt) => {
    if (!String(url).startsWith("https://api.anthropic.com/")) return realFetch(url, opt);
    calls++; sent = { headers: opt.headers, body: JSON.parse(opt.body) };
    const names = sent.body.messages[0].content.split("\n").map((l) => l.replace(/^- /, ""));
    const results = names.map((n) => /gurka/i.test(n) ? { name: n, p: [], s: [] } : { name: n, p: ["rygg", "vingar"], s: ["biceps", "rygg"], c: true });
    return new Response(JSON.stringify({ content: [{ type: "text", text: "Here: " + JSON.stringify({ results }) }], usage: { input_tokens: 400000, output_tokens: 200000 } }), { status: 200, headers: { "content-type": "application/json" } });
  };
  Object.assign(env, { ANTHROPIC_API_KEY: "test-key", AI_USER_CAP_SEK: "2", AI_TOTAL_CAP_SEK: "4" });
  assert((await anna("/api/me")).body.ai === true, "ai: on with an API key");
  r = await post(anna, "/api/ai/muscles", { names: ["Konstig maskin", "Gurka"] });
  const g = r.body.suggestions["Konstig maskin"];
  assert(r.status === 200 && JSON.stringify(g.p) === '["rygg"]' && JSON.stringify(g.s) === '["biceps"]' && g.c === true && !r.body.suggestions["Gurka"], "ai: suggestions validated (unknown muscle ids and duplicates dropped, no guess left out)");
  assert(sent.headers["x-api-key"] === "test-key" && sent.body.model === "claude-haiku-5-5", "ai: calls the API with the key and the small model");
  // 400k in × 0,10 + 200k out × 0,50 USD per million = 0,14 USD × 11 = 1,54 kr
  const log = env.DB.db.prepare("SELECT SUM(cost_sek) AS s, COUNT(*) AS n FROM ai_usage").get();
  assert(Math.abs(log.s - 1.54) < 1e-9 && log.n === 1 && Math.abs(r.body.spentSek - 1.54) < 1e-9, "ai: cost logged in kronor");
  r = await post(anna, "/api/ai/muscles", { names: ["konstig  MASKIN"] });
  assert(calls === 1 && r.body.suggestions["konstig  MASKIN"]?.from === "cache", "ai: same name answered from the shared cache, no new call");
  await post(anna, "/api/ai/muscles", { names: ["Annan maskin"] });
  r = await post(anna, "/api/ai/muscles", { names: ["Tredje maskin"] });
  assert(r.status === 429 && calls === 2 && /ditt AI-tak/.test(r.body.error), "ai: per-user monthly cap stops further calls");
  r = await post(admin, "/api/ai/muscles", { names: ["Fjärde maskin"] });
  assert(r.status === 200 && calls === 3, "ai: other users still have their own budget");
  r = await post(admin, "/api/ai/muscles", { names: ["Femte maskin"] });
  assert(r.status === 429 && /hela appen/.test(r.body.error) && calls === 3, "ai: total monthly cap stops everyone");
  r = await admin("/api/admin/ai");
  assert(r.status === 200 && r.body.enabled && Math.abs(r.body.total - 4.62) < 1e-9 && r.body.users.length === 2 && r.body.totalCap === 4 && r.body.userCap === 2, "ai: admin sees this month's cost per user and the caps");
  assert((await anna("/api/admin/ai")).status === 403, "ai: cost report is admin only");
  r = await put(anna, "/api/muscles", { name: "Konstig maskin", p: ["rygg"], s: ["biceps"], c: true });
  assert(JSON.stringify((await anna("/api/data")).body.muscles["Konstig maskin"]) === JSON.stringify({ p: ["rygg"], s: ["biceps"], c: true }), "ai: approved suggestion saved with the compound flag");
  await put(anna, "/api/muscles", { name: "Konstig maskin", p: [] });
  globalThis.fetch = realFetch;
  delete env.ANTHROPIC_API_KEY;
}
// Weekly AI insight: cycle, manual refresh with cooldown, focus into the coach
{
  const realFetch = globalThis.fetch;
  let calls = 0, facts = null, system = "";
  globalThis.fetch = async (url, opt) => {
    if (!String(url).startsWith("https://api.anthropic.com/")) return realFetch(url, opt);
    calls++; const b = JSON.parse(opt.body); system = b.system; facts = JSON.parse(b.messages[0].content.replace(/^[^{]*/, ""));
    const body = { title: "Bra vecka", summary: "Du har tränat jämnt.", good: ["Fler pass", "x", "y", "z"], watch: ["Låg benvolym"], advice: ["Lägg till ett benpass"], focus: ["framlår", "vingar", "säte", "rygg"], focus_why: "Benen får minst." };
    return new Response(JSON.stringify({ content: [{ type: "text", text: JSON.stringify(body) }], usage: { input_tokens: 3000, output_tokens: 400 } }), { status: 200 });
  };
  Object.assign(env, { ANTHROPIC_API_KEY: "test-key", AI_USER_CAP_SEK: "20", AI_TOTAL_CAP_SEK: "100" });
  env.DB.db.prepare("DELETE FROM ai_usage").run();
  const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Stockholm" });
  const eve = client();
  await post(eve, "/api/auth/register", { email: "ina@example.com", password: "Green-Kite-Flies-4", firstName: "Ina", lastName: "Ek" });
  const inaId = env.DB.db.prepare("SELECT id FROM users WHERE email = 'ina@example.com'").get().id;
  await post(admin, `/api/admin/users/${inaId}/approve`, {});
  await post(eve, "/api/auth/login", { email: "ina@example.com", password: "Green-Kite-Flies-4" });
  r = await eve("/api/ai/insight");
  assert(r.status === 200 && r.body.insight === null && calls === 0, "insight: nothing to say without recent training, no AI call");
  assert((await post(eve, "/api/ai/insight", {})).status === 400, "insight: manual needs a recent workout");
  await put(eve, "/api/sessions/" + today + "-a", { date: today, tag: "ÖK", note: "", ex: [{ n: "Bänkpress", s: "8@60, 8@60" }, { n: "Kabelrodd", s: "10@50" }] });
  r = await eve("/api/ai/insight?lang=en");
  const ins = r.body.insight;
  assert(r.body.created && calls === 1 && ins.trigger === "auto" && ins.lang === "en" && ins.title === "Bra vecka", "insight: first one made automatically when the coach tab opens");
  assert(ins.good.length === 3 && JSON.stringify(ins.focus) === '["framlår","säte"]', "insight: answer trimmed and focus muscles validated (max 2)");
  assert(/English/.test(system) && facts.goal.id === "muscle" && facts.recent_sessions[0].ex[0].startsWith("Bänkpress") && "rygg" in facts.hard_sets_per_week_per_muscle_last_4_weeks, "insight: AI gets the coach's numbers and recent sessions");
  assert((await eve("/api/ai/insight")).body.insight.id === ins.id && calls === 1, "insight: same week → same insight, no new call");
  r = await post(eve, "/api/ai/insight", {});
  assert(r.status === 429 && calls === 1, "insight: manual refresh at most once a day");
  env.DB.db.prepare("UPDATE ai_insights SET created_at = datetime('now', '-2 days') WHERE user_id = ?").run(inaId);
  r = await post(eve, "/api/ai/insight", {});
  const ins2 = r.body.insight;
  assert(r.status === 200 && calls === 2 && ins2.trigger === "manual" && Date.parse(ins2.nextAt) - Date.now() > 6.9 * 864e5, "insight: manual refresh starts a new 7-day cycle");
  env.DB.db.prepare("UPDATE ai_insights SET created_at = datetime('now', '-8 days') WHERE id = ?").run(ins2.id);
  r = await eve("/api/ai/insight");
  assert(r.body.created && calls === 3 && r.body.insight.trigger === "auto", "insight: new one automatically after 7 days");
  r = await post(eve, "/api/ai/insight/focus", { on: true });
  assert(r.body.insight.focusOn === true, "insight: focus can be switched on for the coach");
  assert(Math.abs(env.DB.db.prepare("SELECT SUM(cost_sek) AS s FROM ai_usage WHERE feature = 'insight'").get().s - 3 * (3000 * 0.1 + 400 * 0.5) / 1e6 * 11) < 1e-9, "insight: each call logged against the caps");
  globalThis.fetch = realFetch;
  delete env.ANTHROPIC_API_KEY;
}
// New users: welcome flag, weekly goal, invite links, delete account, starter workout
{
  let r = await admin("/api/me");
  assert(r.body.user.weekGoal === 2 && typeof r.body.user.onboarded === "boolean", "new users: weekly goal defaults to 2; welcome flag returned");
  // invite link: active at once and logged in
  r = await post(admin, "/api/admin/invites", {});
  const tok = new URL(r.body.link).searchParams.get("invite");
  assert(r.status === 200 && tok && r.body.days === 7, "invite: admin creates a link valid 7 days");
  const r2 = await post(admin, "/api/admin/invites", {});
  const tok2 = new URL(r2.body.link).searchParams.get("invite");
  const kim = client();
  r = await post(kim, "/api/auth/register", { email: "kim@example.com", password: "Red-Boat-Sails-9", firstName: "Kim", lastName: "Ek", invite: tok });
  assert(r.status === 200 && r.body.active && r.body.user.status === "active" && r.body.user.onboarded === false, "invite: account active at once");
  r = await kim("/api/me");
  assert(r.status === 200 && r.body.user.email === "kim@example.com", "invite: logged in straight away");
  const lo = client();
  r = await post(lo, "/api/auth/register", { email: "lo@example.com", password: "Red-Boat-Sails-9", firstName: "Lo", lastName: "Ek", invite: tok });
  assert(r.status === 400, "invite: a link works only once");
  r = await post(lo, "/api/auth/register", { email: "lo@example.com", password: "Red-Boat-Sails-9", firstName: "Lo", lastName: "Ek", invite: tok2 });
  assert(r.body.active, "invite: several links can be open at once");
  assert((await post(kim, "/api/admin/invites", {})).status === 403, "invite: only admins");
  r = await post(client(), "/api/auth/register", { email: "mo@example.com", password: "Red-Boat-Sails-9", firstName: "Mo", lastName: "Ek" });
  assert(/väntar/.test(r.body.message) && !r.body.active, "invite: without a link, sign-up still waits for approval");
  // welcome flow settings
  r = await put(kim, "/api/account/week-goal", { n: 3 });
  assert(r.body.user.weekGoal === 3 && (await put(kim, "/api/account/week-goal", { n: 9 })).status === 400, "weekly goal: 1–7 per user");
  r = await post(kim, "/api/account/onboarded", {});
  assert(r.body.user.onboarded === true, "welcome: marked done");
  // starter workout with no history
  const st = coachReport([], "2026-12-02", "muscle", 40, { weekGoal: 3 });
  assert(st.next.tag === "HK" && st.next.variant === "A" && st.plan.length >= 4 && st.plan.every((p) => p.kind === "new" && /Ny övning/.test(p.why)) && /startvikter/.test(st.next.starterWhy), "starter: full body A from the catalog with how to find starting weights");
  assert(volumeTarget([], "2026-12-02", "muscle", 40, 3).freq === 3 && volumeTarget([], "2026-12-02", "muscle", 40).freq === 2, "weekly goal feeds the volume target");
  // delete account
  await put(kim, "/api/sessions/2026-12-01-kim", { date: "2026-12-01", tag: "HK", note: "", ex: [{ n: "Knäböj", s: "8@60" }] });
  assert((await post(kim, "/api/account/delete", { password: "wrong" })).status === 403, "delete account: needs the password");
  r = await post(kim, "/api/account/delete", { password: "Red-Boat-Sails-9" });
  const kimLeft = env.DB.db.prepare("SELECT (SELECT COUNT(*) FROM users WHERE email = 'kim@example.com') + (SELECT COUNT(*) FROM sessions WHERE id = '2026-12-01-kim') + (SELECT COUNT(*) FROM exercises WHERE session_id = '2026-12-01-kim') AS n").get().n;
  assert(r.status === 200 && kimLeft === 0 && (await kim("/api/me")).status === 401, "delete account: account and all its training gone, logged out");
  assert((await post(admin, "/api/account/delete", { password: "Test-admin-Lösen#2026" })).status === 400, "delete account: the only admin can't delete themself");
}
// Insikter: weekly review with an experiment, monthly summary
{
  const realFetch = globalThis.fetch;
  let calls = 0, last = null;
  const reply = (text, inTok = 3000, outTok = 400) => new Response(JSON.stringify({ content: [{ type: "text", text }], usage: { input_tokens: inTok, output_tokens: outTok } }), { status: 200 });
  globalThis.fetch = async (url, opt) => {
    if (!String(url).startsWith("https://api.anthropic.com/")) return realFetch(url, opt);
    calls++; last = JSON.parse(opt.body);
    if (/monthly summary/.test(last.system)) return reply(JSON.stringify({ title: "Stark månad", summary: "Fler pass än förra månaden.", highlights: ["a", "b", "c", "d"], next_month: ["x", "y", "z"] }));
    return reply(JSON.stringify({ title: "Vecka", summary: "Bra.", good: [], watch: [], advice: [], focus: [], focus_why: "", experiment: { kind: "deload", exercise: "bänkpress", text: "Kör bänkpressen lättare en vecka.", why: "Den står still." }, last_experiment: "" }));
  };
  Object.assign(env, { ANTHROPIC_API_KEY: "test-key", AI_USER_CAP_SEK: "20", AI_TOTAL_CAP_SEK: "100" });
  const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Stockholm" });
  const d = new Date(today + "T00:00:00Z"); d.setUTCDate(15); d.setUTCMonth(d.getUTCMonth() - 1);
  const lastMonth = d.toISOString().slice(0, 10);
  const jo = client();
  await post(jo, "/api/auth/register", { email: "jo@example.com", password: "Blue-Lamp-Shines-7", firstName: "Jo", lastName: "Ek" });
  const joId = env.DB.db.prepare("SELECT id FROM users WHERE email = 'jo@example.com'").get().id;
  await post(admin, `/api/admin/users/${joId}/approve`, {});
  await post(jo, "/api/auth/login", { email: "jo@example.com", password: "Blue-Lamp-Shines-7" });
  await put(jo, "/api/sessions/" + lastMonth + "-jo", { date: lastMonth, tag: "HK", note: "", ex: [{ n: "Bänkpress", s: "8@60, 8@60" }] });
  await put(jo, "/api/sessions/" + today + "-jo", { date: today, tag: "ÖK", note: "", ex: [{ n: "Bänkpress", s: "8@60, 8@60" }, { n: "Kabelrodd", s: "10@50" }] });
  let r = await jo("/api/ai/insight");
  const ins = r.body.insight;
  assert(ins.experiment && ins.experiment.kind === "deload" && ins.experiment.exercise === "Bänkpress" && ins.expOn === false, "experiment: suggested, exercise name matched to the log, off until switched on");
  const facts = JSON.parse(last.messages[0].content.replace(/^[^{]*/, ""));
  assert(facts.insights.weekly_review.this_week_so_far.workouts >= 1 && Array.isArray(facts.insights.key_lifts_e1rm_12_weeks) && facts.previous_experiment === null && /ONE small experiment/.test(last.system), "insights: AI gets the weekly review, key lifts and consistency");
  r = await post(jo, "/api/ai/insight/experiment", { on: true });
  assert(r.body.insight.expOn === true && r.body.insight.expFrom === today, "experiment: switched on from today");
  env.DB.db.prepare("UPDATE ai_insights SET created_at = datetime('now', '-8 days') WHERE user_id = ?").run(joId);
  r = await jo("/api/ai/insight");
  const f2 = JSON.parse(last.messages[0].content.replace(/^[^{]*/, ""));
  assert(r.body.created && f2.previous_experiment && f2.previous_experiment.switched_on === true && f2.previous_experiment.result.exercise === "Bänkpress", "experiment: the next review gets how it went (before/after)");
  const { cleanExperiment } = await import("../src/ai.js");
  assert(cleanExperiment({ kind: "extra_set", muscle: "rygg", text: "Ett set till." }).muscle === "rygg" && cleanExperiment({ kind: "extra_set", muscle: "vingar", text: "x" }) === null && cleanExperiment({ kind: "deload", exercise: "Okänd", text: "x" }, ["Bänkpress"]) === null && cleanExperiment({ kind: "none" }) === null, "experiment: only kinds, muscles and exercises the coach can apply");
  r = await jo("/api/ai/monthly?lang=sv");
  assert(r.body.created && r.body.month === lastMonth.slice(0, 7) && r.body.monthly.highlights.length === 3 && r.body.monthly.nextMonth.length === 2 && r.body.monthly.stats.workouts === 1, "monthly: last month's summary made once there was training");
  const n1 = calls;
  r = await jo("/api/ai/monthly?lang=sv");
  assert(!r.body.created && r.body.monthly.title === "Stark månad" && calls === n1, "monthly: stored, not made again");
  globalThis.fetch = realFetch;
  delete env.ANTHROPIC_API_KEY;
}
// Coach feedback on a saved session: rules always, AI comment when on, stored
{
  const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Stockholm" });
  const id = today + "-fb1";
  await put(anna, "/api/sessions/" + id, { date: today, tag: "ÖK", note: "ny maskin", ex: [{ n: "Bänkpress", s: "8@60, 8@60", r: 2 }, { n: "Ny konstig", s: "10@10" }] });
  r = await post(anna, `/api/sessions/${id}/feedback?lang=sv`, {});
  assert(r.status === 200 && r.body.feedback.rules.items.length === 2 && r.body.feedback.ai === null, "feedback: without AI the rules part is made and returned");
  assert((await anna("/api/data")).body.feedback[id].rules.id === id, "feedback: stored and returned with the data");
  const realFetch = globalThis.fetch;
  let sent = null;
  globalThis.fetch = async (url, opt) => {
    if (!String(url).startsWith("https://api.anthropic.com/")) return realFetch(url, opt);
    sent = JSON.parse(opt.body);
    return new Response(JSON.stringify({ content: [{ type: "text", text: JSON.stringify({ headline: "Bra jobbat", comment: "Den nya maskinen förklarar vikten.", conclusion: "Håll vikten nästa gång." }) }], usage: { input_tokens: 2000, output_tokens: 200 } }), { status: 200 });
  };
  Object.assign(env, { ANTHROPIC_API_KEY: "test-key", AI_USER_CAP_SEK: "20", AI_TOTAL_CAP_SEK: "100" });
  env.DB.db.prepare("DELETE FROM ai_usage").run();
  r = await post(anna, `/api/sessions/${id}/feedback?lang=en`, {});
  const facts = JSON.parse(sent.messages[0].content.replace(/^[^{]*/, ""));
  assert(r.body.feedback.ai.conclusion === "Håll vikten nästa gång." && r.body.feedback.lang === "en", "feedback: AI comment and conclusion stored");
  assert(facts.workout.note === "ny maskin" && facts.workout.exercises[0].r === 2 && facts.comparison.length === 2 && /English/.test(sent.system), "feedback: AI gets the note, reps in reserve and the rule comparison");
  assert(JSON.stringify((await anna("/api/data")).body.feedback[id].ai.comment) === '"Den nya maskinen förklarar vikten."', "feedback: AI conclusion kept with the session");
  assert(env.DB.db.prepare("SELECT COUNT(*) AS n FROM ai_usage WHERE feature = 'session'").get().n === 1, "feedback: AI call logged against the caps");
  env.AI_USER_CAP_SEK = "0";
  r = await post(anna, `/api/sessions/${id}/feedback`, {});
  assert(r.status === 200 && r.body.feedback.ai === null && /AI-tak/.test(r.body.aiError) && r.body.feedback.rules, "feedback: over the cap → rules only, with the reason");
  assert((await post(admin, `/api/sessions/${id}/feedback`, {})).status === 404, "feedback: only for your own sessions");
  await anna("/api/sessions/" + id, { method: "DELETE" });
  assert(!env.DB.db.prepare("SELECT 1 FROM session_feedback WHERE session_id = ?").get(id), "feedback: deleted with the session");
  globalThis.fetch = realFetch;
  delete env.ANTHROPIC_API_KEY;
}
// AI answers that can't be read: tolerant reading, one retry, then a clear error
{
  const { readJson } = await import("../src/ai.js");
  assert(readJson('```json\n{"a": 1}\n```').a === 1 && readJson('Här: {"c": "rad ett\nrad två"} klart').c === "rad ett rad två" && readJson('{"a": "avbr') === null, "ai: JSON read through fences, text and line breaks; cut-off answer → null");
  const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Stockholm" });
  const id = today + "-fb2";
  await put(anna, "/api/sessions/" + id, { date: today, tag: "ÖK", note: "", ex: [{ n: "Bänkpress", s: "8@60" }] });
  const realFetch = globalThis.fetch;
  let calls = 0, maxTok = [];
  const answers = [];
  globalThis.fetch = async (url, opt) => {
    if (!String(url).startsWith("https://api.anthropic.com/")) return realFetch(url, opt);
    calls++; maxTok.push(JSON.parse(opt.body).max_tokens);
    const [text, stop] = answers.shift();
    return new Response(JSON.stringify({ content: [{ type: "text", text }], stop_reason: stop, usage: { input_tokens: 100, output_tokens: 50 } }), { status: 200 });
  };
  Object.assign(env, { ANTHROPIC_API_KEY: "test-key", AI_USER_CAP_SEK: "20", AI_TOTAL_CAP_SEK: "100" });
  answers.push(['{"headline": "Bra", "comment": "Den här kommentaren blev för lång och klipp', "max_tokens"], ['{"headline": "Bra", "comment": "Kort och läsbar.", "conclusion": "Fortsätt."}', "end_turn"]);
  r = await post(anna, `/api/sessions/${id}/feedback`, {});
  assert(r.body.feedback.ai?.comment === "Kort och läsbar." && calls === 2 && maxTok[1] === 2 * maxTok[0], "ai: cut-off answer retried once with more room");
  answers.push(["inte json", "end_turn"], ["fortfarande inte", "end_turn"]);
  r = await post(anna, `/api/sessions/${id}/feedback`, {});
  assert(r.status === 200 && r.body.feedback.ai === null && /gick inte att läsa/.test(r.body.aiError) && r.body.feedback.rules && calls === 4, "ai: still unreadable → rules kept, clear error, no endless retries");
  await anna("/api/sessions/" + id, { method: "DELETE" });
  globalThis.fetch = realFetch;
  delete env.ANTHROPIC_API_KEY;
}
// own muscle choice per exercise
r = await put(anna, "/api/muscles", { name: "Konstig maskin", p: ["rygg"], s: ["biceps"] });
assert(r.status === 200 && JSON.stringify((await anna("/api/data")).body.muscles["Konstig maskin"]) === JSON.stringify({ p: ["rygg"], s: ["biceps"] }), "muscles: own choice saved and returned with data");
assert((await put(anna, "/api/muscles", { name: "X", p: ["vingar"] })).status === 400, "muscles: unknown muscle refused");
await put(anna, "/api/muscles", { name: "Konstig maskin", p: [] });
assert(!("Konstig maskin" in (await anna("/api/data")).body.muscles), "muscles: back to automatic");
// session length
assert((await anna("/api/me")).body.user.sessionMin === 40, "new users: 40 min sessions");
r = await put(anna, "/api/account/session-length", { minutes: 35 });
assert(r.status === 200 && r.body.user.sessionMin === 35 && (await anna("/api/me")).body.user.sessionMin === 35, "session length can be changed");
assert((await put(anna, "/api/account/session-length", { minutes: 5 })).status === 400 && (await put(anna, "/api/account/session-length", { minutes: "x" })).status === 400, "unreasonable session length refused");
r = await put(anna, "/api/account/split", { split: "ab" });
assert(r.status === 200 && r.body.user.split === "ab" && (await put(anna, "/api/account/split", { split: "x" })).status === 400, "split: can be set to full body A/B; unknown refused");
r = await put(anna, "/api/account/split", { split: "auto" });
assert(r.body.user.split === "auto", "split: back to automatic");
// language
assert((await anna("/api/me")).body.user.lang === "", "default language: follow the device");
r = await put(anna, "/api/account/lang", { lang: "en" });
assert(r.status === 200 && r.body.user.lang === "en" && (await anna("/api/me")).body.user.lang === "en", "language can be set");
assert((await put(anna, "/api/account/lang", { lang: "xx" })).status === 400, "unsupported language refused");
assert((await put(anna, "/api/account/lang", { lang: "" })).body.user.lang === "", "language back to automatic");
await post(client(), "/api/auth/register", { email: "eve@example.com", password: "Blue-Horse-Runs-7", firstName: "Eve", lastName: "Lind", lang: "en" });
assert(env.DB.db.prepare("SELECT lang FROM users WHERE email = 'eve@example.com'").get().lang === "en", "register stores the chosen language");

// ---- 4. Settings: name and password ----
r = await put(anna, "/api/account/name", { firstName: "Annie", lastName: "Berg-Lind" });
assert(r.status === 200 && (await anna("/api/me")).body.user.firstName === "Annie", "change name");
const annaPhone = client(); await post(annaPhone, "/api/auth/login", { email: "anna@example.com", password: "Gröna-Hästar-91" });
r = await post(anna, "/api/account/password", { current: "fel-lösen-123A", password: "Blå-Kaffe-Kopp-8" });
assert(r.status === 400, "password change needs the current password");
r = await post(anna, "/api/account/password", { current: "Gröna-Hästar-91", password: "svagt" });
assert(r.status === 400, "new password must be strong");
r = await post(anna, "/api/account/password", { current: "Gröna-Hästar-91", password: "Blå-Kaffe-Kopp-8" });
assert(r.status === 200, "password changed");
assert((await anna("/api/data")).status === 200, "this device stays logged in");
assert((await annaPhone("/api/data")).status === 401, "all other devices are logged out");
assert((await post(client(), "/api/auth/login", { email: "anna@example.com", password: "Gröna-Hästar-91" })).status === 401, "old password no longer works");
assert((await post(client(), "/api/auth/login", { email: "anna@example.com", password: "Blå-Kaffe-Kopp-8" })).status === 200, "new password works");

// ---- 5. Forgot password → admin creates a one-time link ----
r = await post(client(), "/api/auth/forgot", { email: "anna@example.com" });
assert(r.status === 200 && (await admin("/api/me")).body.user.tasks.resets === 1, "forgot password becomes an admin task");
assert((await post(client(), "/api/auth/forgot", { email: "nobody@example.com" })).status === 200, "forgot password does not reveal unknown emails");
r = await post(admin, `/api/admin/users/${annaId}/reset-link`, {});
assert(r.status === 200 && r.body.link.includes("/?reset=") && (await admin("/api/me")).body.user.tasks.resets === 0, "admin creates reset link; task cleared");
const tok = new URL(r.body.link).searchParams.get("reset");
r = await post(client(), "/api/auth/reset", { token: tok, password: "svag" });
assert(r.status === 400, "reset with weak password refused (link not used up)");
r = await post(client(), "/api/auth/reset", { token: tok, password: "Röda-Äpplen-2026" });
assert(r.status === 200 && (await anna("/api/data")).status === 401, "reset works and logs out all devices");
assert((await post(client(), "/api/auth/reset", { token: tok, password: "Röda-Äpplen-2027" })).status === 400, "reset link is single-use");
await post(anna, "/api/auth/login", { email: "anna@example.com", password: "Röda-Äpplen-2026" });

// ---- 6. Lockout ----
const mallory = client();
for (let i = 0; i < 5; i++) await post(mallory, "/api/auth/login", { email: "anna@example.com", password: "guess-" + i + "Xx!" });
r = await post(mallory, "/api/auth/login", { email: "anna@example.com", password: "Röda-Äpplen-2026" });
assert(r.status === 401 && /För många/.test(r.body.error), "account locked after 5 wrong passwords");
env.DB.db.prepare("UPDATE users SET locked_until = NULL WHERE email = 'anna@example.com'").run();
assert((await post(anna, "/api/auth/login", { email: "anna@example.com", password: "Röda-Äpplen-2026" })).status === 200, "login works again after the lock expires");

// ---- 7. Admin: freeze, ban, roles ----
assert((await anna("/api/admin/users")).status === 403, "non-admin cannot open admin");
users = (await admin("/api/admin/users")).body.users;
assert(users.some((u) => u.email === "anna@example.com" && u.sessions === 1 && u.status === "active"), "admin lists users with status and session counts");
await post(admin, `/api/admin/users/${annaId}/freeze`, {});
assert((await anna("/api/data")).status === 401, "frozen user is logged out");
r = await post(anna, "/api/auth/login", { email: "anna@example.com", password: "Röda-Äpplen-2026" });
assert(r.status === 401 && r.body.status === "frozen", "frozen user cannot log in");
await post(admin, `/api/admin/users/${annaId}/unfreeze`, {});
assert((await post(anna, "/api/auth/login", { email: "anna@example.com", password: "Röda-Äpplen-2026" })).status === 200, "unfrozen user can log in again, data kept");
assert((await anna("/api/data")).body.sessions.length === 1, "data kept after freeze");
await post(admin, `/api/admin/users/${annaId}/ban`, {});
r = await post(anna, "/api/auth/login", { email: "anna@example.com", password: "Röda-Äpplen-2026" });
assert(r.status === 401 && r.body.status === "banned", "banned user cannot log in");
r = await post(client(), "/api/auth/register", { email: "anna@example.com", password: "Ny-Start-Igen-55", firstName: "A", lastName: "B" });
assert(env.DB.db.prepare("SELECT status FROM users WHERE email='anna@example.com'").get().status === "banned", "banned email cannot register again");
assert((await post(admin, `/api/admin/users/${annaId}/freeze`, {})).status === 400, "cannot freeze a banned account");
await post(admin, `/api/admin/users/${annaId}/unban`, {});
await post(admin, `/api/admin/users/${annaId}/role`, { role: "admin" });
await post(anna, "/api/auth/login", { email: "anna@example.com", password: "Röda-Äpplen-2026" });
assert((await anna("/api/admin/users")).status === 200, "unbanned user made admin can open admin");
const meId = (await admin("/api/admin/users")).body.me;
assert((await post(admin, `/api/admin/users/${meId}/ban`, {})).status === 400, "admin cannot change own account");
assert((await admin("/api/data", { method: "PUT", headers: { origin: "https://evil.test" } })).status === 403, "cross-site write refused");

// ---- 8. Logout ----
await post(admin, "/api/auth/logout", {});
assert((await admin("/api/data")).status === 401, "logout ends the session");

// ---- 8b. Migration from the live v2 database (accounts with email verification) ----
{
  const { ensureSchema: oldSchema } = await import("./fixtures/schema-v2.js");
  const db2 = new FakeD1();
  await oldSchema(db2);
  const h = await hashPassword("Gammal-Admin-Kod-1");
  db2.db.exec(`INSERT INTO users (id,email,first_name,last_name,pw_hash,role,verified_at) VALUES ('a','boss@example.com','B','C','${h}','admin',datetime('now'));
    INSERT INTO users (id,email,first_name,last_name,pw_hash,verified_at) VALUES ('v','ok@example.com','O','K','${h}',datetime('now'));
    INSERT INTO users (id,email,first_name,last_name,pw_hash) VALUES ('u','new@example.com','N','W','${h}');
    INSERT INTO users (id,email,first_name,last_name,pw_hash,verified_at,disabled) VALUES ('d','off@example.com','O','F','${h}',datetime('now'),1);
    INSERT INTO sessions (id,user_id,date,tag,note) VALUES ('s1','a','2026-11-20','ÖK','');`);
  _resetForTests();
  const saved = env.DB; env.DB = db2;
  const boss = client();
  r = await post(boss, "/api/auth/login", { email: "boss@example.com", password: "Gammal-Admin-Kod-1" });
  const st = Object.fromEntries(db2.db.prepare("SELECT id, status FROM users").all().map((x) => [x.id, x.status]));
  assert(r.status === 200 && st.a === "active" && st.v === "active" && st.u === "pending" && st.d === "frozen", "v2→v3: verified→active, unverified→pending, disabled→frozen");
  assert(r.body.user.sessionMin === 35 && db2.db.prepare("SELECT session_min FROM users WHERE id = 'v'").get().session_min === 40, "v6: existing admin gets 35 min, other users 40");
  assert(r.body.user.tasks.pending === 1 && (await boss("/api/data")).body.sessions.length === 1, "v2→v3: admin keeps data and sees the pending account as a task");
  env.DB = saved; _resetForTests();
}

// ---- 9. Parser and coach ----
const ps = parseSessionText("22/11 ök (Kyrkbyn)\n- Bänkpress (incline) 4@15, 6@22,5 kg, 7@20KG\n• Preachercurl (hantel) 8@15\nPull-ups 6, 6\nPlankan 2:30\n\n261123 UK\nHip abductor x2 10@30kg", "2026-11-22");
assert(ps.length === 2 && ps[0].date === "2026-11-22" && ps[0].tag === "ÖK" && ps[0].note === "Kyrkbyn", "paste: header with date, type and note");
assert(ps[0].ex[1].n === "Preacher curl (hantel)" && ps[0].ex.length === 4, "paste: bullets stripped, name variants mapped");
assert(ps[1].tag === "NK" && ps[1].ex[0].n === "Hip abductor x2", "paste: second session, UK→NK, x2 stays in name");
assert(JSON.stringify(parseSets("6@22,5 kg, 7@20KG, 4@15")) === JSON.stringify([{ r: 6, w: 22.5 }, { r: 7, w: 20 }, { r: 4, w: 15 }]), "kg optional and case-insensitive");
const seedS = JSON.parse(await readFile("data/sessions.json", "utf8")).sessions.map((s) => ({ id: s.id, date: s.date, tag: s.tag, ex: s.exercises.map((e) => ({ n: e.name, s: e.sets })) }));
const rep = coachReport(seedS, "2026-11-22", "muscle", 0, { split: "ul" });
assert(rep.next.tag === "NK" && !rep.next.rest, `coach: legs due after ${rep.next.gl} days → NK`);
assert(rep.plan.length >= 3 && rep.plan.every((p) => groupOf(p.n) === "ben" || groupOf(p.n) === "core"), "coach: proposed NK session uses leg/core exercises");
const calf = rep.plan.find((p) => p.from === "Vadpress (maskin)");
assert(calf && calf.kind === "variant" && groupOf(calf.n) === "ben" && /Vadpress|Calf/.test(calf.n), "coach: stalled calf press swapped for his other calf exercise");
assert(nextTarget(history(seedS).get("Vadpress (maskin)"), "2026-11-24", "muscle", "Vadpress (maskin)").kind === "plateau", "coach: calf press flagged as plateau");
const H = (s, rir = null, date = "2026-01-01") => history([{ date, ex: [{ n: "Bänkpress", s, r: rir }] }]).get("Bänkpress");
assert(isCompound("Bänkpress (incline)") && !isCompound("Tricepspress (kabelmaskin)") && !isCompound("Vadpress (maskin)") && !isCompound("Preacher curl"), "coach: compound vs isolation");
assert(nextTarget(H("10@20"), "2026-01-05", "muscle", "Bänkpress").target === "6@22,5", "coach (muskler, 6–10): 10 reps → +2,5 kg and back to 6");
assert(nextTarget(H("7@20"), "2026-01-05", "muscle", "Bänkpress").target === "7@20" && nextTarget(H("7@20"), "2026-01-05", "muscle", "Bänkpress").kind === "repeat", "progression: inside range, done once → repeat");
{
  const H3 = (...ss) => history(ss.map((s, i) => ({ date: "2026-01-0" + (1 + i * 2), ex: [{ n: "Bänkpress", s }] }))).get("Bänkpress");
  assert(nextTarget(H3("7@20", "7@20"), "2026-01-07", "muscle", "Bänkpress").target === "8@20", "progression: same reps twice in a row → +1 rep");
  assert(nextTarget(H3("8@20", "7@20"), "2026-01-07", "muscle", "Bänkpress").target === "8@20", "progression: 7+ reps done twice (8, then 7) → 8");
  assert(nextTarget(H3("6@20", "7@20"), "2026-01-07", "muscle", "Bänkpress").target === "7@20", "progression: just went up a rep → repeat it once");
  assert(nextTarget(H3("7@20"), "2026-01-05", "muscle", "Bänkpress", { rule: "each" }).target === "8@20", "progression: old rule still available (+1 every time)");
}
assert(nextTarget(H("7@20", 3), "2026-01-05", "muscle", "Bänkpress").target === "9@20", "coach: felt easy (3 kvar) → +2 reps");
assert(nextTarget(H("8@20", 4), "2026-01-05", "muscle", "Bänkpress").target === "6@22,5", "coach: easy near top of range → more weight");
assert(nextTarget(H("4@20", 0), "2026-01-05", "muscle", "Bänkpress").kind === "lower", "coach: below range with 0 kvar → lower the weight");
assert(nextTarget(H("6@100"), "2026-01-05", "strength", "Bänkpress").target === "4@105", "coach (styrka, 4–6): 6 reps → +5 kg (≥100 kg)");
assert(nextTarget(H("10@20"), "2026-03-01", "muscle", "Bänkpress").kind === "comeback", "coach: long break → comeback");
const t1 = nextTarget(H("7@20"), "2026-01-05", "muscle", "Bänkpress");
assert(/1–2 reps kvar/.test(t1.why) && t1.src.includes("plotkin2022") && t1.src.every((s) => SOURCES[s]), "coach: advice says how close to failure and has valid sources");
const v = weeklyVolume([{ date: "2026-01-02", ex: [{ n: "Bänkpress", s: "8@40, 8@60, 8@60", r: 2 }, { n: "Kabelrodd", s: "10@30, 10@30", r: 5 }] }], "2026-01-05", 1).groups;
assert(v.find((x) => x.g === "bröst").perWeek === 2 && v.find((x) => x.g === "rygg").perWeek === 0, "coach: warm-ups not counted; 5+ kvar not a hard set");
const repF = coachReport(seedS, "2026-11-24", "muscle");
assert(repF.notes.some((n) => /2 gånger i veckan/.test(n.t)) && repF.freq.find((f) => f.g === "ben").perWeek < 1, "coach: flags muscle groups trained under twice a week");
assert(repF.notes.every((n) => (n.src || []).every((s) => SOURCES[s])), "coach: every note's sources exist");
const pr = parseSessionText("261124 ÖK\nBänkpress 8@20, 6@22,5 RIR 2\nPull-ups 6, 5 (1 kvar)", "2026-11-24")[0];
assert(pr.ex[0].r === 2 && pr.ex[0].s === "8@20, 6@22,5" && pr.ex[1].r === 1 && pr.ex[1].s === "6, 5", "paste: 'RIR 2' and '1 kvar' become reps-left");
assert(groupOf("Leg curl") === "ben" && groupOf("Jefferson curls (skivstång)") === "ben" && groupOf("Preacher curl") === "armar", "coach: muscle groups");
assert(effectiveTag({ tag: "", ex: [{ n: "Squats" }, { n: "Leg extensions" }] }) === "NK", "coach: untyped session inferred");
assert(parseSets("9@25 x3").length === 3 && parseSets("6@36,25kg x2").length === 2 && parseSets("10x65kg")[0].w === 65, "sets: ' x3' = three identical sets, '10x65' = reps×weight");
assert(JSON.stringify(parseSets("2:45 x3")) === JSON.stringify([{ t: 165 }, { t: 165 }, { t: 165 }]) && parseSets("10 x3").length === 3, "sets: x3 also for time and bodyweight");
assert(rep.plan.every((p) => p.sets >= 2 && p.target.endsWith(" x" + p.sets) && p.alts.length) && rep.plan.filter((p) => groupOf(p.n) === "ben").reduce((a, p) => a + p.sets, 0) >= 10, "coach: every exercise gets 2+ working sets; leg day reaches 10+ hard leg sets");
for (const [tag, m] of [["NK", 35], ["ÖK", 35], ["HK", 35], ["NK", 25]]) {
  const p = proposeSession(seedS, tag, "2026-11-25", "muscle", m);
  assert(p.minutes <= m && p.length >= 3 && p.every((x) => x.sets >= 1), `coach: ${tag} fits ${m} min (${p.minutes} min, ${p.length} exercises, dropped: ${p.dropped.join(", ") || "none"})`);
}
const legs35 = proposeSession(seedS, "NK", "2026-11-25", "muscle", 35);
assert(!legs35.dropped.length && legs35.filter((x) => groupOf(x.n) === "ben").length >= 6, "coach: short leg day keeps all exercises with fewer sets");
{
  const base = proposeSession(seedS, "NK", "2026-11-25", "muscle", 0).map((x) => x.n);
  const nk = proposeSession(seedS, "NK", "2026-11-25", "muscle", 0, { focus: ["vader"] });
  const nk2 = proposeSession(seedS, "NK", "2026-11-25", "muscle", 0, { focus: ["framlår"] });
  assert(nk2.some((x) => musclesOf0(x.n) === "framlår") && nk.some((x) => musclesOf0(x.n) === "vader"), "coach: focus muscle covered in the proposal");
  const up = proposeSession(seedS, "ÖK", "2026-11-25", "muscle", 0, { focus: ["framlår"] });
  assert(!up.some((x) => x.focus), "coach: leg focus not added to an upper-body day");
  const upf = proposeSession(seedS, "ÖK", "2026-11-25", "muscle", 0, { focus: ["bakaxlar"] });
  assert(upf.some((x) => x.focus && musclesOf0(x.n) === "bakaxlar"), "coach: focus adds an exercise even when weekly volume isn't low");
}
{
  const S = (date, ex = [{ n: "Bänkpress", s: "8@60" }]) => ({ date, tag: "ÖK", ex });
  // Tue 2026-11-24: weeks of 2026-11-02, -09 and -16 trained, none yet this week.
  let hs = homeStats([S("2026-11-03"), S("2026-11-05"), S("2026-11-10"), S("2026-11-17")], "2026-11-24");
  assert(hs.week.done === 0 && hs.week.left === 2 && hs.week.daysLeft === 6, "home: weekly goal and days left (today included)");
  assert(hs.streak.current === 3 && hs.streak.atRisk && hs.streak.best === 3, "home: streak counts weeks, still alive until the week is over");
  hs = homeStats([S("2026-11-03"), S("2026-11-17"), S("2026-11-24"), S("2026-11-26")], "2026-11-27");
  assert(hs.week.met && hs.streak.current === 2 && !hs.streak.atRisk && hs.streak.best === 2, "home: goal met this week; a gap week breaks the streak");
  assert(homeStats([S("2026-11-02")], "2026-11-30").fresh === "week" && homeStats([S("2026-11-02")], "2026-12-01").fresh === "month", "home: fresh start on Mondays and the 1st");
  hs = homeStats(seedS, "2026-11-24");
  assert(hs.total === 88 && hs.milestone.next === 100 && hs.milestone.left === 12, "home: next milestone");
  assert(hs.gains.every((g) => g.pct > 0) && hs.bestLifts.length === 3 && hs.yearKg > 0 && hs.recordsYear > 0, "home: only gains shown, best lifts as fallback, kilos and records counted");
  assert(hs.weeks.length === 12 && hs.weeks[11].start === "2026-11-23", "home: 12-week strip ends with this week");
}
{
  const H2 = (...ss) => history(ss.map((s, i) => ({ date: "2026-11-" + String(10 + i * 3).padStart(2, "0"), ex: [{ n: "Bänkpress (incline)", s }] }))).get("Bänkpress (incline)");
  const nt = (...ss) => nextTarget(H2(...ss), "2026-11-25", "muscle", "Bänkpress (incline)");
  const a1 = nt("6@20", "3@25, 8@20");
  assert(a1.target === "8@20" && /3@25 var för tungt/.test(a1.why), "progression: a heavier attempt below the range is not the working weight (3@25 then 8@20 builds on 8@20)");
  assert(nt("8@20", "3@25").target === "6@22,5", "progression: no set in the range → weight from estimated 1RM, rounded down");
  assert(nt("8@20", "5@20").target === "6@20", "progression: one rep short of the range keeps the weight");
  assert(nt("8@20", "10@20").target === "6@22,5", "progression: top of the range → more weight");
}
{
  const extra = { id: "2026-11-24-fb", date: "2026-11-24", tag: "ÖK", note: "", ex: [{ n: "Bänkpress (incline)", s: "3@25, 8@20" }, { n: "Landmine press", s: "10@20" }, { n: "Kabelrodd", s: "12@50, 10@50" }] };
  const f = sessionFeedback([...seedS, extra], "2026-11-24-fb", "muscle");
  const it = (n) => f.items.find((x) => x.n === n);
  assert(it("Landmine press").status === "new" && it("Bänkpress (incline)").got === "8@20" && it("Bänkpress (incline)").next === "8@20", "feedback: compares the set in the rep range; new exercise noted; next target given");
  assert(["pr", "beat"].includes(it("Kabelrodd").status) && f.records >= 0 && f.totalSets === 5 && f.muscles.find((m) => m.m === "rygg").v === 2, "feedback: above target recognised; sets and muscles counted");
  assert(sessionFeedback(seedS, "nope") === null, "feedback: unknown session → null");
}
{
  const vt = volumeTarget(seedS, "2026-11-24", "muscle", 35);
  assert(vt.target === 5 && vt.freq === 2 && vt.perSession === 14, "volume target: 2 workouts × 35 min → about 5 hard sets per big muscle");
  assert(volumeTarget(seedS, "2026-11-24", "muscle", 60).target === 8 && volumeTarget(seedS, "2026-11-24", "health", 35).target === 4 && volumeTarget(seedS, "2026-11-24", "muscle", 120).target === 10, "volume target: grows with time, capped at the goal's band");
  const busy = [...Array(32)].map((_, i) => ({ id: "b" + i, date: new Date(Date.UTC(2026, 10, 24) - i * 1.75 * 864e5).toISOString().slice(0, 10), ex: [] }));
  assert(volumeTarget(busy, "2026-11-24", "muscle", 35).freq === 4, "volume target: uses actual frequency when higher than 2");
  const rep35 = coachReport(seedS, "2026-11-24", "muscle", 35);
  assert(rep35.volTarget.target === 5 && rep35.vol.every((v) => typeof v.delta === "number") && rep35.notes.some((n) => /Under ditt mål på 5/.test(n.t)), "coach: volume judged against the personal target, with trend vs 4 weeks before");
}
{
  const auto = coachReport(seedS, "2026-11-29", "muscle", 35);
  const other = ["HK", "ÖK", "NK"].find((t) => t !== auto.next.tag);
  const picked = coachReport(seedS, "2026-11-29", "muscle", 35, { tag: other });
  assert(picked.next.tag === other && picked.next.chosen && picked.next.suggested === auto.next.tag && picked.plan.length >= 3, "type: user can override the coach's session type; suggestion kept");
  assert(coachReport(seedS, "2026-11-29", "muscle", 35, { tag: "XX" }).next.tag === auto.next.tag, "type: unknown type ignored");
  const upOnly = seedS.filter((s) => effectiveTag(s) === "ÖK");
  const nk = proposeSession(upOnly, "NK", "2026-11-29", "muscle", 35), hk = proposeSession(upOnly, "HK", "2026-11-29", "muscle", 35);
  assert(nk.length >= 4 && nk.every((x) => ["ben", "core"].includes(groupOf(x.n))) && hk.some((x) => groupOf(x.n) === "ben") && hk.some((x) => groupOf(x.n) === "bröst"), "type: a type never done before gets a ready-made workout");
  assert(proposeSession([], "ÖK", "2026-11-29", "muscle", 35).length >= 4, "type: ready-made workout even without any history");
}
{
  // Full body A/B
  assert(splitMode(seedS, "2026-11-29") === "ab" && splitMode(seedS, "2026-11-29", "ul") === "ul", "split: auto → A/B at ~2 sessions a week; can be fixed");
  const busy = [...Array(30)].map((_, i) => ({ date: new Date(Date.UTC(2026, 10, 28) - i * 2 * 864e5).toISOString().slice(0, 10), tag: i % 2 ? "ÖK" : "NK", ex: [] }));
  assert(splitMode(busy, "2026-11-29") === "ul", "split: auto → upper/lower at 3+ sessions a week");
  const ab = coachReport(seedS, "2026-11-29", "muscle", 35);
  assert(ab.mode === "ab" && ab.next.tag === "HK" && ["A", "B"].includes(ab.next.variant) && /två gånger i veckan/.test(ab.next.why), "A/B: full body suggested, with variant and reason");
  const t = abTemplates(history(seedS), "2026-11-29");
  const prim = (v) => t[v].map((x) => musclesOf0(x.n));
  assert(prim("A")[0] === "framlår" && prim("B")[0] === "säte" && ["bröst", "rygg", "framlår"].every((m) => prim("A").includes(m) && prim("B").includes(m)), "A/B: both train the big muscles, different leg focus");
  const same = ["rygg", "bröst"].filter((m) => t.A.find((x) => musclesOf0(x.n) === m).n === t.B.find((x) => musclesOf0(x.n) === m).n);
  assert(same.length === 0, "A/B: a muscle in both gets different exercises in A and B");
  const pa = coachReport(seedS, "2026-11-29", "muscle", 35, { variant: "A" }).plan;
  assert(pa.minutes <= 35 && pa.some((x) => x.n === t.A[0].n), "A/B: variant A built from template A and fits the time");
  const done = (v, date) => ({ date, tag: "HK", ex: t[v].map((x) => ({ n: x.n, s: "8@20" })) });
  assert(abVariant([...seedS, done("A", "2026-11-27")], "2026-11-29") === "B" && abVariant([...seedS, done("B", "2026-11-27")], "2026-11-29") === "A", "A/B: alternates from the last full body session's exercises");
  assert(abVariant([], "2026-11-29") === "A", "A/B: starts with A");
  const y = coachReport([...seedS, done("A", "2026-11-28")], "2026-11-29", "muscle", 35);
  assert(y.next.rest && /48 timmar/.test(y.next.restWhy), "A/B: full body yesterday → rest day suggested");
  const ul = coachReport(seedS, "2026-11-29", "muscle", 35, { split: "ul" });
  assert(ul.mode === "ul" && !ul.next.variant, "split: upper/lower can be chosen");
  const pk = coachReport(seedS, "2026-11-29", "muscle", 35, { tag: "NK" });
  assert(pk.next.tag === "NK" && !pk.next.variant && pk.next.suggested === "HK", "A/B: picking lower body still works");
}
{
  // Insikter (rule-based)
  const I = await import("../public/insights.js");
  const wr = I.weeklyReview(seedS, "2026-11-20");
  assert(wr.weekStart === "2026-11-16" && wr.thisWeek.sessions === 1 && wr.lastWeek.sessions === 0 && wr.avg4.sessions === 2.8 && wr.avg4.hit.n > 0 && wr.avg4.hit.rate > 0.3 && wr.avg4.hit.rate < 0.6, "insights: weekly review (this week, last week, 4-week average, hit rate)");
  const ser = I.weeklySeries(seedS, "2026-11-20");
  assert(ser.length === 12 && ser.at(-2).sessions === 0 && ser.at(-2).hitRate === null && ser.at(-1).start === "2026-11-16", "insights: 12 weeks of workouts and hit rate");
  const tr = I.strengthTrends(seedS, "2026-11-20");
  const inc = tr.find((t) => t.n === "Bänkpress (incline)");
  assert(tr.length === 6 && tr[0].compound && inc && inc.status === "up" && inc.pctMonth > 0.05 && inc.last === 27, "insights: key lifts, compound first, with trend per month");
  const hm = I.volumeHeatmap(seedS, "2026-11-20", "muscle", 35);
  assert(hm.weeks.length === 8 && hm.target === 5 && hm.muscles.length === 8 && hm.weeks.at(-2).vol.rygg === 0 && hm.weeks.at(-1).partial, "insights: volume heatmap, 8 muscles × 8 weeks, against the personal target");
  const con = I.consistency(seedS, "2026-11-20", 35);
  assert(con.perWeek === 2 && con.types.ÖK === 12 && con.avgMin > 20 && con.avgMin < 50, "insights: consistency (workouts a week, types, estimated length)");
  const ec = I.experimentCheck(seedS, { kind: "extra_set", muscle: "rygg" }, "2026-11-10", "2026-11-20");
  assert(ec.setsPerWeekBefore > ec.setsPerWeekAfter && ec.sessionsAfter === 1, "insights: experiment check compares before and after");
  const ms = I.monthStats(seedS, "2026-10");
  assert(ms.sessions === 10 && ms.previous.sessions === 7 && ms.tonnes > 20 && ms.trends.length, "insights: month numbers for the monthly summary");
  // Experiments applied by the coach
  const base = coachReport(seedS, "2026-11-29", "muscle", 35, { variant: "A" }).plan;
  const row = coachReport(seedS, "2026-11-29", "muscle", 35, { variant: "A", experiment: { kind: "extra_set", muscle: "rygg" } }).plan;
  const kb = (p) => p.find((x) => x.n === "Kabelrodd");
  assert(kb(row).sets === kb(base).sets + 1 && kb(row).exp && /extra set/.test(kb(row).why), "experiment: extra set for the muscle's exercises");
  const dl = coachReport(seedS, "2026-11-29", "muscle", 35, { variant: "A", experiment: { kind: "deload", exercise: "Bänkpress (incline)" } }).plan;
  const bi = (p) => p.find((x) => x.n === "Bänkpress (incline)");
  assert(bi(base).target.startsWith("7@22,5") && bi(dl).target.startsWith("7@20") && bi(dl).kind === "deload", "experiment: lighter week (~90 %, same reps) for one exercise");
  const ad = coachReport(seedS, "2026-11-29", "muscle", 35, { variant: "A", experiment: { kind: "add_exercise", muscle: "vader" } }).plan;
  assert(ad.some((x) => x.focus && musclesOf0(x.n) === "vader"), "experiment: add an exercise for a muscle");
}
const legs20 = proposeSession(seedS, "NK", "2026-11-25", "muscle", 20);
assert(legs20.minutes <= 20 && legs20.dropped[0] === "Plankan" && legs20.filter((x) => x.sets === 1).length >= legs20.length - 1, "coach: very short: one set each, core left out first");
const sets35 = legs35.map((x) => x.sets);
assert(Math.max(...sets35) - Math.min(...sets35) <= 1, "coach: sets spread evenly (everyone gets a 2nd set before anyone a 3rd)");
assert(legs35.some((x) => x.added && groupOf(x.n) === "ben"), "coach: neglected leg muscle gets an exercise added");
const up35 = proposeSession(seedS, "ÖK", "2026-11-25", "muscle", 35);
assert(["bröst", "rygg", "axlar", "armar"].every((g) => up35.some((x) => groupOf(x.n) === g)), "coach: short upper day keeps every muscle group");
assert(proposeSession(seedS, "ÖK", "2026-11-25", "muscle", 90).reduce((a, x) => a + x.sets, 0) > up35.reduce((a, x) => a + x.sets, 0), "coach: more time → more sets");
assert(sessionMinutes([{ n: "Bänkpress", sets: 3, one: "8@60" }, { n: "Plankan", sets: 2, one: "1:00" }]) === 7.5 + 1 + 4 + 1, "coach: time estimate (no warm-up)");
{
  const { musclesOf, setMuscleOverrides } = await import("../public/muscles.js");
  const m = (n) => musclesOf(n).p.join("+");
  assert(m("Bicepscurl (över bänk)") === "biceps" && m("Tricepspress hantel (bänk liggande)") === "triceps" && m("Hip abductor (in)") === "höft" && m("Kabelrodd") === "rygg" && m("Glute drive") === "säte" && m("Leg extensions") === "framlår" && m("Shrugs") === "trapets" && m("Face pulls") === "bakaxlar" && m("Bulgarian split squat") === "framlår+säte" && m("Lat pulldown") === "rygg", "muscles: free-text names (sv/en) mapped");
  assert(musclesOf("Kabelrodd").s.includes("biceps") && musclesOf("Incline bröst (smith rak)").c, "muscles: secondary muscles and compound flag");
  const names = new Set(seedS.flatMap((s) => s.ex.map((e) => e.n)));
  assert([...names].every((n) => musclesOf(n).known), "muscles: every exercise in the 2026 log is recognised");
  assert(!musclesOf("Konstig maskin").known, "muscles: unknown name stays unknown");
  setMuscleOverrides({ "Konstig maskin": { p: ["rygg"], s: [] }, "Kabelrodd": { p: ["bakaxlar"], s: [] } });
  assert(musclesOf("konstig maskin").p[0] === "rygg" && musclesOf("Kabelrodd").p[0] === "bakaxlar" && musclesOf("Kabelrodd").own, "muscles: own choice overrides the rules");
  setMuscleOverrides({});
  const v = weeklyVolume([{ date: "2026-11-20", ex: [{ n: "Kabelrodd", s: "8@40, 8@40" }] }], "2026-11-24", 1);
  assert(v.muscles.find((x) => x.g === "rygg").perWeek === 2 && v.muscles.find((x) => x.g === "biceps").perWeek === 1, "volume: secondary muscle counts half a set");
  const sw = proposeSession(seedS, "ÖK", "2026-11-25", "muscle", 0, { swaps: { "Kabelrodd": "Pulldown (handtag)" } });
  assert(sw.some((x) => x.n === "Pulldown (handtag)" && x.from === "Kabelrodd") && !sw.some((x) => x.n === "Kabelrodd"), "coach: user swap replaces the exercise");
  const keep = proposeSession(seedS, "NK", "2026-11-25", "muscle", 0, { swaps: { "Vadpress (maskin)": "Vadpress (maskin)" } });
  assert(keep.some((x) => x.n === "Vadpress (maskin)" && x.kind === "plateau"), "coach: choosing the original back stops the automatic variation");
}
assert(allocSets(["Bänkpress", "Kabelrodd", "Axelpress", "Bicepscurl", "Tricepspress", "Leg curl", "Squats", "Plankan", "Face pulls", "Rodd"], "muscle").reduce((a, b) => a + b, 0) <= 24, "coach: a session is capped at 24 working sets");

// ---- 10. Languages ----
globalThis.document ??= { documentElement: {} };
assert(detectLang(["sv-SE", "en-US"]) === "sv" && detectLang(["de-DE", "en-GB"]) === "en" && detectLang(["fr"]) === "en" && detectLang([]) === "en", "device language: sv/en picked, else English");
for (const code of Object.keys(LANGS).filter((c) => c !== "sv")) {
  const missing = collectKeys().filter((k) => !(k in _dicts[code]));
  assert(!missing.length, `every text has a ${code} translation` + (missing.length ? `; missing: ${missing.slice(0, 5).join(" | ")}` : ""));
  const bad = Object.entries(_dicts[code]).filter(([k, v]) => (k.match(/\{\w+\}/g) || []).sort().join() !== (v.match(/\{\w+\}/g) || []).sort().join());
  assert(!bad.length, `${code}: placeholders match the Swedish text` + (bad.length ? `; ${bad[0][0]}` : ""));
}
setLang("en");
assert(tr("Logga pass") === "Log workout" && tr("Användare ({n})", { n: 3 }) === "Users (3)" && fmtNum(22.5) === "22.5", "English texts and decimal point");
assert(tn(1, "{n} konto som väntar på godkännande", "{n} konton som väntar på godkännande") === "1 account waiting for approval", "English plural");
const repEn = coachReport(seedS, "2026-11-24", "muscle");
assert(repEn.notes.every((n) => !/[åäö]/i.test(n.t.replace(/\b\S*[åäöÅÄÖ]\S*\b/g, (w) => (seedS.some((s) => s.ex.some((e) => e.n.includes(w))) ? "" : w)))) && /times a week/.test(repEn.notes[0].t), "coach notes in English");
assert(nextTarget(H("10@20"), "2026-01-05", "muscle", "Bänkpress").target === "6@22.5", "English target uses decimal point");
assert(parseSessionText("261124 UB\nBench press 8@20", "2026-11-24")[0].tag === "ÖK", "paste: English UB header → upper body");
setLang("sv");
assert(tr("Logga pass") === "Logga pass" && fmtNum(22.5) === "22,5", "Swedish stays the source");

// ---- local server for browser tests ----
const serveAt = process.argv.indexOf("--serve");
if (serveAt > 0) {
  const port = +process.argv[serveAt + 1] || 8787;
  if (process.argv.includes("--empty")) { env.DB = new FakeD1(); _resetForTests(); }
  if (process.argv.includes("--fake-ai")) {
    // Pretend AI for screenshots: every name gets back + biceps.
    env.ANTHROPIC_API_KEY = "fake"; env.AI_USER_CAP_SEK = "20"; env.AI_TOTAL_CAP_SEK = "100";
    const realFetch = globalThis.fetch;
    globalThis.fetch = async (url, opt) => {
      if (!String(url).startsWith("https://api.anthropic.com/")) return realFetch(url, opt);
      const b = JSON.parse(opt.body);
      if (/just saved a workout/.test(b.system)) {
        const en = /English/.test(b.system);
        const body = en ? { headline: "Solid upper day", comment: "Cable row went above target and incline bench held at 20 kg after the heavier try – a sensible call. Landmine press is new, so today sets your baseline.", conclusion: "Go for 9@20 on incline bench before trying 22.5." }
          : { headline: "Stabilt överkroppspass", comment: "Kabelrodden gick över målet och i bänkpressen höll du dig på 20 kg efter försöket med 25 – ett klokt val. Landmine press är ny, så idag blir din startpunkt.", conclusion: "Sikta på 9@20 i bänkpressen innan du provar 22,5." };
        return new Response(JSON.stringify({ content: [{ type: "text", text: JSON.stringify(body) }], usage: { input_tokens: 2200, output_tokens: 220 } }), { status: 200 });
      }
      if (/weekly check-in/.test(b.system)) {
        const en = /English/.test(b.system);
        const body = en ? { title: "Steady upper body, legs lagging", summary: "You trained once a week lately, down from 2.5. Upper body is moving: Bänkpress (incline) is up, but legs got only one session in four weeks.", good: ["New record in Kabelrodd", "Consistent bench progress"], watch: ["Legs trained once in 4 weeks", "10 exercises have stalled"], advice: ["Book a leg day early this week", "Log reps in reserve so the coach can progress faster"], focus: ["framlår", "säte"], focus_why: "Quads and glutes get the fewest hard sets.", experiment: { kind: "extra_set", muscle: "framlår", text: "One extra set for your quad exercises this week.", why: "Quads are furthest below your target." }, last_experiment: "" }
          : { title: "Stabil överkropp, benen halkar efter", summary: "Du har tränat en gång i veckan senaste tiden, mot 2,5 innan. Överkroppen går framåt men benen har bara fått ett pass på fyra veckor.", good: ["Nytt rekord i Kabelrodd", "Jämn utveckling i bänkpress"], watch: ["Benen tränade en gång på 4 veckor", "10 övningar står still"], advice: ["Lägg ett benpass tidigt i veckan", "Logga reps kvar så kan coachen öka snabbare"], focus: ["framlår", "säte"], focus_why: "Framsida lår och säte får minst tunga set.", experiment: { kind: "extra_set", muscle: "framlår", text: "Ett extra set i dina övningar för framsida lår den här veckan.", why: "Framsida lår ligger längst under ditt mål." }, last_experiment: "" };
        return new Response(JSON.stringify({ content: [{ type: "text", text: JSON.stringify(body) }], usage: { input_tokens: 3500, output_tokens: 450 } }), { status: 200 });
      }
      if (/monthly summary/.test(b.system)) {
        const body = { title: "Jämn månad med starkare press", summary: "Tio pass i oktober mot sju i september, och nästan 30 ton totalt. Pressövningarna drog ifrån: bänkpress (incline) och bröstpress ökade tydligt. Benen fick färre set än överkroppen.", highlights: ["Tio pass – fler än i september", "Bänkpress (incline) +12 % per månad", "Jämn rytm, inga långa uppehåll"], next_month: ["Ge benen två pass i veckan med helkropp A/B", "Logga reps kvar så coachen kan öka snabbare"], stats: null };
        return new Response(JSON.stringify({ content: [{ type: "text", text: JSON.stringify(body) }], usage: { input_tokens: 2500, output_tokens: 300 } }), { status: 200 });
      }
      const names = b.messages[0].content.split("\n").map((l) => l.replace(/^- /, ""));
      return new Response(JSON.stringify({ content: [{ type: "text", text: JSON.stringify({ results: names.map((n) => ({ name: n, p: ["rygg"], s: ["biceps"], c: true })) }) }], usage: { input_tokens: 700, output_tokens: 120 } }), { status: 200 });
    };
  }
  createServer(async (req, res) => {
    const chunks = []; for await (const c of req) chunks.push(c);
    const resp = await worker.fetch(new Request("http://localhost:" + port + req.url, { method: req.method, headers: req.headers, body: chunks.length ? Buffer.concat(chunks) : undefined, redirect: "manual" }), env);
    const headers = Object.fromEntries(resp.headers);
    if (headers["set-cookie"]) headers["set-cookie"] = headers["set-cookie"].replace("; Secure", "");
    res.writeHead(resp.status, headers); res.end(Buffer.from(await resp.arrayBuffer()));
  }).listen(port, () => console.log("serving on", port));
}
