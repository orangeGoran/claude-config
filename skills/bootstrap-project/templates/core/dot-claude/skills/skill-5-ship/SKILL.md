---
name: skill-5-ship
description: Ship the current branch — record new conventions in the right AGENTS.md, merge the base branch and resolve the conflicts (stop only on product, migration, dependency or rule-document decisions), run the checks, push the branch and open a draft PR. Run only when the owner asks for it, or from /skill-auto-pipeline in "to PR" mode.
disable-model-invocation: true
argument-hint: "[topic] [--base <branch>] [--skip-docs] [--skip-verification] [--unattended --report <path>]"
---

Ship: $ARGUMENTS

`--base` defaults to `@@BASE_BRANCH@@` (strip a leading `origin/`). `--unattended --report <path>` is set by `/skill-auto-pipeline`. `--skip-docs` skips Step 1.5. `--skip-verification` skips the plan check of Step 1.6 (item 1). Any other text is a documentation topic for Step 1.5.

## Rules

- **Push only when allowed.** Interactive: the owner asked for `/skill-5-ship` or said "push" in the current message. Unattended: the owner chose the "to PR" mode.
- Push only the current branch, never @@PROTECTED_BRANCHES@@, never with `--force` or `-f`. Never run `git reset`, `git stash` or `git commit --no-verify`: they can lose work or skip the commit hooks.
- The PR is always a **draft**. The owner marks it ready and merges it.
- No AI attribution in commits or the PR body.
- Run shell commands bare: one command per call, no pipes, `&&`, `$(...)`, redirection or heredocs.
- **Stage by path, and only this work.** Never `git add -A` or `git add .`. Never stage `.env*` files (the templates `.env.example`, `.env.sample`, `.env.template` and `.env.dist` ship), `.claude/settings.local.json`, or untracked files that are not part of this work (for example the files of other plans). When a file is unclear, leave it unstaged. Step 7 lists every file left unstaged on purpose, with the reason.
- **Unattended:** never use AskUserQuestion. Every "stop" below sets the report status `BLOCKED: <one-line reason>`, writes the details under `## Diagnosis`, pushes nothing, and ends the session. When a command is denied, write the exact command in the diagnosis. Do not suggest "add an allow rule" without checking `.claude/settings.json` first: a deny rule wins over every allow rule.
- **Report lines by script.** Unattended with `--report`, write each Timeline line of this skill with `node .claude/scripts/run-report.mjs timeline --report <report> --line '<text>'` (several `--line` options in one call; single quotes, no `'`, backtick, `$` or `|` inside). Exit 2 → write it by hand, and add the Timeline line `run-report: failed (<first line of its error>)`. The status lines (`## Status:`, `PR:`) and the other report sections stay hand edits.

- **Git facts by script.** Unattended with `--report`, run the fixed git work of Steps 1 and 2 with `node .claude/scripts/ship.mjs` (one call per step, below). Exit 2 → run the same call once more (each command reads the state first, so a second call never merges twice); exit 2 again → do the step by hand, as written, and add the Timeline line `ship.mjs: failed (<first line of its error>)`. The push and `gh pr create` stay your own calls.

@@REPORTING_RULES@@
@@REPORTING_RULES_AFTER_PR@@

## Step 1 — Preflight

**Stacked base.** Unattended, when the report has a `- **Final base**:` line, first run `node .claude/scripts/ship.mjs base --report <report>`, also when the Base was switched already: the `--base` of this session can be old (a fresh session or a compaction keeps the launch value). Exit 0 → its `base:` value is `<base>` for the rest of this skill (it is the final base when the parent PR merged and its branch is gone; the report says so). Exit 1 → stop: `BLOCKED: <the text of its stack: line>`. Exit 2 → run it once more; exit 2 again → stop: `BLOCKED: stacked base unknown (<first line of its error>)`.

Unattended: one call `node .claude/scripts/ship.mjs preflight --report <report> --base <base> --plan <plan-file>` gives items 1 to 3 (`branch:`, `merge in progress:`, `conflicts:`, `status:`), the commits of Step 1.6 item 5 (`commits:`) and the plan check of Step 1.6 item 1 (`plan done:`). Read them from its output, and do not run those commands again. When `merge in progress:` names a hash, run `node .claude/scripts/ship.mjs merge --report <report> --base <base>` before you resolve anything: it prints `merge: in progress`, `conflicts:`, `mb:` and `both changed:` (from `HEAD` and `MERGE_HEAD`), and Step 3 uses that `both changed:` line after you commit the merge.

1. `git branch --show-current`. Stop if it is @@PROTECTED_BRANCHES@@.
2. **A merge in progress.** `git rev-parse -q --verify MERGE_HEAD`. When it prints a hash, an earlier run stopped during a merge, or the owner merged by hand. Do not read this from the text of `git status`: the text changes with the git version and the language. Do not start a new merge. Resolve the files of `git diff --name-only --diff-filter=U` as **Resolve the conflicts** says (Step 2), and keep the files the owner already staged as they are. Then continue at its "commit the merge" item.
3. `git status --porcelain`. Interactive: a change that belongs to this work and is not committed goes into the commit of Step 1.6. Unattended: `/skill-auto-pipeline` made the one commit of the plan already, so such a change → stop and name the files. A file that never ships (`.env*`, `.claude/settings.local.json`, the files of another plan) does not stop the ship: leave it unstaged and note it for Step 7.
4. Step 1.6 checks that there are commits to ship.
5. **Re-run detection.** An earlier ship attempt can have done part of the work. Each step checks its own result first and does not do it twice: Step 1.5 skips a convention that an `AGENTS.md` already holds,
@@IF MOD_CHANGELOG@@
   Step 3.5 skips when the branch already adds a file under `changelog.d/`,
@@END@@
   and Step 6 updates the open PR of the branch instead of opening a second one.

## Step 1.5 — Docs

Skip this step with `--skip-docs`, and when `/skill-auto-pipeline` runs this skill as its ship phase: its Document phase did this step already, so the doc edits are in the one commit of the plan. When the Document phase sends you here, do the step (without its commit item).

1. **Gather.** Read the plan, the nested `AGENTS.md` of each folder the branch touches (`git diff --name-only origin/<base>...HEAD`), and the conversation. List the decisions, patterns, conventions and traps this work found. If a topic was given, focus on it.
2. **Filter.** Keep only what future work must follow and cannot see in the code: a new convention or pattern, an architecture decision, a setup change (an env value, a service, a command). Leave out, with one line of reason each: what the code shows, a one-off fix, an addition that follows a documented pattern, and anything already documented.
3. **Place.** A rule for one folder goes in the `AGENTS.md` of that folder. When the folder has none, create the pair: `AGENTS.md` with the rule, and `CLAUDE.md` next to it that holds only `@AGENTS.md`. Add one row for the new file to the **Layout** table of the root `AGENTS.md`. The root `AGENTS.md` loads in every session: put a rule there only when it applies to the whole repo. A new code convention (how to write code, for the whole repo) goes to `docs/code-conventions.md` when that file exists.
4. **Write short.** One bullet per rule: a bold name, at most 3 sentences, and a pointer to one file that shows the pattern. Present tense, no history, no ticket or plan numbers. A rule lives in one place; elsewhere, point to it. When you update a bullet, rewrite it to fit, do not append.
5. When the repo records architecture decisions (a decisions folder that the root `AGENTS.md` names), a changed rule follows that process.
6. Do not commit the doc files in this step. Step 1.6 commits them together with the work and the plan's move to `.plans/done/`.
@@IF MOD_STEP_GATE@@
   A separate docs commit before the plan is in `.plans/done/` does not finish a plan, so the commit guard (`workflow-guard.sh`) refuses it on a branch that is not `auto/*`.
@@END@@
   Nothing to record → say so in one line.

Interactive: ask the owner only for a real either/or that the conversation does not answer, or for a rule that contradicts a documented rule. Otherwise apply and report.

## Step 1.6 — Commit the work before the merge

The order is important. Commit the work **before** you merge the base, and run the checks (Step 3) **after** the merge. Git refuses to merge over an uncommitted edit to a file that the base also changed@@VERSION_FILE_MERGE_NOTE@@. This commit is a local checkpoint: nothing is pushed until the checks pass on the merged tree.

@@IFNOT MOD_STEP_GATE@@
1. **Guardrail: the plan is in `.plans/done/`.** Skip this item with `--skip-verification`. When the branch has a plan, run `ls .plans/done/<plan-file>`. When it is missing and the plan is still in `.plans/`, the work is finished now: run `git mv .plans/<plan-file> .plans/done/<plan-file>`. The commit must hold the plan's move.
@@END@@
@@IF MOD_STEP_GATE@@
1. **Guardrail: the plan is in `.plans/done/`.** Skip this item with `--skip-verification`. When the branch has a plan, run `ls .plans/done/<plan-file>`. When it is missing, run `bash .claude/scripts/workflow-complete-step.sh <slug> document`, then `ls .plans/done/<plan-file>` again. Still missing → a step mark is missing: stop, run `ls .plans/.workflow-state/<slug>/` to name the marked steps, list the steps that are missing, and say that `--skip-verification` skips this check. The commit guard refuses the commit until the plan is in `.plans/done/`, except on an `auto/*` branch.
@@END@@
2. `git status --porcelain` shows nothing of this work → skip to item 5 (a re-run after the work was committed).
3. Stage only this work, by path (see **Rules**): the changed files, their tests, the doc edits of Step 1.5 and the plan's move to `.plans/done/`. Then `git diff --cached --stat` to check the staged set.
4. `git commit -m "<type>(<scope>): <what the work does, in plain words>"`. Conventional Commits, no AI attribution.
@@IF MOD_STEP_GATE@@
   When `workflow-guard.sh` blocks the commit, stop and report its output.
@@END@@
5. `git log --oneline origin/<base>..HEAD`. Stop if there are no commits to ship.

## Step 2 — Merge the base branch

Unattended: one call `node .claude/scripts/ship.mjs merge --report <report> --base <base>` (keep `--base` last) does Step 1 item 2, items 1 and 2, and writes the Timeline line. Its `merge:` line is the outcome: `up to date`, `clean <sha> …` (check the `both changed:` files for duplicates, below), `conflicts` or `in progress` (resolve the `conflicts:` files below, with `mb:` as `<mb>`), `refused` (stop, and name the `refused:` files). Exit 1 `nothing to ship` → stop as Step 1.6 item 5 says.

In a stacked run (the report has a `- **Final base**:` line), when `ship.mjs merge` fails with `fetch failed` and `<base>` starts with `auto/`, run `ship.mjs base` once more first (the parent can merge during Ship): `stack: switched` → `<base>` is its `base:` value; run `ship.mjs preflight` and `ship.mjs merge` again with it.

1. `git fetch origin <base>`.
2. `git merge --no-edit origin/<base>`.
   - "Already up to date" → Step 3.
   - Git refuses because local changes would be overwritten → stop and name the files. After Step 1.6, only files left unstaged on purpose can cause this.
   - Merged cleanly → check the auto-merged files (below), then run the checks again (Step 3), because the base changed.
   - Conflicts → resolve them (below), check the auto-merged files, commit the merge with `git commit --no-edit`, then run the checks again (Step 3). A conflict alone never stops the ship: the owner chose "to PR" to get a PR.

### Check the auto-merged files

A file without a conflict marker can still be wrong after a merge. List the files that both sides changed. During a merge with conflicts, the two sides are `HEAD` and `MERGE_HEAD`; after a clean merge (git made the merge commit), they are `HEAD^1` and `HEAD^2`. Run `git merge-base <side 1> <side 2>` for `<mb>`, then `git diff --name-only <mb> <side 1>` and `git diff --name-only <mb> <side 2>`, each in its own call. In each file on both lists, use the Grep tool to find a duplicated import, method, function, test block, route, enum member, translation key or `describe`. Remove the duplicate, and keep the base's copy when both sides added the same helper. During a merge with conflicts, the fix goes into the merge commit. After a clean merge, the merge commit exists already: stage the fixed files by path and commit them with the Step 1.6 rules (for example `fix(<scope>): remove a duplicate after merging <base>`), before the checks of Step 3. Never push with such a fix left uncommitted.

### Resolve the conflicts

**Understand both sides first.** Run `git merge-base HEAD MERGE_HEAD` and note the hash as `<mb>`. Then read, each in its own call:

- the incoming commit messages: `git log --format=%h%n%s%n%b HEAD..MERGE_HEAD`,
- the incoming diff of every `AGENTS.md`: `git diff <mb> MERGE_HEAD -- '*AGENTS.md'`,
- the plans that the base finished: `git diff --name-only --diff-filter=A <mb> MERGE_HEAD -- .plans/done/`. Read each one that touches the same files as this branch.

When our plan says what to do if the other plan landed first, do that.

`git diff --name-only --diff-filter=U` lists the files. For each file, run `git merge-base HEAD MERGE_HEAD`, then `git diff <merge-base> MERGE_HEAD -- <file>` (what the base changed) and `git diff <merge-base> HEAD -- <file>` (what this branch changed). Write a result that keeps both changes:

- **Both sides added different things** (imports, routes, enum members, translations, tests): keep both, in the file's order.
- **The base renamed or moved something that this branch uses:** apply this branch's change to the new name or place.
@@IFNOT VERSION_BY_RELEASE@@
- **A version field that both sides changed** (for example `"version"` in `package.json`): resolve it this way only when the version line is the only conflict hunk in that file. Any other hunk in the file is a normal conflict (the rules above and the stop cases below). Start from the base's version and make this branch's step again (patch, minor or major, the same kind of step the branch made). Example: base `1.90.0`, branch `1.91.0` from `1.89.0` (a minor step) → `1.91.0`; base `1.91.0` → `1.92.0`.
@@END@@
@@IF VERSION_BY_RELEASE@@
- **A version field that both sides changed** (`version` in `@@CHANGELOG_VERSION_FILE@@`): resolve it this way only when the version line is the only conflict hunk in that file. Any other hunk in the file is a normal conflict (the rules above and the stop cases below). Take the base's value and make no step: the release sets the version. Example: base `1.6.0`, branch `1.5.0` from `1.4.0` → `1.6.0`.
@@END@@
@@IF MOD_CHANGELOG@@
  Then the changelog check must pass (see `.claude/skills/changelog-entry/SKILL.md`).
@@END@@
- **Lockfiles** (`package-lock.json`, `pnpm-lock.yaml`, `yarn.lock`, `composer.lock`): take the base's file (`git restore --source=MERGE_HEAD --staged --worktree -- <file>`), then run the package manager's install so it adds this branch's dependencies again. **Generated files:** run the generator instead of editing.
- **One side deleted code that the other side shows only as unchanged context:** keep the deletion. **Both sides added the same helper:** keep the base's copy and change this branch's callers to use it.
- Keep each file's format byte for byte. Never take one whole side of a source file.
- The Grep tool finds no `^<<<<<<<`, `^=======$` or `^>>>>>>>` line in the file, then `git add -- <file>`.

Before the merge commit, check the result: no conflict markers (`git diff --check`), no reference to a name that one side removed, and the build passes (AGENTS.md, **Commands**, "Build"; when it is "not available yet", the type check or the scoped tests of the conflicted files). Then commit the merge: `git commit --no-edit`.

Stop (unattended: `BLOCKED: merge conflict in <file>`, each side's change and your proposal under `## Diagnosis`) only for these cases. Resolve and stage every other file first, leave the hard files unresolved and the merge in progress, so a later run continues it (Step 1, item 2):
- The conflict is in `@@PARENT_PLAN@@`, an `AGENTS.md`, a rule or decision document, or a contract file. Exception: both sides only added rows or lines to the same list or table (for example two new rows in the **Layout** table of `AGENTS.md`): keep both and go on.
- Both sides changed the same behavior in ways that do not fit together: a different status code, error, validation limit, access check or scope check for one case (for example, the base made a field required and this branch removed it).
- The conflict is in a database migration, or both sides changed the same model column, enum or index: the migration can be wrong after the merge.
- One side deleted or renamed a file or symbol that the other side changed (a modify/delete conflict), and the change is not only unchanged context.
- Both sides changed the same dependency to different versions.
- The build still fails after two fix attempts.

Interactive: ask one question per hard file, in the decision question format (the facts, one example step by step, Option A (recommended) and Option B, why A). Continue after the answer.

Record each resolved file in one line (what each side changed and how you combined them) for the PR body and, unattended, the Timeline.
@@IF MOD_DECISION_SHEET@@

### Rebuild the decision sheet after a merge with conflicts

The decision sheet was built before the merge. When this step resolved conflicts and a sheet exists (unattended: `<report dir>/<slug>-decision-sheet.md`), build it again on the merged tree, so each resolution that picked a side becomes an item of the sheet; the policy table gives it its kind (`choice nobody planned`, or `no rule` when the side does not match the plan). Read `.claude/skills/decision-sheet/SKILL.md` and follow it with the rebuild arguments: `--base <base>`, `--plan .plans/done/<plan-file>` (when the branch has a plan), `--report <path>` (unattended), the same `--out` and `--no-codex`, without `--fix` (its fixes are in the plan's commit already). Without the plan and the report, the sheet cannot see what the plan answers. Copy the Codex line and the Codex questions from the old sheet into the new one. A clean merge or "Already up to date" keeps the sheet as it is.
@@END@@

## Step 3 — Checks

Run the repo's real checks on the merged tree (AGENTS.md, **Commands**: lint, type check, tests), each as a bare command. If a check is "not available yet", say so. A failing check → stop. Unattended with `--report`, "Test (full)" does not run: apply the **Batched suite** of `.claude/skills/skill-auto-pipeline/unit-suite.md` (`<gate>` = `final unit-suite run`). For "Test (full)", "Test (one file)" and "Test (end to end)": start it in the background (Bash `run_in_background: true`, `timeout: 7200000`) and wait for it with `node .claude/scripts/check-slot.mjs wait <its output file>`: the row can wait in the test line first.

**Nothing is pushed without fresh test and lint evidence from the merged tree.** A result from an earlier step does not count: the docs step, the review loop or the merge can have changed the code. The commit of Step 1.6 is only a local checkpoint. One exception: unattended with `--report`, "Test (full)" runs as a batch on the tip of `<base>` after the merge (the **Batched suite**), so it is not run here. A second: an end-to-end suite that `suite-mark.mjs check e2e` reports unchanged or `suite-mark.mjs covers e2e` reports not covered, after either merge outcome (below). In a stacked run (the report has a `- **Final base**:` line), the batch of the first exception runs on the tip of the final base, after this PR merges there. Read the whole output of each check, not only the last line (a saved output file over 800 lines: search it with the Grep tool for the failure markers, then read the ranges around them):

- Tests pass when the summary shows 0 failed and 0 errors. A "flaky" test is a failure that you report, not a pass.
- Lint passes only on exit code 0 and no `: error ` line in the output. Some linters print no summary line, so a missing summary is not a pass. Warnings do not fail the check.

**Reuse of an end-to-end suite.** Unattended with `--report`, "Test (full)" does not run (the **Batched suite**); the lint and the type check still run. The end-to-end flow, unattended with `--report`, after both merge outcomes, when the plan's checks include "Test (end to end)": run `node .claude/scripts/suite-mark.mjs check e2e --report <report>`. Exit 0 → do not run it; the Verification row is `Test (end to end): reused — green run at <HH:MM from the check output>, no counted file changed (suite-mark)`. Exit 1 → run `node .claude/scripts/suite-mark.mjs covers e2e --report <report>`. Its exit 0 → do not run it; the PR-body Verification row is `Test (end to end): skipped — <its output> (suite-mark covers)`, counted under skipped in the `Checks:` line. Any other exit → run it. Any other case (interactive, or an exit the flow above does not skip) → run the suite as above.

**After a merge that brought commits** (both modes). First find the merge of the base: `git rev-list --merges origin/<base>..HEAD` lists the merge commits of the branch, newest first. For each, in that order, run `git merge-base --is-ancestor <m>^2 origin/<base>`. The first one that exits 0 merged the base: note its hash as `<merge>`. A merge whose second parent is not on the base (a merge of another branch) is not `<merge>`. No such merge → there is no `<merge>`. This paragraph applies when Step 2 merged commits, and also when Step 2 printed "Already up to date" and `<merge>` exists: a retry after an earlier attempt merged. A stopped attempt left no proof that its checks passed, so the retry runs them again; a check that changes a tracked file is handled as after a merge that brought new commits (below). Run these checks in this order, each as a bare command. Each failure is a stop, as above. A check that changes a tracked file gets its follow-up commit only after the last check passed.

Unattended: take `<merge>` from the `merge commit:` line and the files of both sides from the `both changed:` line of the `ship.mjs merge` output; do not run those commands again. After `merge: conflicts` or `in progress`, `<merge>` is the merge commit that you made with `git commit --no-edit`, and the `both changed:` line of that output stands.

@@IF HAS_REFRESH@@
- The "Refresh (after a merge)" command (AGENTS.md, **Commands**). It brings generated or built inputs (a build output, submodules) to the merged tree before the checks.
@@END@@
- "Type check", then the check-only lint ("Lint (check only)", else "Lint").
- "Test (one file)" for each file that both sides changed: `git merge-base <merge>^1 <merge>^2` for `<mb>`, then `git diff --name-only <mb> <merge>^1` and `git diff --name-only <mb> <merge>^2`, each in its own call. Take the files on both lists (the conflicted files are on both). For each: the file itself when it is a test, else its test files. A file with no test → name it in the Verification table. `<merge>` is the merge commit also after a resumed merge (Step 1, item 2) and after a follow-up commit. Start it in the background (Bash `run_in_background: true`, `timeout: 7200000`) and wait for it with `node .claude/scripts/check-slot.mjs wait <its output file>`: the row can wait in the test line first.
- "Test (full)", except unattended with `--report` (the **Batched suite**).
- "Test (end to end)", when the plan's checks include it: the end-to-end flow of the paragraph above (unattended with `--report`), else run it.

When a check changes a tracked file (for example a lint fix or a formatter):

- After a merge that brought new commits: stage the changed files by path and commit them as one follow-up commit, for example `chore(<scope>): apply the checks after merging <base>`.
- Unattended, after "Already up to date" with no `<merge>` (no retry): stop with `BLOCKED: a check changed <file> on an unchanged tree`. The pipeline ran the same checks before its commit, so a new change means that the checks do not give the same result twice. Name the check and the files under `## Diagnosis`.
@@IF MOD_CHANGELOG@@

## Step 3.5 — Changelog entry

Unattended: run `ship.mjs preflight` once more after the checks of Step 3 (the merge and a fix commit can change the facts) and take the `changelog entry:` line from that output.

When the branch adds no file under `changelog.d/` (`git diff --name-only --diff-filter=A origin/<base>...HEAD -- changelog.d/`):

- Interactive: run `/changelog-entry <slug>`. Unattended: read `.claude/skills/changelog-entry/SKILL.md` and follow it.
@@IF HAS_VERSION_BUMP@@
- When the skill wrote a new file, commit it and the version raise: `git add changelog.d/<file> @@CHANGELOG_VERSION_FILE@@`, then `git commit -m "docs(changelog): add entry for <slug>"`.
@@END@@
@@IFNOT HAS_VERSION_BUMP@@
- When the skill wrote a new file, commit it: `git add changelog.d/<file>`, then `git commit -m "docs(changelog): add entry for <slug>"`.
@@END@@
@@IFNOT CHANGELOG_NO_ENTRY_BODY@@
- If the skill decides that no entry is necessary, remember it: Step 6 adds the `no-changelog` label.
@@END@@
@@IF CHANGELOG_NO_ENTRY_BODY@@
- If the skill decides that no entry is necessary, remember it and its reason: Step 6 writes the line `Changelog: none — <reason>` into the PR body.
@@END@@
@@END@@

@@IF HAS_TICKETS@@
## Step 4 — Evidence on each ticket

For each ticket on the plan's **Tickets** line (skip this step when the plan has none):

1. Write the comment with the Write tool, to `body.md` in its own folder next to the PR body (unattended: `<report dir>/<slug>-evidence-<n>/`; interactive: the scratchpad):

   ```markdown
   **<What is different for the user, in one sentence.>**

   <How it was checked: date, tests, and the browser test (viewport, account, test data) when one ran.> Before = `<base>` <hash>; after = branch `<current branch>` <hash>.

   | Done when | Result | How it was checked |
   | --- | --- | --- |
   | <the ticket's line, word for word> | Met / Partly / Not met | <test name, numbers, file:line> |
   ```

@@IF HAS_BROWSER_TEST@@
   When the plan has a **Browser test** section that is not `None`, add the before/after pictures of the browser test to the same comment, the way the `browser-usability-test` skill posts pictures on a ticket (its section "Upload evidence to GitHub"): copy the pictures next to `body.md` as `1-before.png`, `1-after.png`, and so on, and add for each pair a `**Before:** <what the user sees>` line with `![Before: <what the picture shows>](./1-before.png)`, then the same for After. Unattended: post them without asking.

   Use the pairs that the browser test took (`/skill-3-test` Step 2.5 takes one `changeShot` pair, old code and new code, for each view the plan changes); take no new picture here. A row that no pair shows (for example an API field, or a view the test did not take) gets no pair: its "How it was checked" cell names the test.

   A fast run (the report has `- **Lane**: fast`) has After shots only: post them as `**After:**` lines, with no Before line.
@@END@@
2. Post it: `gh issue comment <n> --body-file <abs path to body.md>`, with one `--attach <abs path>` for each picture (gh uploads it and rewrites its `./` reference).
3. Read it back: `gh api repos/<owner>/<repo>/issues/comments/<id> --jq .body`. Note the comment link.
@@IF HAS_BROWSER_TEST@@
   With pictures: the body has one `https://github.com/user-attachments/` link per picture and no `./` left, and each link loads (`curl -s -o /dev/null -w %{http_code} <url>` prints 200 or 302).
@@END@@
4. Keep, for each ticket, the comment link and the result of each **Done when** row. Step 5 links the comment in the PR body; it copies no picture.

@@END@@
## Step 5 — PR body

Write the body with the Write tool. Unattended: to `<report dir>/<slug>-pr-body.md`. Interactive: to a file in the scratchpad.
@@IF MOD_DECISION_SHEET@@
@@IF HAS_BROWSER_TEST@@
@@IF HAS_TICKETS@@

The decision sheet is usually built before Step 4 posted the pictures. When its "Browser test" line does not match the evidence of Step 4, build the sheet again first: read `.claude/skills/decision-sheet/SKILL.md` and follow it with the rebuild arguments of Step 2 (`--base`, `--plan`, `--report`, the same `--out` and `--no-codex`), and copy the Codex line and the Codex questions from the old sheet into the new one.
@@END@@
@@IFNOT HAS_TICKETS@@

When the sheet's "Browser test" line does not match the browser-test evidence (the report page, the rounds, the open findings), build the sheet again first: read `.claude/skills/decision-sheet/SKILL.md` and follow it with the rebuild arguments of Step 2 (`--base`, `--plan`, `--report`, the same `--out` and `--no-codex`), and copy the Codex line and the Codex questions from the old sheet into the new one.
@@END@@
@@END@@
@@END@@

Sections:

```markdown
## Summary
@@IF MOD_CHANGELOG@@
<!-- changelog-entry: changelog.d/<file> -->
@@END@@
<Stacked on: only when the report has a `- **Stacked on**:` line and its `- **Base**:` value starts with `auto/` (a stacked run; after the parent merges, the watcher writes the final base into the Base line and the paragraph goes), or, interactive with no run report, when the worktree started from an `auto/` branch that has an open PR (Step 6 item 2), this is the first paragraph of the Summary (after the changelog-entry marker line when there is one): `Stacked on \`<base>\` (#<n>): merge #<n> first. Until then, this diff also shows the change of #<n>.` In a run, `<base>` and `<n>` come from the report lines (`- **Base**:`, `- **Stacked on**:`), with no GitHub call; interactive, `<base>` is the `auto/` branch and `<n>` its open PR (`gh pr view <base> --json number`). Else leave this paragraph out.>

@@IF MOD_CHANGELOG@@
@@IF CHANGELOG_SUMMARY@@
<the `summary` text of the entry that the branch adds (`git diff --name-only --diff-filter=A origin/<base>...HEAD -- changelog.d/`), copied as it is>

@@END@@
**Developer note:** <the `internal` text of the entry, copied as it is>

**Customer note (<locale>):** <the `customer` text of that locale, copied as it is; once for each locale of the entry; leave it out when the entry has no `customer` key>

@@IFNOT CHANGELOG_NO_ENTRY_BODY@@
<Never write a summary text of your own here. A branch that adds two entries: copy each, in file name order, and add an `open` line under Findings. With no entry (Step 3.5 decided that no entry is necessary): the line `No changelog entry: <the reason of Step 3.5>`, then at most 2 sentences in plain words, in place of the entry.>
@@END@@
@@IF CHANGELOG_NO_ENTRY_BODY@@
<Never write a summary text of your own here. A branch that adds two entries: copy each, in file name order, and add an `open` line under Findings. With no entry (Step 3.5 decided that no entry is necessary): the line `Changelog: none — <the reason of Step 3.5>` (the line the changelog gate reads; Step 6), then at most 2 sentences in plain words, in place of the entry.>
@@END@@
@@END@@
@@IFNOT MOD_CHANGELOG@@
<at most 2 sentences: what changed for the user, in plain words>
@@END@@

@@IF HAS_BROWSER_TEST@@
@@IF HAS_TICKETS@@
Tickets: #<n>, #<m> · Report page: <the report page link from the browser test, `http://localhost:4898/<project>/<file>.html`> (a local page: it opens on the machine that ran the test)
@@END@@
@@IFNOT HAS_TICKETS@@
Report page: <the report page link from the browser test, `http://localhost:4898/<project>/<file>.html`> (a local page: it opens on the machine that ran the test)
@@END@@

<The links line: one line with no heading, the last paragraph of the Summary. It names each ticket of the plan's **Tickets** line (leave out `Tickets: … · ` when the plan has none) and the report page. The plan's Browser test section is `None`: `Report page: none (<the reason of the plan>)`. The PR body has no `## Screens` section and shows no picture: the before/after pictures are on the ticket comments (the Evidence links under "Done when" in the details block) and on the report page. Never copy an image line into the PR body, and never upload a picture again.>
@@END@@
@@IFNOT HAS_BROWSER_TEST@@
@@IF HAS_TICKETS@@
Tickets: #<n>, #<m>

<The links line: one line with no heading, the last paragraph of the Summary, with each ticket of the plan's **Tickets** line; leave it out when the plan has none.>
@@END@@
@@END@@

@@IF MOD_DECISION_SHEET@@
<!-- decision-sheet:start v1 -->
## Needs you
<the Status line and the items of the sheet's Needs you section, as the sheet writes them>
<!-- decision-sheet:end -->

<Part 1 holds the sheet's `## Needs you` section as the sheet writes it: its heading, its `Status:` line, its "Your path to merge" list, and its items with their indented lines and folds. Change only the last step of the path: `Merge, then do the <n> step(s) in the "After merge" box below.` when `## After merge` has steps, or `Merge. Nothing else.` when `## After merge` is `None` and the plan has no ticket. Never write the steps themselves into the path: they go into the box, where the owner sees them. No item: the section as the sheet writes it (`Needs you: none.` in place of the list); never a second `None` line. The sheet is `<report dir>/<slug>-decision-sheet.md` (unattended) or the `/decision-sheet` output (interactive). No sheet was made: the heading `## Needs you`, then one line per question for the owner from the report's open items (the question format of `/skill-1-plan`), or the line `None`, and no markers.>
@@END@@
@@IFNOT MOD_DECISION_SHEET@@
## Needs you
<one line per question for the owner from the report's open items (the question format of `/skill-1-plan`), or `None`>
@@END@@

## After merge
> [!IMPORTANT]
> Do these steps by hand after you merge:
> - <step>

<The section comes right after `## Needs you`, so the owner reads it before the merge. One `> - <step>` line per manual step after the merge (for example a restart, a file the run cannot write under `.claude/`, a board column to add), under the two box lines above (a GitHub alert, drawn as a coloured box); never a checkbox. No step: the line `None` in place of the box.>
@@IF HAS_TICKETS@@

<after a blank line under the box, one line per ticket of the plan: `To be closed after staging QA: #<n>` when every "Done when" line of the ticket is met, else `Refs #<n>`. A "Done when" line that needs work in another repo (for example a backend PR) is met only when that PR is merged into its base branch: name the PR. An open PR in another repo makes the ticket `Refs #<n>`. Under each `Refs #<n>` line write `Done: <the met lines>. Open: <the lines still open, and the PR or ticket that carries each one>`. Never write a GitHub closing keyword (close, closes, closed, fix, fixes, fixed, resolve, resolves, resolved) directly before `#<n>`: the PR base is the default branch, so GitHub would close the ticket at the merge, before QA checks it on staging. GitHub reads `To be closed #<n>` as "closed #<n>"; `To be closed after staging QA: #<n>` does not close it.>
@@END@@

## Findings
<one line per finding of the review loop, the Codex review and the browser test: `- F<n> fixed in <short sha>: <gist> (<file:line>)` or `- F<n> open: <gist>. Why: <reason>`. A browser-test finding keeps the number of its report page, as `B<n>`, so a later rewrite can match it. Then one line per test-review gap that a person must know (a `POSSIBLE PRODUCTION BUG`, a behavior with no test): `- Test gap: <behavior>. <why it matters>`. Known limits, backend follow-ups and the report's `D<n>` defects of another repo that have no ticket yet are `open` lines. `None` when there is none.>
@@IF HAS_BROWSER_TEST@@
<A browser-test finding that the report's `## Browser test` section marks `fixed, not retested` is `- B<n> fixed in <short sha>, not retested: <gist> (<file:line>)`, never a plain `fixed` line.>
@@IFNOT MOD_DECISION_SHEET@@
<Each `browser test incomplete: <item>` and `browser test not retested: <finding> (<reason>)` line under the report's `## Open items` is one `open` line here too, as `- Browser test incomplete: <item>` or `- Browser test not retested: <finding>. Why: <reason>`. These lines are not questions: they never go under `## Needs you`.>
@@END@@
@@END@@

## Architecture
<a short tree from `git diff --name-status origin/<base>...HEAD`, grouped by folder, each file with `(new)`, `(changed)`, `(deleted)` or `(renamed from <old>)`. Leave out the plan file (also its move to `.plans/done/`) and the changelog entry. At most 30 lines: with more files, one line per folder with its counts (`src/invoices/ (3 new, 5 changed)`). Then one line each, only when there is one: new or changed endpoints, new or changed env values (the keys the diff adds to an env example or a config file), breaking changes (the plan's **Breaking changes** section).>
@@IF HAS_CONTRACTS@@
<only when the branch changes @@CONTRACT_SOURCE@@ (`git diff --stat origin/<base>...HEAD -- @@CONTRACT_SOURCE@@`): one line per added or changed endpoint, field, status code or error code, with "breaking" or "not breaking", and who consumes it>
@@END@@

Checks: all passed
<The line above is one of `Checks: all passed`, `Checks: none counted` (no check was counted, for example only a batched row), `Checks: <n> passed, <n> skipped: <names>`, `Checks: <n> failed: <names>` or `Checks: <n> failed: <names>; <n> skipped: <names>`, from the Step 3 checks, the verification table and the sheet's "Checked by machines" lines. A Fail row or a 🔴 line counts as failed; a ⏭ line and a `not available yet` row count as skipped, except `⏭ Browser test: none` for a plan whose Browser test section is `None` (no check was required). A `Test (full)` or `Test (end to end)` row that ends with `(suite-mark covers)` (Step 3) counts as skipped too. A row whose result starts with `batched` (the `Test (full)` row of Step 3) is not counted. A failure is never only inside the block below.>

<details>
<summary>Checks and details</summary>

### Plan
`.plans/done/<plan-file>` (or `.plans/<plan-file>` when it is not moved yet)

### Changes
<one line per commit: `<hash> <subject>`, from `git log --oneline origin/<base>..HEAD`>

### Verification
| Check | Result |
| --- | --- |
| <command> | <pass / fail / not available yet, with the counts; a reused or a skipped suite: the line of Step 3 (`(suite-mark)`, `(suite-mark covers)` or `(suite-mark scope)`); unattended, the `Test (full)` row is the batched row of Step 3, and a batched Timeline line of a Scoped gate (its reason `scope full exit 1: …` or `no Test (one file) command`) adds the row `Test (one file): skipped: <reason> (batched)`> |

### Code review
<the review rounds, the findings fixed and the findings deferred, from the report; "none" if none>
@@IF MOD_TEST_REVIEW@@

### Test review
<the `## Summary for the PR` section of the /test-review report, as it is; "not run" if it did not run>
@@END@@

### Merge conflicts resolved
<the Step 2 list, one line per file; leave the section out when there were none>
@@IF HAS_TICKETS@@

### Done when
<one line per row of the plan's **Done when** table, in its order: `<k>. <line> (#<ticket>): <Met / Partly / Not met>, <how it was checked, from the Step 4 table>. Evidence: <comment link from Step 4>`.>
@@END@@
@@IF MOD_DECISION_SHEET@@

<!-- decision-sheet:start v1 part=2 -->
<the sheet's other sections, as the sheet writes them: `## Decided by policy` with its `Decided in the plan:` items and its "Untick a line" line, then `## Checked by machines`. Leave out part 2 and its markers when no sheet was made.>
<!-- decision-sheet:end -->
@@END@@

</details>
```

Keep the blank line after `<summary>` and before `</details>`: GitHub renders Markdown inside the block only then.
@@IF MOD_CHANGELOG@@

The entry is the one source. Each step that writes this body again (the finish step, or a follow-up turn whose change makes the Summary wrong) copies the entry again, so an edit of the entry shows here.
@@END@@
@@IF MOD_DECISION_SHEET@@

The sheet file stays one block (`/decision-sheet` writes it). This step splits it: part 1 is its `## Needs you` section, part 2 is the rest (`## Decided by policy`, `## Checked by machines`). The numbers of the boxes stay as the sheet wrote them. Never move a box from one part to the other: the "Decision Sheet" check reads both parts. When the owner unticked a `## Decided by policy` box, part 1 says so under its `Status:` line, so the visible part shows why the check is red: one line `Unticked by you: <n>. <the text of the box before "Rule:"> (in Checks and details)` per unticked box. Never start that line with `- [`.
@@END@@
@@IF HAS_BROWSER_TEST@@

## Step 5.5 — Browser-test gate

Run it when the plan has a **Browser test** section that is not `None — <reason>`. It is a hard gate: the PR opens only when every row passes. Check each row against the evidence itself, never against an earlier summary.
@@IF HAS_TICKETS@@

| # | Pass when |
| --- | --- |
| a | The browser test ran on this branch: the pipeline report or the `/skill-3-test` output has its rounds and a report page link. |
| b | Each ticket on the plan's **Tickets** line has an evidence comment (read back in Step 4) with at least one Before and one After picture, and each picture link loads. |
| c | The `### Done when` section of the details block has a line for each row of the plan's **Done when** table, with its result and its ticket's comment link, and the PR body has no image line (`![`) and no `## Screens` section. |
| d | The links line (the last line of `## Summary`) names each ticket and links the report page of the browser test, in its `Report page:` part. |

A plan without a **Tickets** line has no comment to check: rows b and c do not apply, and the links line has only its `Report page:` part.

In a fast run (the report has `- **Lane**: fast`), row b needs one After picture per ticket and no Before picture.
@@END@@
@@IFNOT HAS_TICKETS@@

| # | Pass when |
| --- | --- |
| a | The browser test ran on this branch, with a report page: the pipeline report or the `/skill-3-test` output has its rounds and the report page link. |
| b | The links line (the last line of `## Summary`) links that report page, and the PR body has no `## Screens` section. |
@@END@@

"Skipped" is never a pass. A browser test that did not run fails the gate.

@@IF HAS_TICKETS@@
Any row fails → do not push, and do not open or update the PR. Unattended: status `BLOCKED — browser test (<reason>)`, for example `BLOCKED — browser test (#571 has no pictures)`, the failed rows under `## Diagnosis`, then end the session. Interactive: tell the owner which row failed and stop. Write the count in the report Timeline either way: "<k> of <n> tickets have pictures".
@@END@@
@@IFNOT HAS_TICKETS@@
Any row fails → do not push, and do not open or update the PR. Unattended: status `BLOCKED — browser test (<reason>)`, for example `BLOCKED — browser test (no report page)`, the failed rows under `## Diagnosis`, then end the session. Interactive: tell the owner which row failed and stop.
@@END@@
@@END@@

## Step 6 — Push and open the PR

Unattended: take the `pr:` line from a `ship.mjs preflight` output that you took after the checks of Step 3 (run it now when you have none). `pr: none` → create; `pr: <n> OPEN …` → edit; `pr: unknown (…)` → run `gh pr view --json number,url,state` yourself, as item 2 says.

0. Unattended, when the report has `- **Lane**: fast`: run `node .claude/scripts/lane-check.mjs diff --base origin/<base>` first, with the Timeline line `fast guard (final): exit <code> — <output>`. Exit 1 or 2 → do not push: the stop of `.claude/skills/skill-auto-pipeline/phase-fast.md` (**Last guard**).
1. `git push -u origin <current branch>`.
2. `gh pr create --draft --base <base> --title "<title>" --body-file <abs path to body>`. In a stacked run (the report has a `- **Final base**:` line), `--base` here is that final base, not `<base>`: the PR of a stacked run always goes to the final base. Interactive, in a worktree that started from an `auto/` branch, the owner passes the final base as `--base`, and the Summary starts with the Stacked on paragraph of Step 5, with `<base>` the `auto/` branch and `<n>` its open PR, so the dashboard's Merge guard sees the parent (the guard reads only a PR whose branch is `auto/<slug>` in the same repo; another branch name gets no hold). The title is a Conventional Commits subject for the whole change, for example `feat(orders): add the order export endpoint`. When the branch already has an open PR (`gh pr view --json number,url,state`), update its body instead: `gh pr edit <number> --body-file <abs path to body>`.
@@IF MOD_CHANGELOG@@
@@IFNOT CHANGELOG_NO_ENTRY_BODY@@
3. If Step 3.5 decided that no entry is necessary: `gh pr edit <number> --add-label no-changelog`.
@@END@@
@@IF CHANGELOG_NO_ENTRY_BODY@@
3. If Step 3.5 decided that no entry is necessary: the body file has the line `Changelog: none — <reason>` under `## Summary` (Step 5) before item 2 sends it.
@@END@@
@@END@@
4. Unattended: set the report status `PR OPEN — <url>` and add a line `PR: <url>` below it.
@@IF HAS_BOARD@@

## Step 6.5 — Board status

Step 6.5 does not edit the PR body: it runs after the PR opened, and a body rewrite then can undo a box that the owner ticked in between (`gh pr edit` replaces the whole body).

@@IF HAS_REVIEW_GATE@@
The board has a staging gate. A ticket moves to "@@BOARD_STATUS@@" only when the work of every "Done when" line is in a PR (this one, or merged PRs in this repo and in other repos). `/staging-review` moves it on to "@@BOARD_REVIEW_STATUS@@" when all its PRs are on the `@@STAGING_BRANCH@@` branch. QA works only on "@@BOARD_REVIEW_STATUS@@".

- `To be closed after staging QA: #<n>` tickets: set the Status to "@@BOARD_STATUS@@".
- `Refs #<n>` tickets: do not change the Status. A partial PR never moves a ticket to "@@BOARD_STATUS@@" or "@@BOARD_REVIEW_STATUS@@". When the ticket is in "@@BOARD_STATUS@@" or "@@BOARD_REVIEW_STATUS@@" now (an earlier PR moved it), write it in the report Timeline and in Step 7 (unattended also under Open items of the report): the owner decides.
- Never set "@@BOARD_REVIEW_STATUS@@" here.
@@END@@
@@IFNOT HAS_REVIEW_GATE@@
For every ticket of the PR body (both the `To be closed after staging QA: #<n>` and the `Refs #<n>` lines): set its Status to "@@BOARD_STATUS@@" on project @@BOARD_NUMBER@@ of `@@BOARD_OWNER@@`. The ticket stays open and "@@BOARD_STATUS@@" until QA checks it on staging and closes it.
@@END@@

1. `gh project field-list @@BOARD_NUMBER@@ --owner @@BOARD_OWNER@@ --format json`: find the id of the Status field and of its "@@BOARD_STATUS@@" option. Never hard-code these ids. No "@@BOARD_STATUS@@" option → do not change any Status; write it in the report Timeline and in Step 7 (unattended also under Open items of the report; the owner adds the column in the board UI).
2. `gh project view @@BOARD_NUMBER@@ --owner @@BOARD_OWNER@@ --format json`: take the project id and `items.totalCount`.
3. `gh project item-list @@BOARD_NUMBER@@ --owner @@BOARD_OWNER@@ --format json --limit 5000`. Count the items read: when the count is lower than `items.totalCount`, raise `--limit` above `items.totalCount` and read again. Never look for a ticket in a partial list. Then find the item of each ticket. No item → write it in the report Timeline and in Step 7 (unattended also under Open items of the report); do not add it.
4. For each ticket that gets the Status: `gh issue view <n> --json state`. When the state is `CLOSED` (for example an earlier PR closed it), reopen it: `gh issue reopen <n> --comment "Reopened: the work is in <PR url> and this ticket stays open until QA checks it on staging. Close it after the staging check."`. Unattended runs do this without asking. Write each reopened ticket in the report Timeline and in Step 7.
5. `gh project item-edit --id <item id> --project-id <project id> --field-id <field id> --single-select-option-id <option id>`.
6. Read it back with the item list (the same full read as item 3). A failure here does not stop the ship: write it in the report Timeline.
@@END@@

## Step 7 — Output

1. The commit titles of this step and the PR title.
2. The files left unstaged on purpose, each with the reason, or "none".
3. The resolved merge conflicts (the Step 2 list), or the stop case or failed gate that stopped the run, if any.
@@IF HAS_BOARD@@
   The tickets that Step 6.5 reopened, and each board note of Step 6.5 (a `Refs #<n>` ticket that an earlier PR moved, a missing Status option, a ticket with no board item), if any.
@@END@@
4. The last line is the PR link: `PR: <url>`.

## After the ship

The PR is open. Each later change that the owner asks for in this chat follows the follow-up rule of `AGENTS.md`, **Git**: commit it by path and push it to this branch without asking. Read `.claude/skills/skill-5-ship/follow-ups.md` and end each such turn with its closing steps. Never answer with `git add` or `git commit` commands for the owner to run.
