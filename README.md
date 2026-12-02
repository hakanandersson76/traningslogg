# Träningslogg

Personal gym planner and training log for Håkan. It replaces the first version, which was a claude.ai artifact (`reference/current-app.html`).

**Target stack:** Cloudflare Pages (frontend) + Pages Functions/Workers (API) + D1 (SQLite) + Cloudflare Access (login). Everything is free tier, single user, used mainly on iPad in Safari (Add to Home Screen).

## Features (parity with v1)
- **Plan:** week view (ISO weeks, Mon–Sun). Plan a session per day; "fill from last ÖK/NK/HK" copies the last session of that type with suggested targets.
- **Navigation (2026-12-02):** four tabs: Hem, Coach, Insikter, Historik. Coach = the week plan (exercises folded) above the next workout; `#plan` shows the same page. Insikter = Översikt + Utveckling (`#insights`, `#progress`). Logga pass is the "+" button, Admin opens from the user's name (red badge for tasks) and from Inställningar.
- **Logga pass:** log a session. Starting a planned session prefills targets ("Mål") and marks the plan done.
- **Gym mode (`#gym`, `public/js/views/gym.js`):** "Starta passet" (Home, Coach, Plan) opens the workout one exercise at a time: target, last time, logged sets, +/- for reps and weight (weight step 1 / 2,5 / 5 kg), "Klart set", undo, rest timer (2:00 compound, 1:30 isolation; rule of thumb), reps in reserve, a free-text set, add exercise. It is another view of the same `S.ed` as the editor (Formulär/Gymläge toggle), so saving and coach feedback are unchanged. Sets are written in the documented format and joined with `, `. The workout in progress is kept in localStorage (`gymdraft:<user>`) until saved or cancelled; Home shows a "Fortsätt" banner. The screen is kept awake where the browser supports it. Its handlers are an action map (`GYM_ACTIONS`).
- **Klistra in från Anteckningar:** paste one or more sessions written in Notes (e.g. on the iPhone). Header lines `261122 ÖK`, `2026-11-22 nk` or `22/11 HK (note)` start a session; every other line is `Exercise name sets`. Bullets are ignored, name variants are mapped to existing names (case-insensitive), and sessions that already exist are skipped. One session fills the form; several can be saved directly. Parser: `parseSessionText` in `public/parse.js`.
- **Historik:** list, filter by type (incl. untyped), search exercise, edit or delete, and export everything as text in the note format.
- **Coach (v2, research-referenced):** rule-based personal trainer in `public/coach.js` (pure functions, tested). Every piece of advice carries `src` ids into `SOURCES`. The UI shows these under "Varför?", with a full source list at the bottom of the Coach tab. Rules that are practical judgement point to `rule` ("Tumregel").
  - **Goal** (Inställningar; `users.goal`): `strength` (4–6 reps compound / 8–12 isolation, 2–3 RIR), `muscle` (6–10 / 8–15, 1–2 RIR, default), `health` (8–12 / 10–15, 2–3 RIR). Rep ranges and effort follow Currier 2023, Robinson 2024 and Refalo 2024.
  - **Progression:** double progression inside the goal's range (Plotkin 2022), smoothed (2026-11-29): repeat the same reps at the same weight until done in two sessions in a row, then +1 rep (+2, without waiting, when the last set had ≥3 reps left); at the top of the range, or near it with ≥3 left, add weight (+2,5 kg; +5 kg from 100 kg; +1 kg under 10 kg) and drop to the bottom of the range; below the range with 0 left → lower the weight.
  - **Rules of thumb:** ~90 % after >28 days off; plateau when the top set has been unchanged for 3 sessions (unless it felt easy) → a higher-rep set at ~90 % or a different variant.
  - **Split (Inställningar → Upplägg; `users.split`):** `auto` (default) = full body A/B under ~2,75 sessions a week over the last 8 weeks, else upper/lower; `ab` and `ul` fix it. See "Full body A/B" below.
  - **Frequency:** each muscle group ≥2×/week (Schoenfeld 2016/2019, Pelland 2024). Upper/lower are due every ~3,5 days; when both are due, the clearly more overdue one wins, otherwise HK. Rest warnings at ≥5 sessions in 7 days, or when everything was trained in the last ~2 days.
  - **Hard sets:** working sets = ≥80 % of that day's top weight, plus bodyweight/timed sets. With RIR logged: 0–3 counts 1, 4 counts 0,5, 5+ counts 0. Band 10–20 per muscle and week (Ralston 2017, Pelland 2024); health 4–10 (rule of thumb).
  - **Notes:** groups under 2×/week, low volume, missing RIR, change in sessions per week, regressions, plateaus, PRs. Lists: progress / plateau / regressed / PRs / forgotten exercises. A chart shows times per week per muscle group.
- **Reps kvar (RIR):** optional per exercise in the log form (0–5+), stored in `exercises.rir`, shown in history and exported as `RIR n`. Paste understands `RIR 2`, `rir2` and `2 kvar`.
- **Utveckling:** per exercise: latest/best top set, change since first, estimated 1RM (Epley, reps capped at 12), chart and table.
- **Header:** year grid, one cell per day coloured by session type, planned days outlined, today marked; stats (sessions this year/month, sessions per week over the last 8 weeks, days since last).
- UI language is Swedish; dates are Swedish style.

## Session types
| Tag | Name | Colour |
|---|---|---|
| ÖK | Överkropp (upper) | red `#d7263d` |
| NK | Nederkropp (lower) | blue `#2563c9` |
| HK | Helkropp (full) | yellow `#f2b705` |
| "" | untyped (legacy) | grey |

In English the labels are UB / LB / FB (Upper / Lower / Full body); the stored tag is always ÖK/NK/HK, and a pasted header may use either.

## Session length
- Each user sets a normal session length (Inställningar → Passlängd, warm-up not included: it is optional and outside the session time). New users: 40 min. Håkan: 35 min (schema v6 set the existing admin to 35).
- The coach estimates time per exercise: working sets incl. rest (compound 2,5 min, isolation 1,75 min, timed sets their duration + 1 min), 1 min per station change. No warm-up time.
- If the proposal is too long: sets above 2 go first, then whole exercises (core/ungrouped first, then a second exercise for an already-covered muscle group, then isolation), keeping at least 3. Then sets are added back while they fit, and leftover time is used: a dropped exercise back with 2 sets if it fits, then a 3rd set on the most important exercises (not for the health goal). The coach card shows the estimate and what didn't fit. The editor's "fill with latest" uses the same rule.
- `PUT /api/account/session-length {minutes}` (15–180).

## Home (start page)
- `#home` is the start page after login. `public/home.js` (pure, tested) computes the numbers; each element follows a behavioural-science idea (sources behind "Varför sidan ser ut så här"):
  - weekly goal (2 workouts) as progress dots, "1 workout left – 4 days left" (goal gradient, Kivetz 2006);
  - streak in weeks with at least one workout, alive until the week is over, plus best streak (habits, Lally 2010);
  - one message at a time, chosen in order: welcome back after 10+ days (no shame), goal met, fresh start on Monday / 1st of month (Dai 2014), streak at risk, close to goal;
  - next workout from the coach with Start / Add to plan / Copy as text, and a prompt when nothing is planned this week (implementation intentions, Gollwitzer 2006; Milkman 2021);
  - 12-week strip with the goal line; strength **gains only** (declines stay on the Coach tab), else the year's best lifts; workouts, kilos and records this year; next milestone; records last 30 days; month so far (compared only when better).
  - The weekly AI insight lives here (moved from Coach).
- After saving a new workout the app goes to Home ("Passet är sparat. Bra jobbat!").

## Text mode and copying
- The coach suggestion can be copied as Notes text (Home and Coach: "Kopiera som text"): `261124 NK` then `Exercise target` per line, e.g. `Jefferson curls (skivstång) 9@25 x2`.
- The editor (log and plan) has Formulär / Text; Formulär is the default. Text mode shows the same Notes format, with the coach's targets filled in for exercises without sets; overwrite them with the result. Switching back or saving parses the text with `parseSessionText` (same format as paste). Lines without sets aren't saved for a log.

## Choosing the workout type
- The coach's suggestion (Home card and Coach tab) has a Helkropp / Överkropp / Nederkropp picker; ★ marks the coach's own choice. A pick lasts for the day (localStorage) and is passed as `opts.tag` to `coachReport`; Start, Add to plan and Copy use it.
- All three types are always ready: a type with earlier workouts uses them as before; a type never done gets a template (`templateFor`): one exercise per muscle (HK: quads, chest, back, hamstrings, shoulders, core; ÖK: chest, back, shoulders, biceps, triceps, rear delts; NK: quads, hamstrings, glutes, hips, calves, core), the user's most-done exercise for it (compound first for big muscles), else a common one from the catalog.

## Volume: personal target and trend
- 10–20 hard sets per muscle and week is near-maximal growth, but out of reach with two short workouts (even Håkan's busiest month, 3,3 workouts/week, gave 3–8 per big muscle).
- `volumeTarget` (coach.js): workouts/week (at least 2, or the actual average of the last 8 weeks if higher) × working sets per session (session length / 2,4 min) × 1,3 (secondary half-sets) / 8 big muscles, capped at the goal's lower band. 2 × 35 min → 5 sets; 2 × 60 → 8; health goal → 4.
- Used for: the volume chart (black mark = personal target, light band = near-max, bars green when at target), the "under your target" note, the low-volume exercise fill in proposals, and the AI facts.
- Trend: each muscle's change vs the 4 weeks before is shown after the bar; a note celebrates increases of 1+ set/week.

## Coach feedback after each workout
- After saving a workout (new or edited) the app calls `POST /api/sessions/:id/feedback?lang=`. The result is stored in `session_feedback` (rules JSON + AI JSON) and returned with `/api/data` as `feedback[sessionId]`. Deleting the session deletes it.
- **Rules part** (`sessionFeedback` in coach.js, same code on server and client): for each exercise, the target the coach *would have suggested that day* from the history before it (no plan needed), compared with the set in the rep range: `pr` record · `beat` · `hit` · `close` (≥95 % of the target's estimated 1RM) · `under` · `new` (first time). Plus next target, total sets, minutes, hard sets per muscle (secondary = half).
- **AI part** (when AI is on and under the caps; always, as Håkan asked): headline, 2–4 sentence comment and a one-sentence conclusion for next time. It gets the workout incl. note and reps in reserve, the rule comparison, sets per muscle, goal, week/streak, focus muscles and the last 4 workouts. Told to lead with wins, treat under-target as day-to-day variation, flag likely logging slips, and not invent numbers. Over a cap → rules only, with the reason. About 0,004 kr per workout.
- **Shown:** a card at the top of Home right after saving (rules at once, the AI comment a few seconds later; ✕ to close), and under each workout in History ("Coachens feedback"). Older workouts have a "Skapa coachens feedback" link.

## New users (2026-12-02)
- **Welcome flow** (`public/js/views/welcome.js`, shown on Home while the user has no workouts and `users.onboarded` is 0): 1) goal, 2) workouts per week (1–5) and minutes (30–75), 3) optional paste of old notes → preview (workouts with a date, date range, sets; lines without sets and workouts without a date are listed and skipped) → import. Every step can be skipped; answers are ordinary settings. Home → "Klistra in dem" reopens the import while there are no workouts.
- **Weekly goal per user** (`users.week_goal`, 1–7, default 2; Inställningar → Veckans mål): Home's weekly goal and the personal volume target (`volumeTarget(..., weekGoal)`: workouts per week = max(weekly goal, actual)).
- **Starter workout:** with no history the coach suggests full body A from the catalog; each exercise says how to choose a weight, and `next.starterWhy` (first 3 workouts) explains finding starting weights. Home shows a "Kom igång" card until 3 workouts.
- **Empty screens:** Insikter shows what appears when (first workout / 3 workouts / 2 weeks / an exercise done 4 times) until 6 workouts; Historik explains itself and links to the first workout.
- **Invite links:** Admin → Bjud in → `POST /api/admin/invites` gives `/?invite=<token>` (hashed in `tokens`, kind `invite`, 7 days, single use, several open). Sign-up with it is active and logged in at once; without it, sign-up still waits for approval.
- **Add to home screen tip** on iPhone/Android in the browser, once (localStorage `hstip`).
- **Delete my account** (Inställningar): password + confirm; deletes the user and all their training data; `ai_usage` rows are kept as `deleted` so the monthly caps stay right; the only admin can't delete themself.
- Schema v13: `users.week_goal`, `users.onboarded` (users with workouts set to 1).

## Insikter (2026-12-02)
Home answers "am I on track this week?"; Insikter answers "am I getting stronger, why or why not, and what do I change next week?".
- **Rule-based** (`public/insights.js`, pure, tested; also used by the Worker for the AI facts):
  - *Veckan i siffror:* this week so far, last week, average of the 4 weeks before: workouts, working sets (≥80 % of the day's top weight, plus bodyweight/timed), tonnes (reps × kg), and **target hit rate** = share of the coach's targets reached, from `sessionFeedback` (record/above/on target = hit; close/under = miss; new exercises left out).
  - *Mål nådda per vecka:* hit rate for 12 weeks.
  - *Styrka i nyckelövningar:* up to 6 lifts done 4+ times in 16 weeks (compound first); best estimated 1RM per session (Epley, ≤12 reps) for 12 weeks, least-squares trend in % per month (±1 % = stalled). Small multiples; tap → Utveckling.
  - *Tunga set per muskel och vecka:* heatmap, 8 big muscles × 8 weeks against the personal target: grey 0, amber under half, greens close / met / well over (no red), numbers in the cells.
  - *Regelbundenhet:* workouts per week (8 weeks), by type and A/B (`abOf`), estimated session length from logged sets vs the planned length.
  - The coach's 4-week analysis (frequency, volume vs target and band, workouts per week, progress/stalled/dropped/records/forgotten) moved here from the Coach tab.
- **AI** (all within the caps; numbers stay rule-based):
  - *Weekly review* (the weekly insight, now on Insikter; Home shows title, summary and experiment) gets the review numbers, key lift trends and consistency, and suggests **one experiment** for the week: `extra_set` (muscle), `add_exercise` (muscle) or `deload` (exercise, ~90 % weight, same reps). `cleanExperiment` keeps only what the coach can apply. "Prova i en vecka" sets `exp_on`/`exp_from` (schema v12); `applyExperiment` in coach.js adds it to the suggestion (marked "Experiment") until the next review, which gets `previous_experiment` with `experimentCheck` (before/after sets per week or e1RM, hit rate) and says how it went.
  - *Monthly summary:* `GET /api/ai/monthly` makes one summary of the previous month the first time Insikter opens after it (stored in `ai_monthly`), from `monthStats` and that month's weekly reviews.

## Full body A/B (2026-11-29)
- Why: at about two sessions a week, an upper/lower split trains each muscle once a week. Full body every time trains each muscle twice with the same two sessions.
- `AB` in coach.js: A = quads, chest, back, hamstrings, shoulders, core; B = glutes, back, shoulders, quads, chest, triceps, biceps. `abTemplates` picks the user's own exercise per muscle (recent use, compound first for big muscles, done in the last year), else the catalog. A muscle in both gets the most-done exercise in A and the second one in B.
- `abVariant`: the next variant is the opposite of the last full body session, judged by its exercises; with no full body session it is A. The suggestion reads "Helkropp A/B"; rest is suggested the day after a full body session (about 48 h recovery).
- Picking Överkropp / Nederkropp still works; the time fit, swaps, focus and low-volume fill apply as before.

## Progression backtest
`node test/backtest.mjs [goal]` replays the log (data/sessions.json): for every time an exercise was done, what would the coach have suggested from the history before that day, and was it reached (a set at the target weight or heavier with at least the target reps)? On Håkan's 2026 log (440 suggestions, goal muscle): +1 rep every time → 31 % hit; repeat until done twice → 48 % hit; beaten by 2+ reps 18 % → 23 %. The rule is `PROGRESSION` in coach.js (`"twice"`; `"each"` is still available via `opts.rule`).

## Which set the progression builds on
- The heaviest set that reached the goal's rep range (e.g. 6+ for compound lifts, goal muscle). A heavier set with fewer reps is an attempt and is named in the advice: `3@25, 8@20` builds on `8@20` (not `6@25`); with the smoothed rule the next target is `8@20` again, then `9@20`.
- One rep short of the range: same weight, aim for the bottom of the range (`5@20` → `6@20`).
- Further below the range (no set reached it): weight for the bottom of the range from the best set's estimated 1RM (Epley), rounded down to the weight step (`3@25` → `6@22,5`); after 0 reps in reserve, at least one step lighter.

## Muscles and variation
- `public/muscles.js`: rules read the free-text exercise name (Swedish and English) and give primary muscles (a set counts 1), secondary muscles (counts 0,5, "fractional" sets as in Pelland 2024) and compound/isolation. 14 muscles; volume target applies to the 8 big ones (MAIN). Every exercise in the 2026 log is recognised.
- The user can correct any exercise in Coach → Övningar och muskler (table `exercise_muscles`, `PUT /api/muscles {name, p, s}`, empty `p` = back to automatic). Own choices win over the rules.
- Proposals vary: a stalled exercise is swapped for the user's own other exercise for the same main muscle (same kind of lift first; Kassiano 2022: planned variation helps, too frequent switching may not). A big muscle of the session type with under the weekly band and no exercise in the proposal gets one added (max two). Every row has a "Byt" picker (own exercises first, then catalog suggestions); swaps last for the day.
- Time fitting builds up instead of cutting down: 1 set per exercise first (core, then a second exercise for the same muscle, are left out only if even that doesn't fit), then sets are added one at a time to the exercise with the fewest, up to the planned count, then up to 3. Few sets on many exercises, because the first sets per muscle and session give the most (Remmert 2025).

## AI help (optional)
- `src/ai.js`. Off until the Worker secret `ANTHROPIC_API_KEY` exists; the rest of the app never depends on it.
- Feature: Coach → Övningar och muskler → "Föreslå muskler med AI" for exercise names the rules don't know. The user approves each suggestion (saved as their own muscle choice). Answers are cached for all users (`ai_muscle_cache`), so each name is asked once.
- Model `claude-haiku-5-5` (USD 0,10 / 0,50 per million input/output tokens). Every call is logged in `ai_usage` with its cost in kronor (tokens × price × `USD_SEK`, 11 to be on the safe side).
- Caps per calendar month (UTC), checked before each call: 20 kr per user (`AI_USER_CAP_SEK`), 100 kr for the whole app (`AI_TOTAL_CAP_SEK`). Admin page shows this month's cost per user. Also set a spend limit in the Anthropic Console as a second safety net.
- Endpoints: `POST /api/ai/muscles {names}`, `GET /api/admin/ai`. `/api/me` returns `ai: true|false`.
- **Weekly insight** (Coach tab, top): `GET /api/ai/insight?lang=` returns the latest insight and makes a new one when 7 days have passed since the last (and there is a workout in the last 4 weeks). `POST /api/ai/insight` makes one now, at most once per 24 h, and starts a new 7-day cycle. Written in the UI language at creation.
  - Input: `src/facts.js` runs the same coach code on the server (goal, session length, frequency, volume per muscle, trends, records, rule notes, last 8 sessions). The prompt tells the AI not to give other numbers for weights/reps/sets than the coach.
  - Output (validated): title, summary, good/watch/advice (max 3 each), up to 2 focus muscles + why.
  - Coach link (opt-in): "Använd i coachen" sets `focus_on`; the coach then adds an exercise for each focus muscle that fits the session type (marked "Fokus"), before the low-volume fill. Weights, reps and sets stay rule-based.
- **Unreadable answers:** `askJson` reads JSON tolerantly (code fences, text around it, line breaks in strings). If it still can't, or the answer was cut off (`stop_reason = max_tokens`), it logs the stop reason and the start of the answer (Cloudflare → Workers & Pages → traningslogg → Logs) and retries once with twice the token room and a "keep it short" nudge. Still unreadable → rules-only feedback with "AI-svaret gick inte att läsa", and a "Hämta AI-kommentar" button to try again. Token limits: workout feedback 1200, insight 2000, muscles 1200.
- Tests use a fake Anthropic API; `node --experimental-sqlite test/run.mjs --serve 8799 --fake-ai` for screenshots.

## Languages
- Swedish and English. Default: the iPhone/browser language if supported, else English. Override in Inställningar → Språk (saved per user in `users.lang`; `""` = follow the device). The login screen has Svenska/English links (remembered on the device).
- Swedish is the source text and the key: code calls `_("Logga pass")` (public/js) or `tx(...)` (coach.js); `public/locales/<code>.js` maps Swedish → translation. `{placeholders}` are filled in; numbers use the language's decimal mark. Server messages stay Swedish and are translated in the app.
- Add a language: copy `public/locales/en.js`, translate the values, register the code in `public/i18n.js` (LANGS, DICTS, DATE_NAMES, TAG_LABELS) and `src/worker.js` (LANGS). `node test/i18n-keys.mjs` lists missing keys; `npm test` fails if any are missing.
- The set text stays in Håkan's format (decimal comma) whatever the UI language.

## Set format (keep exactly; this is how Håkan writes)
- `8@22,5kg, 6@25kg`: reps@weight with a decimal comma; sets are separated by comma + space. `kg` is optional and case-insensitive (`22,5`, `22,5kg`, `22,5 kg`, `22,5KG`).
- `10x65kg` is also reps×weight. `33,5+2kg` is stacked weight (total 35,5, keep the label).
- `x@72,5kg` means unknown reps. `10/8@16,25kg` means split reps (use the first number). `6@36,25kg x2` means two identical sets.
- Bodyweight reps: `10, 8`. Time: `2:30`. Notes go in `(parentheses)`.
- Store the raw text **and** parsed sets. The reference parser is in `reference/current-app.html` (`parseSets`), with a Python equivalent in `reference/parse_notes.py`.
- **Progression suggestion:** if the top set has ≥10 reps → 8 reps at +2,5 kg (+5 kg from 100 kg); otherwise +1 rep at the same weight. Bodyweight: max reps + 1. Time: best + 0:15.

## How it is built
```
public/            static app (served by Workers Assets), no build step: native ES modules
  index.html       markup only (header, tabs, <main>); loads app.css and js/main.js
  app.css          all styles
  js/              the UI, split by screen (refactored 2026-11-29, behaviour unchanged):
    state.js       all mutable UI state in one object S (S.me, S.sessions, S.view, S.ed, …)
    util.js        $, esc, dates, formatting, chips, source links
    api.js         server calls, offline cache, sync status
    data.js        glue to the coach: coachNow(), swaps, type pick, session text, copy
    main.js        render(), route(), boot(), login; imports actions.js
    actions.js     event handlers (click/submit/input/change); gym mode's handlers come from an action map
    views/         home, welcome (new users), plan (week section of Coach), coach, insights + insight (AI parts), editor, gym, history, progress,
                   feedback, insight, settings, auth, admin, top (header stats + year grid)
  coach.js, home.js, insights.js, muscles.js   coaching and analysis logic (pure, tested; also used by the Worker)
  i18n.js, locales/en.js   language detection, t(), date names, tag labels; English dictionary
  parse.js         set-notation parser, shared with the Worker
  manifest.webmanifest, icon-*.png   home-screen app on iPad
src/worker.js      API: /api/auth/*, /api/account/*, /api/admin/*, /api/data, /api/sessions/:id, /api/plans/:date, /api/import
src/auth.js        password hashing, login sessions, reset tokens, password rules
src/schema.js      D1 schema + migrations (v2 = accounts, v3 = approval/status, no email, v4 = RIR + goal, v5 = language, v6 = session length, v7 = own muscle choices, v8 = AI cost log and cache, v9 = weekly AI insights, v10 = session feedback, v11 = training split, v12 = weekly experiment + monthly summaries, v13 = weekly goal + welcome flag), run automatically on first request
data/sessions.json export from v1 (seed for /api/import)
test/run.mjs       local tests with a fake D1 and fake Anthropic API (npm test); --serve PORT [--fake-ai] for a local app
test/ci.mjs        runs the tests before every deploy ("build" in wrangler.jsonc): a failing test stops the deploy
test/backtest.mjs  progression backtest on the logged sessions
test/fixtures/     frozen old schema for the migration test
test/i18n-keys.mjs collects every Swedish UI text (public/js, coach, server) for the translation check
.prettierrc.json   formatting for public/js (Prettier, width 120)
wrangler.jsonc     Worker + Assets + D1 binding; build = tests
```
- `GET /api/data` returns all sessions and plans: `{sessions:[{id,date,tag,note,ex:[{n,s}]}], plans:[{date,tag,note,done,ex:[{n,s}]}]}`.
- `PUT/DELETE /api/sessions/:id`, `PUT/DELETE /api/plans/:date`. On save, the Worker stores the raw text and re-parses it into `sets`.
- `POST /api/import?offset=N` seeds from `data/sessions.json` in chunks of 5 sessions (D1 free plan: max 50 queries per request). Only allowed on an empty DB; the app shows an "Importera pass" button when the DB is empty.
- Tables: `sessions`, `exercises(session_id,pos,name,sets_text)`, `sets(session_id,ex_pos,pos,reps,weight_kg,weight_label,seconds)`, `plans`, `plan_exercises`, `runs` (for Garmin). See `src/schema.js`.

## Deploy (Cloudflare dashboard, works from iPad)
1. **Storage & Databases → D1 → Create database**, name it `traningslogg`. Copy its **Database ID** into `wrangler.jsonc` (`database_id`).
2. **Workers & Pages → Create → Import a repository**, pick `traningslogg`. Keep the defaults (deploy command `npx wrangler deploy`).
3. Open the app URL (`traningslogg.<account>.workers.dev`) and turn on **Access** for it (Workers & Pages → traningslogg → Access; protect production and preview). Only then tap **Importera pass**.
4. Every push to `main` deploys automatically, after the tests pass (`node test/ci.mjs` as the Wrangler build step).

## Accounts and security
- **No email.** Anyone can register with first name, last name, email and a strong password (≥12 characters, ≥3 of lower/upper/digit/symbol, not containing their name/email or common words). New accounts are **pending** until an admin approves them.
- **Account status:** `pending` → `active` (approve) or deleted (reject); `active` ⇄ `frozen` (temporary, data kept); any → `banned` (cannot log in, the email cannot register again; can be lifted).
- **Security:**
  - Passwords are stored only as PBKDF2-SHA256 hashes (100 000 iterations, random salt).
  - Login gives a random 256-bit token in an `HttpOnly; Secure; SameSite=Lax` cookie (30 days); only its SHA-256 is stored.
  - 5 wrong passwords lock the account for 15 minutes. Account status is only revealed after a correct password. Writes from other origins are refused.
- **Settings:** change name; change password (needs the current password; all other devices are logged out); log out / log out everywhere.
- **Forgot password:** the user asks from the login screen, which becomes an admin task. The admin creates a one-time link (valid 24 h) and passes it on, e.g. by text message.
- **Admin** (role `admin`): user list (pending and reset requests first, highlighted) with approve / reject / freeze / activate / ban / lift ban / password link / make or remove admin. Admins never act on their own account.
  - Open tasks show as a red badge on the Admin tab and a banner on the Plan page (`GET /api/admin/tasks`, also in `/api/me`).
- Every user only sees and changes their own sessions and plans.
- **First admin:** created on first start from `ADMIN_EMAIL` / `ADMIN_PASSWORD_HASH` in `wrangler.jsonc` when there are no users. Existing data without an owner is assigned to it.
- Schema v3 migrates v2 accounts: verified → active, unverified → pending, disabled → frozen.

## Data
`data/sessions.json` holds 88 sessions (2026-01-02 → 2026-11-20) exported from v1. Import it once with a seed script. 42 sessions are untyped.

## Phase 2: Garmin runs
- A Worker with a **cron trigger** (nightly) pulls activities from the Garmin Connect **personal API** and upserts running activities into `runs`.
- The Garmin key/token is stored **only** as a Worker secret (`wrangler secret put`), never in the repo.
- Show runs in the year grid and week view, plus a running progress view (distance and pace).

## Security
- The app has its own login, so Cloudflare Access is turned off for the app.
- No secrets in the repo. Add `.dev.vars` to `.gitignore`.
