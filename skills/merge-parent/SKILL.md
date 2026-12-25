---
name: merge-parent
description: Merge the parent branch (the PR's base, usually develop) into the current branch, resolve the conflicts, check the result, commit the merge and push. Use when the user or the plans dashboard asks to "merge develop", "merge develop in", "merge main in", "update the branch", "bring the branch up to date", or "fix the PR conflicts", or invokes /merge-parent (formerly /update-branch).
argument-hint: "[parent branch, default: the open PR's base, else develop]"
allowed-tools: Bash(node *.claude/skills/merge-parent/merge-parent.mjs*), Bash(node *.claude-accounts/*/skills/merge-parent/merge-parent.mjs*), Bash(git *), Bash(gh *), Bash(npm *), Bash(pnpm *), Bash(yarn *), Bash(npx *), Bash(composer *), Bash(php *), Read, Edit, Write, Grep, Glob
---

Merge the parent branch into this branch, fix the conflicts and push: $ARGUMENTS

The user asked for this merge commit and this push by running the skill. That is the explicit request the global git rules need, for this merge only. Do not commit or push anything else.

`SCRIPT` is `merge-parent.mjs` in the folder of this file, written as a full path (`/Users/ana/.claude/skills/merge-parent/merge-parent.mjs`, not `~` or `$HOME`): the allow rules match that form, also in an account folder (`/Users/ana/.claude-accounts/a1/skills/merge-parent/merge-parent.mjs`). The script does every fixed step. You resolve only the conflicts and write the commit message of a merge that had conflicts.

## What the script does

`node SCRIPT [<parent>]`, from the branch's checkout:
- Stops on a detached HEAD, a branch that is the parent, a merge or rebase in progress, or uncommitted changes.
- Picks the parent: the argument, else the open PR's base, else `develop`, else the default branch.
- Fetches, fast-forwards to the remote branch (stops when it cannot), merges `origin/<parent>` with `--no-ff --no-commit`.
- Sets the version with the version rule of the dashboard's PR update (the branch's step on top of the parent's version, or keep the side that moved). A conflict of only the version lines is solved by that rule.
- When the project's `.claude/bootstrap.json` on the parent has `changelog.versionBy: "release"`, the release sets the version: when both sides moved it, the branch takes the parent's version (also a sprint branch, or a branch with no PR), and the version file is `changelog.versionFile`. A PR then needs a project changelog command that prints `PASS` and exits with 0, else there is no push. An answers file that cannot be read stops the run.
- Clean merge: commits with Git's merge message, checks that the PR is still open, runs the changelog check, pushes.
- The changelog check compares with `origin/<parent>`: `.claude/scripts/changelog-validate.mjs` gets `--base origin/<parent>` (and `--skip-required` with the `no-changelog` label); a project command from `changelog.d/AGENTS.md` or `AGENTS.md` gets `CHANGELOG_BASE_REF=origin/<parent>` (and `CHANGELOG_SKIP=true` with the label), as the changelog-gate workflow sets them.
- A sprint branch (`sprint/**`) or a branch with no PR gets no changelog check and no version step: it only takes in its parent, so the check always fails there. The version keeps the side that moved; when both moved, the branch keeps its own, or takes the parent's when the release sets the version.
- Submodules: after the fast-forward and after the merge, each submodule checkout moves to the pointer of the branch (`git submodule update`). The commit never stages a submodule that did not conflict, so git's merged pointer stays, also when the checkout cannot move.
- Prints `RESULT: pushed | up-to-date | conflicts | stopped`. Exit 0 done, 2 conflicts left for you, 1 stop.

`node SCRIPT --finish -m "<message>"`: after you resolved the conflicts. It sets the version, checks that no conflict markers are left, stages the tracked changes (`git add -u`; a submodule only while it is still unmerged), commits with your message, then checks the PR state, runs the changelog check and pushes.

## Steps

1. Run `node SCRIPT $ARGUMENTS` (no argument when `$ARGUMENTS` is empty). Run each script call alone: no `;`, `&&`, pipe or `echo` in the same command, because a compound command stops for a permission prompt. The tool result shows the exit code and the `RESULT:` line.
2. Exit 0: go to the Report.
3. Exit 1 (`STOP:`): do not work around it. Report the reason as printed. Never force-push, rebase, reset or stash, and never `git merge --abort` unless the user asks.
4. Exit 2: resolve the listed files (next section), run the checks, then `node SCRIPT --finish -m "<message>"`. A new file that you made for the merge: `git add` it first.
5. When `--finish` stops on a check that you can fix (conflict markers, a version you can write), fix it and run `--finish` again. Any other stop: report it.

## Resolve the conflicts

- Never resolve a file by taking one whole side (`git checkout --ours/--theirs`, pasting a file). Find what each side changed against the merge base and keep both changes:
  - `git log --oneline MERGE_HEAD...HEAD -- <file>`: the commits of each side.
  - `git diff $(git merge-base HEAD MERGE_HEAD) MERGE_HEAD -- <file>`: what the parent changed.
  - `git diff $(git merge-base HEAD MERGE_HEAD) HEAD -- <file>`: what this branch changed.
- Typical cases: both sides added different things (keep both, in the file's order); the parent renamed or moved something this branch uses (apply this branch's change to the new name or place); the parent deleted a file this branch edits (find where the code went with `git log --follow --diff-filter=D MERGE_HEAD -- <file>` and move the change there); generated files (run the generator).
- The version file (the script marks it): the version line takes the parent's value. `--finish` sets the final value. Keep every other change of the file.
- Lockfiles (`package-lock.json`, `pnpm-lock.yaml`, `yarn.lock`, `composer.lock`), after all other files: take the parent's version, then run the package manager's install.
- Keep each file's format byte for byte (indentation, key order, trailing newline).
- Both sides changed the same behavior in ways that do not fit together (the parent made a field required, this branch removed it): stop and leave the merge open. Explain in a chat message what each side wanted, one example with real values, the options and your recommendation.

## Check before --finish

- Search for code that the parent changed and this branch uses outside the conflict files (a renamed function, a changed signature, a removed export). The script printed what came in (`git diff --stat`).
- Run the project's checks scoped to the conflict files (typecheck, lint, their tests), with the commands the repo defines. A check that also fails on `origin/<parent>` alone is not from this merge: report it, do not fix it.
- "Tests pass" needs a command you ran in this session. Temporary files go in the session scratchpad.

## Commit message (merge with conflicts)

Conventional Commits, no AI attribution: `chore: merge <parent> into <branch>`, then one line per conflict file that says how both sides were kept. Example: `chore: merge develop into auto/invoice-export` + `- routes.ts: kept develop's /health route and this branch's /export route`.

## Report

Keep it short:
- TLDR: `Merged develop (12 commits) into auto/invoice-export, 3 conflicts fixed, pushed as a1b2c3d.`
- One line per conflict file: what each side changed and how you combined them.
- The `version:` line and the `changelog check` lines as the script printed them.
- Checks you ran and their result. Failures that also exist on the parent.
- Anything the user must look at by hand.
