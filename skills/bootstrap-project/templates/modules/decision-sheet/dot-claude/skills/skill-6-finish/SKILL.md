---
name: skill-6-finish
description: Finish a "to PR" run after the draft PR opened. It fixes the deferred findings in one more fix round, applies the decision policy (PO comments on the ticket, backend issues and follow-up tickets), merges the base branch when the PR has a conflict and tests the merged tree again, rebuilds the decision sheet and the PR body, and pushes the branch. Use when the owner runs /skill-6-finish <PR#>, or from /skill-auto-pipeline in "to PR" mode.
disable-model-invocation: true
argument-hint: "<PR#> [--unattended --report <path>] [--base <branch>] [--plan <file>]"
---

Finish: $ARGUMENTS

When the owner runs this skill, they ask you to commit and push fixes to the PR branch. The skill does what the owner did by hand after each "to PR" run: it fixes the deferred findings, posts the PO questions on the ticket, opens the backend issues, merges the base branch when the PR has a conflict, and updates the PR. It never merges the PR, never pushes @@PROTECTED_BRANCHES@@, and never uses `--force`, `git reset`, `git stash` or `git commit --no-verify`.

`--unattended --report <path>` is set by `/skill-auto-pipeline` (item 7.6). `--base` defaults to the `baseRefName` of the PR. `--plan` defaults to the plan that the PR body names (the `### Plan` line of the `Checks and details` block).

## Rules

- Run shell commands bare: one command per call, no pipes, `&&`, redirection or heredocs. Write a file with the Write tool, then give its path to the command.
- Commands come from `AGENTS.md`, section **Commands**. A row that says "not available yet" does not exist: never invent a command.
- Commit messages use Conventional Commits, with no AI attribution. Stage by path: never `git add -A` or `git add .`, never `.env*`, `.claude/settings.local.json` or the files of another plan.
- Never use AskUserQuestion. Interactive use asks nothing new: it applies the same policy and lists the "Needs you" items in its output.
- **Never pick an option for a "Needs you" item.** These are: a risky change that the plan did not name (access or security, data loss, a deletion or a production migration that the run added), a ticket text that contradicts the plan, and a review loop that oscillates. List each one; the owner decides.
- A choice that the plan states is a ticked note "Decided in the plan: <choice>", never a question.
- **Redaction.** Every comment and issue text follows the redaction rule of `skill-auto-pipeline` ("Defects in other repos"): no header value except `Content-Type`, no cookie, token, key or password value, no URL query string, no real person's name or address. Cut an error text to 160 characters.
- **A ticket keeps its repo.** A ticket is `#<n>` (this repo) or `owner/repo#<n>`. For the second form, every command for that ticket (comment, assignee, the recovery read) adds `--repo <owner/repo>`.
- **The comment rule.** Every comment that this skill posts has a marker with an `id=` value: the PO comment `<!-- po-q id=<slug>-q<n> plan=<slug> kind=check-after-push -->`, a comment on an existing backend issue `<!-- skill-6-finish id=<slug>-dup-D<n> -->`, a new evidence comment `<!-- skill-6-finish id=<slug>-evidence-<ticket>-<short merge hash> -->` (a later merge gives a new id, so new pictures are posted). Before each post, in both modes (not only on a resume):
  1. Read `gh issue view <n> [--repo <owner/repo>] --json comments`. A comment whose body has the exact `id=` value → no new post: record its URL and go on.
  2. The read fails, or it gives 100 or more comments with no hit (the read can be cut) → `failed (recovery: <reason>)`, and no post.
  3. Else write the Timeline line `comment posting: <id> <repo>#<n>`, post, then write `comment posted: <id> <url>`.
- A PO question gets its number `q<n>` once. Part 2 writes `- q<n>: <item text> | open` under `## Finish` before the first post, and later changes only the part after `|` (the comment URL, `failed (<reason>)` or `in the PR body (no ticket)`), so the text stays. A rebuild or a resume finds the number by the item text (two items with the same text: by their order among the equal texts), never by the order of the sheet.

@@REPORTING_RULES@@
@@REPORTING_RULES_AFTER_PR@@

## Step 0: Find the PR and the worktree

1. `gh pr view <PR#> --json number,url,state,headRefName,baseRefName,body`. A state that is not `OPEN` → stop (unattended: `BLOCKED: finish (PR is <state>)`).
2. `git branch --show-current` must equal `headRefName`. If not, stop (unattended: `BLOCKED: finish (wrong branch <name>)`). Interactive: an `auto/<slug>` branch is in its worktree next to the repo (`git worktree list` gives the path). Tell the owner: `cd <path>`, start `claude`, then run `/skill-6-finish <PR#>`.
3. `git fetch origin <headRefName>`. Then `git rev-list --count HEAD..origin/<headRefName>`. A count that is not 0 → stop: someone pushed to the PR (unattended: `BLOCKED: finish (someone pushed to the PR)`).
4. **Earlier work first, then a clean tree.** In this order:
   - `git rev-parse -q --verify MERGE_HEAD` prints a hash → a merge is in progress. Continue it with the rules of `skill-5-ship` Step 1, item 2, then go to Part 3.
   - Else `git status --porcelain`. Leave out the files that never ship (the `skill-5-ship` Rules list): they do not count.
   - Uncommitted files, a Timeline line `finish part 1: started`, no `finish part 1: done`, and every file is named by a `finish part 1: edit` line → the Part 1 resume (below), then go on. A line `finish part 1: edit open <id>` (`test-review` or `checks`) with no `finish part 1: edit closed <id>` after it: the crash came while that command changed files, so a tracked file that no `edit` line names belongs to that `<id>` (its hash before is `git rev-parse HEAD:<path>`).
   - A Timeline line `finish part 1: committed` and no `finish part 1: done` → write only the `done` line (the results are in `## Finish`).
   - A clean tree, `finish part 1: started`, no `committed` line, and `git log --format=%h%x20%s origin/<headRefName>..HEAD` lists the subject `fix(<scope>): fix the deferred review findings` → write `finish part 1: committed <that hash>` and the `done` line (the crash came after the commit).
   - Uncommitted files, a Timeline line `finish part 4: started`, no `finish part 4: committed`, and every file is named by a `finish part 4: edit` line → the crash came during the Fix round of the final run: put each file back with `git restore --source=HEAD --worktree -- <path>` and check that `git hash-object <path>` equals the recorded hash (a `new` file or a hash that differs → stop, unattended `BLOCKED: finish (partial fix in <path>)`). Then go on: Part 4 does the final run again.
   - Any other uncommitted file, or a Part 1 file that no `finish part 1: edit` line names → stop (unattended: `BLOCKED: finish (uncommitted files <list>)`). An unrelated edit must never go into the fix commit.
5. Read `.claude/decision-policy.md`. When it is missing, write the Timeline line `finish: no decision policy, no policy action`: Parts 1 and 2 do nothing (the sheet makes every item a Needs you item then), and Parts 3 and 4 run.

**Part 1 resume.** Keep the items that have a `finish part 1: fixed <id>` line. For an item with `finish part 1: edit` lines and no `fixed` line (a crash during its fix), put each of its files back with `git restore --source=HEAD --worktree -- <path>` (the tree was clean before Part 1, so HEAD holds the file as it was), and check that `git hash-object <path>` equals the recorded hash. Then fix that item again. An `edit open <id>` with no `edit closed <id>` is an unfinished item too. A file that two items edited, a `new` file of an unfinished item, or an untracked file that no `edit` line names → stop (unattended: `BLOCKED: finish (partial fix in <path>)`).

## Resume

Each part ends with the Timeline line `finish part <n>: done (<facts>)`. A part with that line is skipped, except Part 2: it runs again on each resume and skips each action whose `## Finish` line or `D<n>` line already has a URL (a `D<n>` of kind `backend` also needs its `board added: D<n>` line, when the policy names a board). So a `failed (...)` action is tried again, with no second write.

After a merge in progress (Step 0), the merge finishes first (Part 3 up to its `finish part 3: merged` line). Then the parts run in their order from Part 1 (done parts skipped, Part 2 again).

Interactive: the skill writes the same lines in its chat output and skips nothing. The comment rule still stops a second post.

## Part 1: Deferred findings

1. **The list.** The ticked sheet items of kind `deferred finding`, and the ticked items of kind `older defect` whose fix is small and in a file that the PR touches, each one that ends with `action: open (...)`. The item text comes from `<report dir>/<slug>-decision-sheet.md` (interactive: the sheet in the PR body). The tick state always comes from the live PR body (`gh pr view <PR#> --json body --jq .body`), so an owner's untick after the PR opened counts. The report's `F<n>` lines and its `## Test review` give only the file and the line of each item. Never on the list: a Needs you item (for example an oscillation that verify escalated), an unticked item, a defect of another repo. An older defect that is not a small fix in a touched file goes to Part 2 as a follow-up ticket.
2. Each item has an id: its `F<n>`, or `older-<file>:<line>` for an older defect with no number. An empty list → no commit; write `finish part 1: done (0 fixed, 0 needs you)` and go to Part 2.
3. Before the first edit: the Timeline line `finish part 1: started`. No `/code-review` and no Codex: the loop caps of verify and of the sheet stay. One fix round per item.
4. **Before each edit:** `git hash-object <file>`, then the Timeline line `finish part 1: edit <id> <path> <hash>` (`new` in place of the hash for a file that does not exist yet).
5. **Oscillation guard.** The report's `## Code review` lists the fixed findings with `file:line` and a one-line gist. A fix that puts back, at the same place, the text that one of those fixes removed is an oscillation: make no edit, and write `needs you (the review loop oscillates)`.
6. **After each fix:** run `Test (one file)` and the check-only lint (or "Lint") for each touched file, at most 2 tries. They pass → the Timeline line `finish part 1: fixed <id>`. Still failing → undo the fix with the reverse Edit; `git hash-object <file>` must equal the kept hash (else stop: unattended `FAILED: finish`, the file under `## Diagnosis`), and the item is `needs you (<reason>)`.
@@IF MOD_TEST_REVIEW@@
7. When production code changed: write the Timeline line `finish part 1: edit open test-review`, then read `.claude/skills/test-review/SKILL.md` and follow it with `--fix --focus "<the behaviors these fixes changed>"` (its revert checks prove each new test). Then run `git status --porcelain --untracked-files=all` and write one `finish part 1: edit test-review <path> <hash>` line for each file that it changed or made and that no earlier `edit` line names. The hash is the one of the file before the change: `git rev-parse HEAD:<path>` (`new` for a file that HEAD does not have). Then write `finish part 1: edit closed test-review`. A Part 1 resume treats `test-review` as one item: it puts its files back and follows test-review again.
@@END@@
8. Unattended with `--report`: when production code changed, run "Type check" (skipped when the row is "not available yet"; Part 3 can skip its checks), then run the Scoped gate of `.claude/skills/skill-auto-pipeline/SKILL.md`, section `## Unit-suite runs` (read it; `<gate>` = `finish part 1`); the Final run in Part 4 runs the full suite on the tree that is pushed. Else run `Test (full)` once (skipped with the reason when the row is "not available yet"). Start it in the background (Bash `run_in_background: true`, `timeout: 7200000`) and wait for its notification: the row can wait for a check slot first. A failure → fix it, at most 2 tries (before each edit, a `finish part 1: edit checks <path> <hash>` line, as item 4 says). Still failing → unattended `FAILED: finish`, the output under `## Diagnosis`.
9. Write the Timeline line `finish part 1: edit open checks`, then run the lint command that `skill-5-ship` Step 3 runs, on the Part 1 files. A file it changes goes into the fix commit (else Step 3 in Part 3 can stop after an up-to-date merge); write a `finish part 1: edit checks <path> <hash>` line for each such file that no earlier `edit` line names, with the hash of `git rev-parse HEAD:<path>`. Then write `finish part 1: edit closed checks`.
10. Write each result under `## Finish`: `- <id>: fixed` or `- <id>: needs you (<reason>)`. Stage by path only the files of the `finish part 1: edit` lines and their tests (`git add -- <path> ...`), then `git commit -m "fix(<scope>): fix the deferred review findings"`. No fix → no commit. Add the short hash to each `fixed` line (`- <id>: fixed (<short hash>)`).
11. Write the Timeline lines `finish part 1: committed <short hash>` (only when a commit was made), then `finish part 1: done (<n> fixed, <n> needs you)`.

## Part 2: Policy actions

One action per kind of the policy table, for each ticked sheet item that ends with `action: open (...)`.

1. **UI, product or accessibility choice** (kind `product choice`).
@@IF HAS_TICKETS@@
   For each such item: give it its number (the line `- q<n>: <item text> | open` under `## Finish`, or the number of an existing line with the same text). The target is the first ticket of the plan's **Tickets** line (`#<n>` or `owner/repo#<n>`). A plan with no **Tickets** line → the item gets `in the PR body (no ticket)` after the `|`.
   - Write the comment with the Write tool to `<report dir>/<slug>-po-q<n>.md` (interactive: the scratchpad):
     - `**What:**` one sentence.
     - `**Why:**` one sentence.
     - `**A (shipped):**` what the PR does.
     - `**B:**` the other choice.
     - One line: "Reply with <n>A or <n>B (for example 1A). A QA ticket is the way to ask for B."
     - The marker `<!-- po-q id=<slug>-q<n> plan=<slug> kind=check-after-push -->`.
   - Apply the comment rule (the `id=` value is `<slug>-q<n>`). Run `gh issue comment <n> [--repo <owner/repo>] --body-file <abs path>`; its output is the comment URL.
   - When `.claude/decision-policy.md` names a PO login: `gh issue edit <n> [--repo <owner/repo>] --add-assignee <login>`. A failure → `(assignee failed: <reason>)` at the end of the line; the comment is the record, so no second post. No login → no assignee.
   - Put the URL after the `|` of its `- q<n>:` line. A failure → `failed (<redacted first line, max 160 characters>)` after the `|`; the skill goes on.
@@END@@
@@IFNOT HAS_TICKETS@@
   This project has no tickets. Each such item gets its line `- q<n>: <item text> | open` under `## Finish`, then `in the PR body (no ticket)` after the `|`.
@@END@@
   Part 4 writes each `in the PR body (no ticket)` question under `## Findings` as an `open` line (a PO question is not an owner question, so it is not under `## Needs you`).
2. **Backend gap** (kind `backend gap`). When `.claude/decision-policy.md` names a backend repo (`policy.backend.repo`): write a `D<n>` line in the format of `skill-auto-pipeline` item 7.5, under `## Defects in other repos` of the report, with the kind `backend` after the number and the end `(item: <sheet item text>)`. A `D<n>` line with the same item text exists already (a resume) → reuse it, never write a second line. No backend repo → no `D<n>` line and no issue: the item gets `action: done (in the PR body, no backend route)`, and Part 4 writes it under `## Findings` as an `open` line.
3. **Older defect** that is not a small fix in a touched file (kind `older defect`): a `D<n>` line with the kind `follow-up`, the same `(item: <sheet item text>)` end, and the same reuse rule. An older defect that is a small fix in a touched file is on the Part 1 list already.
4. For each `D<n>` line of kind `backend` or `follow-up` that has no ticket URL yet (a new line, or a reused one with `ticket: open` or `failed (...)`), and for each `D<n>` of kind `backend` with a ticket URL and no `board added: D<n>` line when the policy names a board: unattended, follow item 7.5 of `.claude/skills/skill-auto-pipeline/SKILL.md` again (its duplicate check, labels, create, record, and `board added: D<n>` lines), but not its status line, its `finish: started` line, its PR body item 7.5.6 (Part 4 writes the body) or its step to item 7.6. Interactive: read that item and follow it the same way.
5. **Choice nobody planned** and **release coupling**: no action. Part 4 writes them into the PR body (the "Decided by policy" part of the sheet; the release rule under `## After merge`).
6. Timeline line `finish part 2: done (<n> PO comments, <n> issues, <n> existing issues commented, <n> failed)`.

## Part 3: Merge the base

0. **Merge only on conflict**: a Timeline line `finish part 1: committed` → items 1 to 7 below (GitHub has not seen that local commit yet, so its answer does not cover it). Else run `gh pr view <PR#> --json mergeable --jq .mergeable` once (no wait, no second call). `CONFLICTING` → items 1 to 7 below. `MERGEABLE` → no merge and no checks: write `- base: not merged (mergeable)` under `## Finish`, then the Timeline line `finish part 3: done (not merged: mergeable, browser test not needed)`, and go to Part 4. Any other answer (`UNKNOWN`, empty) or a failed call → items 1 to 7 below (the merge and its checks). A merge in progress (Step 0, item 4) skips this item and goes to item 1.
1. Read `.claude/skills/skill-5-ship/SKILL.md`. Do its Step 2 **Merge the base branch** (with its version-field rule, its auto-merged file check and its stop cases). Do not do its other steps here, except Step 3 in item 3.
2. Right after the merge (the merge commit, or "Already up to date"), and before any check, write the Timeline line `finish part 3: merged <short hash> (<n> commits)` or `finish part 3: merged (up to date)`. A resume with that line skips the merge and does the rest of Part 3 from that result (the line keeps the count of commits that the merge brought, so a stop during the checks does not lose it).
3. Then do its Step 3 **Checks** on the merged tree (with its follow-up commit when a check changes a file after a merge; the merge line of item 2 tells whether the merge brought commits).
4. A stop case of either step → its stop state and its diagnosis, as that step writes them. End the skill.
5. Write `- base: merged <n> commits (<short hash>)` or `- base: up to date` under `## Finish`.
@@IF HAS_BROWSER_TEST@@
6. **Browser test again.** Only when the merge brought commits and the plan's **Browser test** section is not `None`: read `.claude/skills/skill-3-test/SKILL.md` and do its Step 2.5 on the merged tree, one round only. Each new finding is a "Needs you" item (no fix round: the loop caps stay, and the PR exists already). When the test cannot start: one "Needs you" item `browser test on the merged tree did not run: <reason>`, and the old pictures stay.
@@IF HAS_TICKETS@@
   After a test that ran: do `skill-5-ship` Step 4 again, as a new evidence comment on each ticket (the run has no rule that edits an old comment, and the old comment stays as the record). Its first line is `Evidence again after merging <base> (<short hash>)`, and it ends with the marker `<!-- skill-6-finish id=<slug>-evidence-<ticket>-<short merge hash> -->`. Apply the comment rule. Write `- evidence <ticket>: <url>` under `## Finish`.
@@END@@
@@END@@
7. Timeline line `finish part 3: done (<merged n commits | up to date>, browser test <ran | did not run | not needed>)`.

## Part 4: Rebuild and push

1. **The final run.** Unattended with `--report`: do the Final run of `.claude/skills/skill-auto-pipeline/SKILL.md`, section `## Unit-suite runs` (read it; `<gate>` = `finish final run`), with its Fix round. When no counted file changed since the green run of the ship, `check full` exits 0 and nothing runs. Before the first edit of the Fix round, write the Timeline line `finish part 4: started`; before each edit, run `git hash-object <file>` and write the Timeline line `finish part 4: edit <path> <hash>` (`new` in place of the hash for a file that does not exist yet), so a resume can put the files back (Step 0). A fix → stage the fixed files by path and commit them (`git commit -m "fix(<scope>): fix the final unit-suite run"`), then write the Timeline line `finish part 4: committed <short hash>`. Still failing → unattended `FAILED: finish`, the output under `## Diagnosis`; no body, no push. End the skill. Interactive: skip this item.
2. **The sheet.** Read `.claude/skills/decision-sheet/SKILL.md` and follow it with `--base <base> --plan <plan> --report <report>`, the same `--out` as the pipeline (`<report dir>/<slug>-decision-sheet.md`), and `--no-codex`, without `--fix`. Interactive: `--report` is the run report `.plans/auto-runs/<slug>.md` of the main checkout (`git rev-parse --path-format=absolute --git-common-dir` gives `<main>/.git`) when it exists, else no `--report` (the sheet then takes the `## Finish` lines from the chat output); `--out` is its default. Copy the Codex line and the Codex items from the old sheet. Keep the owner's ticks and unticks by box text: a box whose text did not change keeps its state from the live PR body, and a Decided by policy line that the owner unticked stays unticked. A new "Needs you" item starts unticked.
3. **The body.** Read the live body: `gh pr view <PR#> --json body --jq .body`. Write the new body with `skill-5-ship` Step 5 (its order and its two sheet parts):
   - The block between `<!-- defects-other-repos:start -->` and `<!-- defects-other-repos:end -->`: write it again from every `D<n>` line of the report, in the format of `skill-auto-pipeline` item 7.5.6, so the issues of Part 2 are in it (item 7.5 wrote the old block before Part 2). Interactive with no report: keep the old block and add one line for each `D<n>` of Part 2.
   - The links line and `### Done when`: when `## Finish` has `- evidence <ticket>: <url>` lines for the merge of the last `finish part 3: merged` line (also after a resume), each `### Done when` line of that ticket gets the new comment link as its Evidence. Else copy the links line (the last line of `## Summary`) and `### Done when` from the live body as they are. A live body with an old `## Screens` section: drop it, keep its report page link in the links line, and turn each of its `### <k>.` blocks into the `### Done when` line `<k>. <line> (#<ticket>): <result>. Evidence: <link>`. Never copy a picture line into the PR body.
   - Copy each `## ` section of the live body that Step 5 does not write (an owner's own section) as it is, before the `Checks:` line.
   - Put every `in the PR body (no ticket)` question and every `in the PR body, no backend route` item under `## Findings` as `open` lines, and the release rule under `## After merge`.
   - Write it to `<report dir>/<slug>-pr-body.md` with the Write tool (interactive: the scratchpad).
@@IF HAS_BROWSER_TEST@@
4. **The gate.** Check the rows of `skill-5-ship` Step 5.5 on the new body, every time the body is written. A failed row → the stop state of `skill-5-ship` Step 5.5: no push, no body edit.
@@END@@
5. `gh pr view <PR#> --json state`. Not `OPEN` → no push, unattended `BLOCKED: finish push (PR is <state>)`. End the skill.
6. `git push origin <headRefName>` (never `--force`). A failure → unattended `BLOCKED: finish push (<reason>)`. End the skill.
7. `gh pr edit <PR#> --body-file <abs path>`. A failure → unattended `BLOCKED: finish (PR body not written: <reason>)`, and no `finish part 4: done` line; a resume does Part 4 again (the push is then up to date).
8. Unattended: set the status to the `PR OPEN` status line of the report protocol again, with its `PR: <url>` line. Then the Timeline line `finish part 4: done (pushed <short hash>, <n> needs you)`.

A fix that cannot pass, a failed comment and a failed issue are not stop cases: they become "Needs you" items or `failed (<reason>)` lines. The PR is the main result.

## Output

In 4 to 6 lines: the fixed findings, the PO comments and the issues (links), the merge result, and the count of "Needs you" items. The last line is `PR: <url>`.
