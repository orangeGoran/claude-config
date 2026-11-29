**Validation round:** 2

## Plan validation: 20261129-085803-pipeline-finish-step.md

**Verdict:** APPROVE WITH CHANGES

The round 1 fixes are in the plan. Most claims check out against the repo: `render.mjs` `chain` (547-551), `MODULE_INFO` (191-194), `runExtra` with `hasTickets` (457-461), the shared `allow` list (388-405), the `HAS_BOARD`, `BOARD_STATUS`, `BOARD_REVIEW_STATUS`, `HAS_BROWSER_TEST`, `MOD_TEST_REVIEW`, `REPORTING_RULES*` and `PROTECTED_BRANCHES` vars (576-716), `auto-pipeline.sh` `write_run_settings()` `pr_rules` (224-248), `verify.mjs` `overlay`, `deny-overlay` and `push-allow` (145-152), `skill-5-ship` Step 1 item 2 (MERGE_HEAD), Step 2, Step 3, Step 4, Step 5, Step 5.5 and Step 6.5 items 1 to 3, the `pr-feedback` Steps 0 to 6, the test helpers (`bootstrapRepo`, `webUi`, `pipelineBash`, `skillOf`, `between`) and the existing cases the plan extends. The reporting partials have no em dash, so the dash test on the rendered skill can pass. `issue-allow`, item 7.5, plan 1's sheet sections and plan 2's body come from unmerged plans. The `Waits for` chain covers them, and the plan says to follow the merged names. Three gaps remain, and each one gives wrong results.

### Blocking issues

- [Breaking changes / edge case: crash and early "your turn"] Item 7.6 runs while the report status is already `PR OPEN`. The plan keeps that status through the whole finish step (Decision "The finish step keeps the `PR OPEN` status line", plan line 64). The plan says the dashboard consumers do not change (line 130). The repo shows two consumers that break. (1) `auto-pipeline.sh` `is_final_status()` (lines 130-135) treats `PR OPEN` as final in pr mode, so `mark_ended_if_unfinished()` (lines 169-176) never marks a session that crashed or ended its turn during Part 1 to 4 as `ENDED ... Resume`. The run looks finished, the dashboard offers no Resume, and the Step 0 and Resume logic of the plan cannot be reached unattended. Uncommitted Part 1 fixes stay in the worktree, or the base is not merged, and nothing says so. (2) The watcher (`apps/dashboard/server.mjs` 2186-2190 with `watch.mjs` `outcomeEvents()` 82-91, then 2281-2285) sends the "your turn" notification at the first `PR OPEN`, before the finish step starts. The finish step then writes the same `PR OPEN — <url>` string, which makes no event, so no notification comes when the run really ends. The owner can merge the PR while Part 1 or Part 3 still runs. The Part 4 push then lands on a merged branch, and those commits never reach the base. Fix: item 7.6 sets the status to `RUNNING` (an existing status word, `skill-auto-pipeline` line 69) and writes a Timeline line before Part 1. It sets `PR OPEN — <url>` again at the end. A crash then becomes `ENDED`, and the final `PR OPEN` notifies (`prOpen(e.status) && !prOpen(was.status)`). In addition, Part 4 reads `gh pr view <PR#> --json state` again just before `git push`. When the state is not `OPEN`, it does not push and stops (`BLOCKED: finish push (PR is <state>)`). List the launcher and watcher consumers under Breaking changes.

- [Owner decision Q1: oscillation] Part 1 builds its list from the `F<n>` lines marked `deferred` in the report's `## Code review`, plus the sheet's deferred items (plan line 146). `skill-4-verify` defers and escalates an oscillation itself: "A finding that argues against an earlier fix is an oscillation: do not change the code, report both versions" and "A person decides" (`templates/core/dot-claude/skills/skill-4-verify/SKILL.md:59`, `:74`, `:96`). Plan 1 sorts these into the Needs you kind `oscillating loop`, ahead of `deferred finding` (`.plans/20261129-085801-hands-off-decision-policy.md:37`, `:41`, `:189`). The raw report list skips that sorting. Part 1 then has only the text check of Decision line 57, and that check needs "what each fix changed". The report has only a one-line gist (`F<n>. file:line — one-line gist — fixed | deferred | decided`, `skill-4-verify/SKILL.md:201`), not the removed text. So Part 1 can pick a version for a finding that verify escalated, and Q1 forbids that ("The pipeline never picks an option for those", plan line 27). The same raw list also ignores an owner untick of the item (plan 1 line 202, the interactive follow-up case). Fix: take the Part 1 list only from the sheet's `deferred finding` items that end with `action: open (…)` and that are still ticked. Use the report's `F<n>` lines only to find the file and line of those items. A finding that verify escalated (both versions reported, "Stop at once") is never on the list. State that the report's `## Code review` has a gist only, and keep the text check as a second guard.

- [Wrong data: Part 4 drops the screens] Part 4 writes the body again with `skill-5-ship` Step 5 (plan line 166). Step 5 copies the picture lines that Step 4 item 4 kept in the same session (`templates/core/dot-claude/skills/skill-5-ship/SKILL.md:182`). Plan 2's `## Screens` is built from those lines (`.plans/20261129-085802-pr-body-evidence-first.md:110`). In the interactive `/skill-6-finish <PR#>`, in a resumed session, and whenever Part 3 did not run the browser test again (base up to date), no Step 4 ran in this session. Part 4 then writes `## Screens` without the pictures. The Step 5.5 gate runs only after a new browser test (plan line 167), so nothing stops the push. Fix: when Part 3 did not post new evidence, copy `## Screens` (and the evidence links) from the live body as it is. Only a new browser test replaces it. Run the Step 5.5 gate rows on every new body when the browser test is on, not only after a rerun. Add a text test (for example `copy \`## Screens\` from the live body`).

### Non-blocking concerns

- [Discrepancy: same-as-ticket] The example (line 17) says the backend issue gets "the Status of #31". Decision line 50 says it gets no Status when the ticket is in `@@BOARD_STATUS@@`. Step 6.5 always moves the ticket there before item 7.5 when the project has no review gate (`skill-5-ship/SKILL.md:321`). So in a normal run `same-as-ticket` always gives "no Status", and the policy value has no effect. Fix the example. Consider reading the ticket's Status before Step 6.5 moves it, or say plainly that `same-as-ticket` works only when Step 6.5 did not move the ticket.
- [Edge case: backend board ids] Step 8 "Board" sets the Status "with `gh project item-edit`". It needs the project id, the Status field id and the option id of the policy board (`policy.backend.board`), which can be a different board than `@@BOARD_NUMBER@@`. Step 6.5 items 1 and 2 are written for the project board only. Name the field-list and view reads of the policy board. When `policy.backend.board` is set but `HAS_BOARD` is false, the `@@IF HAS_BOARD@@` block is missing and the board is skipped with no word. Add a Timeline line for that case.
- [Edge case: Step 3 stop after Part 1] Part 1 runs only the check-only lint (line 149). Part 3 then runs `skill-5-ship` Step 3, which runs the repo's "lint" (it can be the fixing lint). When the base is up to date and that lint changes a Part 1 file, Step 3 stops with `BLOCKED: a check changed <file> on an unchanged tree` (`skill-5-ship/SKILL.md:140`). Its reason ("the pipeline ran the same checks before its commit") is not true for the Part 1 edits. Run the Step 3 checks on the Part 1 files before the fix commit, or treat a Part 1 fix commit like "a merge that brought commits" (commit the change).
- [Idempotency: comment ids] `<slug>-evidence-<ticket>` is the same for every merge. A second `/skill-6-finish` after the base moved again finds the old evidence comment and posts no new pictures. Add the short merge hash to the id. `<slug>-q<n>` is an ordinal. If a rebuild or resume changes the order of the sheet items, the comment rule can match the wrong question, so a new question is never posted. Key the id by something stable, or record `q<n> = <item text>` in the `comment posting:` line and compare the text.
- [Edge case: PO answers] Each question is its own comment with "Reply with A or B". With two questions on one ticket, a reply "A" does not name its question. Orchestrator phase 4 expects the "1A, 2A" form (`.plans/20261123-100855-orchestrator-parent.md:86`). Ask for `q<n>A`, or put all questions in one comment.
- [Edge case: Step 0 stops unattended] Step 0 mirrors `pr-feedback` Step 0 items 1 to 3. These stop on a PR that is not `OPEN`, a wrong branch, or remote commits (`pr-feedback/SKILL.md:34-38`). Only `BLOCKED: finish (uncommitted files …)` has an unattended stop state. Name one for the other three, for example `BLOCKED: finish (PR is MERGED)` or `BLOCKED: finish (someone pushed to the PR)`.
- [Wiring] `verify.mjs` `manual-only` (line 126) checks `disable-model-invocation` only for `skill-5-ship` and `skill-auto-pipeline`. `skill-6-finish` pushes too. Consider adding it, with the module on.
- [Consistency with plan 2] Plan 2's body rewrite rule says "Change each section in place, never add a section at the end" (`pr-body-evidence-first.md:125`). Part 4 appends owner `##` sections at the end, after the collapsed block. Say why they go at the end, or put them before `Checks:`.
- [Scope] `skill-1-plan` and `references/checklist.md` are not in the parent's file list for entry 3 (parent line 160). The plan's Decisions justify both changes. Note it in the parent's open items, or leave it as is.

### Edge cases the plan should address

- A headless session that crashes or ends its turn inside item 7.6. Today it looks like a finished run (see the first blocking issue).
- The owner merges the PR while item 7.6 runs. The Part 4 push and the body edit go to a merged PR.
- An owner unticks a deferred-finding item in the PR body before `/skill-6-finish` runs. Part 1 must not fix it.
- A second `/skill-6-finish` after the base moved again. It needs new evidence and a new comment id.
- A resume after the sheet was rebuilt. The q-numbers move, and the comment rule must not match the wrong question.
- `policy.backend.board` set in a project that has no `git.tickets.board`.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (the diet 2, plan 1 and plan 2 parts are not merged yet; the plan names this)
- [ ] Reference implementation mirrored, deviations justified (Part 4 does not mirror `pr-feedback`'s in-place body update for Screens)
- [ ] Breaking changes for changed symbols listed (consumer search done): `is_final_status()` and the watcher notification are missing
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (n/a: no HTTP API)
- [x] Restart after dashboard changes respected (no apps/dashboard file changes)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail

```
Update the plan at .plans/20261129-085803-pipeline-finish-step.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make item 7.6 set the report status to RUNNING (an existing word) with a Timeline line before Part 1, and set the PR OPEN status line again at the end. Today PR OPEN is final in pr mode, so a crash inside the finish step is never marked ENDED and has no Resume, and the watcher sends "your turn" before the finish step runs and not after it. Change the Decision "The finish step keeps the PR OPEN status line" to match. In Part 4, read `gh pr view <PR#> --json state` again just before `git push`: when it is not OPEN, do not push and stop with `BLOCKED: finish push (PR is <state>)`. Add `auto-pipeline.sh` `is_final_status()`/`mark_ended_if_unfinished()` and the watcher notification to Breaking changes, and add a text test. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:130-135, :169-176; apps/dashboard/server.mjs:2186-2190, :2281-2285; apps/dashboard/watch.mjs:82-91; plan lines 64, 130)
2. Take the Part 1 list only from the sheet's `deferred finding` items that end with `action: open (…)` and are still ticked. Use the report's F<n> lines only to find each item's file and line. A finding that skill-4-verify escalated as an oscillation (both versions reported, "Stop at once") is never on the list. State that the report's `## Code review` has a one-line gist, not the removed text, and keep the text check only as a second guard. (evidence: templates/core/dot-claude/skills/skill-4-verify/SKILL.md:59, :74, :201; .plans/20261129-085801-hands-off-decision-policy.md:37, :41, :189; plan lines 57, 146)
3. In Part 4, when Part 3 posted no new evidence, copy `## Screens` and its evidence links from the live PR body as they are. Only a new browser test replaces them. Run the Step 5.5 gate rows on every new body when the browser test is on, not only after a rerun. Add a text test. (evidence: templates/core/dot-claude/skills/skill-5-ship/SKILL.md:182; .plans/20261129-085802-pr-body-evidence-first.md:110; plan lines 166-167)

SHOULD FIX:
1. Fix the example (line 17): after Step 6.5 the ticket is in @@BOARD_STATUS@@, so `same-as-ticket` gives no Status. Either read the ticket's Status before Step 6.5 moves it, or say plainly that `same-as-ticket` has an effect only when Step 6.5 did not move the ticket. (evidence: skill-5-ship/SKILL.md:321; plan line 50)
2. In step 8 "Board", name the field-list and view reads of the policy board (project id, Status field id, option id), and add a Timeline line when `policy.backend.board` is set but HAS_BOARD is false. (evidence: skill-5-ship/SKILL.md:324-328; plan line 184)
3. Make Part 1 run the skill-5-ship Step 3 checks on its files before the fix commit, or let a Part 1 fix commit count like "a merge that brought commits", so Step 3 does not stop with "a check changed <file> on an unchanged tree". (evidence: skill-5-ship/SKILL.md:137-140; plan line 149)
4. Add the short merge hash to the evidence comment id. Make the PO question id stable (or record and compare the question text in the `comment posting:` line). (evidence: plan lines 48, 155, 162)
5. Ask the PO to reply with `q<n>A` / `q<n>B` (or put all questions in one comment), so that phase 4 can map the answers. (evidence: .plans/20261123-100855-orchestrator-parent.md:86; plan line 155)
6. Name the unattended stop states for the Step 0 stops: PR not OPEN, wrong branch, remote commits. (evidence: templates/modules/pr-feedback/dot-claude/skills/pr-feedback/SKILL.md:34-38; plan line 143)
7. Consider adding skill-6-finish to the verify.mjs `manual-only` check when the module is on. (evidence: skills/bootstrap-project/scripts/verify.mjs:126)
8. Say why owner `##` sections go at the end of the body, given plan 2's rule "never add a section at the end". (evidence: .plans/20261129-085802-pr-body-evidence-first.md:125; plan line 62)

ADD THESE EDGE CASES:
- A headless session that crashes or ends its turn inside item 7.6.
- The owner merges the PR while item 7.6 runs.
- The owner unticks a deferred-finding item before /skill-6-finish runs.
- A second /skill-6-finish after the base moved again (new evidence, new comment id).
- A resume after a sheet rebuild changed the q-numbers.
- policy.backend.board is set in a project with no git.tickets.board.

Do not change anything the validation did not flag.
```
