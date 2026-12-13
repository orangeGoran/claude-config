**Validation round:** 1

## Plan validation: 20261213-224737-launcher-drops-suite-cut.md

**Verdict:** APPROVE WITH CHANGES

TLDR: The plan is correct. Every function, test title, string and line it names exists as it says. The Step 12 grep finds nothing after the steps, and the new tests fail on the old code. Nothing blocks it. Four small fixes would make the tests sturdier: a possible race in the reworked chain pid test, the `@@` check, an undeclared `pid` in the resume guard test, and one scoped verify row.

### Blocking issues
- None.

### Non-blocking concerns
- [Edge cases / flaky test] Step 7 moves the chain pid check from the fake `check-slot.mjs` (which ran after session 1 ended) into the fake `claude` (Step 6, `FAKE_PIDFILE`). The chain then expects "each `pidfile` entry is `<the started pid> alive`". But the first session can start before the parent writes the pid file. The parent writes `echo "$!" > "${3%.md}-chain.pid"` only after the background `&` fork (`skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:1384-1386`). Under heavy test-line load, the first entry can come out `none dead`. — Suggestion: check entries 2..5 only, or have the fake wait (up to about 2 s) until the pid file exists before it records. Also check `r.pidfile.length === 5` so that an empty list cannot pass.
- [Tests weakened] Step 8 removes "the whole `suiteFn` block" of `the launch and resume lines pass --fresh-sessions, …`. The comment at `test/bootstrap-project-fresh-sessions.test.mjs:324` groups the `assert.doesNotMatch(src, /@@/)` at line 326 with that block. Step 8 also deletes the test at lines 332-344, which is the only render without `changelog.versionFile` plus `bash -n` in this file. — Suggestion: say explicitly that `assert.doesNotMatch(src, /@@/)` stays (the launcher still has `@@IF MOD_CODEX@@` blocks, line 1052).
- [Step detail] In `the resume guard refuses a live chain: …`, `let pid` is declared in the live-suite part that Step 7 removes (`test/bootstrap-project-suite-cut.test.mjs:233`). The chain part then assigns `pid = live('sleep 30')` (line 239). In an ES module, assigning to an undeclared name throws ReferenceError. — Suggestion: tell Step 7 to declare `pid` (`let pid = live('sleep 30')`).
- [How to verify] Step 11 edits the template `run-report.selftest.mjs`. Only `test/run-report.test.mjs` runs it (it runs the rendered copy, `test/run-report.test.mjs:52`), and only the final `check-slot.mjs full` covers that. `test/bootstrap-project.test.mjs:627` also uses `chainSetup()`. — Suggestion: add `node .claude/scripts/check-slot.mjs one test/run-report.test.mjs` and `node .claude/scripts/check-slot.mjs one test/bootstrap-project.test.mjs` to How to verify.
- [Dead fake options] After Step 7, no test uses `FAKE_SUITE_EXIT`, `FAKE_START_EXIT` or `FAKE_RECORD_EXIT` of `fakeCheckSlot()`/`fakeSuiteMark()` (`test/bootstrap-project-helpers.mjs:200,208,209`), or the `PARENT`/`MARKPARENT` lines. Only the deleted suite tests and the deleted run-base loop used them. Harmless. — Suggestion: drop them too, or say why they stay.
- [Wording] Step 3 turns the comment at `auto-pipeline.sh:1303-1304` into "the plan base comes from the report name, the report is <plan base>.md". That reads oddly. — Suggestion: "the plan base is the report's file name (<plan base>.md)".

### Edge cases the plan should address
- First session vs. the pid file write (above): the chain pid test must not depend on fork order.
- A resumed old run whose worktree still has a `<slug>-suite-result.txt` and the old skill copies. The plan covers this in Context: the chain stops and `mark_ended_if_unfinished()` sets ENDED. The new Step 9 test proves it for RUNNING, VERIFIED (mode pr) and VERIFIED — AWAITING REVIEW (mode verify). Nothing to add.

### Checks done (evidence)
- Launcher template: the usage lines 31-32 match Step 1 exactly. `usage()` prints the fixed range `sed -n '2,49p'` (line 128). Step 1 swaps two lines for two lines, so the "last line" check at `test/bootstrap-project-fresh-sessions.test.mjs:369-370` still holds. The comment block at 760-767, `phase_rank` at 790-796, `next_fresh_phase` at 798-842, `run_suite_between` at 996-1050 (with the `@@IF HAS_VERSION_BUMP@@` lines), `suite_cut_unfollowed` at 1238-1248, the start_session comment at 1255-1258 and 1303-1304, the chain-loop case at 1350-1363, the unfollowed block at 1366-1376, the comment at 1385, the cleanup lines at 1513-1515, the resume guard at 1568-1570 and the launch rm at 1751 all match the plan's text.
- `HAS_VERSION_BUMP` / `CHANGELOG_VERSION_FILE` are still used in other templates (render.mjs, skill files), so deleting their only use in the launcher drops no placeholder that is still needed.
- Step 12 grep: I ran it today. Every match is a line that Steps 1-5 or 11 change or delete: launcher lines 32, 762, 765, 811-812, 996-1048, 1243-1258, 1304, 1353-1355, 1368, 1385, 1513-1515, 1568-1569, 1751; `contracts.md:72` (whole bullet replaced); `lessons.md:55` (text after the arrow replaced); `phase-fast.md:5`; `run-report.selftest.mjs:322,325,326,331`. None of the new texts the plan writes match the pattern ("also while no session runs", "The script runs no unit suite of its own", "no pipeline session runs the full unit suite", "no cut, no handoff file.", "the report is <plan base>.md"). After the steps the grep comes back empty.
- Step 8 gone list over the rendered launcher: `suite:` occurs only at 790, 793, 799, 833, 837, 1001, 1009, 1351-1352. Steps 2-4 remove them all. `between two sessions of` and `session ended at a suite cut` occur only at 1569 and 1239/1372-1373. Each item fails on the old file and passes after Steps 1-4.
- Removed names, consumer search (`grep -rn` over `test`, `apps`, `scripts`, `skills`):
  - `run_suite_between` and `suite_cut_unfollowed`: only in the launcher template, CHAIN_FNS (`helpers.mjs:108`), the suite-cut test, fresh-sessions 321-339 and run-base 244-286.
  - `--suite-result`: elsewhere only in absence asserts (`check-slots.test.mjs:333`, `finish.test.mjs:49`, `fresh-sessions.test.mjs:380-417`). These stay valid.
  - `FAKE_AFTER_SUITE` / `FAKE_AFTER_FINISH_SUITE` / `FAKE_INSERT_ABOVE` / `SUITE_FAKE`: only in the suite-cut test and run-base 276-277.
  - `FAKE_SUITE_COMMIT`, `FAKE_SUITE_MS` and `FAKE_PIDFILE`: only in the suite-cut test.
  - chainSetup `result` (`s.result`/`r.result`), `suiteOut`, `parents` and `markParents`: only in the suite-cut test and `fresh-sessions.test.mjs:261`. The `parents` in `codex-steps.test.mjs:117` is a local from `r.codex`, not the chainSetup field.
  - `r.suite`, `s.suiteRec` and `fakeCheckSlot` stay, so `suite-cut.test.mjs:27` (kept) and the new Step 9 test still work.
  - `auto-pipeline suite` and `suite full between`: no reader in `apps/` or `scripts/`.
  - `bootstrap-project-suite-cut` is named only in `.plans/` files.
- Old-code failure of the new tests:
  - Step 9 (a) `RUNNING;1;;document`: old `next_fresh_phase` gives `suite:document` (line 816, 837), which runs the suite and a second prompt, so the test fails.
  - Step 9 (b): the handoff file exists, so the old code gives `suite:verify`, which runs the suite and a second prompt, so the test fails.
  - Step 8 `phase('pr','VERIFIED',[suiteCut('document')])`: old output `suite:document`.
  - Step 8 `[cut('Document'), suiteCut('document')]`: old output `suite:document` (same as the current line 212).
  - Step 8 new usage regex `/^3 = three sessions \(verify and ship fresh\);$/m`: the old line 32 begins with "and the full unit suite…", so it fails. Line 366 still matches the new line 31.
  - New code: `mark_ended_if_unfinished` (lines 283-291) gives `ENDED — session exited before finishing; Resume` for RUNNING and VERIFIED in mode pr. `is_final_status` keeps `VERIFIED — AWAITING REVIEW` in mode verify and keeps `FAILED: test`.
- Allow rules: `Bash(node .claude/scripts/check-slot.mjs *)` (`.claude/settings.json:38`, also in RUN_EXTRA_ALLOW), `Bash(grep *)` (line 25) and `Bash(node .claude/scripts/changelog-validate.mjs*)` (line 49) cover every How to verify command. No deny rule matches. `git mv` has the fixed run rule `Bash(git mv*)` (`.claude/scripts/auto-pipeline.sh:460`). No test runner runs outside the test line. The script `.claude/scripts/changelog-validate.mjs` exists.
- Parent plan item 2b (`.plans/20261213-123700-batched-full-suite-parent.md:31`): the scope matches, the renamed file name matches, and "an old suite cut line now ends the chain with no special status" matches. Open decisions: None (line 39). Plan 2 is merged (commit 6dfaf31d, PR #289).

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (n/a: no endpoint)
- [x] Restart after dashboard changes respected (no apps/dashboard change)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run

```
Update the plan at .plans/20261213-224737-launcher-drops-suite-cut.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
(none)

SHOULD FIX:
1. In Step 7, make the reworked chain pid file test independent of fork order. The parent writes the pid file only after the background fork (auto-pipeline.sh:1384-1386), so the first fake claude can record "none dead". Either check only the entries of sessions 2 to 5, or have the fake claude in Step 6 wait (up to about 2 s) until the pid file exists before it records. Also check that there are 5 entries. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:1384-1386)
2. In Step 8, say that `assert.doesNotMatch(src, /@@/)` stays in the launch and resume source test when the suiteFn block goes. It sits under the same comment as the suiteFn asserts. (evidence: test/bootstrap-project-fresh-sessions.test.mjs:324-326)
3. In Step 7, when the live-suite part of the resume guard test goes, declare `pid` in the chain part (`let pid = live('sleep 30')`). Its `let` is in the removed part. (evidence: test/bootstrap-project-suite-cut.test.mjs:233,239)
4. Add `node .claude/scripts/check-slot.mjs one test/run-report.test.mjs` (it runs the rendered run-report.selftest.mjs that Step 11 edits) and `node .claude/scripts/check-slot.mjs one test/bootstrap-project.test.mjs` (it uses chainSetup) to How to verify. (evidence: test/run-report.test.mjs:52, test/bootstrap-project.test.mjs:627)
5. In Step 6, also drop the fake options that no test uses after Step 7 (FAKE_SUITE_EXIT, FAKE_START_EXIT, FAKE_RECORD_EXIT, the PARENT/MARKPARENT lines), or say why they stay. (evidence: test/bootstrap-project-helpers.mjs:190,200,207-209)

ADD THESE EDGE CASES:
- The first session of a chain can start before the parent writes <slug>-chain.pid; the pid test must not depend on that order.

Do not change anything the validation did not flag.
```
