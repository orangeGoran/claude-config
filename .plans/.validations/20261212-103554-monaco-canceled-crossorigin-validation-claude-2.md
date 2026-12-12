**Validation round:** 2

## Plan validation: 20261212-103554-monaco-canceled-crossorigin.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues
- None. The round-1 blocking fixes are in the plan: the first-frame stack rule (step 3, Decisions, a new unit case), `check-slot.mjs one` in the background (step 7, How to verify), and the CORS check that covers only scripts of the page frame (step 5, Harness constraints, Browser test).

### Non-blocking concerns
- [Edge cases / cost] The test dashboard of step 1, step 5 and the Browser test starts with no `DASH_NO_SUMMARY=1`. At startup `server.mjs:725` calls `enqueueMissingSummaries()`. That function (`routes/project-state.mjs:193-207`) queues a `claude` summary for each open plan of each project, and stops only when `NO_SUMMARY` is set (`project-state.mjs:195`, `server.mjs:71`). The fixture clone of `origin/main` has 27 open plan files in `.plans/` (`git ls-tree --name-only origin/main .plans/`). The plan links `<test home>/Library/Keychains` to the real keychain, so `claude` is logged in, and each start of the test dashboard runs real paid `claude` calls. When the run stops the server by its PID, a `claude` child that is still running can stay alive. Every test harness of the repo sets `DASH_NO_SUMMARY: '1'` (for example `test/dashboard-helpers.mjs:214`, `features/conductor/conductor-helpers.mjs:197`). — Add `DASH_NO_SUMMARY=1` to the test dashboard command in step 1 and in the Browser test "Account and data". The allow rule `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` (`.claude/scripts/auto-pipeline.sh:81`) still matches when the variable comes after `DASH_PORT=`.
- [Edge cases / step logic] Step 1 "Not confirmed" covers "a Canceled error of another shape" in PR files mode, and then falls back to local mode. When local mode confirms, the run goes on, but step 5 runs again in PR files mode and expects 0 "Canceled" page errors. It also says "fix step 2 or 4 for that case (do not widen the isMonacoCancel match)". The error of the other shape then cannot reach 0, and the run cannot fix it (plan lines 83 and 87). A mix (for example 3 errors of the right shape and 1 wrapped error) also has no clear branch: is it "Confirmed" or "Not confirmed"? — Say what step 5 expects in that case: 0 "Canceled" errors of the confirmed shape, and each error of another shape written under Open items with its URL and top frame. Also say which branch applies to a mix.
- [Harness] Step 5 leaves out requests "from a worker", but it does not say how the flow tells them apart. Inside the worker, `importScripts` loads `vs/…` modules under the same CDN base as the page modules (`monaco.js:21-22`), so a URL filter alone cannot do it. — Name the method. For example: record requests through a CDP session on the page target only (`Network.requestWillBeSent` with a `frameId` of the main frame; a dedicated worker is its own target), or in Playwright skip a request whose `frame()` throws or that comes after `page.on('worker')` from that worker.
- [Not verified, run allow rules] The browser flow can run through `node ~/.claude/skills/browser-usability-test/scripts/run.mjs <flow>` (allowed in `RUN_EXTRA_ALLOW`, `auto-pipeline.sh:81`). Step 1 does not say how the fixture script (registry, `git clone`, keychain link) runs. A bare `node <scratch>/fixture.mjs` has no rule in `.claude/settings.json` `permissions.allow`, in `RUN_EXTRA_ALLOW` or in `write_run_settings()`. The first run built a fixture in its scratch folder (run report line 27), so the owner's user settings probably allow this. This review cannot read those settings. Round 1 (C3) took this as partly valid, and this round finds no new evidence, so it is not blocking. — Optional: do the fixture work inside the flow file that `run.mjs` runs.
- [Not verified] The Monaco `loader.js` text (`document.getElementsByTagName("head")[0].appendChild`, no crossorigin option) and the `gh pr view 207` facts were not read again in this round (round 1 rejected C7). Step 5's CORS check proves the loader fact at run time.

### Edge cases the plan should address
- A `claude` summary child of the test dashboard that still runs when the server is stopped by PID: `DASH_NO_SUMMARY=1` prevents it.
- PR files mode shows a mix of "Canceled" shapes: say what step 1 and step 5 decide.
- Late loader modules (for example `vs/basic-languages/css/css.js` when `base.css` opens) are covered by the wrapper. The `.css` and `.mjs` files that step 1 opens put at least one late module into the CORS check. This is fine as written.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated (`monaco.js` `MONACO`:7, `loadMonaco()`:18-42; `loadMonacoModule()` test:86; the saveClosedGroups test:92; the source-check test:102; `listPrs()` newest 200 and `refreshPrList()`/`byBranch` `gh-lists.mjs:34-84`; `prsFor()` refreshes on read, `gh-lists.mjs:85-89`; `prOf()` `project-runs.mjs:164`; `ENV` `server.mjs:219`; the AGENTS rule "A page listener cannot see an error of a CDN script"; `base.css` and `features/insights/dashboard-insights.test.mjs` exist; `changelog-validate.mjs` exists; the changelog keys match `changelog.d/20261212-files-changed-monaco-canceled.yaml`)
- [x] Reference implementation mirrored, deviations justified (the fake head and fake window, as `saveClosedGroups` takes a fake store)
- [x] Breaking changes for changed symbols listed (only new exports; the existing signatures stay)
- [x] Wiring & registration matches the code (no new wiring)
- [x] Scope stays inside the goal; no open decision is taken silently (`docs/roadmap.md` lists no open decision at the repo level)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope: not applicable, no endpoint changes
- [x] Restart after dashboard changes respected (Open items after the merge)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` in `settings.json:38` and `auto-pipeline.sh:81`; `Bash(grep *)` `settings.json:25`; `Bash(node .claude/scripts/changelog-validate.mjs*)` `settings.json:49`; the three greps fail on the current files: `corsMonacoScripts` and `watchMonacoCancel` are not in `monaco.js` or `apps/dashboard/AGENTS.md` today)

```
Update the plan at .plans/20261212-103554-monaco-canceled-crossorigin.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. Add DASH_NO_SUMMARY=1 to the test dashboard command in step 1 and in the Browser test "Account and data", after DASH_PORT=<free port>. Without it, the server queues a real claude summary for each of the 27 open plans of the clone at startup, and the linked keychain makes those calls run. (evidence: apps/dashboard/server.mjs:71 and :725; apps/dashboard/routes/project-state.mjs:193-207; test/dashboard-helpers.mjs:214)
2. In steps 1 and 5, say what happens when PR files mode shows "Canceled" errors of another shape and local mode confirms: step 5 expects 0 errors of the confirmed shape, and each error of another shape goes under Open items with its URL and top frame. Also say which branch applies to a mix of shapes. (evidence: plan lines 83 and 87)
3. In step 5, name how the flow leaves out worker requests, for example with a CDP session on the page target only (Network.requestWillBeSent with the main frame's frameId). The worker's importScripts loads vs/ modules under the same CDN base, so a URL filter alone cannot do it. (evidence: apps/dashboard/features/pr/monaco.js:21-22)

ADD THESE EDGE CASES:
- A claude summary child of the test dashboard that still runs when the server is stopped by its PID (prevented by DASH_NO_SUMMARY=1).
- A mix of "Canceled" shapes in PR files mode.

Do not change anything the validation did not flag.
```
