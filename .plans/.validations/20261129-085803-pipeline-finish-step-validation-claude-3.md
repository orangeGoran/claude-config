**Validation round:** 3

## Plan validation: 20261129-085803-pipeline-finish-step.md

**Verdict:** APPROVE WITH CHANGES

Focus of this round: contradictions that the round 2 edits introduced (G1 `RUNNING`, G2 sheet list, G4 `committed` line, G6 `q<n>` numbering, G7 edit lines). Round 1 and round 2 findings are not raised again.

### Blocking issues

- [Resume / round 2 regression of G1] Since round 2, item 7.6 sets the status `RUNNING` after `PR OPEN` (plan:68, plan:191). A crash in the finish step now becomes `ENDED` and gets a Resume (`auto-pipeline.sh:130-138` `is_final_status()`, `:169-177` `mark_ended_if_unfinished()`). But the resume path of `skill-auto-pipeline` sends a resumed "to PR" run through the Ship item again: `skill-auto-pipeline/SKILL.md:61` ("a resumed run that has its commit runs item 5.2 ... before it ships") and `:135` (item 5.2: plan commit + `decision sheet: done` -> "go to the Ship item"). The plan only appends "A resumed run that has a `PR: <url>` line does item 7.5, then item 7.6" (plan:184) and does not say that this run skips item 7 (Ship). Results: (a) a crash during Part 1 leaves uncommitted fix edits, and `skill-5-ship/SKILL.md:29` (Step 1 item 3, unattended: "such a change -> stop and name the files") stops the resumed run before `skill-6-finish` Step 0 can continue Part 1, so the Decision "Step 0 continues earlier work" (plan:56) never runs in the pipeline; (b) a crash during the Part 3 merge is continued by ship Step 1 item 2 (`skill-5-ship/SKILL.md:28`), then ship Step 4 posts the evidence comment again (Step 4 has no re-run detection: `skill-5-ship/SKILL.md:31-35` names only Step 1.5, 3.5 and 6), Step 6 pushes and Step 6.5 sets the board again, all before Parts 1 and 2 of the finish step. Fix: in step 7 (Resume), write that a resumed "to PR" run with a `PR: <url>` line in the report skips item 5.2 and item 7 (Ship) and goes to item 7.5, then item 7.6 (the finish step's own Step 0 handles `MERGE_HEAD` and the Part 1 edits); and add a test assertion on that text (for example `skips item 7` in the Resume text with the module on).

- [Scope of Part 1 vs Part 2 / round 2 regression of G4 and G7] Part 2 says that an older defect that is a small fix in a touched file is "a Part 1 fix (a second pass of Part 1 for these items only, with the same rules)" (plan:161). Part 1 is already done and committed then: its lines `finish part 1: committed` and `finish part 1: done` exist (plan:158). The round 2 rules give a second pass no defined state: (a) Step 0 on a resume finds uncommitted files with `finish part 1: done` present, and "any other file -> stop" (plan:148) gives `BLOCKED: finish (uncommitted files ...)`; (b) the Resume rule "A part with that line is skipped" (plan:149) skips the pass; (c) "The `## Finish` result lines are written before the fix commit ... A resume that finds `committed` and no `done` writes only the `done` line" (plan:57) has no second `committed`/`done` pair; (d) the Decision "Commits after the PR" (plan:55) allows only one fix commit, so the second pass either makes a second fix commit or leaves edits uncommitted before the Part 3 merge (git refuses a merge over such edits, plan:55). Plan 1 defines the kind as one row: `older defect` "Fix it when the fix is small and in a file that the PR changes; else open a follow-up ticket" (`.plans/20261129-085801-hands-off-decision-policy.md:193`). Fix: put the small older-defect fixes into the Part 1 list itself (ticked sheet items of kind `older defect` with `action: open (…)` whose file is in `git diff --name-only origin/<base>...HEAD`), in the same one pass and the same fix commit; Part 2 then only writes the `D<n>` `follow-up` lines for the other older defects. Update the Decision "The Part 1 list comes from the sheet" (plan:59) and plan:151 the same way.

### Non-blocking concerns

- [Contract format / round 2 regression of G6] Part 2 reserves the number with the line `- q<n>: <item text>` (plan:48, plan:160) and then "Add the URL to its `- q<n>:` line", but **Contracts** (plan:87) and the contracts.md step (plan:198) list only `- q<n>: <comment url>`, `- q<n>: failed (<reason>)` and `- q<n>: in the PR body (no ticket)`. The decision sheet maps a `## Finish` line back to its item (plan:192, "ends with the link from `## Finish`"), so it needs the item text and the URL on one line. Suggestion: fix one format in Contracts, for example `- q<n>: <item text>: <comment url>` / `- q<n>: <item text>: failed (<reason>)` / `- q<n>: <item text>: in the PR body (no ticket)`, and use it in the Decision, Part 2 and contracts.md.
- [Decision text / round 2 regression of G2] The Decision "An oscillation is a fix that undoes an earlier fix" (plan:61) still says that the report's `## Code review` "lists the fixed findings with `file:line` and what each fix changed". The round 2 Decision (plan:59) says it "holds a one-line gist per finding" (`skill-4-verify` report shape `F<n>. file:line — one-line gist — fixed | deferred | decided`). Suggestion: rewrite plan:61 as the second guard of plan:59 (the gist only; the primary guard is that an escalated oscillation is a Needs you item and never on the list).
- [Watcher reason] The Decision (plan:68) and **Breaking changes** (plan:134) say the watcher would notify on the first `PR OPEN`. During a headless session the report's `- **Outcome**:` line stays `running` (`auto-pipeline.sh:636`, `:764`; the skill must not edit it, `skill-auto-pipeline/SKILL.md:71`), and `pipelineRunInfo()` takes that Outcome (`apps/dashboard/server.mjs:439-441`); the watcher notifies only on `needs-you` or `failed` (`server.mjs:2286`). So the notification already comes at the session end via `sync_report_outcome()` in `mark_ended_if_unfinished()`. The `RUNNING` decision stays right for the `is_final_status()` reason; suggestion: drop or correct the watcher sentence.
- [Report protocol] `skill-auto-pipeline/SKILL.md:69` lists the status sequence ending at `PR OPEN — <url>`. The plan adds `PR OPEN` -> `RUNNING` -> `PR OPEN` but no step changes this line. Suggestion: in step 7, add in an `@@IF MOD_DECISION_SHEET@@` block "(in pr mode, item 7.6 sets `RUNNING` again, then `PR OPEN` again)".
- [Duplicate start line] Item 7.6 sets `RUNNING` and writes `finish: started` (plan:191), and skill Step 0 (unattended) does the same again (plan:148). Suggestion: one owner (the skill), and item 7.6 only reads and follows the skill.
- [Resume of test-review output] Part 1 runs `/test-review --fix --focus` (plan:155), which writes or edits test files with no `finish part 1: edit` line. A crash after it makes Step 0 stop with `BLOCKED: finish (uncommitted files ...)` (plan:148: "a Part 1 file that the `finish part 1: edit` lines do not name -> stop"). Also `git hash-object <file>` fails on a file that Part 1 creates new. Suggestion: write a `finish part 1: edit <path> new` line for a new file (no hash, the reverse is a delete by the owner, so it is a Needs you item), and accept the test files that the test-review report names.
- [verify label] `verify.mjs:127` check label says "skill-5-ship and skill-auto-pipeline run only on request". Suggestion: step 15 also updates the label text to name `skill-6-finish`.

### Edge cases the plan should address

- A crash between ship `PR OPEN` and item 7.6 `RUNNING` (inside item 7.5) still leaves a final status with no Resume (`is_final_status()` `PR OPEN` in pr mode) — the owner only sees it by the Timeline; name it under Open items or let item 7.5 start with `RUNNING` too.
- A resumed run whose plan file is already in `.plans/done/`: the `skill-auto-pipeline` preflight reads "The plan file exists in `.plans/`" (`skill-auto-pipeline/SKILL.md:50`); confirm the resume into item 7.6 does not fail there (not verified in this round).
- Two Part 2 PO items with the same item text (two equal UI choices): the number lookup "by the item text" (plan:48) then gives both the same `q<n>`.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (checked: `is_final_status()`, `mark_ended_if_unfinished()`, `write_run_settings()` `pr_rules`, `render.mjs` `chain` and `runExtra`, `verify.mjs` `overlay`/`manual-only`/`push-allow`, `pr-feedback` Steps 0 to 6, `skill-5-ship` Steps 1, 2, 3, 4, 5.5, 6, 6.5, `@@BOARD_STATUS@@`/`@@BOARD_REVIEW_STATUS@@`, the partials have no em dash; item 7.5 and `issue-allow` come from diet 2, not merged)
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done) — the resume path of `skill-auto-pipeline` (item 5.2 -> Ship) is a consumer of the new `RUNNING` state and is not handled
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [ ] Scope stays inside the goal; no open decision is taken silently — the Part 2 "second pass of Part 1" breaks the one-fix-commit rule
- [x] Tests cover success / validation error / 401-403 / 404 / another scope — not applicable (no HTTP API)
- [x] Restart after dashboard changes respected (no file under apps/dashboard/ changes)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (no shared contract source)
- [x] "How to verify" commands are real and can fail

```
Update the plan at .plans/20261129-085803-pipeline-finish-step.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In step 7 (Resume), write that a resumed "to PR" run whose report has a `PR: <url>` line skips item 5.2 and item 7 (Ship) and goes to item 7.5, then item 7.6; the finish step's Step 0 handles MERGE_HEAD and the Part 1 edits. Without it, the resume runs skill-5-ship again: Step 1 item 3 stops on the uncommitted Part 1 edits, and Step 4 posts the evidence comment twice. Add a test assertion on the new Resume text. (evidence: skill-auto-pipeline/SKILL.md:61, :135; skill-5-ship/SKILL.md:28, :29, :31-35; auto-pipeline.sh:130-138, :169-177; plan lines 56, 68, 184)
2. Remove the "second pass of Part 1" from Part 2. Put the small older-defect fixes (ticked sheet items of kind `older defect` with `action: open (…)` whose file the PR changes) into the Part 1 list, in the same pass and the same fix commit; Part 2 writes `D<n>` `follow-up` lines only for the other older defects. Update the Decision "The Part 1 list comes from the sheet" and the Part 1 list bullet. (evidence: plan lines 55, 57, 59, 148, 149, 151, 158, 161; .plans/20261129-085801-hands-off-decision-policy.md:193)

SHOULD FIX:
1. Fix one `## Finish` line format for PO questions that holds the item text and the result, for example `- q<n>: <item text>: <comment url>`, and use it in Contracts, the Decision, Part 2 and the contracts.md step. (evidence: plan lines 48, 87, 160, 192, 198)
2. Rewrite the Decision "An oscillation is a fix that undoes an earlier fix" so that it matches the round 2 text: the report has a one-line gist per finding, and the text check is only a second guard. (evidence: plan lines 59, 61)
3. Correct the watcher sentence: during the session the Outcome line stays `running`, so the notification already comes at the session end; keep the `is_final_status()` reason. (evidence: plan lines 68, 134; auto-pipeline.sh:636, :764; apps/dashboard/server.mjs:439-441, :2286)
4. In step 7, extend the Report protocol status line (in an `@@IF MOD_DECISION_SHEET@@` block) with "in pr mode, item 7.6 sets `RUNNING` again, then `PR OPEN` again". (evidence: skill-auto-pipeline/SKILL.md:69)
5. Give the `RUNNING` + `finish: started` write one owner (the skill Step 0), not both item 7.6 and the skill. (evidence: plan lines 148, 191)
6. Let Part 1 record a new file (`finish part 1: edit <path> new`) and accept the test files that `/test-review --fix` writes, so Step 0 can resume after a crash in that step. (evidence: plan lines 148, 153, 155)
7. In step 15, also change the `manual-only` check label so that it names skill-6-finish. (evidence: skills/bootstrap-project/scripts/verify.mjs:127)

ADD THESE EDGE CASES:
- A crash inside item 7.5 (status still `PR OPEN`, final in pr mode, no Resume).
- A resume into item 7.6 when the plan file is already in `.plans/done/` (the preflight reads `.plans/`).
- Two PO items with the same item text get the same `q<n>`.

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.
