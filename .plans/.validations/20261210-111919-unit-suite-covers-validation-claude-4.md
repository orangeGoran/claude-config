**Validation round:** 4

## Plan validation: 20261210-111919-unit-suite-covers.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

None.

### Non-blocking concerns

- [Edge case / discrepancy] The "no skip after a failed full run" state does not cover the test-step fallback. The decision (plan line 33) says the rule holds after "a Scoped gate that fell back to one", and round 3 F3 assumed "the fallback's failed run goes to the Flaky rule, then the Fix round". In the test step, it does not go to the Fix round. `skill-3-test/SKILL.md:171` item 2a says: "With `--report`, the Flaky rule ... runs first for a failed "Test (full)"; this item decides only when that rule did not make the run green. A fix in this step changes the tree: after it, run the full commands of item 1 again." The Flaky rule hands it there too (`skill-auto-pipeline/SKILL.md:175`: "A file fails again, or exit 1 or 2 → `/skill-3-test` Step 3 item 2a decides"). So a failed fallback full run in the test step is fixed by item 2a, and the line `<gate>: full run failed — fix round` (written only at the start of the **Fix round**, plan step 5 line 111) is never written. In most cases this is harmless: after the fix, the Scoped gate runs again from item 1, `scope full` usually exits 1 again, and the full run must pass and record a mark. But when the fix makes `scope full` exit 0 (for example, it removes the untested path, or adds a test for it), only scoped tests run, no green full run exists, and the later Final run can skip through **Covers** after a full suite that failed. A failed full suite on a change that `covers full` calls "not covered" is the sign of a wrong `pipeline.unitPaths` list, so this is the case the rule wants to catch. The same applies to a 2a pass "through a retry" (infra), which records nothing. Suggestion: write the line in the shared **Flaky rule** instead of (or in addition to) the Fix round: "A failed full run that this rule does not make green: write the Timeline line `<gate>: full run failed — fix round` once, then 2a or the Fix round." This reaches every caller (test step, regression gate, test gate, finish Part 1, Final run) with no change to `skill-3-test`. Or, narrow the decision text and the Harness constraints to say that a test-step fallback fixed in item 2a is protected only by its re-run of the gate.
- [Edge case] A green Flaky pass does not write the line: correct. The Fix round is entered only when the Flaky rule did not make the run green (`skill-auto-pipeline/SKILL.md:176` "a failed Final run that the Flaky rule did not make green"), and the plan writes the line at the Fix round start. The Suite result path "Flaky pass + non-zero `record` → the ordinary path below" (`SKILL.md:157`) goes straight to the in-session run, not through **Covers**, because the plan changes only the "Any other case (…) → the ordinary path below." sentence to "→ the next bullet". Confirmed safe. Small crash window: a crash after the failed run and before the Fix round writes its line lets a resume take **Covers**. If the line moves into the Flaky rule (above), the window gets smaller; say in Harness constraints which window is left.
- [Workflow] `docs/roadmap.md` has the "Fast lane" line only as an uncommitted edit in the main checkout (`git diff docs/roadmap.md`: one added line). The run branches from `origin/main`. `dash push` takes only files below `.plans/`. When the roadmap line is not on `origin/main` at launch, step 11 finds no line to change. Suggestion: say in Context that the roadmap line must be on `main` before the launch, or let step 11 add the line when it is missing.
- [Consistency] The **Covers** bullet condition (plan step 5) says "the report has no Timeline line that ends with ...", while the decision (line 33) says "any line that ends with". Use "Timeline line" in both places, so a quote in another section of the report (for example `## Diagnosis`) does not count.

Checked and confirmed (no finding):

- The checklist count "eight `suite-mark` rows": today `render.mjs:626-632` has 7 suite-mark rows (start, record, check, covers, scope, flaky, Test suite-mark.mjs), and `references/checklist.md:78` says "the seven `suite-mark` rows". After the plan adds `covers full`, there are 8. Correct.
- The `check full` decision text (line 36) agrees with **Contracts** (line 51: the ignored paths are matched only inside `covers full`) and with the round-3 F1 scope. The Final run item 1 still reuses through `check full` before **Covers** (`SKILL.md:155`), as the plan says. No contradiction.
- Step 5 quotes exist: "First the two cases of a run with fresh sessions:" (`SKILL.md:156`), "Any other case (…) → the ordinary path below." (`SKILL.md:157`), "(with `--fresh-sessions=all`, when no suite result was used)" (`SKILL.md:158`), "then do the Final run again" (`SKILL.md:176`).
- The existing test `final.indexOf('check full') < final.indexOf('start full')` (`test/bootstrap-project.test.mjs:2358`) still passes with a **Covers** bullet before the ordinary path. The Flaky assertion (`:2389`) and the Fix round assertions (`:2391`) are not touched by step 5.
- Step 6 and step 7 quotes exist: `skill-5-ship/SKILL.md:133` ("One exception ..."), `:294` ("The `Test (end to end)` row that ends with ..."), `skill-6-finish/SKILL.md:123` ("When no counted file changed since the green run of the ship, `check full` exits 0 and nothing runs."). The test assertions at `test/bootstrap-project.test.mjs:2481` and `:2523` are the ones the plan updates in step 8.
- The Timeline format is `- HH:MM:SS — <text>` (`run-report.mjs:12`, `addTimeline()`), so "ends with `full run failed — fix round`" works; the line holds none of the refused characters (`run-report.mjs:779`: `| ' \` $`).
- The finish Part 4 resume (Step 0 puts the edited files back) leaves the Fix round line in the report, so a resumed finish never skips: the safe direction.
- Step 12 Open point: the root `AGENTS.md` has the row `Suite mark: covers (pipeline runs)`, and no test compares this repo's `.claude/scripts/` copies with the templates (grep in `test/` and `apps/` finds none), so leaving them to the bootstrap upgrade does not break `npm test`.
- Allow rules for How to verify: `Bash(node --test*)` (`.claude/settings.json:38`), `Bash(grep *)` (`:25`), `Bash(node .claude/scripts/changelog-validate.mjs*)` (`:46`), `Bash(node .claude/scripts/check-slot.mjs *)` (`:36` and `RUN_EXTRA_ALLOW` in `auto-pipeline.sh:71`). No deny rule (`settings.json:52-64`) matches.

### Edge cases the plan should address

- A failed fallback full run in the test step, fixed by `skill-3-test` item 2a, after which `scope full` exits 0 — no Fix round line, so a later Final run can skip through **Covers** after a failed suite.
- A 2a pass "through a retry" (infra) records no mark and writes no Fix round line — the later Final run can skip through **Covers** with no clean green suite.
- A crash between a failed full run and the Fix round line — a resume can take **Covers** once.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (tenant or owner, when the project scopes data) per endpoint (no endpoint)
- [x] Restart after dashboard changes respected (no dashboard file)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [ ] The "no skip after a failed full run" state reaches every failed full run (see the first concern)

```
Update the plan at .plans/20261210-111919-unit-suite-covers.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. Make the "full run failed — fix round" Timeline line reach every failed full run, not only the Fix round. In the test step, a failed fallback full run is fixed by skill-3-test item 2a, not by the Fix round, so the line is never written. Preferred fix: in step 5, add to the shared Flaky rule: "A failed full run that this rule does not make green: write the Timeline line `<gate>: full run failed — fix round` once, then 2a or the Fix round decides." Keep (or drop) the Fix round sentence so the line is written only once per failure. Update the decision (line 33), the Harness constraints and the render test (line 160) to match. Or, if you keep the line in the Fix round only, narrow the decision text to say that a test-step fallback fixed in item 2a is protected only by its re-run of the Scoped gate. (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:171; skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:175-176)
2. Use the same words for the Covers condition in the decision and in step 5: "the report has a Timeline line that ends with `full run failed — fix round`" (the decision says "any line"). (evidence: plan lines 33 and 111)
3. Say in Context (or in step 11) that the roadmap "Fast lane" line must be on main before the launch, or let step 11 add the line when it is missing: today it is only an uncommitted edit in the main checkout, and the run branches from origin/main. (evidence: git diff docs/roadmap.md, one added line)

ADD THESE EDGE CASES:
- A failed fallback full run in the test step, fixed by skill-3-test item 2a, after which scope full exits 0: the later Final run must not skip through Covers.
- A 2a pass through an infra retry records no mark: say whether a later Final run may skip through Covers.
- A crash between a failed full run and the "full run failed — fix round" line: name this window in the Harness constraints.

Do not change anything the validation did not flag.
```
