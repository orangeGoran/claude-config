**Validation round:** 2

## Plan validation: 20261206-233355-watcher-test-projects-cleanup.md

**Verdict:** APPROVE WITH CHANGES

The round 1 fixes are in the plan, and they are correct. The plan's claims match the code. The helpers `regFile()`, `registry()`, `register()` and `unregister()` are at `apps/dashboard/test/watcher.test.mjs:191-194`. The restart test is at :1099-1116. Its body after `const count = …` (:1107-1115) can go into a `try`. The last quoted use of `api1`/`web1`/`api7`/`web7` is :1115. Every other main-HOME `register()` after :1099 has a matching `unregister()` or an `oldText` restore. Every headless command has an allow rule, and no deny rule matches. No finding blocks the plan. One should-fix: the parent plan edits that step 7 depends on are not on `origin/main`.

### Blocking issues

None.

### Non-blocking concerns

- [Scope / wiring of plan files] The parent plan in the main checkout has uncommitted changes. `git diff --stat` shows 2 insertions and 1 deletion. `HEAD` = `origin/main` = 3473fd5. On `HEAD`, Plans item 3 still says "The file with the most CPU — not written yet … for example `test/bootstrap-project.test.mjs`", and item 5 (#69) does not exist. The pipeline worktree starts from `origin/main`. If only this plan file is pushed, step 7 finds a parent plan with 4 plans and an item 3 with no path. The step tells it to "change the path" and says "the parent plan has 5 plans now". The roadmap line would then not match the parent plan. Suggestion: push the parent plan edit with this plan (before the launch), or make step 7 write item 3 in full and say what to do when item 5 is missing. Evidence: `git show HEAD:.plans/20261206-114057-parallel-runs-parent.md` (Plans items 3 and 4 only); working tree items 3 and 5.
- [Step 5, failure sorting] The rule "it fails alone → this change broke it" sorts some failures wrongly. Many watcher tests depend on the state of earlier tests. Example: "/api/events: oldest first …" (:1076-1097) reads `web1` events that the first test makes, so it fails when it runs alone on the unchanged file too. Suggestion: call a failure "broken by this change" only when the test also passes alone on the unchanged file (for example in the step 1 baseline tree, before step 2), or when its error names `api1`, `web1`, `api7`, `web7` or the registry. Write any other failure under Open items.
- [Step 5, test name pattern] `--test-name-pattern` takes a regular expression, and some test names hold regex characters (`(`, `)`, `.`, `…`, `"`, `▶`). Example: 'dash push: … (the push test of main, on the plan 3e push)' (:4323). Suggestion: use a plain-text part of the name that has no regex characters, or escape the name.
- [Step 5, follow-on case] Step 5 does not say what to do when the new last test and another test both fail, but the last test names projects that the other failed test does not remove. That case is a real leak. Suggestion: add "else → treat it as a leak (first bullet)".
- [Estimate] "test 36 of 184", "148 tests after it" and the mute test "about 33 tests after" come from the round 1 count, which used the 178 `^test('` lines, plus the TAP total of 184. The plan does not name that count command. The two `test(` calls in the `for` loop at :5434-5435 are part of the 184. This changes no step.

### Edge cases the plan should address

- The restart test fails before `restartMain()` starts the server again (:259-263): the `finally` still removes the 4 projects. This is fine, because `unregister()` only writes a file. A failed restart still leaves the main server stopped, and later tests fail for that reason, not because of a leak.
- The launch-gate tests read `runningNow()` as a base at their start (:508, :3701, :3897, :3938, :4180, :4198). Removing `web1`/`web7` can lower the base. `setCap(base)` at :4181 still gets at least 1, because `q-dead` writes its own RUNNING report (:4177), and :4198 uses `Math.max(1, …)`. No change is needed, but the run should not "fix" these tests if the base changes.
- The Settings tests that restore `oldText` (:1514, :1940, :2333, :3672) will now save a registry without the 4 projects. That is correct; nothing needs to change.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (except the parent-plan state on `origin/main`, see above)
- [x] Reference implementation mirrored, deviations justified (`} finally { unregister(['mu-web']); }` at :2394)
- [x] Breaking changes for changed symbols listed (consumer search done: no symbol changes; the last quoted use of the 4 names is :1115)
- [x] Wiring & registration matches the code (top-level `test()`, already in the npm test glob)
- [x] Scope stays inside the goal; no open decision is taken silently (the plan 4 open decisions are untouched)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoint)
- [x] Restart after dashboard changes respected (no server or page change)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected (the existing `pkill -f <sock>` at :295 is not changed)
- [x] Tests for logic changes respected (a guard test, with revert checks)
- [x] Docs: current state only respected
- [x] Contracts respected (`kind: performance` is in `KINDS`, `.claude/scripts/changelog-validate.mjs:39`)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`.claude/settings.json:25,35,36,44,48`; `RUN_EXTRA_ALLOW` also has `node scripts/test-cost.mjs*`; no deny rule matches)

```
Update the plan at .plans/20261206-233355-watcher-test-projects-cleanup.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. Make step 7 work when the pipeline worktree (from origin/main) has the old parent plan. On origin/main, Plans item 3 says "not written yet … for example test/bootstrap-project.test.mjs" and item 5 (#69) is missing; the working-tree edit is not committed. Either state that the parent plan edit is pushed with this plan before the launch, or make step 7 write item 3 in full and say what to do when item 5 is missing. (evidence: git show HEAD:.plans/20261206-114057-parallel-runs-parent.md; git diff --stat shows 2 insertions and 1 deletion uncommitted)
2. In step 5, call a failure "broken by this change" only when the test passes alone on the unchanged file (or its error names api1/web1/api7/web7 or the registry). Many watcher tests depend on earlier tests; for example "/api/events: oldest first …" reads web1 events from the first test and fails alone on the unchanged file too. Write any other failure under Open items. (evidence: apps/dashboard/test/watcher.test.mjs:1081-1090)
3. In step 5, pass a plain-text part of the test name, with no regex characters, to --test-name-pattern, or escape the name: the option takes a regular expression, and names hold "(", ")", "." and "…". (evidence: apps/dashboard/test/watcher.test.mjs:4323)
4. In step 5, add the case where the new last test and another test both fail, but the last test names projects that the failed test does not remove: treat it as a leak (first bullet).

ADD THESE EDGE CASES:
- The restart test fails before restartMain() starts the server again: the finally still removes the 4 projects; later failures then come from the stopped server, not from a leak.
- The runningNow() bases of the launch-gate tests can go down after the 4 projects leave; do not change those tests for that reason (setCap(base) at :4181 stays at 1 or more because of q-dead's own RUNNING report).

Do not change anything the validation did not flag.
```
