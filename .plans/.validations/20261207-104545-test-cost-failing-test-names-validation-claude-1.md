**Validation round:** 1

## Plan validation: 20261207-104545-test-cost-failing-test-names.md

**Verdict:** APPROVE WITH CHANGES

Evidence for the TAP format: I ran Node v24 in-process with `node --test-reporter=tap --input-type=module -e "<inline tests>"`. That run wrote no files. It showed these facts:
- The indent is 4 spaces for each nesting level. The YAML block starts with `---` at indent + 2 and ends with `...` at the same indent.
- `# Subtest:` names and `not ok N - ` names are escaped in the same way. For example, the name `na#me \ x` is printed as `na\#me \\ x`.
- A TODO test is printed as `not ok 3 - todo # TODO`.
- `location:` is a quoted path of the form `'<path>:<line>:<col>'`.
- `failureType` values seen: `testCodeFailure`, `subtestsFailed` (on a suite, and also on a `test()` parent), `hookFailed` (on a suite and on a test), `cancelledByParent` and `testTimeoutFailure`.
- Summary of one mixed run: `# fail 3` and `# cancelled 2`. The `# fail` count included a `test()` parent with `failureType: 'subtestsFailed'`. A timed-out test and a test cancelled by its parent counted only under `# cancelled`. A suite whose `before` hook failed did not count anywhere.

### Blocking issues
- [Tests / discrepancy] The `--fail-log` end-to-end test expects the text `Expected values to be strictly equal`. The `FAIL` fixture imports the loose `node:assert` and calls `assert.equal(1, 2)`, so the TAP error is `error: '1 == 2'` (with `operator: '=='`) — test/test-cost.test.mjs:32, plan line 93 — The assertion as written fails even when the feature works — Assert `1 == 2` (or `/1 == 2/`), or change only the new assertion and leave the fixture as it is.
- [Goal / edge case] Step 6 prints failure lines only when `r.fail > 0`. Node counts a timed-out test (`testTimeoutFailure`) and a test cancelled by its parent (`cancelledByParent`) under `# cancelled`, not under `# fail`. A suite with a failing `before` hook (`hookFailed` on `type: 'suite'`) is not counted at all. Each case gives a row with `fail 0`, `why: exit 1` and no names, which is the problem that #74 asks to remove — plan lines 73 and 67; scripts/test-cost.mjs:62-69 — For these failures the table still names no test — Print the failure lines when `r.failures.length > 0`, and keep the fallback line for `r.fail > 0 && r.failures.length === 0`. Show the kind of each non-`testCodeFailure` entry (for example `not ok  hooky (hook failed)`, `... (timeout)`, `... (cancelled)`). Also add `failureType` to each `failures` entry, or say why it is left out. Add a unit case for a suite `hookFailed` together with its child `cancelledByParent`, and one for `testTimeoutFailure`.
- [Exit code] Step 5 writes the fail log "after `stopLoad()`" and sets exit code 2 when the write fails. In `main()`, `process.exitCode = sorted.every(...) ? 0 : 1` runs after `stopLoad()`, so it overwrites the 2 — scripts/test-cost.mjs:217-221, plan line 72 — A write error ends with exit 0 or 1, and the contract in the header (scripts/test-cost.mjs:11) becomes wrong — Write the fail log after line 221, or set `process.exitCode = 2` after the 0/1 assignment. Name the order in the step. Add the "2 on a --fail-log write error" case to the header comment, plus a test (for example, `--fail-log` that names an existing directory gives EISDIR, then exit 2).

### Non-blocking concerns
- [Parser robustness] Step 1 walks every line, but it does not say to skip the lines inside a YAML block. An `error: |-` message, or the `stdout`/`stderr` of a file-level failure, can hold the lines of a nested TAP run (`    not ok 1 - x`, `# Subtest:`). Such lines then give false failures. Many tests in this repo spawn child processes and put their output into assertion messages (for example test/test-cost.test.mjs:101) — Move the walk past the closing `...` after each block, also the block of an `ok` test (the TAP output has one for every test).
- [Unescape] Step 1 unescapes only the `not ok` name, and only `\#` and `\\`. The parent names come from `# Subtest:` lines, which are escaped in the same way (verified: `# Subtest: na\#me \\ x`). Node's `tapEscape` also writes `\n`, `\t` and `\r` as `\n`, `\t` and `\r` — Unescape the `# Subtest:` names too, in one pass (for example `s.replace(/\\(.)/g, ...)`, which maps `n`, `t` and `r` to their characters).
- [TODO detection] "ends in ` # TODO …`": a TODO with a reason is `# TODO <reason>`, and an escaped `\#` in a name must not match — Use `/(?<!\\) # TODO\b/`. A `not ok` line never has `# SKIP` (a skipped test is `ok`), so that check is harmless but not needed.
- [Unit test spec] Plan line 83 asks for "a name with `\#`" and then for "exactly two entries: `top bad` and `group > inner bad` ... the `#` unescaped". These two demands contradict each other: a third failing test gives three entries, and neither listed name holds `#` — Name the entry that holds `#` (for example `top b#d`), or expect three entries.
- [Private paths, not verified] I could not run the `CRASH` fixture without writing a file. From Node's runner, the failure at file level probably has the file path as its name (the script passes an absolute path, scripts/test-cost.mjs:148), for example `/Users/<name>/.../x.test.mjs`. Such a name breaks the decision "the output never holds a home folder path" (plan lines 23 and 29) — When a name is an absolute path, pass it through `short()`, and make the crash end-to-end test assert that the `not ok` line does not contain `os.tmpdir()`. Proof: run the existing table test after the change and read the crash `not ok` line.
- [Location form] The plan assumes that `location:` is a file path. It was a path in my run. When the path is a `file://` URL, `path.relative(ROOT, ...)` gives a wrong result for files in the repo — Remove a `file://` prefix with `fileURLToPath` before `short()` (this costs nothing).
- [Step order] Step 3 uses `--fail-log` and `failLog`, but step 4 adds them — Move step 4 before step 3.
- [Counts vs list] Leave out only `subtestsFailed` (correct). The list still need not have the same length as `# fail` (see the blocking item about cancelled and hook failures). Say in the doc comment that the list can be longer or shorter than `fail`.

### Edge cases the plan should address
- A `describe` with a failing `before` hook: the suite entry (`hookFailed`) and each child (`cancelledByParent`) are listed. Decide whether to show both or only the suite entry. Today, nothing shows because `fail` is 0.
- A per-test timeout (`testTimeoutFailure`) counts as cancelled, not as failed.
- A `test()` parent (not a `describe`) with a failing subtest is counted in `# fail` but correctly left out of the list. The list then has fewer entries than `fail`.
- A YAML block whose error text holds a nested TAP run (false failures).
- A `--fail-log` path that is an existing directory, or a folder with no write permission (exit 2 must stay).
- A crash at file level: the name is an absolute path, and the location can be missing (`location: null`).

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated (`parseCounts`, `rowOf`, `printTable`, `parseArgs`, `shown`, `runFile`, the AGENTS.md row at line 120, the settings allow rule at line 48, `changelog-validate.mjs`).
- [x] Reference implementation mirrored, deviations justified (the third argument of `rowOf`, with a reason).
- [x] Breaking changes for changed symbols listed (consumer search: only the script and its test import it. bootstrap.json, auto-pipeline.sh and settings hold only the command string).
- [x] Wiring & registration matches the code (no new wiring. The allow rule exists in settings.json:48 and in RUN_EXTRA_ALLOW).
- [x] Scope stays inside the goal; no open decision is taken silently.
- [x] Tests cover success / validation error / 401-403 / 404 / another scope: not applicable (no endpoint). The bad-argument cases are covered.
- [x] Restart after dashboard changes respected (no dashboard change).
- [x] No npm dependencies respected.
- [ ] Public repo: no private data respected (fixtures are fine. The printed crash name can hold a home path: not verified).
- [x] Global rules affect every project respected.
- [x] Never stop processes by name respected.
- [x] Tests for logic changes respected.
- [x] Docs: current state only respected (header, USAGE, AGENTS.md row, changelog).
- [x] Contracts respected (no shared contract source).
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run. All four have allow rules (settings.json:35, 36, 44, 48). The `--fail-log` end-to-end assertion, as written, cannot pass (blocking item 1).

```
Update the plan at .plans/20261207-104545-test-cost-failing-test-names.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In the --fail-log end-to-end test, expect the assertion text `1 == 2` and not `Expected values to be strictly equal`. The FAIL fixture uses the loose node:assert and assert.equal(1, 2) (evidence: test/test-cost.test.mjs:32; Node 24 TAP prints error: '1 == 2').
2. Print the failure lines when r.failures.length > 0, not only when r.fail > 0. Keep the "(no test names in the TAP output)" line for r.fail > 0 with an empty list. Show the kind for hookFailed, testTimeoutFailure and cancelledByParent entries (for example "(hook failed)", "(timeout)", "(cancelled)"), and decide whether failures[] carries failureType. Add unit cases for a describe with a failing before hook (suite hookFailed + child cancelledByParent) and for a testTimeoutFailure. Reason: Node counts timeouts and cancellations under "# cancelled", and does not count a failed suite hook, so these rows show fail 0 / "exit 1" with no names (evidence: scripts/test-cost.mjs:62-69, plan line 73).
3. In step 5, write the fail log after the line process.exitCode = sorted.every(...) ? 0 : 1, or set exit code 2 after it. Otherwise a write error ends with 0 or 1. Add "2 on a --fail-log write error" to the header comment and a test, for example --fail-log that names an existing directory (evidence: scripts/test-cost.mjs:217-221 and :11).

SHOULD FIX:
1. In parseFailures, skip the lines inside every YAML block (of ok and of not ok tests) and continue after the closing "...". Nested TAP text in an error message or in a child stdout must not give false failures (evidence: plan line 65-67).
2. Unescape the "# Subtest:" names too, with one pass over all TAP escapes (\#, \\, \n, \t, \r) (evidence: Node 24 prints "# Subtest: na\#me \\ x").
3. Detect TODO with /(?<!\\) # TODO\b/. Drop the "# SKIP" case, because a skipped test is never "not ok".
4. Fix the unit test of plan line 83: the test with "\#" in its name is either one of the expected entries or a third one. Name it and the expected count.
5. Pass a name that is an absolute path (the file-level failure of a crashed file) through short(). In the crash end-to-end test, assert that the not ok line does not contain os.tmpdir() (evidence: scripts/test-cost.mjs:148 passes an absolute path; plan lines 23 and 29).
6. Remove a file:// prefix from location (fileURLToPath) before short().
7. Move step 4 (--fail-log in parseArgs) before step 3, which uses failLog.
8. In the parseFailures doc comment, say that the list length can differ from the "# fail" count (subtestsFailed parents are counted but left out; cancelled tests and failed suite hooks are listed but not counted).

ADD THESE EDGE CASES:
- describe with a failing before hook (suite hookFailed + children cancelledByParent)
- per-test timeout (testTimeoutFailure, counted as cancelled)
- test() parent with a failing subtest (counted in # fail, left out of the list)
- YAML error text that holds nested TAP lines
- --fail-log path that is an existing directory or a folder with no write permission
- crashed file: absolute-path name, location null

Do not change anything the validation did not flag.
```
