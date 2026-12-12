**Validation round:** 1

## Plan validation: 20261212-103554-monaco-canceled-crossorigin.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues
- [Edge cases / verify can fail wrongly] Step 5 and the Browser test expect "every Monaco script request (`loader.js`, `editor.main.js`, each `vs/…` module the loader adds) is a CORS request (`sec-fetch-mode === 'cors'`)". Monaco's workers also load scripts from the same CDN base: `loadMonaco()` makes a data: URL worker that calls `importScripts("' + MONACO + '/vs/base/worker/workerMain.js")` (apps/dashboard/features/pr/monaco.js:21-22). `importScripts()` in a classic worker fetches in `no-cors` mode, and the page code cannot change that. Playwright's request events in Chromium include worker requests. The CSS that Monaco adds (a `<link>` under the base) is also not a CORS request. So "every Monaco request under the base is cors" is false after a correct fix, and step 5 then tells the run to "fix step 2 or 4 for that case", which it cannot do. — plan lines 87 and 123; apps/dashboard/features/pr/monaco.js:21-22 — the run either loops on an impossible fix, hacks the worker, or reports a correct fix as failed. — Limit the check to `request.resourceType() === 'script'` requests made by the page frame (not a worker: skip requests with no frame, and `vs/base/worker/workerMain.js` plus the modules that the worker loads). Say in step 5 that a worker script in `no-cors` mode is expected and is not a failure (a worker error does not reach a page listener anyway), and that a `<link>` stylesheet is out of scope.

### Non-blocking concerns
- [Verify can fail] `grep -n "crossorigin" apps/dashboard/AGENTS.md` passes on the current file: line 44 already holds `crossorigin="anonymous"` (apps/dashboard/AGENTS.md:44). It cannot show that step 6 ran. — Grep for a text that only the new line has, for example `grep -n "corsMonacoScripts" apps/dashboard/AGENTS.md`.
- [Run allow rules] Steps 1 and 5 run Node fixture and flow scripts from the run's scratch folder (outside the repo), and step 1 runs `wc -l` in the clone. No rule in `.claude/settings.json` `permissions.allow`, `RUN_EXTRA_ALLOW` (.claude/scripts/auto-pipeline.sh:81) or `write_run_settings()` matches `node <scratch path>/….mjs` or `wc`. The first run did run such scripts (run report line 27), so a rule in the owner's user settings or `settings.local.json` probably allows them; this review cannot read those files. — Count the lines inside the Node fixture script (or with the Read tool) instead of `wc`, and name the browser harness: either the browser-usability-test scripts (allowed: `node ~/.claude/skills/browser-usability-test/scripts/*`) or a scratch script, with a note that a scratch `node` call depends on the owner's settings. The test dashboard command itself matches `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` (auto-pipeline.sh:81).
- [Harness] Step 1 says the scripts "use only built-ins", but the flow uses Playwright (`pageerror`, `request.headers()`) and CDP. Playwright is not a Node built-in. — Say that only the fixture script is built-ins only, and that the flow runs with the browser-usability-test skill's Playwright.
- [Measurement] `wc -l apps/dashboard/page/js/main.js` "in the clone" measures the file at current `main`, not at the PR #207 head that Files changed shows. — Say which version the number is for, or drop the claim "the largest file of PR #207" and only write the measured number.
- [Browser test] "run `Promise.reject(…)` from the test's own script: it is counted as 1 page error". When the test returns that promise from `page.evaluate`, Playwright awaits it and `evaluate` throws; there is no unhandled rejection and no page error. — Write it as `page.evaluate(() => { Promise.reject(Object.assign(new Error('Canceled'), { name: 'Canceled' })); })` (no return).
- [Not verified] The description of Monaco's `loader.js` (plan line 22: `document.getElementsByTagName("head")[0].appendChild(script)`, no crossorigin option) comes from the CDN file, which this review did not fetch. It matches the first run's report (run report line 137: only `cspNonce` and `trustedTypesPolicy`). Step 5's CORS check proves it at run time.
- [Not verified] The plan's PR facts (`gh pr view 207`: MERGED, 24 files, head `auto/20261211-172344-dashboard-icon-bar`) were not read from GitHub. The merge commit 48296373 on main has 24 changed files, among them `apps/dashboard/page/js/main.js`, `apps/dashboard/page/js/shell/base.css` and `apps/dashboard/features/insights/dashboard-insights.test.mjs`, and `.plans/done/20261211-172344-dashboard-icon-bar.md` is on `origin/main`. `listPrs()` reads `state=all`, newest 200 (apps/dashboard/routes/gh-lists.mjs:38-48), so a merged #207 is found while it is in the newest 200.

### Edge cases the plan should address
- Worker script requests and Monaco's CSS link under the CDN base (see the blocking item) — they stay `no-cors` after a correct fix.
- The loader adds a language module after Monaco has loaded (for example `tsMode.js` on the first `.ts` file) — the wrapper stays on `document.head`, so it is covered; step 5 should open a `.mjs`/`.css` file after the first file so that at least one late module load is in the CORS check.
- A browser that cached `loader.js` from an earlier `no-cors` load (the real dashboard on the same machine) — headless Chromium in the test uses a fresh profile, so this does not show in the test; jsDelivr sends `access-control-allow-origin: *`, so a cached response also passes CORS. No change needed, but the report can say so.
- A CORS failure of a module that the AMD loader adds (not `loader.js`) — it goes to the `require` errback, then `reject`, then the table fallback. The plan names this only for the loader tag (step 4).

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated (monaco.js:7, 18-42; `loadMonacoModule()` test:86; source check test:102; `refreshPrList`/`byBranch` gh-lists.mjs:65-84; `prOf` project-runs.mjs:164; `ENV` server.mjs:219; `/api/pr-file`, `/api/pr-diff` routes.mjs:550-590; AGENTS rule line 44; only one `createElement('script')` in page/ and features/; Mermaid uses `import()` mermaid.js:7)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: only new exports; no other `head.appendChild` in page/ or features/)
- [x] Wiring & registration matches the code (`monaco.js` in the `pr` entry of features/index.mjs:34)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope — not applicable: no endpoint changes
- [x] Restart after dashboard changes respected (Open items after merge)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected (public repo and PR; no token; report leaves out the real HOME)
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (all have allow rules: `Bash(node --test*)`, `Bash(grep *)`, `Bash(node .claude/scripts/changelog-validate.mjs*)`; no deny rule matches; but the AGENTS.md grep cannot fail)

```
Update the plan at .plans/20261212-103554-monaco-canceled-crossorigin.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In step 5 and in the Browser test "What to compare", limit the CORS check to script requests made by the page frame (request.resourceType() === 'script', not a worker request). State that the worker's importScripts of vs/base/worker/workerMain.js and the modules loaded inside the worker stay no-cors and are expected, and that Monaco's CSS link is out of scope, so the run does not try to "fix step 2 or 4" for them. (evidence: apps/dashboard/features/pr/monaco.js:21-22; plan lines 87 and 123)

SHOULD FIX:
1. Replace `grep -n "crossorigin" apps/dashboard/AGENTS.md` in How to verify with a grep that only the new rule line matches, for example `grep -n "corsMonacoScripts" apps/dashboard/AGENTS.md`; the current line already holds crossorigin. (evidence: apps/dashboard/AGENTS.md:44)
2. In step 1, count the lines of main.js inside the Node fixture script (or with the Read tool) instead of `wc -l`, which has no run allow rule, and say which version (clone main or PR head) the number is for. (evidence: .claude/settings.json allow list; .claude/scripts/auto-pipeline.sh:81)
3. In step 1, name the browser harness (the browser-usability-test skill's Playwright scripts, allowed by `node ~/.claude/skills/browser-usability-test/scripts/*`), say that only the fixture script is built-ins only, and note that a `node <scratch>/….mjs` call depends on the owner's settings. (evidence: .claude/scripts/auto-pipeline.sh:81)
4. In the Browser test, write the non-Monaco rejection as `page.evaluate(() => { Promise.reject(Object.assign(new Error('Canceled'), { name: 'Canceled' })); })` with no return, so it is an unhandled rejection and not a thrown evaluate. (evidence: plan line 123)

ADD THESE EDGE CASES:
- Step 5 opens a second file type after the first file, so at least one late loader module (for example a basic-languages or tsMode module) is in the CORS check.
- A CORS failure of a module that the AMD loader adds goes through the require errback to the table fallback, as the loader tag does.

Do not change anything the validation did not flag.
```
