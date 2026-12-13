**Validation round:** 2

## Plan validation: 20261212-234102-scope-since-green-run.md

**Verdict:** APPROVE WITH CHANGES

The round-1 fixes are in place and correct. Every quoted existing text exists exactly as the plan quotes it. The self-test fixtures can build every new case. No existing pinned string breaks. One planned rendered-text assertion would fail on a correct implementation (the Scoped gate order check). One planned assertion cannot fail (the Covers bullet check). The other items are wording points.

### Blocking issues
- [Tests] The planned Scoped gate order assertion fails on a correct implementation. The plan (Tests, first rendered-text bullet) wants the `scoped` text to hold `scope full --base origin/<base>`, then `--report <report>`, then `run "Test (one file)" with the printed test files`, in that order. The existing order loop (`test/bootstrap-project-check-slots.test.mjs:201-208`) uses `scoped.indexOf(want)` with no start index. `--report <report>` already appears earlier in the same section, in item 1 (`unit-suite.md:13`, `` `node .claude/scripts/suite-mark.mjs check full --report <report>` ``). So `indexOf('--report <report>')` returns the item-1 position. That position comes before the scope command, and `assert.ok(i > at, …)` fails. Fix: search from the position of the scope command (`scoped.indexOf('--report <report>', scopeAt)`). Another fix: assert on the scope command line itself, for example the line that holds `suite-mark.mjs scope full` ends with ``--report <report>` ``, and keep the existing loop as it is.

### Non-blocking concerns
- [Tests] The Covers assertion cannot fail. The existing `coversBullet = between(final, '- **Covers**', '- **Suite cut**')` (`check-slots.test.mjs:271`) will also include the new Tests only bullet, because the bullet goes between Covers and Suite cut. The Tests only bullet holds `tests only failed — fix round` itself, so "the Covers bullet holds `tests only failed — fix round`" passes even when the Covers condition is not edited. Suggestion: limit the Covers text with `between(final, '- **Covers**', '- **Tests only**')` for the new check, or change line 271 to end at `- **Tests only**` (all its current `want` strings are in the Covers bullet).
- [Discrepancy] The insertion point in step 5 is not clear. Two sentences in the **Reuse of a green suite.** paragraph end with "counted under skipped in the `Checks:` line.": the Covers sentence, and the e2e sentence "Its exit 0 → … `Test (end to end): skipped — …`" (`skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:144`). The planned test passes in either place. Suggestion: write "right after the sentence that starts `Else the Final run's **Covers** bullet can skip it`". "Its" at the start of the new sentence then refers to the Final run. "The Final run's **Tests only** bullet …" is clearer, if the test text changes to match.
- [Consistency] The Flaky rule text gets out of date. `unit-suite.md:51` says "from then on, no Final run of this run uses the **Covers** bullet, also after a resume". The Tests only condition also reads `full run failed — fix round`, so the behaviour is correct. But the sentence names only Covers. Suggestion: change the sentence in step 4 to "uses the **Covers** or the **Tests only** bullet". Today no test pins the exact sentence. Only `first write the Timeline line \`<gate>: full run failed — fix round\`` is pinned, at `check-slots.test.mjs:263`.
- [Steps] The location in step 4, last bullet ("Scoped gate, after the step 3 sentence"), can mean two things: after the sentence that plan step 3 adds, or after item 3 of the Scoped gate. Item 3 (`unit-suite.md:22`) is followed by an `@@IF MOD_DECISION_SHEET@@` line (`unit-suite.md:23-25`). Text placed after it could land inside that block and be lost in the no-sheet render. The planned assertion checks only the `def` render. Suggestion: write "append to the sentence that step 3 adds after the command block".
- [Edge case] Tests only with exit 0 and 0 test files (for example, only deleted unit test files, or only `.plans/` edits since the mark) says "no run", but gives no Timeline line and no Verification row for this case. Suggestion: write `<gate>: tests only — 0 test files` and the same `Test (full): scoped — only test files changed since the green run at <HH:MM> (suite-mark scope)` row.
- [Tests] The version-only case cannot tell the CLI `--version-file` from the mark's `versionFile`. In mark mode, `changedEntries()` uses `mark.versionFile` (`suite-mark.mjs:230-231`). The case passes `package.json` to both `green` and `scope`, so it cannot fail if an implementation reads the wrong one. This is optional. Suggestion: add one tree that runs `green(r)` with no version file and `scope … --version-file package.json`, where the raise counts. Or state in the Contracts that the mark's version file wins.
- [Tests] In the version-bump test, "the scope lines end with `--report <report>`": each rendered line ends with a closing backtick (see the `covers` want at `check-slots.test.mjs:176`). Suggestion: say `` ends with `--report <report>` `` plus the backtick, or use `includes`.

### Edge cases the plan should address
- Tests only exits 0 with 0 test files: give the Timeline line and the Verification row (see above).
- The Scoped gate falls back to the Final run when `scope` exits 1, and the Tests only bullet then runs `scope --only tests` on the same change. This is consistent: the same `scopedTests()` gives the same exit 1, so the run goes to the next bullet. Nothing to change, but one test of the fallback order would pin it.

### Checked and correct
- Quoted texts exist verbatim:
  - Template `unit-suite.md`: the intro "(its **Covers** bullet skips it when no changed file is a unit-suite path)" (line 5); the Covers condition "the report has no Timeline line that ends with `full run failed — fix round`" (line 30); the Suite cut "when no suite result was used and **Covers** did not skip" (line 38); the Fix round "(without the **Covers** bullet: after a failed run, the suite runs again)" (line 59); the scope commands in `@@IF HAS_VERSION_BUMP@@` blocks (lines 15-20).
  - skill-5-ship Step 3: the "Reuse of a green suite." paragraph (line 144).
  - skill-6-finish Part 4 item 1: "`covers full` exits 0 and nothing runs." (line 125).
  - checklist.md row: "picks the scoped unit tests of the change (`scope full`)" (line 21).
  - Test names: `the suite-mark start lines take --version-file only with a version bump; no leftover @@`; `the pipeline checks a suite mark before each full run: …` (184); `one full unit-suite run per pipeline run: …` (238); `ship: "Test (full)" is the Final run …` (369); `assert.equal(scoped.length, 2, …)` (170); `'Part 4 names the covers full skip'` (324).
  - Self-test case names (lines 690, 844, 981, 993, 1038), and the import line (line 19, no `scopedTests`).
- Existing pins do not break:
  - `check-slots.test.mjs`: line 203 (the scope command prefix stays), 269-270 (the order with the new bullet), 273 (`full run failed — fix round` stays in the Covers text), 278 (`**Covers** did not skip` stays in the new Suite cut text), 281 (`without the **Covers** bullet` stays), 335 (no em dash in the step 6 text), 373 and 376 (the step 5 sentence is added after them; the pinned sentences stay).
  - Other test files: `bootstrap-project-fresh-sessions.test.mjs:417-434` (no edited phrase is pinned), `bootstrap-project-finish.test.mjs:32-36` (Part 1 and Part 4 phrases not touched), `bootstrap-project-run-base.test.mjs:219-230` (no `<base>..HEAD` added), `bootstrap-project-pipeline-skill.test.mjs:180` (the Commands row stays).
- The count 2 → 3 is right. `pipelineOf` reads all `PIPELINE_FILES` (`test/bootstrap-project-helpers.mjs:20`). Today only the Scoped gate scope line and the flaky line match. The new Tests only line, from `@@IF` blocks, adds one line per render, and it holds `--version-file package.json` only in `def` (line 171 still passes).
- Every planned Tests only and Suite cut and Fix round assertion passes on the default render, which has a version bump. All of them are form-neutral substrings of the step 4 text.
- Fixtures: `scopeRepo` (7 tests plus `src/other.js` from `repo()`, lines 29-41, 804-812). `green(r, ...extra)` passes `--version-file` to `start` (lines 45, 51-56). `ANSWERS`/`answers()` (lines 447-448) build a base-commit `.claude/bootstrap.json` with `e2ePaths`, and `e2ePathsOf()` reads it from the work tree. I traced each new case through `changedEntries()`, `testsOf()` and `scopedTests()`:
  - case 1: 1 of 9 tests, 2 changed;
  - too many: 4 of 8 exits 1;
  - deleted filler: 1 test, 2 changed, no "no test" entry;
  - merge after the mark: `mark.base` is the old merge base, so `test/other.test.js` is listed;
  - `.plans/` only: 0 and 0;
  - bad `--base` with a mark: the `git merge-base` throws, exit 2.
- How to verify: the `check-slot.mjs` rows have the allow rule `Bash(node .claude/scripts/check-slot.mjs *)` (`.claude/settings.json:38`). `grep -n -F -e …` has `Bash(grep *)` (line 25). No deny rule matches (lines 55-70). No test runner runs outside the test line. The grep fails before step 4 and passes after it.
- `run-report.mjs:598`: a `Test (full): scoped — …` row counts as passed, as the Contracts say.
- The rejected items F14 and F15 are not raised again.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (no HTTP endpoint; not applicable)
- [x] Restart after dashboard changes respected (no dashboard file)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (one planned assertion fails on correct work, one cannot fail)
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run

```
Update the plan at .plans/20261212-234102-scope-since-green-run.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In Tests, the Scoped gate order assertion: search `--report <report>` from the position of the scope command (indexOf(want, scopeAt)), or assert that the line holding `suite-mark.mjs scope full` ends with `--report <report>` plus the closing backtick. Today item 1 `check full --report <report>` comes first, so the existing indexOf loop fails on correct work. (evidence: test/bootstrap-project-check-slots.test.mjs:201-208; skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/unit-suite.md:13)

SHOULD FIX:
1. In Tests, check the Covers condition in between(final, '- **Covers**', '- **Tests only**') (or change line 271 to end at '- **Tests only**'), so the check fails when the Covers text is not edited. (evidence: test/bootstrap-project-check-slots.test.mjs:271)
2. In step 5, name the insertion point as "right after the sentence that starts `Else the Final run's **Covers** bullet can skip it`". Two sentences end with "counted under skipped in the `Checks:` line.". (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:144)
3. In step 4, change the Flaky rule sentence "no Final run of this run uses the **Covers** bullet" to name the **Tests only** bullet too. (evidence: unit-suite.md:51)
4. In step 4, last bullet: say "append to the sentence that step 3 adds after the command block". Text after item 3 can land inside the @@IF MOD_DECISION_SHEET@@ block. (evidence: unit-suite.md:22-25)
5. In the version-bump test text, write "ends with `--report <report>` followed by the closing backtick" (or use includes). (evidence: test/bootstrap-project-check-slots.test.mjs:176)

ADD THESE EDGE CASES:
- Tests only exits 0 with 0 test files: Timeline `<gate>: tests only — 0 test files` and the same Verification row.
- Optional: a version-only case where green has no --version-file and scope has one (the mark's versionFile wins), or state that rule in the Contracts.

Do not change anything the validation did not flag.
```
