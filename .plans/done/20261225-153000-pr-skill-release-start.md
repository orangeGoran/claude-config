# Plan: `/pr <source> staging` starts a release

- **Base**: main
- **Parent**: `.plans/20261225-142702-version-per-release-parent.md`
- **Lane**: full (R6 risky path: skills/pr/release-start.mjs)

## Goal

In a project that sets its version once per release, `/pr develop staging` first checks the version. When the version is wrong, the skill opens a PR to `develop` that changes only `package.json`, and stops. When the version is right, it opens the promotion PR as today. Each other destination works as today. A project with no such version rule also works as today, except for the new stops under Breaking changes.

Example: `develop` is on `1.4.0`, and one new feature is not released.

1. Ana runs `/pr develop staging`. The project's command calculates `1.5.0`. The skill opens the PR "chore(release): set the version to 1.5.0" to `develop`, and stops.
2. Ana merges it and waits for a green CI on `develop`.
3. Ana runs `/pr develop staging` again. The version is right, so the skill opens the promotion PR to `staging`.

## Context

- Parent plan sections: child plan 2 of the parent plan, and its decisions.
- Child plan 1 runs at the same time. The two plans change no common file, and this plan does not need the code of plan 1.
- Decisions taken for this plan:
  - **A script does the fixed steps, and the skill only calls it.** Reason: `skills/merge-parent/` works this way, and a script can have tests.
  - **The feature is active only for the destination `staging`, and only when the root `package.json` of `origin/<source>` has the package script `changelog:release`.** Reason: this is the parent plan's scope. No setting is necessary.
  - **The project's command calculates the version.** The skill knows no version rule. Reason: one rule must decide in the gate, the release and the deploy.
  - **The work happens in a shallow clone in a temporary folder.** Reason: the owner's checkout can be on another branch or have edits. The script deletes the clone at the end.
  - **An old version PR is updated with a commit of two parents** (the old tip of its branch and the tip of the source), with the files of the source and the new version. Reason: it is a normal push and never a force push, it has no conflicts, and it needs no history, so a shallow clone is enough. An end-to-end test proves that the PR diff is only `package.json`.
  - **Only the release base branch gets a version PR.** It is `develop`, or the default branch when origin has no `develop`, as in `/merge-parent`. From another source, the script only checks. Reason: a version PR to `develop` is not in that source. The parent plan has this decision.
  - **One commit is checked and promoted.** The script checks the commit that `/pr` fetched, and stops when the branch on origin moved. Reason: a check of another commit proves nothing. A move in the last seconds, while the PR is made, stays possible; the project's own check at the deploy covers it.
  - **An unpushed source works as today in a project with no `changelog:release`.** In an active project the script stops and says to push it first.
- Open decisions this plan does not take: none.
- Old data: none. A project with no `changelog:release` gets only the new stops under Breaking changes.
- Known limits: the version is in the root `package.json`; a version field in `package-lock.json` is not updated. The commit is not signed, because `git commit-tree` does not read `commit.gpgsign`. The package manager is pnpm or npm, found by the lockfile; a project with a yarn or bun lockfile gets a stop with the reason.

## Decisions taken for the owner

- How a wrong version is set: ask, then push (the skill shows the old and the new version; after a yes it pushes the version commit directly to `develop` and opens the promotion PR in the same run; a version PR is only the fallback when origin refuses the push), from the owner's answer in the plan chat. Decided by the owner.

## Hard rules

- **Restart after dashboard changes:** not touched.
- **No npm dependencies:** Node built-ins only.
- **Public repo: no private data:** only made-up versions, names and branches.
- **Global rules affect every project:** `/pr` is a global skill. A project with no `changelog:release`, and each destination other than `staging`, works as today. Tests check the first, and the skill text calls the script only for `staging`.
- **Never stop processes by name:** not touched.
- **Tests for logic changes:** see Tests.
- **Docs: current state only:** the skill text describes what it does now.

## Contracts

The package script `changelog:release` of a project, which `skills/pr/SKILL.md` documents:

- With no argument: it writes the calculated version into the root `package.json`, and changes no other tracked file.
- With `--check`: it writes nothing.
- Exit 0: the version is right, was written, or nothing is unreleased. Exit 1: the version is wrong, or an entry is not valid. Another code: an error.
- Only the `version` line of `package.json` changes.
- It fetches what it needs to know the published releases. It runs in a clone with one branch, one commit and no tags, with the submodules at the commits of the branch, and after an install with no lifecycle scripts.

## Reference implementation

- Mirror: `skills/merge-parent/merge-parent.mjs` → `skills/pr/release-start.mjs` (`run()`, `stop()`, `must()`, `say()`, the `RESULT:` line); `test/merge-parent-script.test.mjs` → `test/pr-release-start-script.test.mjs`; `test/merge-parent-skill.test.mjs` → `test/pr-skill.test.mjs`.
- Deviations: the script works in its own clone and not in the checkout, because it must not touch the owner's files. It copies the small helpers, because `merge-parent.mjs` exports nothing and runs when it is loaded. Its `run()` uses the async `spawn()` and keeps the running child, as `.claude/scripts/revert-checks.mjs` does, because `spawnSync()` blocks the signal handlers. It starts each child with `detached: true` and stops the process group, because `pnpm` and `npm` start the command as a child of their own.

## Affected files

- `skills/pr/release-start.mjs` — new: the check, the version PR and its update
- `skills/pr/SKILL.md` — modified: the release step for `staging`, and the allow rules of the script
- `README.md` — modified: the `/pr` row of the skills table
- `test/pr-release-start-script.test.mjs` — new: end-to-end tests with a fake `gh`
- `test/pr-skill.test.mjs` — new: text checks of the skill
- `changelog.d/<YYYYMMDD>-pr-skill-release-start.yaml` — new: the entry

## Wiring & registration

`skills/pr/` is linked into the user's skills folder as a whole, so a new file in it needs no setup. `SKILL.md` names the script as `SCRIPT`, a full path, as `skills/merge-parent/SKILL.md` does. Its `allowed-tools` gets `Bash(node *.claude/skills/pr/release-start.mjs*)` and `Bash(node *.claude-accounts/*/skills/pr/release-start.mjs*)`.

## Breaking changes

Only for the destination `staging`:

- A project with no `changelog:release` gets one more `git ls-remote` and one more local file read. A root `package.json` that does not parse, an origin that cannot be reached, or a source that moved on origin since the fetch, stops `/pr`.
- An active project promotes the commit on origin. Local commits of the source are not pushed, and the skill says how many are left out.

## Steps

1. **Script: start.** `node release-start.mjs <source>`, run in the project's checkout after the fetch of `/pr`. Strip a leading `origin/`. The script only reads the checkout: it makes no fetch, no commit and no change of a ref there. Read `package.json` at `origin/<source>`, or at `refs/heads/<source>` when origin has no such branch (`git ls-remote --exit-code origin refs/heads/<source>`: 0 is there, 2 is not there, another code stops; always the full ref name, because a short name also matches `team/<source>`).
   - The commit of the source on origin (from `git ls-remote`) is not `origin/<source>` in the checkout: stop, the branch moved, run `/pr` again. This comes before `not-active`, because the new commit can add the command.
   - `git ls-tree` works and does not list the file, or it has no `scripts["changelog:release"]`: print `RESULT: not-active` and exit 0.
   - A failed `git ls-tree`, a failed read, or a file that is not a JSON object, stops.
   - The script is there, but the source is not on origin: stop, and say to push it first.
   - Then find the release base: `develop` when `git ls-remote --exit-code` finds it on origin (2 is "not there", another code stops), else the default branch from the `HEAD` line of `git ls-remote --symref origin HEAD`. Print `base: <name>`.
2. **Script: the clone.** Make a folder with `mkdtempSync()` in `os.tmpdir()`. Clone the URL of `origin` with `--depth 1 --single-branch --no-tags --branch <source>`; a relative path is resolved against the checkout. When git fails, the stop shows git's reason (a setting that is only in the checkout's config, for example `core.sshCommand`, is not in the clone). Its `HEAD` must be the commit of `origin/<source>` in the checkout, else stop: the branch moved, run `/pr` again. Then `git submodule update --init --depth 1` when `.gitmodules` is there. Delete the folder in a `finally`. On SIGINT, SIGTERM and SIGHUP: send SIGTERM to the process group of the running child, wait until the group is gone (at most 5 seconds; `process.kill(-pid, 0)` tells it), send SIGKILL to the group when it is still there, also when its first process ended, delete the folder, start no other command, and exit 1. When a branch is pushed already, the message names it.
3. **Script: the install.** With `pnpm-lock.yaml`: `pnpm install --frozen-lockfile --ignore-scripts`. With `package-lock.json`: `npm ci --ignore-scripts`. With a yarn or bun lockfile: stop. With no lockfile: no install, and npm runs the command. A failed install stops with the last lines of its output.
4. **Script: the check.** Run the command with `--check` (`pnpm run changelog:release --check`, or `npm run changelog:release -- --check`) and print its output.
   - Exit 0: look at the source on origin again with `git ls-remote`; when it moved, stop. Else print `commit: <full id>` and `RESULT: ready`, and exit 0.
   - Exit 1 and `<source>` is not the release base: stop, and say to prepare the release from the release base first.
   - Exit 1 and `<source>` is the release base: go to step 5.
   - Another code, or no code: stop with the output.
5. **Script: the new version.** Run the command with no argument. A code other than 0 stops with the output (for example an entry that is not valid). Then `git status --porcelain --untracked-files=no --ignore-submodules=dirty` must list only `package.json`. The new version is x.y.z (`parseVersion()`), and the new file is, byte for byte, the result of `setVersion(<old text>, <new version>, [[]])`. Both functions come from `apps/dashboard/core/pr-update.mjs`, as in `merge-parent.mjs`. So a command that also changes the format is refused. The versions differ, and a second `--check` gives 0. After that check, the status and the bytes must still be the same. Else stop with the reason.
6. **Script: the version PR.** `gh` runs in the clone, with `GH_REPO` removed from its environment. The clone has only the remote `origin`, so the push and the PR always go to the same repo. The branch is `release/version-<version>`. Before the push, look at the source on origin again; when it moved, stop. Find the open PRs with `gh pr list --base <base> --state open --limit 1000 --json number,url,title,headRefName,isCrossRepository,files`; 1000 results mean that the list can be cut, so stop. Keep the ones of this repo whose branch starts with `release/version-`.
   - **None:** commit on the tip of the source, push the new branch and create the PR with `gh pr create --base <base> --head <branch> --title <title> --body <body>`. When the branch is on origin already, fetch its tip with `--depth 1`: the same tree as the new commit, and the tip of the source as its only parent (read with `git cat-file commit <id>`, because other commands hide the parents in a shallow clone), mean that an earlier run pushed it and the PR step failed, so only create the PR. Anything else: stop, name the branch, and say to delete it or to open its PR again.
   - **One:** its `files` must be only `package.json`, else stop and give the link. Fetch the tip of its branch with `--depth 1`. When the blob id of its `package.json` is the blob id of the new file (`git rev-parse <commit>:package.json` and `git hash-object -w --path package.json package.json`, so line-end settings do not matter): no commit. Else (an old version, another changed line, or a base that changed the file since, which is the only way to a conflict): make the commit of two parents. Its tree is the source plus the new version, so the PR is exact again. Just before the push, `gh pr view <number> --json state,headRefOid` must give `OPEN` and the fetched tip, else stop: a push would make a deleted branch again. With no commit, make the same check before the result, so a closed PR is never given as open. In both cases, set the title and the body with `gh pr edit` when the title is not the title of the new version. So a run after a failed edit repairs the text.
   - **More than one:** stop and list the links.
   - Each time that a PR is there at the end: print its link, `RESULT: version-pr`, and exit 2.
   - Two runs at the same time: the second push of the same branch is refused, and that run stops.
7. **Script: the commit and the text.** Make the commit with `git add package.json`, `git write-tree` and `git commit-tree`. Take `user.name` and `user.email` from the config of the owner's checkout, when they are set there. The message and the PR title are `chore(release): set the version to <version>`. The body says what the PR changes (the old and the new version) and gives the next steps: merge, wait for a green CI on the base, run `/pr <source> staging` again. The output of commands never goes into the PR. All text from a child process goes through `redactFull()` of `apps/dashboard/core/watch.mjs` before it is printed, also in a stop: the whole output at the end of the command, not each part as it comes. For a URL that is not http(s), also hide the user part (`ssh://ana:x@host`). No AI attribution. Push with `<commit>:refs/heads/<branch>`, never with force; a refused push stops.
8. **Skill text.** In `skills/pr/SKILL.md`, add a step after the fetch (step 3): only when `<destination>` is `staging`, run `node SCRIPT <source>` alone, with a timeout of 10 minutes.
   - Exit 0 with `RESULT: not-active`: go on as today.
   - Exit 0 with `RESULT: ready`: go on, with the printed commit as `<source-ref>`, and do not push the source. The question about a large range (step 4 of the skill) does not apply when the source is the printed `base:`, because a release has many commits. Reason for the ref: the script checked the branch on origin, not local commits. When the local source branch has commits that origin does not have, say how many are not in the release.
   - Exit 2: stop. Give the link of the version PR and the next steps. Make no promotion PR.
   - Exit 1: stop and give the reason as printed. Do not work around it, and never set the version by hand.
   - No `RESULT:` line (a timeout or a crash): stop, and make no promotion PR. Say that a version PR can exist already, and that a new run finds it.
   - After `ready`, just before `gh pr create` of the promotion PR (step 7 of the skill): `git ls-remote origin refs/heads/<source>` must give the printed commit, else stop and run `/pr` again. Only the moment between this check and the PR is left; the project's own check at the deploy covers it.

   Add the contract of `changelog:release` in a short section, and one sentence to the `/pr` row of `README.md`.
9. **Tests**, then the release note (`/changelog-entry`). This repo has no version file, so there is no raise.

## Tests

### Unit tests

- The script has no exported functions, so the end-to-end tests cover it. `test/pr-skill.test.mjs` checks that `SKILL.md` has both allow rules, calls the script only for `staging`, and says what each result means, a missing `RESULT:` line too, and has the last look at the source before the promotion PR.

### End-to-end tests

Each test uses temporary git repos, with a `file://` URL as `origin` (git ignores `--depth` for a plain path), and a fake `gh` that writes its arguments to a file. The demo project has no lockfile, and its `changelog:release` is a small Node script.

- No `package.json`, and a `package.json` with no `changelog:release`: `not-active`, exit 0, no clone. The same for a source that is not on origin.
- An active project with a source that is not on origin, a `package.json` that is a JSON list, and an origin that cannot be reached: stop.
- The branch on origin moved after the fetch of the checkout: stop, no push. The same when the old commit has no `changelog:release` and the new one has it.
- The version is right: `ready`, exit 0, no push and no `gh` call.
- The version is wrong on `develop`: a new branch `release/version-1.5.0`, one commit that changes only `package.json`, `gh pr create` with the base `develop`, the branch, the title and the body, exit 2. `develop` on origin does not move.
- A second run with that PR open: no commit, no second PR, no edit, exit 2 and the link.
- A second run after a failed `gh pr edit`: no commit, and the title is repaired.
- That PR with one more file: stop, and the link.
- That PR with the right version and another changed line in `package.json`, or with one changed line that is not the version: a commit of two parents, and the PR diff is only the version line.
- That PR is closed, or its branch gets a new commit, between the list and the push: stop, no push. The same for a PR that needs no commit.
- A list of 1000 PRs: stop.
- A PR with an old version: the same branch gets a commit of two parents, the old tip is an ancestor of the new tip, the clone was shallow (the fake `gh` records `git rev-parse --is-shallow-repository` of its folder), the diff against `develop` is only `package.json`, and `gh pr edit` gets the new title.
- Two version PRs: stop, both links.
- The branch is on origin with no open PR: the same files give a new PR with no push; other files, or the same files on another parent, give a stop.
- An open PR with the right version, and `develop` changed `package.json` since: a commit of two parents, and a test merge into `develop` has no conflict.
- The command prints made-up secrets in each form that `redactFull()` knows (a URL with a user and a password, also `ssh://`, a URL with only a token, a query, `Bearer`, `TOKEN=`): none is in the output of the script or in the PR body.
- `GH_REPO` in the environment does not reach `gh`, and `gh` runs in the clone.
- A PR from a fork with the same branch prefix is ignored.
- The version is wrong on `release/hotfix`: stop, no push. The version is right there: `ready`.
- The command gives exit 2 with `--check`, or exit 1 in the write mode: stop, and the output is shown.
- The command changes another tracked file, changes another field of `package.json`, changes its format, or does not change the version: stop, no push.
- SIGTERM during a slow `changelog:release`: the child ends, also a child of the command that ignores SIGTERM while the command itself ends, no push, no `gh pr create`, and no clone is left.
- `origin` as a relative path. An origin with no `develop` but with `team/develop`: the PR goes to the default branch.
- pnpm and npm: with a lockfile and a fake `pnpm` and `npm` on PATH, the install gets `--ignore-scripts`, and `--check` arrives. A `yarn.lock` gives a stop.
- A submodule: the command can read its files.
- The owner's checkout is on another branch with an edited file: after each result, `git status`, the branch and `HEAD` are the same, and no clone is left.
- `gh pr create` fails: stop, and the reason names the branch that is on origin.

### Harness constraints

The tests set `TMPDIR` to a folder of the test and check that no folder with the prefix of the script is left; npm can leave its own cache there. They set `NPM_CONFIG_UPDATE_NOTIFIER=false`. Only the test of a relative `origin` uses a plain path. The implementer reads the field names of the fake `gh` answers from one real `gh pr list` call that changes nothing. The commit identity comes from the config of the test checkout, not from `GIT_AUTHOR_*`, so the test proves step 7. The submodule test allows the file protocol, as `test/merge-parent-script.test.mjs` does. No network and no real `gh`.

### AI output

None.

## Browser test

None — no screen changes.

## How to verify

```bash
node .claude/scripts/check-slot.mjs one test/pr-release-start-script.test.mjs
node .claude/scripts/check-slot.mjs one test/pr-skill.test.mjs
node .claude/scripts/changelog-validate.mjs --base origin/main
```
