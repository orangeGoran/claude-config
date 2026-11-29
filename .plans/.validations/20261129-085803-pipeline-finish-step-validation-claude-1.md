**Validation round:** 1

## Plan validation: 20261129-085803-pipeline-finish-step.md

**Verdict:** APPROVE WITH CHANGES

Note: diet 2 (item 7.5, `issue-allow`, `gh issue list`) and hands-off plan 1 (`20261129-085801-hands-off-decision-policy.md`, which does not exist in `.plans/` yet) are not in the tree. Claims that depend on them were checked against the diet 2 plan text only, and are "not verified" against code.

### Blocking issues

- [Edge cases / resume] Step 0 requires `git status --porcelain` to be empty, else `BLOCKED: finish (uncommitted files <list>)`. That makes three normal paths dead ends. (a) Part 3 follows `skill-5-ship` Step 2. Its stop cases "leave the hard files unresolved and the merge in progress, so a later run continues it (Step 1, item 2)" (`skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:110`, `:28`). A resume of item 7.6 then always stops at Step 0, and Part 3 never continues the merge, because the plan does Step 2 and Step 3 only and never the `MERGE_HEAD` check. (b) Part 1 `FAILED: finish` after `Test (full)` leaves the fixes uncommitted (plan step 2, "still failing → unattended `FAILED: finish`"), so every resume stops at Step 0. A crash in the middle of Part 1 does the same. (c) `skill-5-ship` Step 1 item 3 (`SKILL.md:29`) leaves files that never ship (`.env*`, `.claude/settings.local.json`) unstaged on purpose. When such a file is not gitignored, the finish step blocks on every run. Why it breaks: the finish step's own "a resume skips done parts" promise fails exactly in its stop cases. Fix: in Step 0, (1) run `git rev-parse -q --verify MERGE_HEAD`. When it gives a hash, go straight to Part 3 and continue the merge as `skill-5-ship` Step 1 item 2 says. (2) Uncommitted files with no `finish part 1: done` line are the Part 1 work of an earlier session. Go on from Part 1: run its tests again, then commit. (3) Ignore the files that never ship, with the same list as `skill-5-ship` Step 1 item 3. Stop only for other files.

### Non-blocking concerns

- [Permissions] When `HAS_TICKETS` is off, `Bash(gh issue comment*)` is not in the run rules (`skills/bootstrap-project/scripts/render.mjs:460`, inside `if (hasTickets)`). But the duplicate-check path ("A match gets a comment", plan step 8) and backend issues do not need tickets (`policy.backend.repo`). A headless run without tickets is denied on that comment. Suggestion: add `Bash(gh issue comment*)` to `pr_rules` too, or say that without `HAS_TICKETS` a match only gets `ticket: <url> (existing)` and no comment.
- [Wiring / tests] Plan step 8 (the item 7.5 routing, duplicate check and board) does not say "inside `@@IF MOD_DECISION_SHEET@@`". But the Tests case "Pipeline order and permissions" says "Module off → none of these" (`Duplicate check`, `gh project item-add`). Suggestion: put the step 8 additions inside `@@IF MOD_DECISION_SHEET@@` (the policy file exists only with that module), or drop "module off" for the item 7.5 strings.
- [Tests can't fail] The Tests section says `bootstrapRepo()` has "browser test on". It does not: `references/bootstrap.example.json:157-160` has `browserTest: true` with `role: "backend"` and `appUrl: ""`, so `hasBrowserTest` is false (`render.mjs:443`). The assertion "browser test off (`registry.browserTest = false`) → no Step 2.5 text and no `Evidence again after merging`" passes even without the `@@IF HAS_BROWSER_TEST@@` block. Suggestion: assert the positive side with `webUi` (`test/bootstrap-project.test.mjs:112`), which has the text, and assert the negative side with the default render.
- [Template syntax] The directives in plan steps 3 and 4 are written inline (`... @@IF HAS_TICKETS@@ Then do ... @@END@@ @@END@@`). The renderer accepts a directive only on its own line (`render.mjs:732`). An inline one stays as text and fails the `placeholders` verify check (`verify.mjs:194`). Suggestion: say "each `@@IF`/`@@IFNOT`/`@@END@@` on its own line" in step 6.
- [YAML front matter] The planned `description:` has `opened: fix` (a colon and a space) in a plain YAML scalar. No template description has `: ` today (grep `^description: .*: ` in `templates/` finds none). A strict YAML parser refuses it. Suggestion: use a comma, or quote the value.
- [Oscillation rule] "A fix whose new text equals a line that `git diff <mb> HEAD -- <file>` shows as removed". (1) `<mb>` is not defined in Part 1. Write `git merge-base HEAD origin/<base>` first. (2) The rule flags a correct fix that restores a base line that the branch removed by mistake (for example a removed empty state). It also misses the real oscillation: the plan is one commit, so a review-loop fix of a line that the implement step added never shows as `-`. Suggestion: compare against the fixed findings of the report's `## Code review` (file:line and what each fix changed). Only a fix that undoes one of those fixes is an oscillation.
- [Status words] Part 3 follows `skill-5-ship` Step 3. Its rule is "A failing check → stop" (`SKILL.md:130`), which unattended means `BLOCKED: <reason>` (`SKILL.md:20`). The plan's decision says `FAILED: finish` for the same case. Suggestion: say which one wins, and state it in Part 3.
- [Contracts / parent] Contracts and Breaking changes say "plan 4 `--update` uses its parts 3 and 4 by their headings" and "Plan 4 reads parts 3 and 4". Context also lists "the watcher start of `--update` (plan 4)" as open. But the parent Q2 (2026-11-29, `.plans/20261127-233245-hands-off-pipeline-parent.md:72`) decided on a plain Node script. Plan 4 says "there is no `auto-pipeline.sh --update` and no `--update` argument" (`.plans/20261129-085804-keep-auto-prs-updated.md:26`). The `contracts.md` "Fixed names" row would then name a reader that does not exist. Suggestion: drop plan 4 as a reader, and drop the open decision.
- [Parent text drift] The parent Part C still says "This plan adds `Bash(gh search issues*)` (read only) and nothing else" (parent `:111`) and "replace the pictures" (`:109`). The parent "Plans in order" 3 (`:160`) matches this plan. The plan's deviations (`gh issue list`, `gh issue edit`, `gh project item-add`, a new evidence comment) have reasons. Suggestion: in Context, say that "Plans in order" 3 replaces Part C's allow-rule sentence.
- [Affected files] `skills/bootstrap-project/references/checklist.md:27` lists the files of the `decision-sheet` module (`.claude/skills/decision-sheet`, `decision-sheet.yml`). The new `.claude/skills/skill-6-finish` belongs in that row. Suggestion: add the file to Affected files and to a step.
- [Stale text] Item 8 "Next — your part" line 1 says "'Files changed' shows the whole change, in one commit" (`skill-auto-pipeline/SKILL.md:197`). After item 7.6 the branch can have a fix commit and a merge commit. Suggestion: change that line inside `@@IF MOD_DECISION_SHEET@@`.
- [Scope wording] Context says "this plan adds no reviewer run". But Part 1 follows `test-review --fix --focus`, and that skill dispatches the `test-reviewer` agent (`templates/modules/test-review/.../SKILL.md` Step 1 "Dispatch the reviewer"). Suggestion: say "no new code review or Codex run; one focused test review, as `pr-feedback` Step 3 item 5 does".
- [Interactive authorization] `pr-feedback` says "When the owner runs this skill, they ask you to commit and push" (`pr-feedback/SKILL.md:20`). The step 1 paragraph of `skill-6-finish` lists only what the skill never does. Suggestion: add the same "they ask you to commit and push" sentence, so the global "never commit unless asked" rule does not stop the interactive run.
- [Board] `gh project item-add` prints the item. `gh project item-edit` needs its id. Suggestion: `gh project item-add ... --format json` and take `.id`, so the run does not need a second full item list.
- [Estimates] None found. The plan states no counts without a command.

### Edge cases the plan should address

- Interactive run twice (or after a stop between Part 2 and Part 4). The crash rule uses Timeline lines, which only unattended runs have. A second `/skill-6-finish 40` posts the PO comment again, because the sheet still says `action: open`. Read `gh issue view <ticket> --json comments` for the exact `id=<slug>-q<n>` marker before each post, in both modes.
- The comment on an existing (duplicate) issue has no `posting`/`posted` Timeline pair. A resume comments twice on `acme/api#<match>`.
- `same-as-ticket` Status: `skill-5-ship` Step 6.5 already moved the plan's first ticket to `@@BOARD_STATUS@@` (for example "In review") before item 7.5 runs (`skill-5-ship/SKILL.md:316`, `:321`). The new backend issue then lands in the review column. State which Status is meant.
- `gh issue edit --add-assignee` fails (the PO login has no access to the repo) after the comment was posted. The plan should keep `- q<n>: <url>` and add an `assignee failed (<reason>)` note, not mark the question failed.
- A backend issue in the own repo carries `from-pipeline`. Diet 2's `skill-1-plan` Step 1 lists open `from-pipeline` issues and merges related ones into the next plan. A backend-team issue can then end up in a frontend plan. Exclude the policy backend label there, or note it.
- No `--related` file (an ungrouped project). Diet 2 item 7.5.2 says "no file → `ticket: none (no list)`". Say that a `backend` or `follow-up` line skips that check. Today "need not be in the --related file" does not cover "no file".
- Part 4 writes a new body with new pictures, but the `skill-5-ship` Step 5.5 browser-test gate does not run. Say whether Part 4 runs the gate rows (b, c, d) before the push.
- The merge brings commits but the browser test cannot start (the app is down). Say what happens: a "Needs you" item, and the old pictures stay.

### Checklist
- [ ] All referenced files, lines, sections and symbols exist as stated (item 7.5, `issue-allow`, `gh issue list` and plan 1's policy file are not in the tree yet; the claim that `bootstrapRepo()` has the browser test on is wrong)
- [x] Reference implementation mirrored, deviations justified (`pr-feedback` Steps 0, 3 to 6 and `skill-5-ship` Steps 2, 3, 4, 6.5 checked)
- [x] Breaking changes for changed symbols listed (consumer search done: `item-add` has no hits in `skills/` or `apps/`; `(draft PR)` appears only in `render.mjs:551`)
- [ ] Wiring & registration matches the code (`renderAll()` walk at `render.mjs:780` and the orphans at `:834` match; the module-off gating of step 8 is missing; `checklist.md` row missing)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope: not applicable (no HTTP API)
- [x] Restart after dashboard changes respected (no `apps/dashboard/` file)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected (`acme/*`, `ana-po`)
- [x] Global rules affect every project respected (only `skills/bootstrap-project/`)
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected (except the plan 4 reader in the contracts row)
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail (`node --test`, `npm test`, `bash -n`, the greps, `.claude/scripts/changelog-validate.mjs` exists)

```
Update the plan at .plans/20261129-085803-pipeline-finish-step.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Rewrite the Step 0 clean-tree rule. First run `git rev-parse -q --verify MERGE_HEAD`: when it gives a hash, go straight to Part 3 and continue the merge as skill-5-ship Step 1 item 2 says. Uncommitted files with no `finish part 1: done` Timeline line are the Part 1 work of an earlier session: go on from Part 1 (run its tests again, then commit). Ignore the files that never ship (`.env*`, `.claude/settings.local.json`, the files of another plan), as skill-5-ship Step 1 item 3 does. Stop with `BLOCKED: finish (uncommitted files <list>)` only for other files. (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:28, :29, :110)

SHOULD FIX:
1. Without HAS_TICKETS the run has no `Bash(gh issue comment*)` rule. Add it to `pr_rules`, or say that a duplicate match without tickets gets only `ticket: <url> (existing)` and no comment. (evidence: skills/bootstrap-project/scripts/render.mjs:460)
2. Put the step 8 item 7.5 additions inside `@@IF MOD_DECISION_SHEET@@`, so the test "Module off → none of these" can pass. (evidence: plan Tests "Pipeline order and permissions")
3. Fix the test claim "browser test on": the example answers have role backend and no appUrl. Assert the browser-test text with the `webUi` repo and its absence with the default render. (evidence: skills/bootstrap-project/references/bootstrap.example.json:157-160; render.mjs:443; test/bootstrap-project.test.mjs:112)
4. In step 6, require each @@IF/@@IFNOT/@@END@@ directive on its own line (steps 3 and 4 write them inline). (evidence: render.mjs:732; verify.mjs:194)
5. Remove ": " from the planned front matter `description:` (for example "opened, then fixes ..."), or quote it. (evidence: no template description has ": ")
6. Define `<mb>` in Part 1 (`git merge-base HEAD origin/<base>`). Base the oscillation rule on the fixed findings of `## Code review` (the fix undoes one of them), not on any removed base line. (evidence: plan step 2)
7. Say which status a failing Step 3 check gives in Part 3: skill-5-ship says stop (BLOCKED), the plan says `FAILED: finish`. (evidence: skill-5-ship/SKILL.md:20, :130)
8. Remove "plan 4 `--update` uses parts 3 and 4" from Contracts, Breaking changes, the contracts.md row and the open decisions: Q2 made plan 4 a script with no `--update`. (evidence: .plans/20261127-233245-hands-off-pipeline-parent.md:72; .plans/20261129-085804-keep-auto-prs-updated.md:26)
9. In Context, say that the parent "Plans in order" 3 replaces the Part C sentence "adds `Bash(gh search issues*)` and nothing else". (evidence: parent :111 vs :160)
10. Add `skills/bootstrap-project/references/checklist.md` (the decision-sheet module row gets `.claude/skills/skill-6-finish`) to Affected files and to a step. (evidence: references/checklist.md:27)
11. Inside `@@IF MOD_DECISION_SHEET@@`, change item 8 line 1 ("in one commit"): after item 7.6 the branch can have a fix commit and a merge commit. (evidence: skill-auto-pipeline/SKILL.md:197)
12. Say "no new code review or Codex run; one focused test review" in place of "adds no reviewer run". (evidence: test-review SKILL.md Step 1)
13. Add the pr-feedback sentence "When the owner runs this skill, they ask you to commit and push" to the skill-6-finish intro. (evidence: pr-feedback/SKILL.md:20)
14. Use `gh project item-add ... --format json` and take the item id for `gh project item-edit`. (evidence: plan step 8)

ADD THESE EDGE CASES:
- An interactive re-run, or a stop between Part 2 and Part 4: before each PO comment, look for the exact `id=<slug>-q<n>` marker in `gh issue view <ticket> --json comments`, in both modes.
- Crash lines (posting/posted) for the comment on an existing duplicate issue.
- `same-as-ticket` reads the ticket Status after skill-5-ship Step 6.5 moved it to the review column: say which Status is meant.
- A failed `gh issue edit --add-assignee` after a posted comment: keep the comment URL and note the assignee failure.
- Own-repo backend issues with `from-pipeline` are picked up by skill-1-plan Step 1 (diet 2): exclude the backend label there, or note it.
- No `--related` file: kinded `backend` / `follow-up` lines skip diet 2's "no file → none (no list)" rule.
- Part 4 after a new browser test: run the Step 5.5 gate rows on the new body, or say why not.
- The browser test cannot start after the merge: a Needs you item, and the old pictures stay.

Do not change anything the validation did not flag.
```
