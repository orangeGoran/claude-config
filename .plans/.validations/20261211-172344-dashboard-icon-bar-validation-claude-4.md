**Validation round:** 4

## Plan validation: 20261211-172344-dashboard-icon-bar.md

**Verdict:** APPROVE WITH CHANGES

The round 3 fixes are in the plan and they agree with the source. I found no blocking issue. One non-blocking item: the `leaveBlocking()` loop needs a pass limit.

### Round 3 fixes checked against the source

- **F1: `showSideBar()` shares `leaveBlocking()` (step 2, D8, step 8).** This does not conflict with `startTour()`.
  - Order of calls: `tour.js:30` runs `setPage('dashboard'); syncUrl();`. `setPage()` (`router.js:22`) sets `routerState.pageNow` and `applyPage()` removes `insightsview` (`router.js:13`). So when `showSideBar()` runs on the next line, `blockedNow()` never returns `'insights'`, and the tour never calls `showDashboard()` or pushes history.
  - The Board: `leaveBoard()` (`app.js:2809`) sets `boardOn = false; selected = null`, then `renderEmptyDetail()`. Next, `startTour()` checks `if (!ctx.selected)` (`tour.js:32`) and opens the first plan with `renderDetail(true)`. Because `leaveBoard()` cleared `selected`, the tour opens a real plan and does not show the empty Board area. This is the wanted result.
  - `renderEmptyDetail()` can start the async `renderChecklist()` (`guide.js:63`). It cannot paint over the plan that the tour opens next, because `showing()` needs `!ctx.selected && !ctx.boardOn` (`checklist/panel.js:50-52, 71`).
  - Files changed: the `#rback` click sets `prTab[p.key] = 'plan'` and calls `renderDetail(false)` (`selected-lines.js:133, 180`). `selected` stays set, so `startTour()` keeps that plan. `renderDetail()` removes `review` synchronously, before its first `await`: `app.js:559` (a plan), `app.js:762` (a worktree), `settings/panel.js:47, 78` (an upgrade or a chat), `guide.js:55` (no plan). So `blockedNow()` is `''` on the next pass.
  - The `tour.js` test regex `^function startTour\(\) \{\n  setPage\('dashboard'\); syncUrl\(\);` (`dashboard-insights.test.mjs:347`) still passes, because the plan puts `showSideBar()` on the next line.
  - Init order: `initActivityBar` runs after `initTopMenu` (`app.js:3619`). `startTour()` runs only after the first paint (`app.js:3890`), so `ctx` of `activity-bar.js` is set before the tour can call `showSideBar()`.
- **F4: the narrow `aside` max-width.** `base.css:108-114` has `@media (max-width:600px) { … aside { max-width:calc(100vw - 80px); } }`. `activity-bar.css` comes right after `base.css` in `CSS_FILES` (step 3; `styles.mjs:5`). The selector specificity is the same, so the later rule wins. No later CSS file sets `max-width` on `aside`: the only other `aside` rule is `panel-frame.css:8` (`overflow:hidden`). Correct.
- **F5: the new node text check.** It reads the file text for `leaveBlocking()` in both functions, and for `blockedNow()` after `showDashboard()`. It can fail when the wiring is wrong. It is a text check, not a test of behaviour, but the Harness constraints say why: the behaviour needs a browser.
- **F3: the TaskStop note.** The start command `DASH_PORT=<port> DASH_NO_OPEN=1 DASH_WATCH_MS=0 node apps/dashboard/server.mjs` matches `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` in `RUN_EXTRA_ALLOW` (`.claude/scripts/auto-pipeline.sh:76`). TaskStop is a built-in tool, not a Bash command. Neither `.claude/settings.json` nor `RUN_EXTRA_ALLOW` names it, and nothing in `.claude/` or `skills/` names it. Whether a headless run lets it run with no allow rule: not verified. The way to prove it is one headless run that stops a background task. This is non-blocking: the server is the run's own task, and the run's end also stops it.

### Blocking issues

None.

### Non-blocking concerns

- [Edge case / robustness] Step 2 says `leaveBlocking()` "runs the D1 leave until `blockedNow()` is `''`". If one leave does not clear its state, a plain `while` loop runs forever and freezes the page. Example: `ctx.byId('rback')?.click()` does nothing when `#rback` is missing while `body.review` is still set. Every current path clears the state synchronously (see F1 above), but nothing stops a future path from breaking this. — evidence: plan step 2 (`showSideBar()` line); `selected-lines.js:123, 167` set `review` in two places — suggestion: write the loop with a limit of at most 3 passes (insights → board or review → done), and stop when `blockedNow()` returns the same value twice.
- [Verification] TaskStop has no allow rule that I can see (see F3 above). Not verified. Suggestion: none in the plan; the run report can note it if the run asks for permission.

### Edge cases the plan should address

- A leave that does not change the view (a missing `#rback`, a future view class): `leaveBlocking()` must end after a fixed number of passes and not freeze the page.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (`tour.js:30`, `leaveBoard` `app.js:2809`, `#rback` handlers, `base.css:108-114`, `CSS_FILES`, `main.swift:622/686`, `build.test.mjs:124-152`, `dashboard-state.test.mjs:124`, `dashboard-insights.test.mjs:347`)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: `id="home"`, `pagetab`, `newBtn`, `chatsBtn` in `apps/`, `test/`, `docs/`; `dashboard-header.test.mjs:124` reads `.hdl` up to `#hdtabs` and still passes)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (tenant or owner, when the project scopes data) per endpoint (no endpoint)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node --test*)`, `Bash(node .claude/scripts/changelog-validate.mjs*)`, `Bash(node .claude/scripts/check-slot.mjs *)` in `.claude/settings.json`; TaskStop in the Browser test is not verified)

```
Update the plan at .plans/20261211-172344-dashboard-icon-bar.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In step 2, limit the shared leaveBlocking() loop: at most 3 passes, and stop when blockedNow() returns the same value twice, so a leave that does nothing (for example a missing #rback while body.review is still set) cannot freeze the page (evidence: plan step 2 showSideBar line; apps/dashboard/page/js/files/selected-lines.js:123,167).

ADD THESE EDGE CASES:
- A leave that does not change the view: leaveBlocking() ends after a fixed number of passes.

Do not change anything the validation did not flag.
```
