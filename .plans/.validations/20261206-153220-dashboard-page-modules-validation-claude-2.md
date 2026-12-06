**Validation round:** 2

## Plan validation: 20261206-153220-dashboard-page-modules.md

**Verdict:** APPROVE WITH CHANGES

The round 1 fixes are correct, and they cover all of the round 1 findings. I found no blocking issue. Six small points remain. In two places the steps contradict each other (step 7 vs step 8 on the `insM` import; step 6 on "first line"). One count is wrong ("28 reads"). One end-to-end case cannot fail for the stated reason (`/js/../server.mjs` sent with `get()`). One docs line is not updated (the root `AGENTS.md` Layout row). One side effect is not stated (the docs launcher screenshot gains a "‹ Back" button).

### Round 1 fixes: checked

- F2 (13 moved, 2 kept): correct. `apps/dashboard/test/dashboard.test.mjs` has 15 `await insMath()` calls (lines 3691–4069). Two of the tests also read the page. "insWeekStart and insBuckets…" reads it at 3860 and asserts on it at 3901 (`const unit = insUnit(... INS_DAY)`, which is render code in `app.js` and not in the math block). "a project that is only in the run log gets a hue…" reads it at 3953 (`PROJ_HUES`, `app.js:621`) and at 3967 (`insLook`, `app.js:9262`). The other 13 tests read only `m.*`, `INS_NOW`, `daysAgo` and `insRun`. The two kept tests and the quality panels test (4086) still use `insRun` and `INS_NOW`, so step 7's rule "keep them only when a staying test uses them" keeps them. That is correct.
- F3 (purity test strips comments): correct and enough. The only `document`/`localStorage` words in the block are in comments: `app.js:6334` (the header) and `app.js:6549` (the `insFilter` doc). No string or regex literal in the block holds `//` or `/*`, so a simple comment strip does not damage the code. The block has no `window`.
- F4 (`scripts/docs-media.mjs`): correct.
  - `scripts/docs-media.mjs:344` calls `openLauncherSetup('billing-service')` and line 554 calls `refresh()`. These are the only page-function calls (the other `b.js` calls touch DOM nodes only).
  - The Settings drawer draws `[data-lset]` only for a project without its own pipeline (`app.js:4656-4663`, `_hasPipeline` from `server.mjs:7733`). `busyWorld()` gives billing-service no `auto-pipeline.sh` (`docs-media.mjs:181-190`), so the button exists. `openSettings()` loads the registry async (`app.js:4597`), so `waitFor` is needed, and the plan has it.
  - Dropping `refresh()` is safe. After ▶ Launch, `afterLaunch()` sets `fastUntil` to 15 s (`app.js:4079`), and the poll then runs every 1 s (`app.js:9605-9609`). The `rate-limit-login` fake run takes about 3.5 s (`docs-media.mjs:83`), so `until()` (about 10 s) has room.
- F9 (`pageText()`): correct. The old page was the shell (with the CSS), with the script inlined at its end. `pageText()` gives the shell, then `app.js`, so every `indexOf`/`pageBlock` cut finds the same text in the same order. A negative assert still sees both parts. The tests at 2171–2181 (`PAGE_BOOT`, `SERVER_RINGS`, `LEAD_SLUG`) still pass, because `/app.js` holds the filled marks. The `<a href=qaPort>` assert at 2854 and the `{{ICON}}` assert at 365 still pass on the shell part.
- F10, F11, F12, F6, F7, F8: applied as the decision log says.
- F1 rejection: correct. The plan's regex is `/^[a-z0-9-]+\.js$/`, with one backslash.

### Blocking issues

None.

### Non-blocking concerns

- [Steps: contradiction] Step 7 adds `import * as insM from '../page/js/insights-math.js';` at the top of `dashboard.test.mjs` (for the 2 kept tests). Step 8, bullet 3, says to add the same import again for the quality panels test. Two identical `import * as insM` lines are a SyntaxError (duplicate binding). The implementer will see it at once, but the plan should say it only once. Evidence: plan lines 115 and 119. Suggestion: in step 8, write "use the `insM` import of step 7".
- [Steps: wrong count] Step 8 says "Change each of the 28 `await (await get('/')).text()` reads". There are 28 matches (364 … 5424), but one of them (3680) is inside `insMath()`, which step 7 deletes. Step 7 already changes two more (3860, 3953). Step 8 then changes 25. The same "28" also appears in Breaking changes and in End-to-end tests. Suggestion: "the remaining 25 reads (28 minus the one in `insMath()` and the two of step 7)".
- [Steps: contradiction] Step 6 says to add the import "as the first line of the file", then to "add one comment line above it". The unit test "after the import line" must find the import line by its text, not as line 1. Suggestion: "the first code line, below one comment line"; the test finds the line by `/^import \{[^}]*\} from '\.\/js\/insights-math\.js';$/m`.
- [Tests: cannot fail as stated] `GET /js/../server.mjs → 404` with `get()`: Node `fetch` normalizes the URL before it sends the request, so the server receives `/server.mjs`. The case then only proves that `/server.mjs` gives 404. Suggestion: send the raw path with `raw('GET', '/js/../server.mjs', { Host: self }, undefined, port)` and also `'/js/%2e%2e/server.mjs'`, so the server's own URL parsing is tested. The `raw()` helper takes a raw path, as used at `dashboard.test.mjs:3645-3648`.
- [Docs: current state] The root `AGENTS.md` Layout row reads "`apps/dashboard/page/` | The dashboard page (page.html, app.js, app.css)" (`AGENTS.md:24`). After this plan, the page also has `page/js/`. Suggestion: add "and the section modules in `page/js/`" to that row, in the docs steps.
- [Side effect not stated] When the docs script reaches the launcher drawer through Settings, `openLauncherSetup(el.dataset.lset, openSettings)` runs (`app.js:4700-4701`). That calls `setBack(openSettings)`, so the "‹ Back" button shows (`app.js:4220`, `4336`). The next run of `node scripts/docs-media.mjs` then gives a `plans-dashboard-launchers-*.png` with a Back button that the current screenshot does not have. Suggestion: state this in step 5. Use the selector `#logbody [data-lset="billing-service"]`, because `app.js:5084` draws another `[data-lset]` button in another view.
- [Tests: missing guard] The new AGENTS rule says "bind buttons with `addEventListener`, not `onclick=`", but no test enforces it. A new inline `onclick="fn()"` in `page.html` or in an `app.js` HTML string would fail only in the browser (the function is not a global). Suggestion: in the `page modules:` cases, add one text check that `page.html` and `app.js` have no `on(click|input|change|keydown|…)=` attribute (the grep of the Decisions bullet).
- [Reference implementation: duplicate header] Step 1 copies the text between the two markers, so line 6334 ("The sums of the Insights page. Pure functions…") comes into the module below the new header comment. Suggestion: say that the new header replaces that line. The comment at `app.js:6581` ("a copy: this block runs alone in the tests") stays true.
- [Breaking changes: consumer list] The list says "No other caller reads the page text". Two more readers of `/` exist. `dashboard.test.mjs:3664-3669` uses `at('/')` and compares `/`, `/insights` and `/dashboard`. `dashboard.test.mjs:3470-3474` (the docs-media copy test) asserts `id="stabs"`. Neither breaks: `/insights` and `/dashboard` still serve the same shell, and `stabs` is in `page.html:10`. Suggestion: name them for completeness. The copy test could also fetch `/js/insights-math.js` from the copied dashboard. `copyDashboard()` copies all of `apps/` (`docs-media.mjs:58-59`), so `page/js/` is in the copy.

### Edge cases the plan should address

- Strict-mode runtime differences of a module that `node --check` does not catch. Examples: an assignment to an undeclared name (a ReferenceError at run time, not at parse time), and `this` at the top level is `undefined`. Only the browser test can catch these, and only on the paths it clicks. State this in Harness constraints, next to the existing "a missing import fails only in the browser" note.
- A file in `page/js/` whose name does not match `^[a-z0-9-]+\.js$` (for example `insightsMath.js`) is not served: the import gets a 404, and the page does not start. The "every relative import resolves to 200" case catches it. The AGENTS rule names the pattern. Both are good; keep them.
- `HEAD /app.js` gives 404. The `/` row is `'*'` (route table plan step 5), but the `/app.js` row is `GET`. Browsers do not send HEAD for module scripts, so this needs no change. It is a deliberate difference from `/`.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (`ROUTES`, `findRoute()`, `routeProblems()` and `router.mjs` were checked against the route table plan text; there are small count and wording slips, see above)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done; two harmless readers of `/` are not named)
- [x] Wiring & registration matches the code (the page block can move above `ROUTES`: `QA_PORT` :73, `CHAT_MODES` :5337, `BOOT` :7492 and `RINGS` :7494 are all above `const server` at :7658; `readdirSync` is already imported at :28; no name clash for `fill`, `uiFile`, `sendJs`, `APP_JS` or `PAGE_MODULES`)
- [x] Scope stays inside the goal; no open decision is taken silently (Plan 4 "one request or several" is asked, and the push waits for the answer)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (200, 403 cross-site, 404 unknown and wrong method; no tenants)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected (the root `AGENTS.md` Layout row is not updated)
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail (`changelog-validate.mjs --base` exists; `npm test` globs `apps/*/test/*.test.mjs`, so it includes the new test file)

```
Update the plan at .plans/20261206-153220-dashboard-page-modules.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In step 8, bullet 3, do not add the insM import a second time: say "use the insM import of step 7" (two identical `import * as insM` lines are a SyntaxError). (evidence: plan steps 7 and 8)
2. Correct the count of page reads: step 8 changes 25 reads (28 matches minus the one in insMath() at dashboard.test.mjs:3680, which step 7 deletes, and the two of step 7 at 3860 and 3953). Fix it in Affected files, Breaking changes and End-to-end tests too. (evidence: apps/dashboard/test/dashboard.test.mjs:3680, 3860, 3953)
3. In step 6, say "the first code line, below one comment line", and let the import unit test find the import line by its text, not as line 1. (evidence: plan step 6)
4. Send the traversal case with raw() so the server gets the raw path: `/js/../server.mjs` and `/js/%2e%2e/server.mjs` → 404. Node fetch normalizes the URL before it sends the request. (evidence: apps/dashboard/test/dashboard.test.mjs:3645-3648 raw() usage)
5. Add to the docs steps: the root AGENTS.md Layout row for apps/dashboard/page/ also names the section modules in page/js/. (evidence: AGENTS.md:24)
6. In step 5, use the selector `#logbody [data-lset="billing-service"]`, and state that the launcher screenshot now shows the "‹ Back" button (openLauncherSetup(name, openSettings) calls setBack). (evidence: apps/dashboard/page/app.js:4700-4701, 4336, 5084)
7. Add a page modules case: page.html and app.js have no inline on…= handler attribute (the grep of the Decisions bullet), so the new AGENTS rule has a test. (evidence: apps/dashboard/page/page.html:71)
8. In step 1, say that the new header comment replaces the old block header line. (evidence: apps/dashboard/page/app.js:6334)
9. In Breaking changes, also name the other readers of `/`: dashboard.test.mjs:3664-3669 (at('/')) and 3470-3474 (the copy test). Neither breaks. (evidence: those lines)

ADD THESE EDGE CASES:
- Strict-mode run-time differences (an assignment to an undeclared name, top-level `this`) are not caught by node --check; only the browser test finds them. State this in Harness constraints.
- HEAD /app.js gives 404 (a GET row), while `/` is a '*' row; this is a deliberate difference.

Do not change anything the validation did not flag.
```
