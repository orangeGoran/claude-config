---
name: pr-feedback
@@IF MOD_DECISION_SHEET@@
description: Apply the owner's feedback on an open PR — review comments, PR comments, and edits they made in the worktree — then test again, merge the base branch, run the checks again, push, reply to each comment, and rebuild the decision sheet in the PR body. When the PR has no new feedback, asks the owner in chat what to do. Use when the owner runs /pr-feedback <PR#>, or says "I commented on the PR", "apply my PR comments", "process the feedback on #107".
@@END@@
@@IFNOT MOD_DECISION_SHEET@@
description: Apply the owner's feedback on an open PR — review comments, PR comments, and edits they made in the worktree — then test again, merge the base branch, run the checks again, push, and reply to each comment. When the PR has no new feedback, asks the owner in chat what to do. Use when the owner runs /pr-feedback <PR#>, or says "I commented on the PR", "apply my PR comments", "process the feedback on #107".
@@END@@
disable-model-invocation: true
@@IF MOD_CODEX@@
argument-hint: "<PR#> [--codex]"
@@END@@
@@IFNOT MOD_CODEX@@
argument-hint: "<PR#>"
@@END@@
---

PR feedback: $ARGUMENTS

When the owner runs this skill, they ask you to commit and push fixes to the PR branch. This skill never uses `git push --force`, `git reset`, `git stash` or `git commit --no-verify`, and it never merges the PR.

## Rules

- Run shell commands bare: one command per call, no pipes, `&&`, redirection or heredocs. Write a file with the Write tool, then give its path to the command.
- Commands come from the repo: `AGENTS.md`, section **Commands**, and the scripts in @@MANIFESTS@@. If a command is missing, write "not available yet". Never invent a command.
- Commit messages use Conventional Commits, with no AI attribution.
- Questions to the owner go in a chat message, in the decision format from `/skill-1-plan` (the facts, one example step by step with real values, Option A (recommended) and Option B, why A). Never use AskUserQuestion for them.

@@REPORTING_RULES@@
@@REPORTING_RULES_AFTER_PR@@

## Step 0 — Find the PR and the worktree

1. `gh pr view <PR#> --json number,url,state,isDraft,headRefName,baseRefName,body,author`. If the state is not `OPEN`, stop and say so. Keep `author.login`: Step 3 needs it for a value comment.
2. `git branch --show-current` must equal `headRefName`. If not, **stop** and say where to run the skill:
   - an `auto/<slug>` branch is in the worktree `../worktrees/@@PROJECT_NAME@@/<slug>`, next to the repo. Take the exact path from `git worktree list`. Tell the owner: `cd <path>`, start `claude`, then run `/pr-feedback <PR#>`;
   - any other branch: `git switch <headRefName>` first.
3. `git fetch origin <headRefName>`. Then `git rev-list --count HEAD..origin/<headRefName>`. If the count is not 0, stop: someone pushed to the PR. Ask the owner before you merge these commits.

## Step 1 — Collect the feedback

This skill marks a handled comment with `<!-- pr-feedback:done <comment-id> -->` in its reply. Collect every comment **without** such a reply. Run each command alone:

```bash
gh api repos/{owner}/{repo}/pulls/<PR#>/comments
gh api repos/{owner}/{repo}/pulls/<PR#>/reviews
gh api repos/{owner}/{repo}/issues/<PR#>/comments
git status --short
```

The first command gives the inline review comments, the second the review summaries (use only the ones with a body), the third the PR conversation, and the last the owner's own edits. Skip bot comments and the replies of this skill (they have the marker). Keep the author login and the `author_association` of each comment: Step 3 needs them for a value comment.
@@IF MOD_DECISION_SHEET@@

Then read the decision sheet in the PR body: every part between a `<!-- decision-sheet:start` marker and the next `<!-- decision-sheet:end -->` marker (part 1 under `## Needs you`, part 2 in the `Checks and details` block). **For a Needs you box, only a comment counts as a "no".** A Needs you box that is not ticked yet looks the same as one that the owner does not agree with. A Decided by policy box is ticked by the run, so an unticked one is the owner's "no": list it with its comment, or as "unticked, no comment". Link a comment to a box when it quotes the box, names its number, or is on the line that the box cites.
@@END@@

@@IF MOD_DECISION_SHEET@@
Show the owner what you found, in one short block: each comment (one line, with its author's login), each open box with no comment, and the local edits.
@@END@@
@@IFNOT MOD_DECISION_SHEET@@
Show the owner what you found, in one short block: each comment (one line) and the local edits.
@@END@@

## Step 2 — Nothing to do → ask in chat

When there are no new comments and no local edits, ask in a chat message (not a popup):

```
PR #<n> has no new comments and no local changes.
@@IF MOD_DECISION_SHEET@@
Open boxes without a comment: <list, or "none">.
@@END@@
What do you want to do?
  - Tell me what to change, in your own words, or
@@IF MOD_CODEX@@
  - say "codex" to run the Codex review now, or
@@END@@
  - say "done" to mark the PR ready for review.
```

@@IF MOD_DECISION_SHEET@@
- **"done"**: if every box is ticked, run `gh pr ready <PR#>` and stop. If a box is open, name it and stop: the "Decision Sheet" check blocks the merge until it is ticked.
@@END@@
@@IFNOT MOD_DECISION_SHEET@@
- **"done"**: run `gh pr ready <PR#>` and stop.
@@END@@
@@IF MOD_CODEX@@
- **"codex"**: continue at Step 5 with `--codex` and no code changes.
@@END@@
- Anything else is feedback: continue at Step 3.

## Step 3 — Apply the feedback

1. **The owner's local edits first.** Commit them by path, as they are: `chore(<scope>): reviewer edits`. Never "improve" them in the same commit.
2. **Values for a bootstrap upgrade.** Skip this item when the PR body has no `<!-- bootstrap-upgrade:value <key> -->` line. Else, a value comment is a comment that gives `<key>: <value>` for a key with such a line.
   - Take a value comment only when its author is the PR author or its `author_association` is `OWNER`, `MEMBER` or `COLLABORATOR`. List every other value comment as "not applied: not from a member", and say so in its reply (Step 6). Every value comment, taken or not, is out of the comment loop of the next items: never apply a refused value there.
   - When two taken comments give different values for one key, the newest one wins. Show both in the chat message.
   - Show the exact `<key>=<value>` pairs to the owner in chat and wait for a yes. A value can be a command that CI runs (`changelog.validateCmd`).
   - A key whose value `.claude/bootstrap.json` already holds with the same text is a re-run after a stop: run `node ~/.claude/skills/bootstrap-project/scripts/render.mjs . --status`. When `hash` equals `saved` and the files are committed, skip the key (Step 6 still ticks its box when it is open). Else run the same `--set` again (it lists the unfinished files again) and finish as below.
   - Before any command, refuse a value that holds a quote (`'`, `"` or a backtick), `$`, `\`, `;`, `&`, `|`, `<`, `>` or a line break: the value goes into a shell argument, so such a value never reaches a command. Write no file, and say so in the reply.
   - Run `node ~/.claude/skills/bootstrap-project/scripts/render.mjs . --set '<key>=<value>'`, with one `--set` argument for each pair. The script also refuses a value that `.claude/bootstrap.json` does not allow: then write no file, and say so in the reply.
   - The script prints JSON. Merge each `mergeByHand` path by hand from the diff of its `before` and `after` stage files.
   - Each `config` path keeps its own CONFIG block, so the value does not reach it yet. Ask the owner in chat for each one: take the new block, or keep the repo block. On "take", run `node ~/.claude/skills/bootstrap-project/scripts/render.mjs . --upgrade --reset-config --apply <path>` after the hand merges. A path with no answer stays open: name it in the reply.
   - When `rehash` is `true` and every `config` path has an answer, run `node ~/.claude/skills/bootstrap-project/scripts/render.mjs . --rehash` as the last step. Never run `--rehash` when `rehash` is `false` (with `outdated: true`, a template update is still open) or while a `config` path is open: the dashboard would show the setup as current.
   - Commit by path (`.claude/bootstrap.json`, the `written` paths and the merged paths): `chore(claude): set <key> for the bootstrap upgrade`.
3. For each comment, decide what it asks. When a comment has two meanings with different results, ask in chat (decision format) before you change code. Otherwise apply it. Follow the patterns of the codebase and `AGENTS.md`.
@@IF MOD_DECISION_SHEET@@
3b. Only the PR author (`author.login` of `gh pr view <PR#> --json author`) answers a sheet item: a comment whose `user.login` is another login never changes a sheet item; show it to the owner as an open question. For each comment of the PR author that answers a sheet item (an unticked Decided by policy line, or a Needs you item answered with "B" or another choice), add the line `- <question title>: option <letter> (<choice in plain words>), from the owner's PR comment. Decided by the owner.` under `## Decisions taken for the owner` of `.plans/done/<plan-file>` (make the section when it is missing; add it only when it is not there yet). When the branch has no plan in `.plans/done/`, write the answer only in the reply (Step 6). The last item (Commit by path) commits it with the fix, so the answer is in the pushed PR and survives a resume.
@@END@@
4. A comment that asks a question and not for a change: answer it in the reply (Step 6), with file:line evidence. Do not change code.
5. Run the scoped tests for the changed files with the "Test (one file)" command from `AGENTS.md`, **Commands**. When that row says "not available yet", write "scoped tests: not available yet" and run "Test (full)" once instead. When a route or a public interface changed, also run the matching end-to-end test with "Test (end to end)", unless that row is "not available yet" (then say so). Run the lint and format commands on the changed files, and judge them by the exit code and the error count. Fix the failures (at most 2 tries for each one, then stop and report).
@@IF MOD_TEST_REVIEW@@
6. If production code changed: `/test-review --fix --focus "<the behaviors that these fixes changed>"`.
7. Commit by path: `fix(<scope>): <what the feedback changed>`.
@@END@@
@@IFNOT MOD_TEST_REVIEW@@
6. Commit by path: `fix(<scope>): <what the feedback changed>`.
@@END@@

## Step 4 — Merge the base branch and run the checks again

Read `.claude/skills/skill-5-ship/SKILL.md`. Do its step **Merge the base branch** (with its stop cases), then its step **Checks** on the merged tree. Commit the output of the checks, if there is any. Do not do its other steps.

@@IF MOD_DECISION_SHEET@@
## Step 5 — Rebuild the decision sheet

@@IF MOD_CODEX@@
Read `.claude/skills/decision-sheet/SKILL.md` and follow it with `--base <baseRefName>`, `--plan .plans/done/<plan-file>` (the plan of this branch, when it exists), `--report <report>` (when the run report exists), `--no-codex` unless `--codex` was given (or the owner said "codex"), and the test-review report, if Step 3 made one.
@@END@@
@@IFNOT MOD_CODEX@@
Read `.claude/skills/decision-sheet/SKILL.md` and follow it with `--base <baseRefName>`, `--plan .plans/done/<plan-file>` (the plan of this branch, when it exists), `--report <report>` (when the run report exists), and the test-review report, if Step 3 made one.
@@END@@

The run report is in the main checkout: `git rev-parse --path-format=absolute --git-common-dir` gives `<main>/.git`, and the report is `<main>/.plans/auto-runs/<slug>.md` (`<slug>` is the branch name without `auto/`). When the file does not exist, leave `--report` out. With both, the rebuild keeps the "Decided in the plan" notes and the policy items.

- **Keep the owner's ticks:** a Needs you item whose text did not change keeps its `[x]`. Remove an item that a fix answered. A new Needs you item starts with no tick. A Decided by policy item keeps the tick that the decision sheet gives it, except one that the owner unticked (the sheet keeps that one unticked). An item whose owner answer Step 3 recorded in the plan (`Decided by the owner.`) shows as a Decided in the plan note, not as the old item.
- Split the new sheet as `skill-5-ship` Step 5 says, and replace each marked part in place: part 1 under `## Needs you`, part 2 in the collapsed block. A body with only one sheet block (an older PR, with no collapsed block yet): keep both parts for Step 6, which builds the body again in the new order with part 1 under `## Needs you` and part 2 at the end of the collapsed block. Keep the rest of the body. Add one line under "Checked by machines" in the sheet: `🔁 Feedback round <n>: <k> comments applied (<short sha>)`.
- **Exception to the remove rule above: boxes a chat follow-up ticked** (with `fixed in <sha>` or `answered: …`) stay ticked, with their note. Do not remove them. Match such a box by its text without the note.

@@END@@
@@IFNOT MOD_DECISION_SHEET@@
## Step 5 — Update the PR body

Add one line at the end of the `Checks and details` block: `Feedback round <n>: <k> comments applied (<short sha>)`. An older body has no such block yet: keep the line for Step 6, which builds the block and adds the line at its end. Keep the rest of the body.

@@END@@
## Step 6 — Push, reply, update the PR

1. `gh pr view <PR#> --json state --jq .state`; not `OPEN`, or the command fails → stop, push nothing, and say so. Then `git push origin <headRefName>` (never `--force`); a failed push → stop before item 2, and say so.
2. Read the live body again (`gh pr view <PR#> --json body --jq .body`) and keep each tick that it has and your new body lacks. Write the new body with the Write tool to the scratchpad, in the order of `skill-5-ship` Step 5. Change each section in place, never add a section at the end.
@@IF MOD_CHANGELOG@@
   - Copy the changelog entry into `## Summary` again (`skill-5-ship` Step 5), also when this round did not change it. Find the files after the commits of this round (Step 3 commits by path, so a new or changed entry is committed) with `git diff --name-only --diff-filter=A origin/<baseRefName>...HEAD -- changelog.d/`: this diff is the one source, the `<!-- changelog-entry: … -->` line only names what the last copy used. Two files: copy each, as `skill-5-ship` Step 5 says.
@@IFNOT CHANGELOG_NO_ENTRY_BODY@@
     No file and no `no-changelog` label: `No changelog entry: none on the branch` and an `open` line under Findings (the Changelog Gate check fails). No file and the PR has the `no-changelog` label (`gh pr view <PR#> --json labels`): `No changelog entry: the PR has the no-changelog label`, then at most 2 sentences from the old Summary.
@@END@@
@@IF CHANGELOG_NO_ENTRY_BODY@@
     No file and the old body has a `Changelog: none — <reason>` line: keep that line as it is (the changelog gate reads it), then at most 2 sentences from the old Summary. No file and no such line: `No changelog entry: none on the branch` and an `open` line under Findings (the changelog gate fails).
@@END@@
@@END@@
@@IFNOT MOD_CHANGELOG@@
   - Keep `## Summary` as it is unless the round changed what it says.
@@END@@
   - **An older body** (no `Checks and details` block): build the whole body again in the order of `skill-5-ship` Step 5 from the old sections. The old `## Browser test` becomes the links line (the last line of `## Summary`: the tickets and the report page) and one `### Done when` line per row of the plan's **Done when** table in the details block (`skill-5-ship` Step 5), with its result and its ticket's comment link. Drop the old image lines: the pictures stay on the ticket comments and the report page. Never upload a picture again. The old `## Plan`, `## Changes`, `## Verification`, `## Code review`, `## Test review` and `## Merge conflicts resolved` go into the collapsed block. The old `## Open points` lines go by kind: a question to `## Needs you`, a limit or follow-up to `## Findings`, a manual step and the ticket lines to `## After merge`. The old `## API contract notes` go to `## Architecture`.
   - **A body with `## Screens`** (the layout before the links line): drop the section. Its `Report page:` link and the plan's tickets go into the links line (the last line of `## Summary`); each of its `### <k>.` blocks becomes the `### Done when` line `<k>. <line> (#<ticket>): <result>. Evidence: <link>` in the details block. Build the `## Needs you` part again from the new sheet, so it gets the path to merge.
@@IF MOD_DECISION_SHEET@@
     The old sheet block is split into its two parts (Step 5).
@@END@@
   - Build `## Architecture` again from `git diff --name-status origin/<baseRefName>...HEAD` (`skill-5-ship` Step 5 rules), since the round can add or delete files. A finding this round fixed becomes `fixed in <short sha>` under `## Findings`. The Step 4 check results replace the `Checks:` line and the verification table, and `### Changes` gets the new commits. The `## Defects in other repos` block stays as it is.
   - A bootstrap upgrade PR keeps its `## 📝 Values the upgrade needs from you` section in place (also in an older body). For each value set in Step 3, tick the box of its `bootstrap-upgrade:value` line and add `(set in <short sha>)`.
   - Then run `gh pr edit <PR#> --body-file <path>`.
3. Reply to each handled comment. Every reply ends with `<!-- pr-feedback:done <comment-id> -->`. Write each reply to a file with the Write tool first.
   - Inline review comment: `gh api -X POST repos/{owner}/{repo}/pulls/<PR#>/comments/<id>/replies -F body=@<file>`
   - PR conversation or review summary: one PR comment that quotes the first line of each comment and answers it, with one marker for each comment id: `gh pr comment <PR#> --body-file <file>`.
   - Each answer says what changed, the commit (`abc1234`), and file:line. For a question: the answer.

## Step 7 — Report

@@IF MOD_DECISION_SHEET@@
In 4–6 lines: the comments applied, the commits, the result of the checks, the state of the sheet (open boxes or all ticked), and the next step ("Tick the remaining boxes" or "Click Ready for review, then merge"). The last line is `PR: <url>`.
@@END@@
@@IFNOT MOD_DECISION_SHEET@@
In 4–6 lines: the comments applied, the commits, the result of the checks, and the next step ("Click Ready for review, then merge"). The last line is `PR: <url>`.
@@END@@
