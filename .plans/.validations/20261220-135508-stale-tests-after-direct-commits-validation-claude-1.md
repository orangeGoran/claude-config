**Validation round:** 1

## Plan validation: 20261220-135508-stale-tests-after-direct-commits.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

None. Each regex and value in Steps 1 to 6 matches the current source. Evidence below.

- Step 1/2 (`@@`): `/@@[A-Z][A-Z0-9_ ]*@@/` is the leftover pattern of skills/bootstrap-project/scripts/render.mjs:1205 and verify.mjs:205. It matches `@@NAME@@`, `@@IF NAME@@`, `@@IFNOT NAME@@` and `@@END@@` (render.mjs:62-64, 1183, 1197). The only non-directive `@@` in the templates is the diff hunk in templates/core/dot-claude/scripts/review-patch.selftest.mjs:67 (`@@ -0,0 +1 @@`), and the regex does not match it. The targets exist: test/run-report.test.mjs:121 and test/ship-script.test.mjs:114.
- Step 3 (routes): features/conductor/routes.mjs:751-799 has its five rows and then `...shadow.routes`. features/conductor/shadow-run.mjs:284 and :289 give `GET /api/conductor/shadow` and then `POST /api/conductor/shadow/pick`. The expected list of routes-conductor.test.mjs:37 needs these two at the end, in this order.
- Step 4 (pickLead): panel.js:15 with `ctx.` stripped reads `pickLead: (lead) => { ckChat = lead; ckChatGroup = ckPick(ckGroups(state)); dock.body._ck = null; showDockChat(); } });`. The new regex matches it, and it is the only `pickLead: (lead)` in the six joined files. The showDockChat cut regex matches panel.js:29-32. That text is unique: main.js, view.js, the chat panel.js and stream.js have no `async function showDockChat`.
- Step 4 (harness): the cut showDockChat() needs `renderChecklist`, `ckDrawer`, `dock` and `ch.$`. The harness in dashboard-page-checklist.test.mjs declares all of them: line 110 (cut renderChecklist, a hoisted declaration), line 64 (cut ckDrawer, which reads `byId('logpane')`/`logtitle` from els at line 51 and gives false), line 58 (`dock = { body, pn: { ch } }`) and line 56 (`ch.$ = (n) => els[n]`). `els.cin` is undefined, so `?.focus` does nothing. The sync assert after `t.pickLead(...)` (line 129) still holds: showDockChat calls renderChecklist(true) at once, and renderChecklist calls syncChat at panel.js:133 before its first await. With the cut, the `[data-ck-reply]` handler inside renderChecklist (panel.js:221-225) resolves too, but the harness has no such button.
- Step 5 (scope): panel.js:69 with `ctx.` stripped is `if (!tab) { renderList(); showDockChat(); return; }`, so the new regex matches. I checked the later asserts of the same test (lines 125-138) against panel.js:73, guide.js:49-50 (no renderChecklist), router.js:139-140, lanes.js:182/187/211-212 and keys.js:92. They all still match. The assert of the first test at line 40 still matches panel.js:60-62.
- Step 6 (chat entry): project-chat.mjs:52-54 adds `asked`, `pinned`, `ids`, `fromLead` and `leadRead`, the five fields that test line 70 lacks. The values are right for a new root Ask chat:
  - asked = a.title (the first line).
  - pinned = false (no pins file).
  - ids = ['ses-probe']: `own` is ['ses-probe'] (test line 61), and a root chat sets `current = { id, base: id }` (chat-session.mjs:219), so the Set removes the duplicates.
  - fromLead and leadRead are false (the chat has no a.fromLead).
- PR #422 is open and changes apps/dashboard/test/dashboard-router.test.mjs and test/test-line-guard.test.mjs. It does not touch the six files of this plan (gh pr view 422 --json files).

### Non-blocking concerns

- [Verification] The failure list comes only from the 8 named files (Context line 15) and the run reports. The full suite was not run, so this review cannot prove that "these six plus the two of PR #422 are the only failures". Open ticket #387 names chat timing failures in dashboard-chat.test.mjs, which are a different cause. Suggestion: write in Goal/Context that the full suite on main can still show the timing failures of #387 and the flaky tests that PR #422 fixes. Then the run's regression gate does not count them against this plan.
- [Verification] The node:test runner stops a test at its first failed assert. A fixed first assert can show a later stale assert in the same test. I checked the later asserts of dashboard-scope-page by reading, and they match. For dashboard-page-checklist (lines 130-196) and dashboard-project-chat (lines 71-94) I could not prove this without a run. Suggestion: add one line saying that a later stale assert of the same six tests is in scope, updated by the same rule.
- [Verify steps] `git diff --stat origin/main` (How to verify) cannot fail. Suggestion: replace it with an exact check, for example `git diff --name-only origin/main`, and expect only the six test files plus the plan move.
- [Docs] The step 1 comment lists `@@NAME@@`, `@@IF NAME@@` and `@@END@@`, but not `@@IFNOT NAME@@` (render.mjs:64). Suggestion: name all four forms, or write "the directive forms of render.mjs".
- [Edge] The leftover regex has the same small gaps as render.mjs:1205. A directive with a tab (`@@IF\tX@@`, allowed by render.mjs:1183 `\s+`) or a placeholder whose first character is a digit does not match. This is acceptable because the plan mirrors the renderer on purpose. Suggestion: say so in the comment, so nobody widens one regex without the other.
- [Allow rules] Every command has an allow rule in .claude/settings.json: `Bash(node .claude/scripts/check-slot.mjs *)` (line 38), `Bash(git diff*)` (line 8) and `Bash(grep *)` (line 25, step 7). AGENTS.md says to start a test row in the background and wait with `check-slot.mjs wait`. Suggestion: write that in How to verify.

### Edge cases the plan should address

- The full suite still shows #387 timing failures or flaky tests that PR #422 fixes. The run must not treat them as regressions of this plan.
- A later assert in the same test fails after the first one is fixed. Say that it is in scope.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified (add4a234 exists and touches dashboard-scope-page and ship-script tests)
- [x] Breaking changes for changed symbols listed (only test files change)
- [x] Wiring & registration matches the code (no new wiring)
- [x] Scope stays inside the goal; no open decision is taken silently (docs/roadmap.md has no related open decision)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (N/A: no endpoint)
- [x] Restart after dashboard changes respected (listed under Open items)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected (no logic change)
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (all are allowed; `git diff --stat` cannot fail)

```
Update the plan at .plans/20261220-135508-stale-tests-after-direct-commits.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In How to verify, replace `git diff --stat origin/main` with `git diff --name-only origin/main`, and expect only the six test files and the plan move (evidence: plan line 120).
2. In the step 1 comment, name all directive forms of render.mjs (`@@NAME@@`, `@@IF NAME@@`, `@@IFNOT NAME@@`, `@@END@@`) and say that the regex is the same as render.mjs:1205, so that a change to one regex also changes the other (evidence: skills/bootstrap-project/scripts/render.mjs:62-64, 1205).
3. In How to verify, say that the check-slot row starts in the background and is waited for with `node .claude/scripts/check-slot.mjs wait <output file>` (evidence: AGENTS.md, Commands, test line paragraph).

ADD THESE EDGE CASES:
- The full suite on main can still show the #387 timing failures (dashboard-chat.test.mjs) and the flaky tests that PR #422 fixes. They are not regressions of this plan.
- When a fixed first assert shows a later stale assert in the same one of the six tests, update that assert by the same rule, in scope.

Do not change anything the validation did not flag.
```
