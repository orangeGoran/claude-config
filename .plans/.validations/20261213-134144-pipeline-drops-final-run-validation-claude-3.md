**Validation round:** 3

## Plan validation: 20261213-134144-pipeline-drops-final-run.md

**Verdict:** APPROVE WITH CHANGES

Scope of this round: the round-3 edits (the second `Waits for` line for plan 1b, the new fallback rule for `scope full` exit 1 after 1b, the decision not to touch `suite-mark.mjs`, the new selftest example). I also checked again that the quoted old texts and the named tests still match the repo. Findings from rounds 1 and 2 are not raised again. The PR body line (option A) is an owner decision, so it is not a finding here.

### Blocking issues

None.

### Non-blocking concerns

- [Waits for / dashboard] The second header line (plan line 8) is `claude-config plan 1b merged (orangegoran/claude-config#277, …; put its slug here when it exists)`. `parseWaitsFor()` checks the line against `PLAN_RE = /^(\S+) plan ([A-Za-z0-9_-][A-Za-z0-9._-]*) merged$/` (`apps/dashboard/core/watch.mjs:7`). The text after `merged` makes that check fail, so the line becomes `{ kind: 'bad' }` (`watch.mjs:35`). `checkCondition()` then returns `fail('cannot read this condition', true)` (`features/watcher/watcher-conditions.mjs:32`). The watcher records a `wait-error` event and sends one "cannot start by itself" notification (`features/watcher/watcher.mjs:216-218`, `:344`). The plan never auto-starts. Today that is a safe hold, and the right one, because 1b has no plan file yet. Even a well-formed `claude-config plan <guess> merged` would only fail as `unknown plan` (`watcher-conditions.mjs:50`). The trap comes later. The note says "put its slug here", but if someone puts in the slug and keeps the bracket text, the line still cannot be read. The plan then waits forever behind an error chip, also after 1b merges. Suggestion: give the exact final form `- **Waits for**: claude-config plan <1b slug> merged`, with nothing after `merged`. Move the explanation (issue #277, item 1b, the line is unreadable on purpose until the slug exists, and the owner gets one "cannot start by itself" notification) into Context. Also add a note to item 1b of the parent plan: when the 1b plan file is written, update this line.
- [Order with plan 1b] This plan replaces exact old texts in files that plan 1b will probably also change. The parent plan's item 1b (`.plans/20261213-123700-batched-full-suite-parent.md:29`) says "The implement step also runs the `*.test.mjs` files in the folder of each changed module" and "`scope full` (`scopedTests()`) picks the test files that import the changed file…" (templates and scripts). The likely files are `skill-2-implement/SKILL.md` Step 3 item 3 (line 38, the "Scoped run" sentence that step 8 rewrites), `phase-implement-test.md` item 2 (lines 8 and 12, rewritten by step 3), and possibly the Scoped gate item 2 text in `unit-suite.md` (lines 21-22, steps 1 and 7). This plan runs only after 1b merges, so its exact `→` replacements may no longer match. Suggestion: add one line to Steps (or Context). Re-read these files at the start. Where plan 1b changed a quoted old text, keep 1b's change and apply only this plan's change (no Final run, no full fallback, "the batch suite covers them").
- [Discrepancy, small] Step 8 quotes the `pipeline-test/SKILL.md` text as `Do not run the full suite to see where you are. The pipeline runs it.` The file has it in bold: `- **Do not run the full suite to see where you are.** The pipeline runs it.` (`skills/bootstrap-project/templates/modules/codex/dot-codex/skills/pipeline-test/SKILL.md:35`). The intent is clear. Suggestion: quote it with the `**` and replace only `The pipeline runs it.`
- [Dead text left] After this plan, no pipeline step records a full mark. `record full` goes and `check full` always exits 2 (Context line 30). The Scoped gate sentence `With a green full run (the full mark of the report), the change is the files changed since that run; … After a merge of the base that came after the green run, the merged files count as changed.` (`unit-suite.md:21`) then describes a case that cannot happen in a pipeline run. Suggestion: shorten it to "the change against the merge base", or say in step 1 that the sentence stays on purpose (plan 1b may use it). Not wrong, only stale.

Checked and consistent (no finding):
- The fallback rule is the same in Decisions (line 37), Contracts (lines 58-62), step 1 item 3, step 5 (the Step 5 `### Verification` cell), step 6 (Part 1 item 8 and Part 4 item 3), step 7 and the Tests pins. Every exit 1 gives `batched — scope full exit 1: <first line>` plus a skipped `Test (one file)` row, and exit 2 is a failed gate. No section still names `too many tests` as a live reason. The current exit 1 reasons are in `templates/core/dot-claude/scripts/suite-mark.mjs:36` and `:464`, `:475`, `:477`. After 1b, the rule still holds for any exit 1 reason, because it is written for exit 1 in general.
- "This plan does not change `suite-mark.mjs`" (line 40) agrees with Context line 30 and with Affected files (no suite-mark file listed). `suite-mark.selftest.mjs:953` still pins `too many tests`. That belongs to plan 1b, and this plan does not run it.
- The new selftest example (step 9) matches the code. `checksLine()` (`run-report.mjs:586-618`) counts `skipped: unknown submodule: libs/ui (batched)` as skipped, because of `/^\W*skipped/i`. Without step 9, `batched — main …` counts as passed, so the first case fails as the plan says (`1 passed`). `liveBody`, `sheet`, `FINISH_REPORT` and `COMMITS` exist (`run-report.selftest.mjs:80`, `:87`, `:98`, `:99`), and the pattern mirrors the existing case at `:455-456`.
- The quoted old texts are in the templates word for word: `phase-verify.md:19` and `:47`, `phase-implement-test.md:8` and `:12`, `phase-fast.md:55`, `phase-document-commit.md:42`, `phase-ship-finish.md:59`, `skill-5-ship/SKILL.md:137`, `:139`, `:141`, `:144`, `:146`, `:155`, `:320`, `skill-6-finish/SKILL.md:5`, `:12`, `:55`, `:65`, `:82`, `:135`, `:148`, `:150`, `:151`, `skill-3-test/SKILL.md:160`, `:172`, `:188`, `skill-2-implement/SKILL.md:38` and `:72`, the codex `pipeline-*/SKILL.md:22-23`, `references/contracts.md:68` and `:272`, `references/checklist.md:84`.
- The named tests exist: `test/bootstrap-project-check-slots.test.mjs:84` (count `skill-auto-pipeline: 6`, line 99), `:147`, `:193`, `:253`, `:368`, `:395`, `:413`, `:448`. The test files named in step 11 and How to verify all exist.
- How to verify: `node .claude/scripts/check-slot.mjs *`, `grep *` and `node .claude/scripts/changelog-validate.mjs*` each have an allow rule (`.claude/settings.json:38`, `:25`, `:49`), and no deny rule matches them. The tests run through the `check-slot.mjs one` row, so the test-line hook does not block them.
- Header: Waits for is the go. Plan 1 (`20261213-123701-branch-suite-runner`) is a valid `plan` condition.

### Edge cases the plan should address

- Someone puts the 1b slug into line 8 and keeps the bracket text: the line still cannot be read, and the plan never starts. Write the exact final form.
- Plan 1b rewrites a sentence that this plan quotes as an old text: an exact replacement finds nothing, and the run may stop or guess. Add a rule for this case.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated (one small quote gap: pipeline-test bold text)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (not applicable: no endpoint)
- [x] Restart after dashboard changes respected (no apps/dashboard file)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run

```
Update the plan at .plans/20261213-134144-pipeline-drops-final-run.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
(none)

SHOULD FIX:
1. In the header, say the exact final form of the second Waits for line: `- **Waits for**: claude-config plan <1b slug> merged`, with nothing after "merged". Move the explanation (orangegoran/claude-config#277, item 1b, the line cannot be read on purpose until the 1b plan file exists, and the watcher shows "cannot read this condition" and sends one "cannot start by itself" notification) into Context. Also add a note to item 1b of the parent plan: update this line when the 1b plan file is written. (evidence: apps/dashboard/core/watch.mjs:7 and :35, apps/dashboard/features/watcher/watcher-conditions.mjs:32, apps/dashboard/features/watcher/watcher.mjs:216-218 and :344)
2. Add one line to Steps (or Context): plan 1b merges first and can change texts that this plan quotes (skill-2-implement Step 3 item 3, phase-implement-test.md item 2, the Scoped gate text of unit-suite.md). Re-read those files at the start. Where 1b changed a quoted old text, keep 1b's change and apply only this plan's change. (evidence: .plans/20261213-123700-batched-full-suite-parent.md:29, skills/bootstrap-project/templates/core/dot-claude/skills/skill-2-implement/SKILL.md:38, skill-auto-pipeline/phase-implement-test.md:8 and :12)
3. In step 8, quote the pipeline-test text with its bold: `- **Do not run the full suite to see where you are.** The pipeline runs it.`, and replace only `The pipeline runs it.` (evidence: skills/bootstrap-project/templates/modules/codex/dot-codex/skills/pipeline-test/SKILL.md:35)
4. In step 1, shorten the Scoped gate sentence about "a green full run (the full mark of the report)" to the merge-base case, or say that it stays on purpose. No pipeline run records a full mark after this plan. (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/unit-suite.md:21)

ADD THESE EDGE CASES:
- Someone puts the 1b slug into the Waits for line and keeps the bracket text: the line still cannot be read and the plan never starts.
- Plan 1b rewrote a sentence that this plan quotes as an old text: keep 1b's change and apply only this plan's change.

Do not change anything the validation did not flag.
```
