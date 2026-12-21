**Validation round:** 1

## Plan validation: 20261221-133643-stale-monaco-mount-test.md

**Verdict:** APPROVE WITH CHANGES

The plan is correct and small. The new regex in Step 1 matches the current `drawFilesView()` text, and it fails when `keepLine` is dropped. The changelog step and the How-to-verify commands are real and have allow rules. The findings below are small accuracy fixes to the Context and Step 3. None of them blocks the run.

### Blocking issues

None.

### Non-blocking concerns

- [Discrepancies] Step 3 says "Run the other three files of #348" but lists only two (`apps/dashboard/test/dashboard-scope-page.test.mjs`, `test/ship-script.test.mjs`). How to verify also has only these two, plus the changed file. That makes three files in total, so the count in the step is wrong. — plan line 70 — Write "the other two files".
- [Discrepancies] The Context (line 15) and the Reference implementation (line 48) give the earlier fix only as `changelog.d/20261217-stale-tests-and-client-name.yaml` (commit add4a234). The fixes for `dashboard-scope-page.test.mjs:61` (the `showDockChat()` assert) and for the `@@` leftover check in `test/ship-script.test.mjs` came in a later direct commit, eb5c241a ("test: make the 6 stale tests of main match the current code", 2026-12-20). That commit has no changelog entry. — `git show --stat eb5c241a` — Name both commits, so that the facts are correct for the reviewer.
- [Edge cases / Context] One #348 comment (PR #438, 2026-12-20) names two more fails in the same file: `chat-pr-checklist-modules.test.mjs:838` ("the Pull request tab renders its tabs row through prTabs") and `:860` ("the PR read and the PR diff send a project name with reserved characters encoded"). The plan's run (47 of 48 pass) implies that they pass on f89bee96, but the plan does not name them. I could not run them (no test runs in a review): not verified. — `apps/dashboard/test/chat-pr-checklist-modules.test.mjs:838`, `:860` — Name them in the Context as checked and passing. Step 2 (0 fail for the whole file) already proves it at run time.
- [Edge cases] `test/ship-script.test.mjs` subtest 26 failed in #348 only on a test worker or under load (a global git ignore). The template now isolates the git config (`skills/bootstrap-project/templates/core/dot-claude/scripts/ship.selftest.mjs:12` sets `GIT_CONFIG_GLOBAL=/dev/null`, `GIT_CONFIG_NOSYSTEM=1`, `core.excludesFile=/dev/null`), and `test/ship-script.test.mjs:37` tests this. Step 3 already sends a new fail to Open items, which is correct. Optional: say that a fail that occurs only under load is not a stale test.
- [Scope] The plan fixes the last open item of #348. Optional: say that the PR closes #348 (all the named tests pass after this change), so that the ship step links the ticket as fixed and not only as related.

### Checks done

- Step 1 regex against `apps/dashboard/features/pr/monaco.js:471-474` (same on origin/main f89bee96 and HEAD; `git diff --stat HEAD origin/main` for the four files is empty):
  - `if \(showMono\) \{\n` matches line 471 `  if (showMono) {` + newline.
  - `[^\n]*const openFile = [^\n]*\n` matches line 472.
  - `[^\n]*openFile\.paths = [^\n]*\n` matches line 473.
  - `\s*mountMonaco\(cur, keepTop, keepLine, vw, openFile\);` matches line 474.
  - The regex matches. When `keepLine, ` is removed from the call, the literal `keepTop, keepLine, vw` does not match, so the revert check fails as the plan says. The same is true when `keepTop` is removed.
- The old assert is at `apps/dashboard/test/chat-pr-checklist-modules.test.mjs:487`, inside the test at :465, with the comment at :485-486, as the plan says. The code change came from b4456c94 (`git log origin/main -- apps/dashboard/features/pr/monaco.js`), as the plan says. `mountMonaco(cur, keepTop, keepLine, vw, openFile)` at monaco.js:114 takes five parameters. The test is the stale side: correct.
- Other #348 tests, read against the code (static reading, not run):
  - `chat-pr-checklist-modules.test.mjs:760` (fallback slot getter) was changed in add4a234.
  - `dashboard-scope-page.test.mjs:36` matches `features/plans/plan-detail.js:65-67`. `:97` matches `features/tabs/session-tabs.js:163-164`. `:124` matches `features/checklist/panel.js:69` (`showDockChat()`).
  - The ship template isolation is in place.
  - The plan's claim that these pass is consistent with the code. I did not run the tests.
- Changelog: `changelog.d/AGENTS.md` requires `summary` and `internal`, no `customer` for `audience: internal`, `/changelog-entry`, and `changelog-validate.mjs --base origin/main` PASS. Step 4 and How to verify follow these rules. `kind: fixed`, `audience: internal` and `scope: tests` are valid (`changelog.d/README.md:12-14,28-30`), and they are the same as `20261217-stale-tests-and-client-name.yaml`.
- How to verify: `.claude/scripts/check-slot.mjs` and `.claude/scripts/changelog-validate.mjs` exist. The allow rules are `Bash(node .claude/scripts/check-slot.mjs *)` (`.claude/settings.json:38`) and `Bash(node .claude/scripts/changelog-validate.mjs*)` (`:53`). No deny rule matches. The test runs go through the test line, so the test-line hook does not block them. The commands can fail (a regex mismatch gives a fail; a bad entry gives no PASS).
- Hard rules: the plan changes only a test file and a changelog entry. No dashboard restart is needed, because no server or page file changes. No dependency, no private data, no global rule and no process stop. The test-only change needs no new test.
- Lane fast: `lane-check` does not count test and Markdown files (ba700c08). The plan has one test file and one YAML file. Not run.

### Edge cases the plan should address

- A fail of `test/ship-script.test.mjs` under load or on a worker with a global git ignore: report it, do not treat it as stale (Step 3 already says Open items).

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (except the "three files" count in Step 3)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (no symbol changes)
- [x] Wiring & registration matches the code (no new wiring)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (not applicable: no endpoint)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present

```
Update the plan at .plans/20261221-133643-stale-monaco-mount-test.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In Step 3, write "the other two files of #348": the step lists only dashboard-scope-page.test.mjs and ship-script.test.mjs (evidence: plan line 70).
2. In Context and Reference implementation, name both earlier fixes: add4a234 (changelog.d/20261217-stale-tests-and-client-name.yaml) and the direct commit eb5c241a "test: make the 6 stale tests of main match the current code", which fixed dashboard-scope-page.test.mjs:124 and the @@ leftover check of test/ship-script.test.mjs (evidence: git show --stat eb5c241a).
3. In Context, name the two tests that the #348 comment of PR #438 lists (chat-pr-checklist-modules.test.mjs:838 and :860), and say that they pass in the 47-of-48 run (evidence: apps/dashboard/test/chat-pr-checklist-modules.test.mjs:838, :860).

ADD THESE EDGE CASES:
- test/ship-script.test.mjs fails only under load or on a worker with a global git ignore: report it under Open items, do not change the test (the template already isolates the git config at skills/bootstrap-project/templates/core/dot-claude/scripts/ship.selftest.mjs:12).

Do not change anything the validation did not flag.
```
