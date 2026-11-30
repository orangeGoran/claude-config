**Validation round:** 1

## Plan validation: 20261130-100004-insights-more-panels.md

**Verdict:** APPROVE WITH CHANGES

The plan matches the code well. Every named function, field and file exists where the plan says. The TDZ reasoning is right, and the fixture change breaks no other test. There is one blocking defect: the quota text for the `unknown` state prints a 1970 reset time when `resetsAt` is 0. There are also a few missed `PR_JQ` consumers, an example that contradicts the `minutes` field, and some stale-redraw edge cases.

### Blocking issues

- [Edge cases / wrong data] The `insQuotaPanel()` text for `state: 'unknown'` is "<pct>% used. It resets <when>." (plan Steps 8). But `insForecast()` returns `unknown` exactly when `resetsAt` is missing or 0 (plan Steps 4 and the test "`resetsAt: 0` → `unknown`"). `usageWhen(0)` gives a 1970 time such as "Thu 01:00". The server writes `resetsAt: (w.resets_at || 0) * 1000` for Codex and `(w.resetsAt || 0) * 1000` for Claude — apps/dashboard/server.mjs:2992 and :3032. The header pill already guards this with `w.resetsAt ? ', resets ' + usageWhen(w.resetsAt) : ''` (apps/dashboard/page/app.js:6605). Without the guard the panel shows a wrong reset time. Fix: for `unknown` with no `resetsAt`, the text is "<pct>% used." with no reset part, as `usagePill()` does. Add a unit or markup test of that text.

### Non-blocking concerns

- [Breaking changes / consumer search] `PR_JQ` has two more consumers that the plan does not list:
  - `WATCH_PR_JQ = PR_JQ.replace(/\}\]$/, ', createdAt: .created_at, closedAt: .closed_at, updatedAt: .updated_at}]')` (apps/dashboard/server.mjs:2228-2229). After step 2 this jq object has `createdAt` twice. jq keeps the last one, so it still works, but the comment "PR_JQ plus the times the watcher compares" becomes wrong.
  - `openPrsOf()` (apps/dashboard/server.mjs:2419). Its rows get one more field.
  - Suggestion: list both under Breaking changes, and drop `createdAt: .created_at,` from the `WATCH_PR_JQ` replace text (also fix its comment).
- [Discrepancy in the example] Example step 3 says `add-export` $3.75 "(50 min)". The Time column is `insMin(minutes)` (Steps 8, `insTopPanel`). `minutes` is the sum of the phase `wall` values (apps/dashboard/insights.mjs:96-113), so it is 20 + 10 = 30 min. The 50 min is `ended − launched` (Speed). Suggestion: change the example to "(30 min)", or say that Time is the run's wall minutes.
- [Hard rules / nested AGENTS.md] apps/dashboard/AGENTS.md: "Every view follows the project picker. A view that lists plans, worktrees, tabs or run counts checks `scopeHas(projScope, …)`". The exceptions it names are Alerts, `setMood` and ⌘K. The existing Insights page already ignores `projScope` (apps/dashboard/page/app.js:6800-6846 has no `scopeHas`). The plan's decision "follow the Insights chips, not the header project picker" is reasoned. But the Hard rules section does not name this folder rule, and "Waiting for you" is a new view that lists plans. Suggestion: name the rule in Hard rules, and add Insights (the chips) to the exception list in apps/dashboard/AGENTS.md in this plan. Or record it as an owner question.
- [Edge case / stale data] Waiting for you and PR to merge read the page's `plans`. But `refreshOnce()` redraws Insights only when `projLookKey` changes (apps/dashboard/page/app.js:4826). The server loads the PR list in the background, so the first `/api/state` answers have `pr: null` (see the wait loop in apps/dashboard/test/dashboard.test.mjs:1747-1750). So after a page load or a server restart, Waiting for you can say "No open PRs." for up to 60 s, until `loadInsights()` or `usagePeek()` redraws. A merged PR also stays listed for up to 60 s. Suggestion: in `refreshOnce()`, also redraw Insights when a short key of the open and merged PRs changes (for example the joined `key:state` of the plans with a `pr`).
- [Edge case / focus] `renderInsights()` keeps the focus only for `[data-days]`, `[data-proj]`, `[data-group]`, `#insPerBtn` and `[data-instable]` (apps/dashboard/page/app.js:6806-6810). A keyboard user on a `tr.inswait[tabindex=0]` row loses the focus on each 60-second redraw, and the plan now adds a second redraw source (`usagePeek()`). Suggestion: add `[data-open]` to `focusSel`.
- [Edge case] `usageNow` stays null when `/api/usage` fails every time, because `usagePeek()` returns before it sets anything (apps/dashboard/page/app.js:6612). The panel then says "loading…" forever. Suggestion: say what the panel shows after a failed read, or set a failed marker.
- [Edge case] The Scout panel has no text for "scout projects exist, but every row has `proposed: 0` or every row's chip is off". Step 8 then draws an empty table. Suggestion: add "No proposals yet." (or "No proposals for the projects that are on.").
- [Edge case] A stale reading (`w.at` long ago) can give `before-reset` with a `hitAt` that is already in the past. The text then says "the limit comes <a past time>". Suggestion: when `hitAt < now`, use the reading-age wording, or name the reading time ("read <ago>"), as `usagePill()` does.
- [Edge case] `insDur()`: 30 s gives `<1 min`, but the spec does not say what 40 s gives (does it round to `1 min`?). Step 4 says "whole minutes rounded first". Suggestion: say that `<1 min` is for a value under 30 s (rounded to 0), or for a value under 60 s, and test the border.
- [Scope / docs] The parent plan says "### 3. More panels — … (planned)" (.plans/20261126-113131-plans-insights-parent.md:29). Steps 12 updates docs/roadmap.md but not the parent plan. Suggestion: also mark plan 3 done in the parent plan, with its `.plans/done/` path.
- [Not verified] The preview page `2026-11-26-plans-insights-preview.html` is outside the repo, so the "Mirror" bullets (`topRuns()`, `minutes()`, `outcomes()`) were not checked against it.
- [Performance, minor] `GET /api/scout` also builds the scout log tail (200 lines), the AWS profiles and the run state (apps/dashboard/server.mjs:1767-1785). The page now calls it every 60 s while Insights shows. This is acceptable, but the plan could say so.

### Edge cases the plan should address

- `resetsAt` 0 or missing in the Quota text — a 1970 time shows (blocking above).
- The first `/api/state` answers before the PR list loads — Waiting for you says "No open PRs." for up to 60 s.
- A merged PR beyond the newest 200 PRs (`listPrs()` reads 2 pages, apps/dashboard/server.mjs:1871) has no `pr` on its archived plan. PR to merge "All time" then undercounts silently. Name this in the docs bullet, as the plan already does for Launch to PR.
- A scout project that is not registered and not in the run log has no chip, so the chips can never hide its row (`insScout(projects, off)` filters only by `off`).
- Scout projects exist but have no proposals — the panel shows an empty table.
- A run relaunched on a slug that already has a PR — check whether its `pr` and `ended` still make `ended − launched` the "launch to PR" time, or say that the time is the last run's.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (`insights math` block app.js:5235-5452, `insMedian` :5300, `INS_DAY` :5237, `usagePill`/`usagePeek`/`USAGE_LONG`/`usageWhen` :6594-6617, `openSession` :4989, `find` :200, `loadInsights`/`renderInsights` :6690/:6800, `PR_JQ` server.mjs:1867, `refreshPrList` :1880, `scoutStatus` :1767, `usageState` :3038, `learn()` scout.mjs:366, `FAKE_GH` test:30, `list.json` fixture :209, PR test `deepEqual` :1751, `insMath` :2427, `INS_NOW`/`insRun` :2432-2435; CSS tokens `--ok --run --warn --bad --dot --hover` app.css:6-15, the 900/520 px rules :1051-1059)
- [x] Reference implementation mirrored, deviations justified (the preview page itself is not verified)
- [ ] Breaking changes for changed symbols listed (consumer search done) — `WATCH_PR_JQ` and `openPrsOf()` are missing
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently (the picker-vs-chips decision is recorded, but see the nested AGENTS.md rule)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint — no new endpoint; the existing PR test covers the one new field
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (`OUTCOMES` values, `USAGE_LONG` and the window names are read from the sources; the hand-typed `INS_WINDOW_MS` keys match `codexWinName()` server.mjs:3014 and `USAGE_LONG`)
- [x] "How to verify" commands are real and can fail (`node --test`, `npm test`, the greps, and `changelog-validate.mjs`, which changelog.d/AGENTS.md names)

Checks that passed:

- **TDZ.** `usagePeek()` runs first at app.js:6616, before `let insData` at :6681. The `insData` read comes after `await fetch`, so it runs after the synchronous script has finished. `insScoutData` and `renderInsights()` are only read from code that runs later.
- **Fixture.** The fake `gh` returns `list.json` as it is (test:35), so the camelCase `createdAt` in the fixture reaches `refreshPrList()`. The only `deepEqual` of a full `pr` object is test:1751, and the other tests that rewrite `list.json` (:1832, :2955) assert single fields.
- **Pure functions.** The new math functions can live in the math block: they need only `INS_DAY` and `insMedian`, no `esc`, `usageWhen` or DOM.
- **Run outcomes.** The `running` → "Ended without a result" wording matches the existing docs (docs/plans-dashboard.md:194).

```
Update the plan at .plans/20261130-100004-insights-more-panels.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In Steps 8 (insQuotaPanel), give the `unknown` state the text "<pct>% used." with no reset part when `resetsAt` is 0 or missing, as usagePill() does (`w.resetsAt ? ', resets ' + usageWhen(w.resetsAt) : ''`). Add a test of that text. Today the plan prints usageWhen(0), a 1970 time. (evidence: apps/dashboard/page/app.js:6605, apps/dashboard/server.mjs:2992 and :3032)

SHOULD FIX:
1. List the other PR_JQ consumers under Breaking changes: WATCH_PR_JQ (it would get createdAt twice; drop `createdAt: .created_at,` from its replace text and fix its comment) and openPrsOf(). (evidence: apps/dashboard/server.mjs:2228-2229, :2419)
2. Fix example step 3: the Time column is `minutes` (the sum of the phase walls, 30 min), not ended − launched (50 min). (evidence: apps/dashboard/insights.mjs:96-113)
3. Name the apps/dashboard/AGENTS.md rule "Every view follows the project picker" in Hard rules, and add Insights (it follows its own chips) to its exception list in this plan, or record it as an owner question. (evidence: apps/dashboard/AGENTS.md, apps/dashboard/page/app.js:6800-6846)
4. Redraw Insights in refreshOnce() when the PR set of the plans changes (a short key of key:state for the plans with a pr), so Waiting for you does not say "No open PRs." for up to 60 s after a load. (evidence: apps/dashboard/page/app.js:4826, apps/dashboard/test/dashboard.test.mjs:1747-1750)
5. Add `[data-open]` to focusSel in renderInsights(), so a focused Waiting for you row keeps the focus after the redraws. (evidence: apps/dashboard/page/app.js:6806-6810)
6. Say what the Quota panel shows when /api/usage fails every time (today usageNow stays null: "loading…" forever). (evidence: apps/dashboard/page/app.js:6612)
7. Give the Scout panel a text for "scout projects, but no row with proposals" instead of an empty table.
8. Handle a stale reading whose hitAt is already past (do not say "the limit comes <past time>").
9. Say exactly which values insDur() shows as `<1 min` (under 30 s, or under 60 s) and test the border.
10. In Steps 12, also mark plan 3 done in the parent plan (.plans/20261126-113131-plans-insights-parent.md:29), with the .plans/done/ path.

ADD THESE EDGE CASES:
- A merged PR outside the newest 200 PRs has no pr, so PR to merge "All time" undercounts; say so in the docs.
- A scout project with no chip (not registered and not in the run log) cannot be hidden by the chips.
- A run relaunched on a slug that already has a PR: say what Launch to PR counts.

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.
