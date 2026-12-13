**Validation round:** 3

## Plan validation: 20261212-234102-scope-since-green-run.md

**Verdict:** APPROVE WITH CHANGES

The round-2 edits are correct and reach every section that needs them (Contracts, Reference deviations, Steps 1-6, Tests, How to verify). I found no blocking issue. I traced every new self-test case through the template code (`changedEntries`, `changedPaths`, `ignored`, `coveredPaths`, `isUnitTestPath`, `testsOf`, `scopedTests`). Each case can be built with the fixtures that exist (`scopeRepo`, `ORDERS`, `editOrders`, `green(r, ...extra)`, `ANSWERS`, `answers()`, `unitAnswers()`) and gives the stated output. Each planned render assertion passes on the default render (version bump on) and fails without its step. Four small gaps are left. They are non-blocking.

### Blocking issues

None.

### Non-blocking concerns

- [Tests / hidden pin] The test `the skill texts start every test row in the background` counts the phrase `the row can wait in the test line first` in the rendered pipeline: it must be exactly 6 (`test/bootstrap-project-check-slots.test.mjs:99-100`, with `SLOT_WAIT` at line 16). The planned Tests only text (step 4) only says "as in item 2 of the Scoped gate" and does not repeat the background sentence, so the count stays 6. But the nearest pattern, the Flaky rule, says "as in item 2 of the Scoped gate" and then repeats the sentence anyway (`unit-suite.md:58`). An implementer who copies that pattern makes the count 7, and the test fails. The comment at line 97 says "each place that runs a test row has it once", so the Tests only bullet is a new such place. — Suggestion: choose one option and write it in the plan. Option 1: step 4 adds the background sentence ("Start it in the background (Bash `run_in_background: true`, `timeout: 7200000`) and wait for its notification: the row can wait in the test line first.") to the Tests only bullet, step 8 changes `'skill-auto-pipeline': 6` to 7, and the comment at line 97 names the Tests only bullet. Option 2: step 4 says that the bullet must not repeat that phrase.
- [Consistency] The PR-body Verification table placeholder of ship lists only the Step 3 row forms `(suite-mark)` and `(suite-mark covers)` (`skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:320`). Step 5 adds a third form, `(suite-mark scope)`, only in the Step 3 paragraph (line 144). — Suggestion: step 5 also adds `` or `(suite-mark scope)` `` to the placeholder at line 320. No test pins line 320 against this change.
- [Tests vs Steps] Step 2 says that after `green(r)` only `scope(r, '--report', REPORT)` runs and exits 0. The Tests entry "Changed case …" (plan line 133) says "scope with `--report` and `--only tests` writes and deletes no mark". — Suggestion: step 2 also runs `scope(r, '--report', REPORT, '--only', 'tests')` after `green(r)`: it exits 0, with 0 changed files since the green run. Then the mark text and the absent pending mark are checked once after both calls.
- [Tests coverage] Step 1 makes `--only` a usage error for "any command other than scope". But the case `--only is a usage error outside scope` lists only `check`, `record`, `start` and `covers full` (plan line 130). `flaky full` and `covers e2e` are not tested. — Suggestion: add `flaky(r, filler(1))` plus `--only tests`, and `covers e2e --report REPORT --only tests`, each with exit 2 and `usage:`.

### Edge cases the plan should address

- A suite that ran between sessions and failed (`suite full between sessions: exit 1`), with a result the session cannot use (for example in "stop at verify" mode, where the work is uncommitted, `unit-suite.md:29`). The Covers condition names this case (`unit-suite.md:30`). The Tests only condition does not. The flow is still safe: the launcher's `start` deletes the full mark (`suite-mark.mjs:579`), so `scope … --only tests` exits 1 with `no green run:` and the run goes on to the next bullet. Not verified: that the launcher always runs `start` before such a suite (the `unit-suite.md:29` text says it does). — Suggestion: give this reason in one clause of the step 4 condition, so a later reader does not "fix" it by copying the Covers clause.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated. Every quoted text exists verbatim: `unit-suite.md` lines 5, 16, 19, 30, 38, 51 and 59; ship `SKILL.md:144`; finish `SKILL.md:125`; `checklist.md:21`; the `suite-mark.mjs` header line 43 and the `main()` comment at line 557; the self-test lines 1043 and 1049; the check-slots test names, line 170 and line 324.
- [x] Reference implementation mirrored, deviations justified (`covers full` branch, `suite-mark.mjs:601-629`).
- [x] Breaking changes for changed symbols listed (consumer search done): `scopedTests` is called only by `main()`. No skill text, app or test parses line 1 of `scope full` (searched with grep: templates, `apps/`, `.claude/scripts`, `test/`). The finish Part 1 test pins only `scope full exit <code>`.
- [x] Wiring & registration matches the code (no new wiring; `Bash(node .claude/scripts/suite-mark.mjs *)` covers the new flags).
- [x] Scope stays inside the goal; no open decision is taken silently.
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoint; CLI cases cover success, usage errors, bad mark, bad base and no mark).
- [x] Restart after dashboard changes respected (no `apps/dashboard/` file).
- [x] No npm dependencies respected.
- [x] Public repo: no private data respected.
- [x] Global rules affect every project respected (templates only; short additions).
- [x] Never stop processes by name respected.
- [x] Tests for logic changes respected.
- [x] Docs: current state only respected.
- [x] Contracts respected (no contract source).
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run: `Bash(node .claude/scripts/check-slot.mjs *)` (settings.json:38), `Bash(grep *)` (line 25), `Bash(node .claude/scripts/changelog-validate.mjs*)` (line 49). No deny rule matches. No test runner runs outside the test line.

Commands that touched a service or the database: none.

```
Update the plan at .plans/20261212-234102-scope-since-green-run.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
(none)

SHOULD FIX:
1. In step 4 (Tests only bullet), choose one: (a) add the background sentence "Start it in the background (Bash `run_in_background: true`, `timeout: 7200000`) and wait for its notification: the row can wait in the test line first." and, in step 8 / Tests, change `'skill-auto-pipeline': 6` to 7 in the test "the skill texts start every test row in the background" and name the Tests only bullet in its comment; or (b) say that the bullet must not repeat that phrase, because the count is pinned at 6. (evidence: test/bootstrap-project-check-slots.test.mjs:97-100; unit-suite.md:58)
2. In step 5, also add "or `(suite-mark scope)`" to the Verification table placeholder of the ship skill, which today lists only `(suite-mark)` and `(suite-mark covers)`. (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:320)
3. Make step 2 and the "Changed case" Tests entry the same: after green(r), also run scope(r, '--report', REPORT, '--only', 'tests') (exit 0), then check the mark text and the absent pending mark once. (evidence: plan lines 94 and 133)
4. Add `flaky full` and `covers e2e` with `--only tests` to the case "--only is a usage error outside scope". (evidence: plan line 130; step 1 parseArgs rule)

ADD THESE EDGE CASES:
- In the step 4 Tests only condition, give the reason why there is no "suite full between sessions: exit 1" clause: a failed suite between sessions leaves no full mark (the launcher's start deletes it), so --only tests exits 1 "no green run" and the run goes on to the next bullet. (evidence: suite-mark.mjs:579; unit-suite.md:29-30)

Do not change anything the validation did not flag.
```

/Users/gorantubic/Workspace/claude-config/.plans/.validations/20261212-234102-scope-since-green-run-validation-claude-3.md
