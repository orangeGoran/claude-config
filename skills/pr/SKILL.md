---
name: pr
description: Create a pull request from a source branch into a destination branch
disable-model-invocation: true
allowed-tools: Bash(node *.claude/skills/pr/release-start.mjs*), Bash(node *.claude-accounts/*/skills/pr/release-start.mjs*), Bash(git *), Bash(gh *), AskUserQuestion
argument-hint: "[source-branch] [destination-branch]"
---

Create a pull request from a source branch into a destination branch.

Arguments: `$ARGUMENTS`. Read them like this:

- **Two arguments** → first is the source branch, second is the destination branch.
- **One argument** → it is the destination branch; the source is the current branch.
- **No arguments** → ask the user to pick both branches (see below).

### Picking branches when no arguments are given

1. `git fetch origin --prune`, then gather candidates:
   - Current branch: `git branch --show-current`
   - Default branch: `gh repo view --json defaultBranchRef -q .defaultBranchRef.name`
   - Recently updated remote branches: `git for-each-ref --sort=-committerdate --count=10 --format='%(refname:short)' refs/remotes/origin` (drop `origin/HEAD` and strip the `origin/` prefix)

2. Ask both questions in a single `AskUserQuestion` call (2–4 options each; the tool adds a free-text "Other" option automatically, so the user can always type a branch name):
   - **Source** — first option: the current branch, labeled "(Recommended)". Fill the rest with the most recently updated remote branches.
   - **Destination** — first option: `develop` if it exists on origin, otherwise the default branch, labeled "(Recommended)". Fill the rest with other long-lived branches that exist on origin (e.g. `main`, `master`, `staging`, `release/*`), then recent branches.
   - Never offer the same branch as both the recommended source and recommended destination.
   - Each option's description says when it was last updated (e.g. "updated 2 hours ago").

Before doing anything else, state the resolved pair in one line, e.g. `PR: feature/login → develop`.

## Steps

1. **Normalize both names**: strip any leading `origin/` so you have bare branch names (`<source>`, `<destination>`). If they are the same branch, STOP and tell the user.

2. **Pick the source ref**:
   - If `<source>` is the current branch → use `HEAD` as `<source-ref>` (includes local, unpushed commits).
   - Otherwise → use `origin/<source>` as `<source-ref>`. If it doesn't exist on origin, STOP and tell the user to push it first.

3. **`git fetch origin <destination> <source>`** (drop `<source>` if it has never been pushed) — local `origin/*` refs may be stale. Skipping this makes the range include commits already merged, producing a wrong PR with an inflated commit count. Non-negotiable. Always compare against `origin/<destination>`, never the local branch.

4. **Release step, only when `<destination>` is `staging`**: run `node SCRIPT <source>` alone, with a timeout of 10 minutes. See "The release step" below for `SCRIPT` and for what each result means. Skip this step for each other destination.

5. **Sanity-check the range** before drafting anything:
   - `git rev-list --count origin/<destination>..<source-ref>` — record this number.
   - If it is 0, STOP: there is nothing to merge.
   - If it looks surprisingly large (e.g. >15 for a feature branch), STOP and ask the user before continuing. A bloated range usually means the wrong destination branch. Do not ask after `RESULT: ready` when `<source>` is the printed `base:`: a release has many commits.

6. Run these in parallel:
   - `git status` (never use `-uall`) — only when the source is the current branch
   - `git diff --stat origin/<destination>..<source-ref>`
   - `git log --oneline --reverse origin/<destination>..<source-ref>`

7. Analyze ALL commits in the range (not just the latest) and draft:
   - **Title**: under 70 chars, conventional commit style matching the repo pattern
   - **Body**: use the template below

8. If the source is the current branch, push it if needed (`git push -u origin <source>`). Never push a branch you are not on. After `RESULT: ready`, do not push; instead, run `git ls-remote origin refs/heads/<source>` just before the next command: it must give the printed commit, else STOP and tell the user to run `/pr` again. Then create the PR:

```
gh pr create --base <destination> --head <source> --title "<title>" --body "$(cat <<'EOF'
## Summary
<1-3 bullet points>

## Breaking changes
<list breaking changes, or remove section if none>

## Test plan
- [ ] <bulleted checklist>
EOF
)"
```

## The release step

`SCRIPT` is `release-start.mjs` in the folder of this file, written as a full path (`/Users/ana/.claude/skills/pr/release-start.mjs`, not `~` or `$HOME`): the allow rules match that form, also in an account folder (`/Users/ana/.claude-accounts/a1/skills/pr/release-start.mjs`). It checks the version of the release in a temporary clone and changes nothing in the checkout. When the version is wrong on the release base (`develop`, else the default branch), it prints the right version and changes nothing. Only after the user says yes, a second run with `--set-version` pushes one commit to the release base that changes only the version in `package.json`.

Read the exit code and the `RESULT:` line:

- **Exit 0, `RESULT: not-active`**: the project has no `changelog:release`. Go on with the next step.
- **Exit 0, `RESULT: ready`**: the version is right. Go on, with the printed `commit:` as `<source-ref>`, and do not push the source: the script checked the branch on origin, not local commits. After a run with `--set-version`, first run `git fetch origin <source>`, because the commit is new, and tell the user that a local `<source>` needs a `git pull`. When a local branch `<source>` exists, `git rev-list --count <commit>..refs/heads/<source>` gives the local commits that origin does not have; when it is not 0, say how many are not in the release.
- **Exit 3, `RESULT: version-wrong`**: nothing changed on origin. Take the two versions from the line `version: <old> -> <new>` and ask with `AskUserQuestion`: "`<source>` has version <old>, but this release must be <new>. Push the new version directly to `<source>`?" Yes → run `node SCRIPT <source> --set-version <new>`, with the same timeout, and read its result with this list. No, or no answer → STOP and make no promotion PR. Never use `--set-version` without this yes.
- **Exit 2, `RESULT: version-pr`**: origin refused the direct push (for example a protected branch), so the script opened or updated a PR with the same change. STOP and make no promotion PR. Give the reason, the link of the version PR and the next steps: merge it, then run `/pr <source> staging` again.
- **Exit 1, `RESULT: stopped`**: STOP and give the reason as printed. Do not work around it, and never set the version by hand.
- **No `RESULT:` line** (a timeout or a crash): STOP and make no promotion PR. Say that, after a yes, the new version can be on `<source>` or in a version PR already, and that a new run finds it.

### The contract of `changelog:release`

A project turns the release step on with the package script `changelog:release` in its root `package.json`:

- With no argument, it writes the calculated version into the root `package.json`: only the `version` line changes, and no other tracked file.
- With `--check`, it writes nothing.
- Exit 0: the version is right, was written, or nothing is unreleased. Exit 1: the version is wrong, or an entry is not valid. Another code: an error.
- It fetches what it needs to know the published releases. It runs in a clone with one branch, one commit and no tags, with the submodules at the commits of the branch, after an install with no lifecycle scripts (`pnpm` or `npm`, by the lockfile).

## Rules

- Never include "Generated with Claude Code" or any AI attribution in the PR body.
- Return the PR URL when done.
