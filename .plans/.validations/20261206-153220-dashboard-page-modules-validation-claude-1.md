**Validation round:** 1

## Plan validation: 20261206-153220-dashboard-page-modules.md

**Verdict:** APPROVE WITH CHANGES

The design is sound. The page block can move above `ROUTES` with no TDZ problem. The insights math block is truly pure. `app.js` already parses as a module. Shipyard's `headerScript` reads only static HTML. Four gaps must be fixed first: a script that calls a page global (the plan says none exists), two moved tests that need a server the new unit file does not have, a purity test that fails on the file's own comments, and the open owner decision under an automatic `Waits for`.

### Blocking issues

- [Breaking changes] `scripts/docs-media.mjs` calls a top-level `app.js` function by its global name: `await b.js(\`openLauncherSetup('billing-service')\`)` (scripts/docs-media.mjs:344, run through CDP `Runtime.evaluate` at :270). `openLauncherSetup` is a top-level `async function` (apps/dashboard/page/app.js:4334). In a module it is no longer a property of `window`, so this call gives a ReferenceError and the docs media run breaks. The plan says the opposite twice: "`scripts/docs-media.mjs` drives a real browser (no change)" and "The only outside reader of a top-level name is the inline `onclick="closeLog()"`" (plan lines 90 and 92). No test covers docs-media, so the break would ship unseen. Fix: add `scripts/docs-media.mjs` to Affected files and Breaking changes, and change line 344 to open the drawer through the UI, as the page does. For example, open Settings and click `[data-lset="billing-service"]` (app.js:4701), or click the plan's launcher edit button (app.js:1316). Do not add a global or a `window.dashboard` hook for it: `window.dashboard` is the Shipyard contract.
- [Tests / harness] Two of the 15 tests that step 7 moves read the served page, not only the math. "insWeekStart and insBuckets…" reads `const page = await (await get('/')).text()` and asserts `/const unit = insUnit\(Math\.round\(\(end - …\) \/ INS_DAY\)\);/` on it (apps/dashboard/test/dashboard.test.mjs:3860, :3901). "a project that is only in the run log gets a hue…" reads the page for `PROJ_HUES` and cuts `insLook` with `pageBlock` (dashboard.test.mjs:3953-3954, :3967). The new `test/insights-math.test.mjs` starts no server and has no `get()` or `pageBlock()`. Step 7 says to move the tests "unchanged in their asserts" and replace only `await insMath()`, so these two tests fail. Fix: in step 7, say how these page-text asserts work. Option 1: they stay in `dashboard.test.mjs` as a separate small test that reads `await pageJs()`. Option 2: the unit file reads `page/app.js` from disk (`readFileSync`) with a local `pageBlock` helper. Neither text holds a fill mark, so either way works.
- [Tests] The unit test "`insights-math.js` has no `import` and no `document`, `window` or `localStorage` (read the file as text)" (plan line 133) fails on the file's own text. Step 1 writes the header "Pure functions (no document, no localStorage)" (plan line 102). The moved block keeps the doc comment of `insFilter`: "Gives the saved filter { days, off } from the text of localStorage dash-insights" (app.js:6549). Fix: make the test check code use only. Either remove comments before the check, or match uses such as `/\b(document|window|localStorage)\s*[.[]/` and `/^\s*import\b/m`. Say this in the Tests section.
- [Owner decisions] The parent plan lists "Plan 4: one request or several" as open (.plans/20261205-210714-dashboard-split-parent.md:38). The plan leaves it open under "Questions for the owner" and says that steps 2, 3, 4 and 9 and the end-to-end tests change with option B (plan line 32). The header also has `- **Waits for**: claude-config plan 20261205-210714-dashboard-route-table merged` (plan line 7). That line is a go, so the dashboard launches the run when #60 merges, answered or not, and the run builds option A. AGENTS.md (Plans) says: "When a plan needs an owner decision, do not guess." Fix: get the owner's answer before the plan goes to `main`. Then move it into "Decisions taken for the owner", remove the question, and update the parent's Open decisions. Until then, do not push the plan with the `Waits for` line.

### Non-blocking concerns

- [Discrepancy] "The parent entry 4 says `page/js/main.js`" (plan line 23) is wrong for the current parent. Item 4 now says "the entry keeps its name", and only item 5 names `main.js` (parent:31-32). The parent's own example also says "After plan 4, the Scout drawer is its own page module, `page/js/scout.js`" (parent:16), and item 4 (insights math) does not match it. Suggestion: reword plan line 23, and fix parent:16 when the parent is next edited.
- [Docs / rules] Step 9 replaces the whole `apps/dashboard/AGENTS.md` rule "`page/app.js` holds no literal HTML comment mark". That rule also says "a harness that cuts out `inline()` declares every global it reads. Example: … `let CUR_PR_IMG = null;`". That part stays true: the markdown renderer harnesses (dashboard.test.mjs:376) still cut `inline()` until plan 5. Suggestion: keep that sentence, as its own rule or inside the new rule.
- [Tests] The step 8 method ("a failing harness … is one that still reads `/`") finds only positive asserts. A negative assert on JavaScript that keeps reading `/` passes silently against HTML only. Example: `assert.doesNotMatch(page, /pagemenu|popovertarget="pagemenu"/)` (dashboard.test.mjs:4124) also guards `app.js` text today. Suggestion: tell the implementer to check each `doesNotMatch` and `!…includes` assert of the 28 reads, and to run it against both `/` and `/app.js` where it guarded both.
- [Code] Step 4's `...[...PAGE_MODULES].map(([f, text]) => …)` shadows the top-level `text` helper (`const text = (res, t) =>`, apps/dashboard/server.mjs:7646). The code is legal but easy to misread. Suggestion: name it `src`.
- [Wiring] `PAGE_MODULES` serves only names that match `/^[a-z0-9-]+\.js$/` (plan line 106). A later `page/js/Scout.js` or `scout.mjs` would be skipped silently. The end-to-end "every relative import resolves" test catches it. Suggestion: name the pattern in the new `apps/dashboard/AGENTS.md` rule (step 9).
- [Docs] docs/roadmap.md:45 also says "plans 2 to 5 are not written yet", and plan 4 is now written. Suggestion: in step 10, correct that part of the line too, not only add "plan 4 … is built".
- [Docs] The root `AGENTS.md` Layout row "`apps/dashboard/page/` | The dashboard page (page.html, app.js, app.css)" could name `page/js/`. This is optional; the restart rule already covers it ("the page files in apps/dashboard/page/").
- [Not verified] Strict mode at runtime. `node --check` proves syntax only. An assignment to an undeclared name becomes a ReferenceError only when that line runs in a module. I searched for the usual patterns (`for (x of|in` with no declaration, `with (`, `arguments.callee`, `document.currentScript`, top-level `this`, string timers, `new Function`, `eval(`, `javascript:` URLs, inline `on*=` handlers in page.html and app.js). The only match is the known `onclick` (page.html:71). Only the browser test can prove the other paths. Suggestion: in the browser test, also open a chat, the PR tab with Files changed (Monaco), a Mermaid block and Settings, and require a clean console.
- [Not verified] The browser-usability-test notes for this project (`~/.claude/browser-usability-test/projects/plans-dashboard/notes.md`, outside the repo) may call page globals with `page.evaluate`. I did not read them. Suggestion: check them for bare function calls before the browser test.
- [Commands] `node .claude/scripts/changelog-validate.mjs --base origin/main` is not in the root Commands table. It is documented in changelog.d/AGENTS.md and allowed in `.claude/settings.json`, so it is real. This is a note only.

### Edge cases the plan should address

- The server stops between the HTML and the `/app.js` request (a restart): the page stays at "loading…" with no message, because the module failed to load and nothing in the HTML reports it. State that this is accepted, or add a short `<noscript>`/`onerror`-free fallback note. Do not use an inline handler.
- An open tab from the old server (inline script) after the restart: Shipyard reloads on a boot change. A browser tab keeps the old code until a reload. This is the same as today; one line in the changelog summary is enough.
- `HEAD /app.js` gives 404 (it is a GET row). Browsers do not send HEAD for module scripts. State that this is accepted, or add it to the end-to-end cases.
- An encoded traversal (`/js/%2e%2e/server.mjs`): the URL parser and the exact match in the `PAGE_MODULES` map both refuse it. Consider a `raw()` case, because `fetch` normalizes `..` before it sends, so the planned `/js/../server.mjs` case never reaches the server with `..`.
- The owner uses page globals in the DevTools console while debugging: they are gone in a module. This is a small change of habit, and the docs could say it once.

### Checklist
- [ ] All referenced files, lines, sections and symbols exist as stated (`page/js/main.js` claim about the parent is stale; `ROUTES`, `findRoute()` and `routeProblems()` checked against the route table plan text only)
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done): `scripts/docs-media.mjs:344` is missing
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [ ] Scope stays inside the goal; no open decision is taken silently: the open "one request or several" decision has an automatic `Waits for`
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (tenant or owner, when the project scopes data) per endpoint (200, 403 cross-site, 404; no auth and no tenants in this project)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected: two moved tests need the page text, and the purity test fails on comments
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail

```
Update the plan at .plans/20261206-153220-dashboard-page-modules.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Add scripts/docs-media.mjs to Affected files and Breaking changes, and add a step that changes its line 344 (`await b.js(\`openLauncherSetup('billing-service')\`)`): after this plan, openLauncherSetup is not a global, so the call fails. Open the launcher drawer through the UI instead (for example Settings, then a click on [data-lset="billing-service"], app.js:4701). Do not add a global or a window.dashboard hook. Remove the claims "docs-media.mjs … (no change)" and "The only outside reader of a top-level name is the inline onclick". (evidence: scripts/docs-media.mjs:344, :270; apps/dashboard/page/app.js:4334)
2. In step 7, handle the two moved tests that read the served page: "insWeekStart and insBuckets…" (the `const unit = insUnit(…/ INS_DAY)` assert) and "a project that is only in the run log gets a hue…" (PROJ_HUES and the insLook block). Either keep those page-text asserts in dashboard.test.mjs, reading await pageJs(), or let the unit file read page/app.js from disk with a local pageBlock helper. (evidence: apps/dashboard/test/dashboard.test.mjs:3860, :3901, :3953-3954, :3967)
3. Change the unit test "insights-math.js has no import and no document, window or localStorage" so that it checks code use only (remove comments first, or match /\b(document|window|localStorage)\s*[.[]/ and /^\s*import\b/m). The header comment of step 1 and the insFilter doc comment hold the words "document" and "localStorage". (evidence: plan step 1; apps/dashboard/page/app.js:6549)
4. Get the owner's answer to "Plan 4: one request or several" before the plan goes to main. Write it under "Decisions taken for the owner", remove the question, and update the parent's Open decisions. The `Waits for` line launches the run when the route table merges, answered or not. (evidence: .plans/20261205-210714-dashboard-split-parent.md:38; plan header line 7)

SHOULD FIX:
1. Reword "The parent entry 4 says page/js/main.js": the parent's item 4 now says the entry keeps its name. (evidence: .plans/20261205-210714-dashboard-split-parent.md:31-32)
2. In step 9, keep the still-valid harness sentence of the replaced rule: a harness that cuts out inline() declares every global it reads (let CUR_PR_IMG = null;). (evidence: apps/dashboard/AGENTS.md, rule "page/app.js holds no literal HTML comment mark"; dashboard.test.mjs:376)
3. In step 8, tell the implementer to check each negative assert (doesNotMatch, !includes) of the 28 page reads, because a negative assert on JavaScript passes silently against the HTML only. (evidence: dashboard.test.mjs:4124)
4. In step 4, name the map value `src`, not `text`, so it does not shadow the top-level text() helper. (evidence: apps/dashboard/server.mjs:7646)
5. In the step 9 rule, name the file name pattern of page/js (/^[a-z0-9-]+\.js$/), because a file that does not match is not served. (evidence: plan step 3)
6. In step 10, also correct "plans 2 to 5 are not written yet" in the roadmap line. (evidence: docs/roadmap.md:45)

ADD THESE EDGE CASES:
- The server stops between the HTML and the /app.js request: the page stays at "loading…". Say that this is accepted, or show a message with no inline handler.
- HEAD /app.js gives 404 (a GET row): say that this is accepted.
- An encoded traversal (/js/%2e%2e/server.mjs) sent with raw(), because fetch normalizes /js/../ before it sends.
- In the browser test, also open a chat, Files changed (Monaco), a Mermaid block and Settings with a clean console: strict-mode ReferenceErrors show only on code paths that run.

Do not change anything the validation did not flag.
```
