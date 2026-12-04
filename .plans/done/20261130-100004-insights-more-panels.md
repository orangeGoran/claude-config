# Plan: Insights more panels — speed, run outcomes, the most expensive runs, open PRs, quota and scout

- **Base**: main
- **Parent**: .plans/20261126-113131-plans-insights-parent.md

## Goal

Add six panels to the Insights page (`/insights`), from data that the dashboard has today: **Most expensive runs**, **Run outcomes**, **Speed** (launch to PR, PR to merge, minutes per phase), **Waiting for you** (the open PRs of the plans, oldest first), **Quota and forecast** (the Claude and Codex plan limits, and when the limit comes at the current pace) and **Scout** (proposed, confirmed, dismissed and waiting proposals per project). This is plan 3 of the parent plan ("Plans, in order" → 3). The quality panels (review rounds, findings fixed or deferred, revert checks) need new run-log fields; they go to plan 4 of the parent plan (not written).

Example, end to end:

1. The owner opens `/insights`, period **Last 30 days**, both chips on, picker **All projects** (in this example the local time zone is UTC). The run log has three made-up runs: `demo-api/20261120-100000-add-export` (cost 3.75, launched 2026-11-20 10:00, ended 10:50, PR #7, outcome `needs-you`, phases `implement` wall 20 min, `test` wall 10 min), `demo-web/20261124-090000-fix-header` (cost 1.25, outcome `failed`, no PR) and `demo-web/20261125-090000-add-footer` (cost null, outcome `running`).
2. The page has the state of `GET /api/state` already: plan `demo-api/20261120-100000-add-export` has `pr: { number: 7, state: 'OPEN', isDraft: true, createdAt: '2026-11-20T10:49:00Z', … }`; the archived plan `demo-api/20261110-100000-old-fix` has `pr: { number: 5, state: 'MERGED', createdAt: '2026-11-10T11:00:00Z', mergedAt: '2026-11-12T11:00:00Z' }`.
3. Most expensive runs: `add-export` $3.75 (30 min: its `minutes`, the sum of the phase times), `fix-header` $1.25 (the null-cost run is not listed).
4. Run outcomes: one bar, PR opened 1, Failed 1, Ended without a result 1.
5. Speed: Launch to PR 49 min (1 run: PR #7 `createdAt` 10:49 minus `launched` 10:00), PR to merge 2 d 0 h (1 PR); Minutes per phase: `implement` 20 min, `test` 10 min.
6. Waiting for you: `demo-api` · #7 (draft) · `20261120-100000-add-export` · open for 6 d 13 h (at 2026-11-26 23:59 local). A click on the row opens that plan on the Dashboard.
7. Quota and forecast: Claude Weekly 62% used, reading 3 days after the window start → "At this pace, the limit comes Fri 10:00" (the page's local format); Codex 5-hour 24% → "At this pace, it lasts to the reset".
8. Scout: `demo-api`: Proposed 4, Confirmed 2, Dismissed 1, Waiting 1.
9. The owner clicks the `demo-web` chip off: the `demo-web` runs leave Most expensive runs, Run outcomes and Speed; the Scout and Waiting for you rows of `demo-web` go too. The Quota panel does not change (the limits are per account).
10. The owner picks `demo-api` in the header project picker: the chips show only `demo-api`, and every panel (the old four and the new six, except Quota) counts only `demo-api`. **All projects** in the picker brings both chips back.

## Context

- Parent plan sections: "Owner decisions (2026-11-26)" → Page, First panels; "Plans, in order" → 2 (the page this plan extends) and 3 (this plan).
- What exists (verified in this session): `apps/dashboard/insights.mjs` `insightsRuns()` sends `{ project, slug, launched, ended, mode, outcome, pr, results, cost, phases, minutes }` per run; `phases[name]` is `{ cost, wall, active }` (minutes, `usageFields()`); `outcome` is one of `running`, `needs-you`, `failed` or null (`OUTCOMES`, `reportFields()`). `app.js` has the `// --- insights math ---` block, the Insights drawing block (`loadInsights()`, `renderInsights()`, `insWeekPanel()` … `insFunnelPanel()`), `usagePeek()` (`GET /api/usage`), `scoutPeek()` (`GET /api/scout`), `openSession(key)` and `find(key)`. `server.mjs` has `PR_JQ`, `refreshPrList()` (the `pr` object of each branch: `number, state, isDraft, title, url, head, base, baseSha, mergedAt`), `usageState()` (`{ claude: { windows }, codex: { windows, plan } }`, a window is `{ name, pct, resetsAt, at, reset? }`) and `scoutStatus()` (`projects[].learn.stats[check] = { proposed, waiting, confirmed, dismissed, resolved, gone }`, from `learn()` in `apps/scout/scout.mjs`).
- Nested rules: `apps/dashboard/AGENTS.md` "Every view follows the project picker" — this plan makes the whole Insights page follow it (see the next section).
- Decisions taken for this plan: see the next section.
- Open decisions this plan does not take: none.

## Decisions taken for the owner

- **The quality panels go to plan 4, with no bootstrap template change.** The run reports already carry lines in formats that the templates fix: `Revert checks: <k> killed, <s> survived, <i> invalid.` (`/test-review` SKILL.md, step "report"; every run report of this repo has it: `find .plans/auto-runs -name "2*.md" -not -name "*-pr-body.md" -not -name "*-decision-sheet.md" -not -name "*-review-rounds.md" -not -name "*-codex-round-*" -exec grep -L -E "^Revert checks: [0-9]+ killed" {} +` lists none), the `F<n>. file:line — gist — fixed | deferred | decided (…)` lines and the per-round lines of `/skill-4-verify` (its Step 3 report format). Plan 4 parses those lines into new run-log fields; a report without them shows as "no data" with an "N of M runs have this data" sub line, as in the preview. A new fixed line would wait for the whole template chain and still give nothing for the old runs. Free text is never parsed.
- **Plan 3 has no run-log change.** Every panel of this plan reads data that exists: the run log, the PR list of `GET /api/state`, `GET /api/usage` and `GET /api/scout`. So the plan does not touch `insights.mjs` and needs no migration.
- **The PR list gets `createdAt`.** `PR_JQ` adds `createdAt: .created_at` and `refreshPrList()` adds `createdAt: p.createdAt || null` to each `pr` object. PR to merge and Waiting for you need the time the PR opened; the GitHub REST answer has it, so this costs no new request.
- **Launch to PR is `pr.createdAt − launched`**, for a run whose plan (same `project/slug` in the page's `plans`) has a PR with the same number as the run's `pr.number` and a parsable `createdAt` that is not before `launched`. Other runs are left out and the tile says how many runs count. Not `ended − launched`: `ended` is the change time of the run log (`runRecord()` in `insights.mjs`), and the run's `pr` can be carried from an earlier line (`CARRIED`), so `ended` is not the time the PR opened.
- **PR to merge is `mergedAt − createdAt` of every plan PR with state `MERGED`** (open and archived plans), dated by `mergedAt` for the period. A PR without `createdAt` is left out.
- **Waiting for you lists the open PRs of the active (not archived) plans**, draft or ready, oldest `createdAt` first (no `createdAt`: last), at most 10 rows and a "+N more" line. It ignores the period (it is "now"). A row click calls `openSession(key)`, which switches to the Dashboard (the existing rule in `renderDetail()`). `openSession()` returns early when `key === selected`, but `selected` is always null while Insights shows (`showInsights()` sets `selected = null`; `readUrl()` does the same on `/insights`), so the click always opens the plan.
- **Insights draws again when the PR data of the plans changes.** `refreshOnce()` redraws Insights today only when the project colours change (`projLookKey !== insLookDrawn`). It also redraws when a new key `insPrKey()` (the `key`, `pr.number`, `pr.state`, `pr.createdAt` and `pr.mergedAt` of every plan, joined) differs from the key of the last drawing (`insPrDrawn`). So a PR that opens or merges shows within one state refresh, and Waiting for you fills when the PR list arrives after the first drawing.
- **Run outcomes has five kinds, in this order:** Failed (`outcome === 'failed'`), PR opened (a `pr`), Done, no PR (`outcome === 'needs-you'`, no `pr`), Ended without a result (`outcome === 'running'`), No outcome (the rest). The first kind that matches counts. The colours are `--bad`, `--ok`, `--run`, `--warn`, `--dot`. No mode names are used, so the panel does not depend on the `auto-pipeline.sh` mode list.
- **Minutes per phase is the median `wall` of each phase name in the runs of the period, over the runs whose `wall` for it is above 0**, largest first; no fixed phase list (the names come from the runs, as Cost by phase does). `unattributed` has `wall: null` (`run-usage.mjs` sets it), so it never shows.
- **Most expensive runs lists the 8 runs with the highest cost in the period** (a run with `cost: null` is left out), with Plan (slug), Project, Cost and Time (`minutes`). The row tooltip names the launch date, the most expensive phase and the PR number. A row does not open the plan (the plan of an old run can be gone).
- **Quota and forecast reads `GET /api/usage` through `usagePeek()`**, which keeps its last answer in a new `let usageNow` and draws Insights again when Insights shows. No new request and no server change. The forecast is linear: the window starts at `resetsAt − length` (5 hours for `five_hour`, 7 days for `seven_day`; another window name gets no forecast), the pace is `pct / (at − start)`, and the limit comes at `start + (at − start) × 100 / pct`. Before `resetsAt`: "At this pace, the limit comes <when>" (a time that is already past: "At the pace of the last reading, the limit has come"). Else: "At this pace, it lasts to the reset". `pct ≥ 100`: "The limit is reached". The server writes `resetsAt: 0` when it has no reset time (`usageClaudeSave()`, `usageCodex()`), so a reset text shows only when `resetsAt` is not 0, as `usagePill()` does. A failed or non-OK `/api/usage` request sets `usageErr` and keeps the last good reading (shown with its age); with no reading yet, the panel says "Cannot read the plan usage." instead of "loading…". The panel ignores the period, the chips and the picker (the limits are per account).
- **Scout reads `GET /api/scout` in `loadInsights()`**, as a second request whose failure leaves only the Scout panel empty ("No scout data"). It sums `learn.stats` of each project over all checks. The stats have no dates, so the panel is all time and says so ("all time"), as the Plans pipeline panel ignores the period. The Scout panel lists only the projects that have a chip that is on (a scout project that is not registered and not in the run log has no chip, so it never shows). A project with no proposal is left out. No scout project at all gives "The scout is not set up for any project."; scout projects but no row gives "No scout proposals for the shown projects."
- **The whole Insights page follows the header project picker, and the chips narrow inside the pick.** `apps/dashboard/AGENTS.md` says every view that lists plans or run counts follows the picker; today `renderInsights()` does not read `projScope`. This plan fixes that for all panels: the chip names are the names of today's list (`insNames()`) that `scopeHas(projScope, name, state)` holds (a project that is only in the run log has no group, so it shows only with **All projects**; a pick with no chip shows no chip and empty panels, never the other projects). The chip clicks use the same names (`insChipNames()`), so the last-chip rule and the group chips see only the chips that show; the colours still come from the whole list. The names outside the pick join the hidden names (`insHidden`) that every sum gets, so the old panels (KPIs, Spend, Cost by phase, Projects, Plans pipeline) follow the pick too. `scopeSet()` calls `renderInsights()` when Insights shows. Quota is the one exception (per account).
- **The grid uses the existing widths.** The six new panels go in pairs after the Plans pipeline: Most expensive runs (`w7`) + Run outcomes (`w5`), Speed (`w7`) + Quota and forecast (`w5`), Waiting for you (`w7`) + Scout (`w5`). The 900 px rule already puts every `w7` and `w5` panel in one column.
- **Durations use one new text function, `insDur(ms)`:** under 60 s (raw value) `<1 min` (so 40 s gives `<1 min`); then the whole minutes are rounded first: under 60 → `21 min`, under 1440 → `3 h 10 min`, else the whole hours are rounded and split → `2 d 4 h`. `insMin()` stays for the minutes of a run.
- **The PR panels count what the PR list holds**: the newest 200 PRs of each repo (`listPrs()`), one PR per branch (`refreshPrList()`). The docs say so. An older merged PR is not in PR to merge.
- **A PR merge date uses the period rule of the runs** (`> from`, `<= to`, as `insPick()`), so the two agree at the period edges.
- **The watcher's own `createdAt` goes.** `WATCH_PR_JQ` adds `createdAt: .created_at` to `PR_JQ` today; after this change `PR_JQ` has it, so `WATCH_PR_JQ` adds only `closedAt` and `updatedAt`, and its comment stays right.

## Hard rules

- **Restart after dashboard changes.** The plan changes `apps/dashboard/server.mjs` and the page files. The run is in a worktree, so it does not restart. Its report lists under Open items: after the merge and `git pull` in the main checkout, run `pgrep -fl chat-relay.mjs`, and run `npm run restart` only when it shows that the live chats run under the relay.
- **No npm dependencies.** The panels are HTML and inline CSS bars made by `app.js`; no library is added.
- **Public repo: no private data.** Tests, docs and the changelog use made-up names (`demo-api`, `demo-web`, `insights-demo`) and made-up costs. The preview page holds real project names; none of them goes into the repo. The panels show no local paths (`GET /api/scout` sends paths with `~`, and the Scout panel reads only `name` and `learn.stats`).
- **Global rules affect every project.** Not touched: no change to the root `CLAUDE.md`, `skills/` or `skills/bootstrap-project/templates/`.
- **Never stop processes by name.** The tests use the suite's server and its `stop(child)` helper; the browser test stops its dashboard by its PID.
- **Tests for logic changes.** New page-function tests and markup tests in `apps/dashboard/test/dashboard.test.mjs`, and the PR test there asserts `createdAt`. All run in `npm test`.
- **Docs: current state only.** The "Insights" section of `docs/plans-dashboard.md` gets the new panel rows and rules, and the `docs/roadmap.md` entry says plan 3 is done, in ASD-STE100, one line per paragraph.

## Endpoint access

| Endpoint | Method | Access |
| --- | --- | --- |
| `/api/state` | GET | Unchanged: the same checks as every route (the `http.createServer` handler refuses a non-loopback client when `BIND` is not `127.0.0.1`, and `crossSiteReason(req)` refuses another host or site). Only the `pr` object of a plan gets the field `createdAt`. |

`/api/insights`, `/api/usage` and `/api/scout` are not changed; the page reads the last two in two more places.

## Contracts

- The `pr` object of a plan, a worktree and an upgrade chat in `GET /api/state` (built in `refreshPrList()`) gets `createdAt` (an ISO text, or null). Consumers: `apps/dashboard/page/app.js` (the new panels read it; the other readers ignore an extra field), the test "shows the PR on the plan's auto/<slug> branch and acts on it through gh" (its `deepEqual` changes). The Mac app (`apps/plans-mac/`) shows the page and does not read `/api/state` itself.
- Consumed, not changed: the `GET /api/insights` run fields (`insightsRuns()`), `GET /api/usage` (`usageState()`), `GET /api/scout` (`scoutStatus()` → `projects[].name`, `projects[].learn.stats`).
- No new `localStorage` key.

## Reference implementation

- Closest existing pattern: the Insights page of plan 2 (`.plans/done/20261127-230105-insights-page.md`): pure sums in the `// --- insights math ---` block, panel functions in the Insights drawing block, `renderInsights()` puts the panels in `.insgrid`.
- Files read end to end: `apps/dashboard/insights.mjs`; in `apps/dashboard/page/app.js` the insights math block, the Insights drawing block (`loadInsights()` to the init lines), `usagePill()`/`usagePeek()`, `openSession()`, `find()`, `refreshOnce()` (the `plans` mapping and the Insights redraw), `scopeSet()`/`setProjScope()`; in `apps/dashboard/server.mjs` `insightsBody()`, `listPlans()` (the `pr: prOf(slug)` fields of active and archived plans), `PR_JQ`, `listPrs()`, `refreshPrList()`, `usageClaudeSave()` … `usageState()`, `scoutStatus()`; `apps/scout/scout.mjs` `outcomeOf()`, `learn()`, the end of `scanProject()`; `apps/dashboard/page/app.css` the insights rules and the colour tokens; `apps/dashboard/test/dashboard.test.mjs` the harness (`FAKE_GH`, `before`, `start`), the PR test, `insMath()`, `insRun()`, the markup test "the page: the Ship | Stats switch, the Insights section and the page switch wiring"; `docs/plans-dashboard.md` "Insights"; the preview page `2026-11-26-plans-insights-preview.html` (`topRuns()`, `minutes()`, `outcomes()`, the Waiting for you, Quota and Scout markup).
- Mirror:
  - The preview's `topRuns()` → `insTop(rs, n)` + `insTopPanel()`.
  - The preview's `minutes()` → `insPhaseMinutes(rs)` + bars of `insPhasePanel()` style (`.inshb`).
  - The preview's `outcomes()` → `insOutcomes(rs)` + `insOutcomePanel()` (a stacked bar + legend).
  - The preview's Waiting for you table → `insWaiting(plans, off, now)` + `insWaitPanel()`.
  - The preview's Quota and forecast meters + `usagePill()` → `insForecast(w, now)` + `insQuotaPanel()`.
  - The preview's Scout table → `insScout(projects, off)` + `insScoutPanel()`.
  - `insProjects()` / `insProjPanel()` (a table with `.instable` in `.instscroll`) → the new tables.
  - `insKpis()` tiles / `.insstep` → the two Speed tiles.
- Deviations:
  - Waiting for you, PR to merge, Quota and Scout read the page's `plans`, `usageNow` and `insScout` data, not `GET /api/insights` — the data is already on the page or behind an existing endpoint, so the server needs no new builder and no cache key for the PR list or the usage files.
  - The Scout panel is all time, not "last 30 days" as in the preview — `learn.stats` has no dates.
  - The preview's Review rounds sub panel is not built — plan 4.

## Affected files

- `apps/dashboard/server.mjs` — modified: `PR_JQ` adds `createdAt: .created_at`; `refreshPrList()` adds `createdAt: p.createdAt || null` to the `pr` object; `WATCH_PR_JQ` no longer adds `createdAt`.
- `apps/dashboard/page/app.js` — modified: the insights math block gets `INS_WINDOW_MS`, `insDur()`, `insTop()`, `insPhaseMinutes()`, `insOutcomes()`, `insLaunchToPr()`, `insPrToMerge()`, `insWaiting()`, `insForecast()`, `insScout()`; `usagePeek()` keeps `usageNow`/`usageErr` and draws Insights again; `scopeSet()` draws Insights when it shows; `refreshOnce()` also redraws Insights when `insPrKey()` changes; the Insights drawing block gets `insScoutData`, `insPrKey()`, `insPrDrawn`, `insChipNames()` (used by `renderInsights()` and both chip branches of the `#insights` click handler), `insHidden` and `insLook(n, all)` in `renderInsights()`, the `/api/scout` load in `loadInsights()`, `insTopPanel()`, `insOutcomePanel()`, `insSpeedPanel()`, `insQuotaPanel()`, `insWaitPanel()`, `insScoutPanel()`, the six panels in `renderInsights()`, `[data-open]` in its `focusSel`, and the `data-open` row click and Enter key on `#insights`.
- `apps/dashboard/page/app.css` — modified: `.insstack` (the outcome bar), `.inslegend`, `.insduo` (the two Speed tiles), `.insmeter` (the quota meter), `.inswait` row button; the 520 px rule for `.insduo`.
- `apps/dashboard/test/dashboard.test.mjs` — modified: the `FAKE_GH` list fixture PR #7 gets `createdAt`, the PR test's `deepEqual` asserts it; `insMath()` returns the new functions; new page-function tests; the markup test asserts the six panel titles, the `data-open` handler and `usageNow`.
- `docs/plans-dashboard.md` — modified: the "Insights" section: six rows in the panel table, the rules of the new panels (the outcome kinds, launch to PR, PR to merge, the newest-200-PR limit, the forecast, the scout counts are all time, the quota ignores the chips and the picker), and that the page follows the project picker.
- `.plans/20261126-113131-plans-insights-parent.md` — modified: the plan 3 entry names `.plans/done/20261130-100004-insights-more-panels.md` (done).
- `docs/roadmap.md` — modified: the "Plans Insights" entry says plan 3 (`.plans/done/20261130-100004-insights-more-panels.md`) is done and plan 4 (quality panels) is not written yet.
- `changelog.d/20261130-insights-more-panels.yaml` — new: the release note.

## Wiring & registration

| Thing | Declared in | Exported by | Imported by the consumer | Registration points |
| --- | --- | --- | --- | --- |
| `createdAt` of a PR | `apps/dashboard/server.mjs` `PR_JQ`, `refreshPrList()` | — (JSON field of `GET /api/state`) | `app.js` through `plans` (`refreshOnce()` copies `p.pr`) | — |
| the new math functions | `app.js`, inside `// --- insights math ---` … `// --- end insights math ---` | — | `app.js` drawing block; `dashboard.test.mjs` `insMath()` (its `return { … }` list gets the new names) | — |
| `usageNow` | `app.js`, next to `usagePeek()` | — | `insQuotaPanel()` | set in `usagePeek()` |
| `insScoutData` | `app.js` Insights drawing block | — | `insScoutPanel()` | set in `loadInsights()` |
| `insPrKey()`, `insPrDrawn` | `app.js` Insights drawing block | — | `refreshOnce()` (declared earlier in the file; it calls `insPrKey()` only at run time, after the whole script ran) | `insPrDrawn` set in `renderInsights()` |
| the six panels | `app.js` `renderInsights()` | — | the page | one `panel(...)` call each in the `.insgrid` string |

No new route, module, job or server-side provider.

## Breaking changes

- The `pr` object in `GET /api/state` has one more field. The PR test's `deepEqual` (`dashboard.test.mjs`, "shows the PR on the plan's auto/<slug> branch…") changes with it. `app.js` readers of `p.pr` read named fields only (`grep -n "\.pr\." apps/dashboard/page/app.js`).
- Other users of `PR_JQ`: `WATCH_PR_JQ` (the watcher; it drops its own `createdAt`, so the field is there once, with the same value) and `openPrsOf()` (its rows get one more field; its callers read named fields). `apps/dashboard/test/watcher.test.mjs` already gives `createdAt` in its fake rows (`prRow()`).
- The Insights page now follows the header project picker: with a single project or a group picked, the old panels count fewer projects than before. This is the rule of `apps/dashboard/AGENTS.md`.
- Other plans written now (20261127-230104 … 20261130-100003) also edit `server.mjs`, `app.js` and `app.css`; this plan uses no code of them, so it has no `Waits for` line (owner decision 1A, 2026-11-30). `/skill-5-ship` merges `main` first, and the second plan to merge on a shared file fixes the conflict with `/merge-parent`.

## Steps

1. Before the first edit, open `apps/dashboard/page/app.js` `renderInsights()`, `loadInsights()`, `usagePeek()`, `openSession()` and the insights math block, and `apps/dashboard/server.mjs` `PR_JQ` and `refreshPrList()`, on the merged `main` of the sibling plans. On a difference with the names in Context, follow the code and say so in the run report.
2. In `apps/dashboard/server.mjs`, add `createdAt: .created_at,` to `PR_JQ` (after `mergedAt: .merged_at`), and `createdAt: p.createdAt || null` to the `pr` object in `refreshPrList()`. In `WATCH_PR_JQ`, remove `createdAt: .created_at, ` from the replace text (it keeps `closedAt` and `updatedAt`). Run `node --test apps/dashboard/test/watcher.test.mjs`.
3. In `apps/dashboard/test/dashboard.test.mjs`, add `createdAt: '2026-11-20T10:00:00Z'` to PR #7 of the `list.json` fixture in `before()`, and add `createdAt: '2026-11-20T10:00:00Z'` to the `deepEqual` of the PR test. Run `node --test apps/dashboard/test/dashboard.test.mjs`.
4. In the insights math block of `app.js`, add (each with a one-line ASD-STE100 comment, no `document`, no `localStorage`):
   - `const INS_WINDOW_MS = { five_hour: 5 * 3600e3, seven_day: 7 * INS_DAY };`
   - `insDur(ms)`: null → `–`; under 60 000 ms (raw) → `<1 min`; else round the whole minutes first: under 60 → `N min`, under 1440 → `H h M min`; else round the whole hours and split → `D d H h` (47.9 h gives `2 d 0 h`).
   - `insTop(rs, n = 8)`: the runs with a number `cost`, highest first, at most `n`; each `{ project, slug, cost, minutes, launched, pr, big }`, with `big` = `{ name, cost }` of the phase with the highest number `cost`, or null.
   - `insPhaseMinutes(rs)`: `[{ name, median, n, max }]` over the phase names of `rs` whose `wall` is a number above 0, `median` by `insMedian()`, largest median first.
   - `insOutcomes(rs)`: `[{ k, n }]` for the kinds Failed, PR opened, Done, no PR, Ended without a result, No outcome (the first match counts, see Decisions), kinds with `n: 0` left out.
   - `insLaunchToPr(rs, plans)`: `{ median, n }`, `median` in ms of `Date.parse(plan.pr.createdAt) − Date.parse(run.launched)` over the runs with a `pr` and a parsable `launched` whose plan (`plans` entry with `key === run.project + '/' + run.slug`) has `pr.number === run.pr.number` and a parsable `pr.createdAt` that is not before `launched`; other runs are left out; no run → `{ median: null, n: 0 }`.
   - `insPrToMerge(plans, { span, off })`: `{ median, n }` over the plans whose `pr.state === 'MERGED'`, with parsable `pr.createdAt` and `pr.mergedAt`, `mergedAt` in `span` (`> from`, `<= to`, the rule of `insPick()`; `span` null is all time), and `project` not in `off`; a negative difference is left out.
   - `insWaiting(plans, off, now)`: `[{ key, project, slug, number, isDraft, openMs }]` for the plans with `!archived`, `pr.state === 'OPEN'` and `project` not in `off`; `openMs = now − Date.parse(createdAt)` or null; oldest first, null last.
   - `insForecast(w, now)`: `{ pct, state, hitAt, resetsAt }` with `state` one of `reset` (`w.reset`), `reached` (`pct ≥ 100`), `came` (the linear hit time is before `resetsAt` and not after `now`), `before-reset` (the hit time is before `resetsAt` and after `now`; `hitAt` set), `lasts` (it is not before `resetsAt`), `unknown` (`resetsAt` 0 or missing, a name not in `INS_WINDOW_MS`, `pct ≤ 0`, or the reading is not after the window start). The reading time is `w.at`, else `now`. `resetsAt` is null in the answer when `w.resetsAt` is 0 or missing.
   - `insScout(projects, names, off)`: `[{ name, proposed, confirmed, dismissed, waiting }]`, the sums of `learn.stats` over all checks of each project whose name is in `names` (the chip names) and not in `off` (a missing `learn` or `stats` gives 0), rows with `proposed: 0` left out, most proposed first.
5. In `dashboard.test.mjs`, add the new names to the `return { … }` list of `insMath()` and add the page-function tests (see Tests). Run `node --test apps/dashboard/test/dashboard.test.mjs`.
6. In `app.js`, next to `usagePeek()`: add `let usageNow = null, usageErr = false;`; in `usagePeek()`, take the answer only when `res.ok` (a non-OK answer counts as a failure); a failure sets `usageErr = true` and keeps the last good `usageNow` (the panel then shows the last reading with its "read <ago>" age; "Cannot read the plan usage." shows only while there is no reading yet) and returns; a good answer sets `usageErr = false` and `usageNow = u`, and, only when its JSON text differs from the last one (so an open tooltip is not closed every 60 s for nothing), after the header pills, `if (pageNow === 'insights' && insData) renderInsights();`. (`insData` is declared later in the file with `let`; the line runs only after the `await fetch`, so after the whole script ran, and the first `usagePeek()` call cannot hit the temporal dead zone. Keep the read after the `await`.)
7. In the Insights drawing block of `app.js`: add `let insScoutData = null;`. In `loadInsights()`, start `fetch('/api/scout')` beside the `/api/insights` fetch, in its own `try`: a good answer (`res.ok`) with an array `projects` sets `insScoutData` (only when `n === insReq`), an error keeps the last good value (the panel shows the last counts; with no good answer yet, "No scout data."). Draw after the `/api/insights` answer as today; when the scout answer comes later and Insights shows with `insData`, call `renderInsights()` again.
8. In the drawing block, add the panel functions (every server text through `esc()`/`escA()`, numbers through `String()`):
   - `insTopPanel(list, look)`: `insEmpty` when empty; else an `.instable` in `.instscroll` with Plan, Project (the `.pcx insdot` colour dot), Cost (`insUsd`), Time (`insMin`); each row has `data-tip` with the launch date (`insDay`), "Most expensive phase: <name> (<cost>)" when `big`, and "Draft PR #<n>" when `pr`.
   - `insOutcomePanel(kinds)`: `insEmpty` when empty; else `<div class="insstack">` with one `<i>` per kind (`flex:<n>`, the kind's colour token, `data-tip` "<kind>: <n> runs · <share>%") and `<div class="inslegend">` with the same kinds and counts.
   - `insSpeedPanel(l2p, p2m, mins)`: `<div class="insduo">` with two `.insstep` tiles: "Launch to PR" (`insDur(l2p.median)`, "<n> runs") and "PR to merge" (`insDur(p2m.median)`, "<n> PRs"); then the title "Minutes per phase" and one `.inshb` bar per phase (`insMin(median)`, `data-tip` "median of <n> runs · slowest <insMin(max)>"); "No runs in this period." when there are no phases.
   - `insQuotaPanel(u, err, now)`: for Claude and Codex, each window (the 5-hour one first, as `usagePill()` sorts), the name from `USAGE_LONG` (else the raw name), `<div class="insmeter"><i style="width:<pct>%"></i></div>` (`bad` from 90%, `warn` from 75%, as `usagePill()`), and the text of `insForecast()` (`usageWhen()` for the times; the " It resets <when>." part only when `resetsAt` is not null): `before-reset` "<pct>% used. At this pace, the limit comes <when>."; `came` "<pct>% used. At the pace of the last reading, the limit has come."; `lasts` "<pct>% used. At this pace, it lasts to the reset (<when>)."; `reached` "The limit is reached."; `unknown` "<pct>% used."; `reset` "Reset since the last reading."; plus " · read <ago(at)>" when `at`; no windows: the same "no reading" texts as `usagePill()`; `u` null and `err`: "Cannot read the plan usage."; `u` null: "loading…".
   - `insWaitPanel(rows, look)`: "No open PRs." when empty; else an `.instable` with Project, PR (`#<n>`, and " · draft"), Plan (the slug), Open for (`insDur(openMs)`); each row is `<tr class="inswait" data-open="<key>" tabindex="0">`; at most 10 rows, then `+<N> more`.
   - `insScoutPanel(rows, scoutProjects, look)`: `insScoutData` null → "No scout data."; no scout project at all (`scoutProjects` empty) → "The scout is not set up for any project."; no row → "No scout proposals for the shown projects."; else an `.instable` with Project, Proposed, Confirmed, Dismissed, Waiting.
9. In `renderInsights()`:
   - **The picker.** Add `const insChipNames = () => insNames().filter((n) => scopeHas(projScope, n, state));` next to `insNames()`. In `renderInsights()`: `all = insNames()`, `names = insChipNames()` (no fallback: a pick with no chip gives no chip, every panel but Quota shows its empty text, and the chip row says "No project of this pick is in the run log or the registry."), `off = insOff(insF.off, names)` as today, and `insHidden = [...off, ...all.filter((n) => !names.includes(n))]`. Pass `insHidden` (not `off`) to `insPick()`, `insPrevious()`, `insFunnel()` and the new functions; the chips and the group chips use `names` and `off`. The colours stay on the whole list: `look = (n) => insLook(n, all)` (`insLook()` reads the registry part of its list by index). In the `#insights` click handler, the group-chip branch and the chip branch call `insChipNames()` instead of `insNames()`, so the last-chip rule and the group rule see only the chips that show. In `scopeSet()`, add `if (pageNow === 'insights' && insData) renderInsights();` after the other draws.
   - **The panels.** After the Plans pipeline panel, add: `panel('w7', 'Most expensive runs', insTopPanel(insTop(rs), look))`, `panel('w5', 'Run outcomes', insOutcomePanel(insOutcomes(rs)))`, `panel('w7', 'Speed', insSpeedPanel(insLaunchToPr(rs, plans), insPrToMerge(plans, { span, off: insHidden }), insPhaseMinutes(rs)))`, `panel('w5', 'Quota and forecast', insQuotaPanel(usageNow, usageErr, now), '<span class="dim">all projects</span>')`, `panel('w7', 'Waiting for you', insWaitPanel(insWaiting(plans, insHidden, now), look), '<span class="dim">open PRs, oldest first</span>')`, `panel('w5', 'Scout', insScoutPanel(insScout(sp, names, insHidden), sp, look), '<span class="dim">all time</span>')` with `sp = (insScoutData || {}).projects || []`.
   - **Redraw on PR or pick change.** Add `const insPrKey = () => projScope + '#' + plans.map((p) => p.key + ':' + (p.archived ? 'a' : '') + ':' + (p.pr ? [p.pr.number, p.pr.state, p.pr.isDraft, p.pr.createdAt, p.pr.mergedAt].join(',') : '')).join('|');` (the pick is in the key because `refreshOnce()` can change `projScope` without `scopeSet()`, through `scopeValid()` and `scopeFor()`) and `let insPrDrawn = null;`; `renderInsights()` sets `insPrDrawn = insPrKey()` where it sets `insLookDrawn`; in `refreshOnce()`, change the Insights line to redraw when `projLookKey !== insLookDrawn || insPrKey() !== insPrDrawn`.
   - **Focus and click.** Add `fa.dataset.open != null ? '[data-open="' + CSS.escape(fa.dataset.open) + '"]'` to `focusSel`. In the `#insights` click handler, add first: `const w = e.target.closest('[data-open]'); if (w && find(w.dataset.open)) return openSession(w.dataset.open);`; add a `keydown` handler on `#insights` that does the same for Enter on a `[data-open]` row.
10. In `apps/dashboard/page/app.css`, next to the insights rules: `.insstack` (a flex row, height 14px, radius, gap 2px; `i` with `display:block`), `.inslegend` (wrap, small dim text, a dot per kind), `.insduo` (two columns of `.insstep`, margin under it), `.insmeter` (the `.inshb .bar` look, full width; `i` width from the inline style; `.warn i` `--warn`, `.bad i` `--bad`), `.inswait` (`cursor:pointer`, `:hover`/`:focus-visible` background `--hover`). The 520 px rule keeps `.insduo` at two columns.
11. In `dashboard.test.mjs`, extend the markup test (see Tests). Run `node --test apps/dashboard/test/dashboard.test.mjs`.
12. In `docs/plans-dashboard.md`, section "Project picker": change the line "On **Stats**, the picker is in the header too: …" to say that on Stats the pick also narrows the chips and every panel except Quota. Section "Insights": change "for all projects on one page" to "for the projects of the [project picker](#project-picker) pick, on one page"; add the six rows to the panel table, and bullets for: the page follows the [project picker](#project-picker) and the chips narrow inside the pick (Quota is per account); the outcome kinds and their order; launch to PR (the PR's open time minus the launch time, for runs whose plan still has that PR); PR to merge (`mergedAt − createdAt`, by merge date); the PR panels count the newest 200 PRs of each repo; Waiting for you (open PRs of active plans, oldest first, a click opens the plan, no period); the forecast rule; the Scout counts are all time; the quality panels are not on the page yet. In `.plans/20261126-113131-plans-insights-parent.md`, change the plan 3 heading to name `.plans/done/20261130-100004-insights-more-panels.md` (done). In `docs/roadmap.md`, in the "Plans Insights" entry, replace "plan 3 is not written yet" with: plan 3 (`.plans/done/20261130-100004-insights-more-panels.md`: more panels) is done and plan 4 (the quality panels) is not written yet.
13. Add the release note with `/changelog-entry` (`changelog.d/20261130-insights-more-panels.yaml`, `kind: added`, `audience: internal`, `scope: dashboard`; the summary names the restart line as the plan 2 entry does), and check it with `node .claude/scripts/changelog-validate.mjs --base origin/main`.

## Tests

### Unit tests

`apps/dashboard/test/dashboard.test.mjs`, page functions through `insMath()`, with `INS_NOW` (2026-11-26 23:59 local) and `insRun()`:

- `insDur`: null → `–`; 30 s → `<1 min`; 21 min → `21 min`; 3 h 10 min → `3 h 10 min`; 59.6 min → `1 h 0 min`; 2 d 4 h → `2 d 4 h`; 47.9 h → `2 d 0 h`.
- `insTop`: runs with costs 1, null, 5, 3 and 9 more runs of cost 0.5 → 8 entries, first cost 5, then 3, 1; no entry with null cost; `big` is the phase with the highest cost (`{ implement: { cost: 2 }, test: { cost: 3 } }` → `test`); a run with `phases: {}` has `big: null`.
- `insPhaseMinutes`: runs with `implement` wall 20, 10, 0 and `test` wall 5, and `unattributed` wall null → `implement` median 15 with `n: 2` and `max: 20` first, `test` 5; no `unattributed` row.
- `insOutcomes`: one run of each kind plus a `failed` run with a `pr` → Failed 2 (a failed run with a PR counts as Failed), PR opened 1, Done, no PR 1, Ended without a result 1, No outcome 1, in that order; runs of only `needs-you` with PR → one kind.
- `insLaunchToPr`: a run with PR #7 launched 10:00, ended 11:30, and its plan's PR #7 `createdAt` 10:49 → median 49 min in ms (not 90: `ended` is not used), `n: 1`; left out: a run without PR, a run with `launched: null`, a run whose plan has PR #8 (another number; a carried PR), a run whose plan has no `createdAt`, a run whose plan PR opened before `launched`, a run with no plan in `plans`; no run → `{ median: null, n: 0 }`.
- `insPrToMerge`: plans with a MERGED PR (created 2026-11-10 11:00, merged 2026-11-12 11:00), an OPEN PR, a MERGED PR without `createdAt`, and a MERGED PR merged 40 days ago → with the 30-day span `{ median: 2 days in ms, n: 1 }`; with `span: null` `n: 2`; with `off: ['demo-api']` (the project of the first) `n: 0`; a PR merged exactly at `span.from` is out and one merged exactly at `span.to` is in (the `insPick()` rule).
- `insWaiting`: an archived plan with an OPEN PR is left out; two OPEN PRs created 2026-11-20 and 2026-11-24 and one with `createdAt: null` → the 2026-11-20 one first, the null one last with `openMs: null`; `openMs` of the first is `INS_NOW − Date.parse(createdAt)`; `off` drops a project.
- `insForecast` (a fixed `now`): `seven_day`, `resetsAt` = now + 4 days, `at` = now, pct 62 → the window started 3 days ago, `state: 'before-reset'`, `hitAt` = start + 3 days × 100 / 62; pct 30 → `lasts`; the same pct 62 window read 2 days earlier (`at` = now − 2 days, so the hit time is before `now`) → `came`; pct 100 → `reached`; `reset: true` → `reset`; `resetsAt: 0` → `unknown` with `resetsAt: null`; name `30_minutes` → `unknown`; pct 0 → `unknown`.
- `insScout`: projects `demo-api` with `learn.stats` `{ 'ci-red': { proposed: 3, confirmed: 2, dismissed: 1, waiting: 0 }, flaky: { proposed: 1, confirmed: 0, dismissed: 0, waiting: 1 } }` → `{ name: 'demo-api', proposed: 4, confirmed: 2, dismissed: 1, waiting: 1 }`; `demo-web` with `learn: null` → left out; `scout-only` (not in `names`) with stats → left out; `off: ['demo-api']` → `[]`.

`dashboard.test.mjs`, the PR test: PR #7 in `GET /api/state` has `createdAt: '2026-11-20T10:00:00Z'` (the `deepEqual`). Without step 2 the field is missing and the test fails.

Markup test (the page from `GET /`, "the page: the Ship | Stats switch, the Insights section and the page switch wiring", or a new test next to it):

- `renderInsights()` names the panels `'Most expensive runs'`, `'Run outcomes'`, `'Speed'`, `'Quota and forecast'`, `'Waiting for you'` and `'Scout'`, in that order after `'Plans pipeline'`.
- `usagePeek()` sets `usageNow` and `usageErr` and calls `renderInsights()` when `pageNow === 'insights'`.
- `loadInsights()` fetches `/api/scout`.
- `insChipNames()` filters `insNames()` with `scopeHas(projScope,`; `renderInsights()` and both chip branches of the `#insights` click handler call `insChipNames()` (the handler no longer calls `insNames()`); `renderInsights()` passes `insHidden` to `insPick(` and calls `insLook(n, all)`; `scopeSet()` calls `renderInsights()` when `pageNow === 'insights'`.
- `insPrKey()` holds `projScope`, `archived` and `isDraft`; `refreshOnce()` redraws Insights when `insPrKey() !== insPrDrawn`; `focusSel` in `renderInsights()` has `data-open`.
- `usagePeek()` checks `res.ok`.
- The `#insights` click handler checks `[data-open]` and calls `openSession(`; a `keydown` handler on `#insights` handles Enter on `[data-open]`.
- In `server.mjs` (read as a file, the `PR_JQ` statement cut out with `pageBlock(server, 'const PR_JQ', 'const listPrs')`, because `TRIAGE_JQ` and `WATCH_PR_JQ` also hold `created_at` today), `PR_JQ` has `createdAt: .created_at`, `refreshPrList()` has `createdAt: p.createdAt || null`, and the `WATCH_PR_JQ` line has no `createdAt`.

### End-to-end tests

- The only server change is one field of the `pr` object in `GET /api/state`; the PR test above runs against the suite's server with the fake `gh` (`list.json`), so it is the end-to-end case. No endpoint is new; no access rule changes, so no 403 case is added (the access test of `GET /api/state` stays).

### Harness constraints

- The suite runs no browser: the panel layout, the tooltips, the row click that opens a plan, the meters and the 390 px layout are checked in the Browser test. The node tests run the pure functions and check the wiring by text.
- The real `GET /api/usage` reads `~/.claude/pipeline-dashboard/usage-claude.json` and `~/.codex/sessions`; the forecast is tested as a pure function with made-up windows, not through the endpoint.
- `GET /api/scout` is not changed; the Scout sums are tested as a pure function with made-up `learn.stats`.
- The picker filter and the redraw on a PR change use `document`, `state` and `projScope` (outside the math block); they are checked by text in the markup test and by clicks in the Browser test (the picker columns of the table).

### AI output

None.

## Browser test

- Routes: `/insights` (all periods: Last 7 days, Last 30 days, All time), and `/dashboard?sel=<plan>` after a Waiting for you click.
- Siblings: the existing Insights panels (Spend per step, Cost by phase, Projects, Plans pipeline) must look and count the same as before; the header usage pills (they use the same `/api/usage` answer); the Scout drawer (same `/api/scout`).
- Same in every place: "every panel follows the picker and the chips":

  | Panel | A chip off | A group chip | Picker: one project | Picker: a group | The period |
  | --- | --- | --- | --- | --- | --- |
  | KPIs, Spend, Cost by phase, Projects, Plans pipeline | its runs leave | only the group's | only that project, one chip | only the group's chips | as before |
  | Most expensive runs | its runs leave | only the group's runs | only that project | only the group's | follows it |
  | Run outcomes | its runs leave | only the group's runs | only that project | only the group's | follows it |
  | Speed | its runs and PRs leave | only the group's | only that project | only the group's | follows it (PR to merge by merge date) |
  | Waiting for you | its PRs leave | only the group's | only that project | only the group's | does not change |
  | Scout | its row leaves | only the group's rows | only that project | only the group's | does not change |
  | Quota and forecast | does not change | does not change | does not change | does not change | does not change |

- Also: with Insights open, mark the OPEN PR of the fake `gh` list as MERGED (edit its `list.json`) and wait for the PR list to refresh (60 s) and one state refresh → Waiting for you and PR to merge change with no click. A run-log-only project shows only with **All projects** picked. Pick group G (projects A, B; C outside): click A off, then B → B stays on (the last chip of the pick); then **All projects** → A is off, B and C are on. Pick one project with no run and no plan counts → every panel but Quota is empty and the chip row says so. Turn an open PR from draft to ready, and archive a plan with an open PR → Waiting for you changes within one state refresh. Stop `/api/usage` (block it with `page.route`) after one good reading → the Quota panel keeps the reading with its age. A keyboard focus on a Waiting for you row stays on that row after the 60-second reload. A click and Enter on a Waiting for you row open that plan on the Dashboard (`/dashboard?sel=<key>`); Back gives Insights. A row tooltip in Most expensive runs and in the outcome bar shows its text. With no `/api/usage` reading, the Quota panel says the same as the header pill tooltip. Dark and light themes both read well; axe finds no new serious issue.
- Widths: 1440 px and 390 px with touch, for `/insights` (the new tables scroll inside their panel; the panels are one column under 900 px).
- Account and data: no login. A second dashboard with a throwaway `HOME` on `DASH_PORT=4911 QA_REPORTS_PORT=4912 DASH_NO_SUMMARY=1 DASH_NO_OPEN=1 DASH_WATCH_MS=0` (stopped by its PID), a registry of two made-up projects, a made-up run log of about 10 lines over 6 weeks (one `cost: null`, one `running`, one `failed`, three with a PR), a fake `gh` on `PATH` whose PR list has one OPEN and two MERGED `auto/` PRs with `created_at` (as the suite's `FAKE_GH`), a made-up `usage-claude.json` (`seven_day` 62%, `five_hour` 24%) and a made-up `scout.json` + `state/<project>/scout.json` with `learn.stats`. Block `POST /api/launch*` and `/api/registry` with `page.route`.
- What to compare: the old app on http://127.0.0.1:4899 against the new code on 4911. Old: Insights ends with Plans pipeline. New: the six panels after it, with the counts of the made-up data (the test lists the expected numbers before the run); the four old panels show the same numbers as on 4899.

## How to verify

```bash
node --test apps/dashboard/test/dashboard.test.mjs
npm test
grep -n "mergedAt: .merged_at, createdAt: .created_at" apps/dashboard/server.mjs
grep -n "Waiting for you" apps/dashboard/page/app.js
grep -n "Most expensive runs" docs/plans-dashboard.md
node .claude/scripts/changelog-validate.mjs --base origin/main
```
