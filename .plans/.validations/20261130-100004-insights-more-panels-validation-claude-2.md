**Validation round:** 2

## Plan validation: 20261130-100004-insights-more-panels.md

**Verdict:** APPROVE WITH CHANGES

Round 2 focus: the round 1 edits (picker filter, `insPrKey` redraw, `insLaunchToPr` with plans, `insForecast` states and `resetsAt: null`, `insScout` with names, `WATCH_PR_JQ`, `focusSel`, `usageErr`). Every name the plan uses was checked against the source. One defect remains in the picker filter: the click handlers.

### Blocking issues

- [Picker filter / chips] Step 9 says "the chips, `insToggle()` and the group chips keep `names` and `off`", but the chip and group click handlers do not get `names` from `renderInsights()`. They call `insNames()` themselves, which gives every name, also the names outside the pick — `apps/dashboard/page/app.js:6851` (`const names = insNames(), members = insGroups(names)…; insF.off = insGroupOn(insOff(insF.off, names), names, members) ? [] : insGroupOff(names, members)`) and `app.js:6855` (`insF.off = insToggle(insF.off, insNames(), c.dataset.proj)`). The plan does not change them. — Why it breaks: the pick is group G = {A, B}, and C is outside it. A click on A gives `off = [A]`. A click on B: `insToggle([A], [A, B, C], 'B')` (`app.js:5437-5441`) counts B and C as on (2 > 1), so it gives `[A, B]`. Then `renderInsights()` does `insOff([A, B], [A, B])` (`app.js:5432-5435`): every chip is off, so all turn on. So the rule "the last chip that is on stays on" breaks inside a pick: a click on the last chip turns every chip on. Also, `dash-insights` saves `off: [A, B]`, so after **All projects** only C shows. The group chip has the same problem. With a pick of one project P in group G, the click sets `off` to every name outside G, all projects included. The pick hides no change, and the next **All projects** shows only G. — Fix: add one function that gives the chip names of the pick, for example `insChipNames()` = `insNames()` filtered by `scopeHas(projScope, n, state)` (or all names when the result is empty). Use it in `renderInsights()` and in both handlers (`app.js:6851`, `app.js:6855`). Add a markup assertion that the handlers do not call the bare `insNames()`. Add a Browser test row: pick a group, turn its chips off one by one, the last one stays on; then pick **All projects**, and every chip that was not clicked is still on.

### Non-blocking concerns

- [How to verify] `grep -n "createdAt: .created_at" apps/dashboard/server.mjs` matches today, before any change. `TRIAGE_JQ` (`server.mjs:1911`) has `createdAt: .created_at`, and `WATCH_PR_JQ` (`server.mjs:2229`) has it too. So the grep cannot fail. The markup test "PR_JQ has `createdAt: .created_at`" also passes for no reason if it reads the whole file. — Suggestion: grep `mergedAt: .merged_at, createdAt: .created_at`, and in the markup test, read only the `const PR_JQ =` statement (`server.mjs:1867-1868`).
- [Redraw] Step 6 redraws Insights on every good `/api/usage` answer, that is, every 60 s (`app.js:6617-6618`), even when nothing changed. Each redraw replaces `#insights` and its `.instip`, so an open tooltip goes away each minute. This is a second full redraw next to the 60 s `loadInsights()` (`app.js:6709`). The `refreshOnce()` comment says a state with the same data keeps the page "and its tooltip" (`app.js:6826`). — Suggestion: redraw only when the JSON text of the answer differs from the last one.
- [usageErr] `usagePeek()` parses any answer (`app.js:6613`). A non-OK answer with a JSON body (for example a 500 `{ error }`) is then a "good answer" and sets `usageNow` to the error object. The panel then shows the "no reading" texts, not "Cannot read the plan usage." — Suggestion: treat `!res.ok` as an error in Step 6.
- [Picker filter] The plan does not say which list `look` uses. `insLook(name, names)` (`app.js:6722-6727`) uses `names.indexOf(name) < reg` to find the registered projects. It works with the filtered `names` only because a run-log-only project never passes `scopeHas` with a pick. — Suggestion: write `look = (n) => insLook(n, all)`, so a colour never depends on the pick.
- [Stale pick] `refreshOnce()` can change `projScope` without `scopeSet()`. It falls back with `scopeValid` (`app.js:4781-4782`) or follows the selected plan (`app.js:4786`). A group change in Settings also changes `scopeHas` without a colour change. `projLookKey` holds name, client, color and short only (`app.js:432`). In these cases Insights keeps the old pick until the next 60 s reload. — Suggestion: add `projScope` and the group of each project to the redraw key next to `insPrKey()`, or name the delay in the docs.
- [Docs] Step 12 adds a bullet, but two lines that exist become wrong. `docs/plans-dashboard.md:183` says Insights shows the numbers "for all projects on one page". `docs/plans-dashboard.md:174` says a pick on Stats only "stays on Stats", and does not say that it filters the panels. — Suggestion: change both lines in Step 12 (current state only).
- [Empty pick fallback] Step 9: when `names` is empty, the page uses `all`. Then the header shows a pick while Insights counts every project. Today this cannot happen, because a registered project always has a chip (`insNames()`, `app.js:6711-6715`). It can happen only when the registry in `insData` and `state` differ for one refresh. — Suggestion: keep the fallback, and add a comment that it is for that short gap only.

Verified with no finding:
- `scopeHas(scope, project, projects)` (`app.js:206-211`), `insOff`/`insToggle`/`insGroupOn`/`insGroupOff` (`app.js:5422-5441`), and `insPick`/`insPrevious`/`insFunnel` with an `off` list (`app.js:5291-5299`, `5391-5396`). Passing `insHidden` as `off` works.
- `scopeSet()` (`app.js:5886-5895`) has a `pageNow === 'insights'` branch already; adding `renderInsights()` after the draws is safe.
- `refreshOnce()` Insights line (`app.js:4827`), `plans` mapping with `key` from the server (`server.mjs:596`, `630`), and `...p` keeps `key` and `archived` (`app.js:4787-4791`). `insPrKey()` is declared after `refreshOnce()` but read only at run time, as `insLookDrawn` is today.
- `insLaunchToPr` key `run.project + '/' + run.slug`: the run log key is `project/slug` (`insights.mjs:149`), and the same as the plan key.
- `openSession()` (`app.js:4990-4994`) → `renderDetail()` switches to the Dashboard (`app.js:871`). `selected` is null on Insights (`app.js:5534`, `845`). The F4 rejection stands.
- `insForecast`: `resetsAt` 0 is possible (`server.mjs:2992`, `3032`), and `reset: true` with `pct: 0` past the reset (`server.mjs:2997`). Codex `at` is the file mtime (`server.mjs:3032`). The test numbers are consistent. 62% after 3 of 7 days: the limit comes at now + 1.84 d, before the reset (`before-reset`). The same window read 2 days earlier: the limit came at now − 1.39 d (`came`). 30%: the limit comes after the reset (`lasts`).
- `insScout`: `scoutStatus()` gives `projects[].name` and `learn` (`server.mjs:1769-1772`). `learn()` returns `stats[check] = { waiting, confirmed, dismissed, resolved, gone, proposed }` (`scout.mjs:378-379`, `386`). The answer can have no `cfg`, which gives `projects: []` and the "not set up" text.
- `WATCH_PR_JQ` (`server.mjs:2229`): the regex `\}\]$` still matches after `createdAt` goes after `mergedAt: .merged_at` (`PR_JQ` ends in `end)}]`). The watcher tests feed post-jq rows (`watcher.test.mjs:140`), so they do not depend on the jq text.
- PR test `deepEqual` (`dashboard.test.mjs:1751`), `list.json` fixture (`dashboard.test.mjs:209-213`), `insMath()` return list (`dashboard.test.mjs:2430`), `INS_NOW`, `insRun` (`2432-2435`), the markup test name (`2651`), `USAGE_LONG`, `usageWhen` and `usagePill` (`app.js:6595-6610`), `focusSel` chain (`app.js:6808-6811`), and the `changelog-validate.mjs` script exists.

### Edge cases the plan should address

- A chip click and a group-chip click while a pick is active, and then a return to **All projects** — the saved `dash-insights` `off` list must not hide projects that the owner never clicked off (see the blocking item).
- A non-OK `/api/usage` answer with a JSON body — the panel must show the error text, not "no reading".
- An open tooltip on Insights during the 60 s usage poll — it must stay when nothing changed.
- The pick changes inside `refreshOnce()` (`scopeValid` fallback, a plan of another project) — Insights must follow the new pick.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code (declared, exported, imported, registered) — the chip and group click handlers (`app.js:6851`, `6855`) are consumers of the chip names, and the plan does not wire them
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (tenant or owner, when the project scopes data) per endpoint — no new endpoint; the access of `/api/state` does not change
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [ ] Docs: current state only respected — `docs/plans-dashboard.md:174` and `:183` become wrong and Step 12 does not change them
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail — `grep -n "createdAt: .created_at" apps/dashboard/server.mjs` matches today

```
Update the plan at .plans/20261130-100004-insights-more-panels.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make the chip and group-chip click handlers use the chip names of the pick, not the bare insNames(). Add one function (for example insChipNames(): insNames() filtered by scopeHas(projScope, n, state), or all names when the result is empty). Use it in renderInsights() and in both handlers. Today the handlers call insNames() (all names), so inside a pick a click on the last chip that is on turns every chip on, and the saved dash-insights off list hides projects after a return to All projects. Add the handlers to Step 9, Affected files and Wiring. Add a markup assertion that the handlers use the new function. Add a Browser test row: pick a group, turn its chips off one by one, the last chip stays on; then pick All projects, and the other chips are still on. (evidence: apps/dashboard/page/app.js:6851, app.js:6855, app.js:5432-5441)

SHOULD FIX:
1. Change the How to verify grep to one that fails before Step 2, for example grep -n "mergedAt: .merged_at, createdAt: .created_at" apps/dashboard/server.mjs. In the markup test, read only the PR_JQ statement, because TRIAGE_JQ also has createdAt: .created_at. (evidence: apps/dashboard/server.mjs:1867-1868, :1911, :2229)
2. In Step 6, redraw Insights only when the /api/usage answer text differs from the last one, so the 60-second poll does not close an open tooltip. (evidence: apps/dashboard/page/app.js:6617-6618, :6826)
3. In Step 6, treat a non-OK /api/usage answer as an error (usageErr), not as usageNow. (evidence: apps/dashboard/page/app.js:6613)
4. In Step 9, write look = (n) => insLook(n, all), so a colour never depends on the pick. (evidence: apps/dashboard/page/app.js:6722-6727)
5. Make Insights redraw when the pick changes inside refreshOnce() (the scopeValid fallback, a plan of another project) or when the groups change: add projScope and the group of each project to the redraw key, or name the delay in the docs. (evidence: apps/dashboard/page/app.js:4781-4786, :432, :4827)
6. In Step 12, also reword docs/plans-dashboard.md line 183 ("for all projects on one page") and line 174 (a pick on Stats also filters the panels). (evidence: docs/plans-dashboard.md:174, :183)

ADD THESE EDGE CASES:
- A chip or group-chip click inside a pick, and then a return to All projects.
- A non-OK /api/usage answer with a JSON body.
- An open tooltip during the 60-second usage poll when nothing changed.
- A pick that refreshOnce() changes without scopeSet().

Do not change anything the validation did not flag.
```
