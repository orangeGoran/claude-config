**Validation round:** 2

## Plan validation: 20261207-104545-test-cost-failing-test-names.md

**Verdict:** APPROVE WITH CHANGES

TLDR: The round-1 fixes are correct. I checked them against the code and against a real Node v24 TAP run. One test is still wrong: the read-only-folder test puts its permission restore in a `t.after` hook. That hook runs after the `folder()` cleanup, so the cleanup fails and the test fails, even when the feature is correct. The other points are small clarifications.

Live check (Node v24, `node --test --test-reporter=tap`, temp fixtures under `.plans/.validations/`, removed afterwards). It confirmed these points:
- A `describe('group')` with a failing child gives `    not ok 2 - inner bad` at indent 4, a YAML block at indent 6 with `location: '<abs>:5:3'` and `failureType: 'testCodeFailure'`, and then `not ok 1 - group` with `failureType: 'subtestsFailed'`. So the name `group > inner bad` and the drop of `group` both work.
- A test with `{ timeout: 50 }` gives `failureType: 'testTimeoutFailure'` and is counted under `# cancelled 1`, not under `# fail`. So the timeout end-to-end case (fail 0, why `exit 1`, `[timeout]`) is right.
- A real assertion failure gives `error: '1 == 2'` (an inline quoted string, not `|-`). So the `--fail-log` check for `error:` and `1 == 2` is right.
- A SIGKILLed file gives one top-level `not ok 1 - <absolute path>`, with `location: '<absolute path>:1:1'`, `failureType: 'testCodeFailure'` and `signal: 'SIGKILL'`. After `short()`, the line is `  not ok  crash.test.mjs  (crash.test.mjs:1)`, which matches the crash case.
- With one file, the tests are top-level (no file-level `# Subtest:` parent). So `bad` in `fail.test.mjs:3` is right: `FAIL` has `test('bad', …)` on line 3, column 1 (test/test-cost.test.mjs:32).
- `t.after` hooks run in the order they are registered (first in, first out). Also, `rmSync(dir, { recursive: true, force: true })` on a `0o555` folder that still holds a file throws (`ENOTEMPTY` on macOS).

### Blocking issues
- [Tests] The read-only-folder test cannot pass as written. Evidence: plan line 103 makes `<dir>` read-only with `chmodSync(dir, 0o555)` after `folder()` and puts `0o755` back in `t.after`. `folder()` registers its `rmSync` cleanup first (test/test-cost.test.mjs:24). Node runs `t.after` hooks first in, first out (checked live), so `rmSync` runs while the folder is still `0o555` and throws (checked live: `ENOTEMPTY`, because `pass.test.mjs` cannot be removed). An error in an after hook fails the test, so the test fails even with a correct feature. Fix: in the test body, put the `chmodSync(dir, 0o755)` restore in `try { … } finally { … }`. Or make a separate empty subfolder (for example `<dir>/ro`), make only that subfolder read-only, and put the log path inside it. An empty `0o555` subfolder can still be removed by the parent's `rmSync`.

### Non-blocking concerns
- [Step 3] "Its parent folder must exist" (plan line 75) only checks that the path exists. When the parent is a file (for example `--fail-log pass.test.mjs/x.log`), the check passes and the write then fails with `ENOTDIR` after the whole run (exit 2 after up to 20 minutes). Suggestion: also require `statSync(dirname).isDirectory()`, and add that case to the bad-arguments loop.
- [Step 1] The YAML skip says "from a `---` line to its `...` line" (plan line 69). Make it explicit that the closing `...` must have the same indent as the opening `---`. An `error: |-` block can hold its own `---` or `...` lines, and those lines have a deeper indent. Step 1's own bullet for the failure block (line 72) already matches by indent, so use the same rule for the skip.
- [Step 1] `parseFailures(null)` is specified, but `undefined` is not. Suggestion: start with `String(tap ?? '')`, as `lastNumber()` does (scripts/test-cost.mjs:32). Then a result with no `stdout` key (for example a spawn error object) cannot throw.
- [Step 5] The text "`text` is the block lines with the indent removed" (line 72) does not say whether the `---` and `...` lines are part of `text`. This is harmless, because the tests only check the `error:` line. Pick one rule for a predictable log.
- [Tests] The e2e case for a crashed file gives a heading like `## crash.test.mjs > crash.test.mjs (crash.test.mjs:1)`, because the name and the file are the same. This is acceptable. If you want it, a unit case could make this format fixed.

### Edge cases the plan should address
- `--fail-log` whose parent path is a file, not a folder. Without the `isDirectory()` check, this is only found after the run.
- A path that is a dangling symlink. `existsSync` gives false, then `wx` fails with `EEXIST`, so exit 2 after the run. This is acceptable, but it must stay exit 2 and must not replace the symlink target. The `wx` flag already makes sure of that.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated (`parseCounts`, `rowOf`, `costRows`, `shown`, `parseArgs`, `printTable`, the exit-code line at scripts/test-cost.mjs:221, `FAIL`/`CRASH`/`SLOW`/`run()`/`folder()`, the bad-arguments loop at test/test-cost.test.mjs:189-195, the AGENTS.md:120 row, `.claude/bootstrap.json:150-153`)
- [x] Reference implementation mirrored, deviations justified (optional `short` argument, because `shown()` is not exported)
- [x] Breaking changes for changed symbols listed (consumer search done: only `scripts/test-cost.mjs` and `test/test-cost.test.mjs` import it. `auto-pipeline.sh:71` and `.claude/settings.json:48` only hold the allow rule. `bootstrap.json` is used for `cmd` and `run` only, `auto-pipeline.sh:406`, so a different `note` breaks nothing)
- [x] Wiring & registration matches the code (no new wiring)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope: not applicable (no HTTP endpoint). Success, bad arguments, write failure and no-names cases are covered
- [x] Restart after dashboard changes respected (no dashboard change)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected (paths go through `shown()`)
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (no shared contract source; the new JSON key is documented)
- [x] "How to verify" commands are real and can fail, and each has an allow rule (`Bash(node --test*)`, `Bash(node scripts/test-cost.mjs*)`, `Bash(node .claude/scripts/changelog-validate.mjs*)`, `Bash(npm test*)` in .claude/settings.json:35-48; no deny rule matches)
- [ ] Tests can pass with the feature built: the read-only-folder test fails at cleanup (blocking issue above)

```
Update the plan at .plans/20261207-104545-test-cost-failing-test-names.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In Tests, the "failed write" case: do not put the 0o755 restore in a t.after hook. folder() registers its rmSync cleanup first (test/test-cost.test.mjs:24), t.after hooks run first in, first out, and rmSync throws on a 0o555 folder that still holds pass.test.mjs. So the test fails even with a correct feature. Make an empty subfolder <dir>/ro, make only that subfolder 0o555, write the log to <dir>/ro/log, and put the 0o755 restore in try/finally in the test body.

SHOULD FIX:
1. In Step 3, require that the parent of the --fail-log path is a folder (statSync(dirname).isDirectory()), not only that it exists. Add a bad-arguments case where the parent is a file, for example "--fail-log <existing file>/x.log" (evidence: scripts/test-cost.mjs:118 uses the same existsSync+statSync pattern for test files).
2. In Step 1, say that the YAML skip ends only at a "..." line with the same indent as its "---" line, as the failure-block bullet already says.
3. In Step 1, make parseFailures accept undefined as well as null (String(tap ?? ''), as lastNumber does at scripts/test-cost.mjs:32).
4. In Step 1 or 5, say whether the "---" and "..." lines are part of `text`.

ADD THESE EDGE CASES:
- --fail-log whose parent path is a file, not a folder (must exit 2 before any test runs).

Do not change anything the validation did not flag.
```
