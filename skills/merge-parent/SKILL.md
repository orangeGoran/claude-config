---
name: merge-parent
description: Merge the parent branch (the PR's base, usually develop) into the current branch, resolve the conflicts, check the result, commit the merge and push. Use when the user or the plans dashboard asks to "merge develop", "merge develop in", "merge main in", "update the branch", "bring the branch up to date", or "fix the PR conflicts", or invokes /merge-parent (formerly /update-branch).
argument-hint: "[parent branch, default: the open PR's base, else develop]"
allowed-tools: Bash(git *), Bash(gh *), Bash(npm *), Bash(pnpm *), Bash(yarn *), Bash(npx *), Bash(composer *), Bash(php *), Bash(node .claude/scripts/changelog-validate.mjs*), Read, Edit, Write, Grep, Glob
---

Merge the parent branch into this branch, fix the conflicts and push: $ARGUMENTS

The user asked for this merge commit and this push by running the skill. That is the explicit request the global git rules need, for this merge only. Do not commit or push anything else.

## Hard rules

- Never force-push, never rebase, never `git reset`, never `git stash`. The result is one normal merge commit on top of the branch.
- Never resolve a file by taking one whole side (`git checkout --ours/--theirs`, pasting a file). Find what each side changed against the merge base and keep both changes. Exception: lockfiles and generated files, see Step 3.
- Keep each file's existing format byte for byte (indentation, key order, trailing newline, minified JSON stays one line).
- Verify before you claim. "Tests pass" or "no other caller" needs a command you ran in this session.
- Put temporary files in the session scratchpad, never in the repo.
- zsh: quote globs and refs with special characters.

## Step 1: check that the branch can take a merge

Run in parallel:
- `git branch --show-current`
- `git status --short`
- `gh pr view --json number,baseRefName,headRefName,url,labels` (an error that says no pull request was found means the branch has no PR)

Stop and tell the user when:
- HEAD is detached, or the branch is the parent itself (for example `develop` into `develop`).
- A merge or rebase is already in progress (`git status` says so). Ask if they want you to continue that one.
- The working tree has uncommitted changes. List them. Do not stash. The user commits or discards them first.

Pick the parent branch, first match wins:
1. The argument, without a leading `origin/`.
2. The open PR's `baseRefName`.
3. `develop` when `origin/develop` exists, else the repo's default branch (`gh repo view --json defaultBranchRef -q .defaultBranchRef.name`).

Say it in one line before you continue, for example: `Update: develop → auto/2026-11-03-invoice-export`.

## Step 2: fetch and merge

1. `git fetch origin <parent> <branch>` (drop `<branch>` when it has no remote yet).
2. When the remote branch has commits that are not local (`git rev-list --count HEAD..origin/<branch>` > 0), merge them first with `git merge --ff-only origin/<branch>`. If that fails, stop: the branch moved somewhere else and the user must decide. Show the two commit lists (`git log --oneline origin/<branch>..HEAD` and `git log --oneline HEAD..origin/<branch>`).
3. `git rev-list --count HEAD..origin/<parent>`. When it is 0, say "Already up to date with <parent>" and skip to Step 5 item 2 (the PR-state check and the changelog check, then push only if the branch is ahead of its remote).
4. `git merge --no-ff --no-commit origin/<parent>`. With `--no-commit` also a clean merge stays open, so the version edit of Step 3a and the merge are one commit.
5. Run Step 2a. No conflicts: go to Step 3a (Step 4 when Step 2a found no version file). Conflicts: Step 3.

## Step 2a: the version file

Find the project's version file before you touch a conflict, so Step 3 knows whether a conflict file is the version file.

1. `git show origin/<parent>:.claude/scripts/changelog-validate.mjs` and find its `const VERSION_FILE = '<path>'` line.
   - An empty value (`''`): the project raises no version. There is no version file: the normal conflict rules apply to every file, and Step 3a is skipped.
   - The error says that the path is not in the parent's tree ("does not exist" or "exists on disk, but not in"), or the file has no such line: the version file is `package.json` at the root.
   - Any other `git show` error: stop and report it. Leave the merge uncommitted.
2. Stop and report (stop case 1 of Step 3a) when the path has `..`, starts with `/`, or has a character outside `A-Z a-z 0-9 . _ / -`, or when its file name is not `package.json` (for example `pyproject.toml`: there is no safe generic edit for other formats).
3. The lock file is `package-lock.json` at the repo root (npm keeps the workspace versions there). Its version fields: top-level `version` and `packages[""].version` for a root `package.json`; `packages["<dir>"].version` for `<dir>/package.json`.

## Step 3: resolve the conflicts

`git diff --name-only --diff-filter=U` lists the files. Work in four passes over all of them, not one file at a time (the list names `package-lock.json` before `package.json`, and the lockfile install needs a `package.json` with no markers).

**Pass 1: every conflict file except the lockfiles.** For each one:

1. Read the conflict and the history of both sides:
   - `git log --oneline --format='%h %s' MERGE_HEAD...HEAD -- <file>` shows which commits touched it on each side.
   - `git diff $(git merge-base HEAD MERGE_HEAD) MERGE_HEAD -- <file>` shows what the parent changed.
   - `git diff $(git merge-base HEAD MERGE_HEAD) HEAD -- <file>` shows what this branch changed.
2. Write a result that keeps both intents. Typical cases:
   - Both sides added different things (imports, routes, enum members, translations, tests): keep both, in the file's order.
   - The parent renamed or moved something that this branch uses: apply this branch's change to the new name or place.
   - The parent deleted a file that this branch edits: find where the code went (`git log --follow --diff-filter=D MERGE_HEAD -- <file>`) and move this branch's change there.
   - Generated files (OpenAPI clients, built assets): run the generator instead of editing.
   - The version file of Step 2a: the version line takes the parent's value for now (Step 3a sets the final value). Every other change follows the rules above, also a change in the same conflict hunk as the version line (keep both). When the file is one line (minified JSON) or the two sides cannot be separated, stop and report: that is a real conflict.

**Pass 2: the lockfiles** (`package-lock.json`, `pnpm-lock.yaml`, `yarn.lock`, `composer.lock`). Take the parent's version, then run the package manager's install so it adds this branch's dependencies again.

**Pass 3: Step 3a**, once (skipped when Step 2a found no version file).

**Pass 4: the marker check.** `grep -n '^<<<<<<<\|^=======$\|^>>>>>>>' <file>` returns nothing for every conflict file. Then Step 4.

Stop and ask when both sides changed the same behavior in ways that do not fit together (for example, the parent made a field required and this branch removed it, or both sides changed the same key to different values). Leave the merge in progress, do not commit. Explain the choice in a chat message: what each side wanted, one example with real values, the options, and your recommendation.

## Step 3a: the version

Runs as pass 3 of Step 3, or right after Step 2a for a clean merge. Skipped when Step 2a found no version file. Never ask the owner in the keep and step cases: the rule decides.

1. Read the version (the `version` field of the version file) on three sides:
   - the merge base: `git merge-base HEAD MERGE_HEAD`, then `git show <hash>:<file>`;
   - this branch before the merge: `git show HEAD:<file>`;
   - the parent: `git show MERGE_HEAD:<file>`.
   A missing file or a missing field is "none". A file that does not parse as JSON is a stop.
2. Take the first case that matches:
   1. Stop: the `VERSION_FILE` path fails the path rule, or the version file is not a `package.json` (Step 2a).
   2. Stop: the version file does not parse as JSON on one of the three sides.
   3. Keep: the branch has no version, or the branch made no step (branch equals merge base), or the parent did not move (parent equals merge base; both may be none).
   4. Stop: the parent has no version while the merge base has one.
   5. Stop: a value is not `x.y.z` (also a merge base with no version while both sides have one), or the branch lowered the version.
   6. Step: the parent's version plus the branch's step kind (major, minor or patch, from the merge base to the branch). A major step sets minor and patch to 0; a minor step sets patch to 0.
3. Examples (merge base / branch / parent → result):
   - `1.4.0` / `1.5.0` / `1.5.0` → `1.6.0` (minor step on top of the parent).
   - `1.5.0` / `1.6.0` / `1.6.0` → `1.7.0`.
   - `1.4.0` / `1.4.1` / `1.5.0` → `1.5.1` (patch step on top of the parent).
   - `1.4.0` / `1.3.0` / `1.4.0` → keep by case 3 (the parent did not move), before case 5 sees the lower version.
4. **Keep: take the side that moved, also with a conflict, and never invent a value.** The branch has no version or made no step: the parent's value. The parent did not move: the branch's value. When that value exists, write it into the version file and into the lock fields that exist, also when they had a conflict. When it is none (the parent removed the field, or both sides have none), write nothing: the merge result stays as git made it. A branch that adds the first version (merge base and parent have none) keeps it.
5. **Step: write the new version** into the version file and into the lock fields that exist.
6. **How to write.** Use Edit: only the quoted value changes, the rest of the file stays byte for byte. In `package-lock.json`, set only the version fields of Step 2a item 3 that exist; never add or delete a field. Each written file must parse as JSON.
7. **Stop: a report, not a question.** Leave the merge uncommitted (as for a conflict you cannot resolve). Say what you found (the three values and the case) and the one edit that sets the version by hand, for example "set `version` in `package.json` to the value you want, then run `/merge-parent` again after `git merge --abort`, or commit the merge yourself".
8. Exit: after a clean merge go to Step 4. After a conflict merge go to pass 4 of Step 3 (the marker check), then Step 4.

## Step 4: check the result

1. Search for code that the parent changed and this branch uses outside the conflict files. A clean text merge can still break: a renamed function, a changed signature, a removed export. `git diff --stat HEAD...MERGE_HEAD` shows what came in.
2. Run the project's checks, scoped to the touched area. Use what the repo defines (`package.json` scripts, `composer.json`, the project CLAUDE.md): typecheck, lint, and the tests for the conflict files and the files this branch changed. Do not run the full suite unless the repo has no way to scope it.
3. If a check fails because of the merge, fix it. If it also fails on `origin/<parent>` alone, it is not from this merge: report it and do not fix it. (The changelog check follows Step 5 item 3, not this item.)

## Step 5: commit and push

1. `git add` only the files the merge touched, also the version file and the lock file when Step 3a changed them, then `git commit --no-edit` (keeps Git's merge message; no AI attribution). Never amend it.
2. When the branch has a PR, run `gh pr view --json state --jq .state` right before each push of this skill. `MERGED` or `CLOSED`: do not push. Say that the PR is merged or closed and that a push would make the deleted branch again. No PR, or `OPEN`: continue.
3. **The changelog check**, before every push of this skill (also the push of the "Already up to date" path of Step 2 item 3). The command, first match wins:
   - `.claude/scripts/changelog-validate.mjs` exists: `node .claude/scripts/changelog-validate.mjs --base origin/<parent>`. Add `--skip-required` only when the PR has the `no-changelog` label (Step 1 `labels`; no PR means no labels).
   - Else the command that `changelog.d/AGENTS.md` names (its "must print PASS" line).
   - Else the root AGENTS.md **Commands** row whose name has "changelog", as written.
   - No command: the report says "changelog check: not available", and you push.
   Judge the result by its `PASS` line and its `x` lines, not by the exit code. Run it once. Read every `x` line: push only when each line is one that says "push" below; one line that says "do not push" stops the push, also next to a missing-entry line.
   - `PASS`: push.
   - The command does not start, or prints neither `PASS` nor an `x` line (for example a Node error on stderr): do not push. Report the output; the check did not run.
   - "The branch adds no file under changelog.d/": the branch's own gap, not the merge's. Report it and push.
   - A version line ("the version is still <v>", "is not one step", "has no version"): in a keep case it is expected (the branch has not raised its version yet; its own ship step does that), so report it and push. In a step case Step 3a wrote the value, so the line means a wrong value: do not push.
   - A version line on the "Already up to date" path (no merge in this run, so Step 3a did not run): look for an unpushed merge of the parent, `git log --merges --format=%H HEAD --not --remotes=origin` (for example the merge commit of an earlier run that this check stopped). None: treat it as a keep case. For each merge it lists, find the version file with Step 2a items 1 and 2 (read `<merge>^2:.claude/scripts/changelog-validate.mjs` in place of `origin/<parent>:…`; a stop there is a stop here), then run the cases of Step 3a item 2 on that commit (merge base `git merge-base <merge>^1 <merge>^2`, branch `<merge>^1`, parent `<merge>^2`). A step case: do not push, the version of that merge is still wrong. Only keep cases: treat it as a keep case.
   - Any other `x` line (for example an entry file of the parent that does not parse): do not push. Report it with the output and the one fix. The merge commit stays local.
   Never invent a version step to make the check pass.
4. `git push` (use `git push -u origin HEAD` when the branch has no upstream). Never `--force`.
5. If the push is refused because the remote moved, stop. The branch has a local merge commit, so the `--ff-only` merge of Step 2 item 2 fails. Tell the user that the remote branch moved, with the two commit lists (`git log --oneline origin/<branch>..HEAD` and `git log --oneline HEAD..origin/<branch>`). Do not force.

## Report

Keep it short:
- TLDR: `Merged develop (12 commits) into auto/2026-11-03-invoice-export, 3 conflicts fixed, pushed as a1b2c3d.`
- One line per conflict file: what each side changed and how you combined them.
- The version: `version <before> -> <after> (<why>)`, for example `version 1.5.0 -> 1.6.0 (this branch's minor step on top of develop)`; or `version: kept <v>`; or `version: none on either side`; or the stop reason.
- The changelog check: its result (`PASS`, the `x` lines, or "not available").
- Checks you ran and their result. Failures that also exist on the parent.
- Anything the user must look at by hand.
