**Validation round:** 2

## Plan validation: 20261210-142534-fast-run.md

**Verdict:** APPROVE WITH CHANGES

Round-1 fixes F1–F16 landed in the plan: Goal example steps 6 and 8, Decisions (lines 52–55), Contracts line 74, Steps 1–2 and 6, Tests (lines 155–163), Affected files line 98, Harness constraints. Every cited path, symbol, test name and anchor that exists on main checks out. The symbols of plans #119 and #73 are not on main yet, as expected. Three round-1 fixes are not fully consistent with each other: the resume after a fall back, the Final-run guard, and the pre-existing-finding path through the decision sheet.

### Blocking issues

- [Coherence / resume after a fall back] The phase-fast intro sends the model away before the round-1 F10 counting rule. Step 1 intro (plan line 127) says: "Read the report's `- **Lane**:` line: when it is not exactly `fast` (a fall back happened), leave this file and use the other rows of **Where you are**." The **Resume** text (plan line 134) says: "A report with a `lane: fast → full` Timeline line: only the Timeline lines after it tell which full phase is done". A resume or compaction after a fall back reads the intro first. It leaves the file and goes to the core rows "Implement done / Test done" (`SKILL.md:131-132`), which read the Timeline. So the `fast: checks done` line and the `TESTED` status from before the fall back can still count as "Test done", and `/skill-3-test` is skipped: this is the defect that F10 was meant to fix. Fix: the intro says "when it is not exactly `fast`, apply the fall-back part of **Resume** (only the Timeline lines after `lane: fast → full` count), then use the other rows of **Where you are**". Add a test that asserts the intro names **Resume**, or that the counting rule comes before the "leave this file" text.
- [Safety / Final-run guard] A plain resume undoes `BLOCKED: fast guard (final run)`. Plan line 132 runs the third guard only "when the Final run of the mode end … changes a file". On BLOCKED, the lane line stays `fast`, and all three `fast: … done` lines exist. So a resume gets `--fast` (step 6). **Resume** (line 134) then goes to item 5 and runs the Final run again. Either `check full` exits 0 (`unit-suite.md:24`, reused) or the suite passes, because the fix is already in the tree. No file changes, so no guard runs, and the commit or push goes through with a diff that broke a rule. The same gap lets the Document-phase edits ship unchecked: the Docs step of `skill-5-ship` Step 1.5 and the changelog entry (`phase-document-commit.md:11-13`) come after the last guard. Fix: in item 5, always run the guard (prefix `fast guard (final run)`) right before the commit (commit mode) and right before the push (pr mode), not only after a Final-run fix. Keep the BLOCKED rule, and say in the `## Diagnosis` text what the owner does next (for example: clean up, then launch without `--fast`). Update decision line 53, the Contracts line 74 and the test at plan line 156.
- [Parent contradiction / decision sheet] The sheet promises actions for pre-existing findings that no step of a fast run takes. In the Goal example, F2 is `deferred (pre-existing)`. The sheet then makes a Decided-by-policy item from it (`decision-sheet/SKILL.md:87`, "each open finding"), of kind `deferred finding` ("Fix it in one more round", `decision-policy.md:32`) or `older defect` ("… else open a follow-up ticket", `decision-policy.md:35`). The finish step does those actions (`decision-sheet/SKILL.md:205`; `phase-ship-finish.md:59`, item 7.6), and the fast run skips item 7.6. So the PR shows `action: open (fix in one more round)` or a promised follow-up ticket that never comes. That contradicts the parent (`.plans/20261210-111918-fast-lane-parent.md:34`: "they do not become new tickets") and the plan's own decision line 49. Fix: step 8 adds to `decision-sheet/SKILL.md` Step 3/5: "In a fast run, a `deferred (pre-existing)` finding or an `older defect` item gets `action: open (fast run: listed under Findings, no finish step)`". Add a render test for that text.

### Non-blocking concerns

- [noSheet render] Item 1 says "only when no owner question is left after `needs-decision.md` item 1 (the policy)" (plan line 128). Item 1 and the policy exist only inside `@@IF MOD_DECISION_SHEET@@` (`needs-decision.md:5-14`). Suggestion: wrap that part, and in the `@@IFNOT@@` text say "when `/skill-2-implement` reported no open question", as `phase-implement-test.md:27` does.
- [pr mode, item 4] "Open items that need the owner → `needs-decision.md` (and no `fast: review done` line)" (plan line 131). With the sheet in pr mode, `needs-decision.md:10` does not stop for a Needs-you item of the Verify phase, so the run goes on to the commit and the PR without a `fast: review done` line. A later resume (for example after a ship BLOCKED) then runs the review again on top of the commit. Suggestion: say that item 4 counts as the Verify phase for `needs-decision.md`, and write `fast: review done` when no question is left for its item 2, as item 1 already does.
- [Wording] "before the commit (commit and verify modes)" (plan line 132): verify mode makes no commit. In verify mode nothing is committed, so a fall back would still be possible there. Say "before the Take over text (verify mode)", or make verify mode fall back.
- [Placement] In pr mode the Final run and its fix commit are inside `skill-5-ship` Step 3, which the model follows "end to end" (`phase-ship-finish.md:7`). The guard before the push is written only in `phase-fast.md`. Suggestion: add one line to `skill-5-ship` Step 6 ("In a fast run (`- **Lane**: fast`), run the guard of `phase-fast.md` item 5 before the push"). Step 7 already edits that file.
- [Resume commit → to PR] A fast commit-mode run that is resumed in "to PR" mode reaches item 5.6 through the core row (`SKILL.md:135`). Item 5.6 says "Follow the sheet as in item 5.3, without `--fix`" (`phase-document-commit.md:38`), so the `--no-codex` rule of the fast run can be lost and Codex runs. Suggestion: item 5 of `phase-fast.md` says that item 5.6 also uses `--no-codex`.
- [Text] The "Next — your part" block of item 8 says "the fix and merge commits of the finish step" (`phase-ship-finish.md:67`). A fast run has no finish step. Minor. Leave it, or add a fast-run variant.
- [Insights after a fall back] The full Verify numbers its findings `F1…` again, and writes a second `- Round 1` line, in the same `## Code review` and `## Verification` sections. `qualityFields()` maps states by number (`apps/dashboard/insights.mjs:109-115`), so the full run's state overwrites the fast review's state. Suggestion: the full Verify continues the numbering after a fall back, or the fast lines move under a sub-heading that the parser skips. Check the second option against `insights.mjs` before you choose it.
- [Measurement] "15,966 bytes" (plan line 34) was not measured again in this review (test runs are outside its limits). The net change of the core is still negative: the new row is about 85 bytes, plus ` [--fast]` (9 bytes) and the Step 0 words. The removed line is 239 bytes (`awk 'NR==146 {print length($0)}'` → 239) plus its blank line.
- [Roadmap] `docs/roadmap.md:39` still says "plans 2 to 4 are not written yet". The parent plan says 2 and 3 are written (parent lines 40, 42). It is not a step of this plan. Suggestion: `/skill-1-plan` updates that line with the parent-plan edit.

### Edge cases the plan should address

- Document-phase edits after the last guard: the docs step and the changelog can touch a protected path (R3). The "always guard before commit/push" fix covers this.
- A lane line with trailing spaces or CRLF: `launch_lane()` gives `full (plan lane: fast )`. That is the safe side, but the NOTE text shows the space. Say whether to trim the value.
- Several plans in one `--fast` launch: `fast_arg` and `fresh_arg` must be set again in each loop pass. `fresh_arg` is set again at `auto-pipeline.sh:1223`. Step 5 must set `fast_arg=""` inside the loop, not before it.
- Guard exit 2 at the Final-run guard: the BLOCKED reason is `lane check error: <first stderr line>`, as in **Fall back**. State this in item 5.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated (plan 2 and plan 1 symbols are expected to be missing on main)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: `start_session` lines `test/bootstrap-project.test.mjs:4739`; the AGENTS sentence asserts `test/run-report.test.mjs:100` and `test/compact-hooks.test.mjs:104` still pass; `Mode` readers `server.mjs:489`, `insights.mjs:34`)
- [x] Wiring & registration matches the code (`runExtra` at `render.mjs:706`, `run_commands()` at `auto-pipeline.sh:431-450`, no file list in the render)
- [ ] Scope stays inside the goal; no open decision is taken silently (the sheet's policy actions contradict the parent: blocking 3)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoint)
- [x] Restart after dashboard changes respected (no dashboard file)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node --test*)`, `Bash(grep *)`, `Bash(node .claude/scripts/check-slot.mjs *)` in `.claude/settings.json`; no deny rule matches)

```
Update the plan at .plans/20261210-142534-fast-run.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In Step 1, change the phase-fast.md intro: when the report's lane line is not exactly `fast`, first apply the fall-back part of **Resume** (only the Timeline lines after `lane: fast → full` count), then use the other rows of **Where you are**. Add a test that the intro names **Resume** or that the counting rule comes before the "leave this file" text. (evidence: plan lines 127 and 134; skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:131-132)
2. In Step 1 item 5, always run the guard (prefix `fast guard (final run)`) right before the commit (commit mode) and right before the push (pr mode), not only after a Final-run fix, so a resume after `BLOCKED: fast guard (final run)` and the Document-phase edits cannot pass unchecked. Put the owner's next step in the BLOCKED diagnosis text. Update decision line 53, the Contracts line and the phase-fast test. (evidence: plan lines 132, 134; unit-suite.md:24, 45; phase-document-commit.md:11-13)
3. In Step 8, add to decision-sheet/SKILL.md: in a fast run, a `deferred (pre-existing)` finding or an `older defect` item gets `action: open (fast run: listed under Findings, no finish step)`, not the finish-step action. Add a render test. (evidence: templates/modules/decision-sheet/dot-claude/decision-policy.md:32,35; decision-sheet/SKILL.md:87,205; .plans/20261210-111918-fast-lane-parent.md:34)

SHOULD FIX:
1. Wrap the "needs-decision.md item 1 (the policy)" part of item 1 in @@IF MOD_DECISION_SHEET@@, with the phase-implement-test.md:27 wording in the @@IFNOT@@ block. (evidence: needs-decision.md:5-14)
2. Say that item 4 counts as the Verify phase for needs-decision.md, and write `fast: review done` when no question is left for its item 2 (pr mode goes on with Needs-you items). (evidence: needs-decision.md:10)
3. Fix "before the commit (commit and verify modes)": verify mode has no commit. (evidence: plan line 132)
4. Add one line to skill-5-ship Step 6: in a fast run, run the phase-fast.md guard before the push. (evidence: phase-ship-finish.md:7)
5. Say that item 5.6 (After the commit) also uses `--no-codex` in a fast run. (evidence: phase-document-commit.md:38)
6. After a fall back, let the full Verify continue the F numbering (or keep the fast lines apart), so qualityFields() does not merge two F1 findings. (evidence: apps/dashboard/insights.mjs:109-115)

ADD THESE EDGE CASES:
- A lane line with trailing spaces or CRLF: say whether launch_lane() trims the value.
- Several plans in one --fast launch: set fast_arg="" inside the loop.
- Guard exit 2 at the Final-run guard: the BLOCKED reason is `lane check error: <first stderr line>`.

Do not change anything the validation did not flag.
```
