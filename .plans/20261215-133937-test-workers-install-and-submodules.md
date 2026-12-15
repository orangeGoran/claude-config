# Plan: test workers 6 — run projects with an install step and submodules

- **Base**: main
- **Parent**: `.plans/20261213-231135-test-workers-parent.md`
- **Tickets**: #314
- **Sprint**: test-workers
- **Waits for**: claude-config plan 20261215-132248-test-workers-linux-pc merged
- **Lane**: full (off: pipeline.fastLane is not set)

## Goal

Plan 6 of the parent plan. Today the test worker refuses every project except claude-config: `runJob()` of `apps/test-worker/worker.mjs` sends `refused: 'install command'` when `stack.installCmd` of the job's `.claude/bootstrap.json` is set, and `refused: 'submodules'` when the commit has a `.gitmodules` file. This plan makes the worker run those projects:

1. **Warm job folders.** The worker keeps its job folders per repo (`<home>/trees/<repo key>/<n>`) and uses them again, so `node_modules` stays between jobs. A job takes a free folder, checks out the commit with `--force`, and removes the untracked files that git does not ignore (`git clean -ffdq`, no `-x`): ignored files (`node_modules`, build output of an install) stay, as in the kept worktree of the branch suite. At start, the worker takes the folders on disk back into its free list.
2. **The submodules.** When the commit has `.gitmodules`, the worker runs `git submodule sync --recursive` and `git submodule update --init --recursive --force` in the job folder, one folder of a repo at a time.
3. **The install step.** The worker runs `stack.installCmd` (the same rule as the branch suite: only when the manifest exists, split on spaces, no shell) only when the folder has no install yet, or the command, the manifest, a lock file or a submodule commit changed. Installs of one repo run one at a time, so the second folder links from the warm package store.
4. **Private repos through the gh login.** With the new option `--gh-login`, every git call of the worker gets a credential helper for `https://github.com` that asks `gh auth git-credential`, and SSH URLs of github.com (`git@github.com:…`, `ssh://git@github.com/…`) are rewritten to `https://github.com/…`. No new key: the worker computer is already logged in with `gh`.

Example (made-up values: the private repo `https://github.com/example/acme-web.git` with `pnpm install` and a submodule `contracts` with the URL `git@github.com:example/acme-contracts.git`; the Mac mini `mini`, budget 6):

1. The owner starts `node apps/test-worker/worker.mjs --url http://laptop:4897 --token-file ~/.config/claude-test-worker/token --repo https://github.com/example/acme-web.git --gh-login --budget 6`. The worker checks `gh auth status --hostname github.com` (exit 0) and asks for work.
2. A part of `acme-web` at `e4f5a6b` comes. The worker fetches its warm clone (the gh login answers the credential ask), and takes the folder `<home>/trees/3f2a1b9c0d4e/1` (new: `git worktree add`).
3. `.gitmodules` exists: `git submodule update --init --recursive --force` clones `contracts`. Its URL is rewritten to `https://github.com/example/acme-contracts.git`, and the gh login answers again.
4. `stack.installCmd` is `pnpm install --frozen-lockfile` and `package.json` exists. The folder has no install key, so `pnpm install --frozen-lockfile` runs (about one minute: downloads into the pnpm store). The worker writes the install key (a hash of `package.json` and `pnpm-lock.yaml`) to `<home>/trees/3f2a1b9c0d4e/1.install-key`.
5. The part runs through `.claude/scripts/check-slot.mjs` as today, and done goes back. The folder goes back to the free list of the repo.
6. The next part of `acme-web` at `a1b2c3d` takes the same folder: checkout `--force`, clean (keeps the ignored `node_modules`), submodule update, the same install key → no install. The part starts after a few seconds.
7. A part that comes while folder 1 is busy gets folder 2: one install, but pnpm links from the warm store, so it takes seconds, not a minute.

## Context

- Parent plan sections: Goal, Owner decisions ("The code reaches the worker by git", 3A "claude-config first … Other projects one at a time later"), Plans (this plan is item 6), Open decisions.
- Decisions taken for this plan: the owner's 1A and 2 (2026-12-15, conductor chat) and the items under `## Decisions taken for the owner`.
- Open decisions this plan does not take: a cleanup of old warm folders (a repo that leaves `--repo`, a folder not used for weeks); the cloud move.
- Plan 1 is merged ([PR #309](https://github.com/orangeGoran/claude-config/pull/309)). Its code, read for this plan: `makeWorker()`, `runJob()`, `serial()`, `stopJob()`, `cleanHome()`, `main()`, `parseOptions()` and `REFUSED` of `apps/test-worker/worker.mjs`; `normalizeOrigin()` of the template `check-slot-remote.mjs` (an SSH origin becomes HTTPS, so `--repo` is always HTTPS); the refusal path of the wrapper in `spillStep()` of the template `check-slot.mjs` (a refused part runs locally and the run offers nothing more; `reasonText()` keeps a reason of `[a-z ]{1,40}`); the `/worker/done` handling in `book.mjs` (`refused` is any string).
- The sibling that already solves the install: `installIn()` and `submodules()` in `apps/dashboard/features/test-line/branch-suite.mjs` (a kept worktree per branch; install only when the worktree is new or the install key changed; the key is `installKey()` of `branch-suite-core.mjs` over the blob ids of `stack.manifest` (default `package.json`) and `stack.lockfiles`; `SETUP_MS` 20 min for an install or a submodule update). `auto-pipeline.sh` (template) runs the same command the same way (`read -r -a`, only when `INSTALL_MANIFEST` exists, no shell).
- Old data: none. The warm folders are new; a worker home of plan 1 has only `repos/` and `jobs/`, and `cleanHome()` keeps deleting `jobs/`.

### Merge order with the other test-worker plans

All four plans change `runJob()` of `apps/test-worker/worker.mjs`.

- **#297 (plan 3, `.plans/20261215-132248-test-workers-linux-pc.md`) merges first.** Owner decision 1A; the `Waits for` line holds this plan until it is merged. Plan 3 adds `REFUSED.os` and its check before the clone, the `platform` option of `makeWorker()`, and the guide "Add a test worker computer" in `docs/plans-dashboard.md`; this plan adds `--gh-login` to that guide.
- **#296 (plan 2, `.plans/20261214-145213-test-workers-uncommitted-changes.md`) and this plan: either order; the second runs `/merge-parent`.** Plan 2 applies a patch "in the job worktree … before the install command, submodules and old wrapper checks". After this plan, the job folder is the warm folder, and the order in `runJob()` is: take the folder (checkout + clean) → the patch of plan 2 → the wrapper check → submodules → install → the run. The checkout `--force` and the clean of the next job remove an applied patch, also its new files. This plan computes the install key from the file contents in the folder (not from `HEAD` blobs), so a patch that changes `package.json` or a lock file starts an install. The plan that merges second keeps this order.
- **#311 (plan 5, `.plans/20261215-124858-test-workers-offer-queue.md`)**: changes the coordinator and the wrapper, not `runJob()`. No order.

## Decisions taken for the owner

- **Warm folders per repo, used again (not a new worktree per job).** The owner asked that only the first job is slow. A new worktree per job would run the install for each job; pnpm links from its store, but a big workspace still takes tens of seconds per job. The branch suite already keeps a worktree and installs only on a changed key; this plan mirrors it.
- **A stopped or failed job drops its folder.** After a 410 or 404 beat, a `stop()`, a thrown error, or a refusal after a child step started (submodules, install), child processes of the group can still write in the folder, so the worker removes it (`git worktree remove --force`, then `rmSync`) and does not use it again. A job that sent done, or a refusal before any child step (for example `old wrapper`), gives its folder back. Cost: one more install after a rare stop.
- **A busy mark survives a crash, and a folder number is never used twice.** Each key has a counter file `<home>/trees/<key>/next` (the next folder number). A new folder takes the number, writes `next` + 1 and `<n>.busy`, deletes a left `<n>.install-key`, and only then runs `git worktree add`. A taken free folder writes `<n>.busy` before its checkout. Giving a folder back deletes `<n>.busy`. At start (one worker per home lock), the worker reads only folders with a number name, and drops each folder that has a busy mark (a job of a killed worker, or a crash inside `git worktree add`: its children can still run) and each folder that is not a working worktree (`git -C <folder> rev-parse --show-toplevel` fails or gives another path than the folder's real path). It deletes the folder first and the `.busy`, `.install-key` and setup log files after, so a failed delete keeps the busy mark. A dropped number is not used again: a child of a crashed worker that still writes in the old path never writes into a new job's folder. The counter is the larger of `next` and the highest number on disk + 1. An error with one folder logs one line and skips that folder; it never stops the start.
- **The clean keeps ignored files (no `-x`).** A clean with `-x -e node_modules` would also delete the build output of an install (`prepare` scripts, generated code) while the install key stays the same, so the next job would skip the install and miss that output. The branch suite worktree and a developer checkout keep ignored files too. Known limit: an ignored build output of an older commit stays until the install runs again.
- **Installs of one repo run one at a time** (a promise chain per repo key, as `serial()` does for git). `auto-pipeline.sh` notes that parallel first installs of a new pnpm version can leave a half-built folder; one at a time also makes the second folder link from a warm store.
- **The install key comes from the file contents in the folder, the command and the submodule commits.** The branch suite uses `HEAD` blob ids; the worker uses the list: the command line (`installCmd` trimmed), then a SHA-1 of each key file's bytes (or `none:<file>`), then the output of `git submodule status --recursive` with the `(describe)` part of each line cut off (a moved tag does not change the key; empty with no submodules), so a patch of plan 2 that changes a lock file, a changed command or a moved submodule with its own `package.json` starts an install. `installKey()` hashes the list in both. When the job has no install step (no command or no manifest), the worker deletes the key file of the folder, so a later commit with an install step installs again.
- **The submodule step runs one folder at a time per repo.** `git submodule sync` and `git submodule update --init` write the config of the warm clone, which all folders of the clone share; two at once fail on the config lock. The step runs in the git chain of the repo (`serial(key, …)`).
- **The gh path goes into the helper with no quoting.** The helper value is a shell command, so `main()` accepts only a gh path of the characters `[A-Za-z0-9._/+-]`; another path → exit 2 with `test worker: the gh path has characters that the git helper cannot take`. Homebrew, apt and the gh installer use such paths.
- **A timed-out setup step fails, also with exit 0.** `runStep()` gives `{ code, timedOut }` as `suiteRunner()` does; a timeout is a failure of the step, and a timed-out leader that ends gets a SIGKILL to its group (by PID).
- **`--gh-login` checks git 2.31 or newer** (`git --version`), because `GIT_CONFIG_COUNT` needs it; an older git → exit 2 with `test worker: --gh-login needs git 2.31 or newer`.
- **The install and submodule failures are refusals**, with the fixed texts `install failed` and `submodules failed`. The wrapper then runs the part locally and offers nothing more in that run, as for every refusal. The full output goes to a log file on the worker (`<home>/logs/<repo key>-<n>-setup.log`), never to the coordinator: git and install output can hold a URL with a token.
- **`--gh-login` is an option, not the default.** A worker for public repos needs no login, and the credential helper then never runs. With `--gh-login`, the start fails with exit 2 when `gh auth status --hostname github.com` fails, so a missing login shows at once and not as a `setup failed` refusal per job.
- **The gh login goes in through environment config, not through `~/.gitconfig`.** `GIT_CONFIG_COUNT` / `GIT_CONFIG_KEY_<n>` / `GIT_CONFIG_VALUE_<n>` (git 2.31+) reach every git child, also the git calls of `git submodule update`, and change nothing in the owner's git config. The keys are appended after the count that the environment already has. The helper is scoped to `https://github.com` (`credential.https://github.com.helper`: first an empty value, which clears the helpers of other config files for that URL, then `!<gh path> auth git-credential`).
- **The test run does not get the gh config.** Only the worker's git calls, the submodule update and the install get it; `check-slot.mjs` gets the job environment of plan 1 as today.
- **The install gets `HUSKY=0`.** A `prepare` script of husky writes `core.hooksPath` into the config of the warm clone, which all folders share.
- **The rule of the install step is shared.** A new module `apps/dashboard/core/install-step.mjs` holds `installStep(answers)` (the command, its args, the manifest and the key files) and `installKey(list)`. `branch-suite.mjs` and `worker.mjs` both use it; `branch-suite-core.mjs` re-exports `installKey` for its importers. `core/` imports no feature, and the worker does not import a feature file (rule of `apps/dashboard/AGENTS.md`).

## Hard rules

- **Restart after dashboard changes:** `apps/dashboard/core/install-step.mjs` is new and `features/test-line/branch-suite.mjs` changes, so after the merge the owner runs `npm run restart` in the main checkout; the run report lists it under Open items. The worker is a hand-run command: the owner starts it again on each worker computer after a `git pull`.
- **No npm dependencies:** only Node built-ins (`node:child_process`, `node:crypto`, `node:fs`). `gh`, `git` and the project's package manager are tools on the worker computer, not npm packages.
- **Public repo: no private data:** the plan, the tests and the guide use made-up names (`example/acme-web`, `example/acme-contracts`, `Ana Example`). No client name, no private repo URL. The setup log stays on the worker computer.
- **Global rules affect every project:** not touched (no change in the root `CLAUDE.md` or `skills/`).
- **Never stop processes by name:** the install and the submodule update run detached in their own process group; `stopJob()` stops the group by its PID, as for the test run today.
- **Tests for logic changes:** `apps/test-worker/test/worker.test.mjs` (new cases and changed cases), `apps/dashboard/test/install-step.test.mjs` (new), and the existing branch-suite tests still pass.
- **Docs: current state only:** `docs/plans-dashboard.md` "Test workers" describes the new behavior and drops the old limits, in ASD-STE100, one line per paragraph.

## Contracts

- The refusal texts of `REFUSED` change: `install: 'install command'` → `install: 'install failed'`, `submodules: 'submodules'` → `submodules: 'submodules failed'`. Consumers: `book.mjs` stores any string; the wrapper prints it through `reasonText()` (`[a-z ]{1,40}`: both texts pass). Tests that compare them use `REFUSED.*`.
- New worker option `--gh-login` (no value). No coordinator or wrapper change; no new key in `.claude/bootstrap.json` (it reads `stack.installCmd`, `stack.manifest`, `stack.lockfiles`, which exist).

## Reference implementation

- Closest existing pattern: `installIn()` and `submodules()` of `apps/dashboard/features/test-line/branch-suite.mjs` (a kept worktree, the install key, the 20 min setup time, a child in its own group), and the setup chain of `runJob()` in `apps/test-worker/worker.mjs`.
- Files read end to end: `apps/test-worker/worker.mjs`; `installIn()`, `submodules()`, `suiteRunner()`, `suiteEnv()` and `bootOf()` of `apps/dashboard/features/test-line/branch-suite.mjs`; `installKey()` of `branch-suite-core.mjs`; the install part of the template `auto-pipeline.sh`; `spillable()` and `normalizeOrigin()` of the template `check-slot-remote.mjs`; `spillStep()` of the template `check-slot.mjs`; the setup and the first 200 lines of `apps/test-worker/test/worker.test.mjs`; the "Test workers" part of `docs/plans-dashboard.md`.
- Mirror:
  - `installIn()` (key check, `cmd.split(/\s+/)`, manifest rule) → `installStep()` of `core/install-step.mjs` + `installIn()` of `worker.mjs`.
  - `submodules()` → `submodulesIn()` of `worker.mjs` (adds `sync` and `--force`, because the folder is used again).
  - `suiteRunner()` (detached child, SIGTERM then SIGKILL of the group by PID on the timeout, 127 for a child that cannot start) → `runStep()` of `worker.mjs`, which also sets `j.child` so `stopJob()` stops it.
  - the kept worktree `suite-<branch>-<hash>` → the warm folders `<home>/trees/<repo key>/<n>`.
- Deviations:
  - the install key from file contents, not `HEAD` blobs — a patch of plan 2 changes files, not `HEAD`.
  - a failure is a refusal with a fixed text, not a `stopped` result with the log path — the coordinator answer must not hold a worker path or tool output.
  - the worker does not import `suiteRunner()` — it is in a feature file; `runStep()` is about 30 lines and also registers the child for `stopJob()`.

## Affected files

- `apps/dashboard/core/install-step.mjs` — new: installStep(answers) and installKey(list).
- `apps/dashboard/features/test-line/branch-suite-core.mjs` — modified: installKey comes from the core module (re-export).
- `apps/dashboard/features/test-line/branch-suite.mjs` — modified: installIn() uses installStep().
- `apps/test-worker/worker.mjs` — modified: warm folders, warmFolders(), the output file by job id, submodulesIn(), installIn(), runStep(), gitAuthEnv(), --gh-login, REFUSED texts, cleanHome(), header comment.
- `apps/test-worker/test/worker.test.mjs` — modified: the shared helpers move out; the folder asserts follow the warm folders; the old install and submodule refusal case becomes the old wrapper case.
- `apps/test-worker/test/worker-helpers.mjs` — new: the repo setup, the fake coordinator and the worker helper (with a home option), shared by both worker test files.
- `apps/test-worker/test/warm-folders.test.mjs` — new: the install, submodule, warm folder, restart, gh and refusal text cases.
- `test/check-slot-remote.test.mjs` — modified: the fake refused reason becomes install failed.
- `apps/dashboard/test/install-step.test.mjs` — new: installStep() and installKey().
- `docs/plans-dashboard.md` — modified: "Test workers" (refusals, limits, worker command, the guide part of plan 3).
- `changelog.d/20261215-test-workers-install-and-submodules.yaml` — new: the release note.

## Wiring & registration

| Thing | Declared in | Exported by | Imported by the consumer | Registration points |
| --- | --- | --- | --- | --- |
| `installStep()`, `installKey()` | `apps/dashboard/core/install-step.mjs` | named exports | `apps/test-worker/worker.mjs` (`../dashboard/core/install-step.mjs`), `features/test-line/branch-suite.mjs` (`../../core/install-step.mjs`), `branch-suite-core.mjs` (re-export) | none (a plain module; no route, no feature entry) |
| `--gh-login` | `parseOptions()` of `worker.mjs` (`o.ghLogin`) | — | `main()` finds the gh path → `makeWorker({ ghPath })` | the header comment of `worker.mjs` and the guide |
| `warmFolders()` | `worker.mjs` | named export | `main()` → `makeWorker({ folders })`; the tests | none |
| the test helpers | `apps/test-worker/test/worker-helpers.mjs` | named exports (repo setup, `coordinator()`, `worker()` with a `home` option) | `worker.test.mjs`, `warm-folders.test.mjs` | none |

## Breaking changes

- `REFUSED.install` and `REFUSED.submodules` texts (see Contracts). The `REFUSED` of `worker.mjs` is used only by `worker.mjs` and `worker.test.mjs` (`grep -rln "REFUSED" apps skills`: the other hits are other names in other files); the wrapper and the coordinator get the text only through done.
- `installKey` moves to `core/install-step.mjs`; `branch-suite-core.mjs` re-exports it, so its importers (`branch-suite.mjs`, `branch-suite-core.test.mjs`, `branch-suite.test.mjs`; `grep -rln "installKey" apps` lists these and `branch-suite-core.mjs` itself) need no change.
- `makeWorker()` gets the options `ghPath` (default null: plan 1 behavior for git auth) and `folders` (default `{ free: {}, next: {} }`). Callers: `main()` and the `worker()` test helper.
- `test/check-slot-remote.test.mjs` ("a refused job: …") uses the old reason text `install command` in a fake coordinator answer; it still passes (the wrapper prints any `[a-z ]` reason), and step 12 changes it to `install failed` so no old text stays.
- The job folder path changes from `<home>/jobs/<id>` to `<home>/trees/<repo key>/<n>`. The coordinator gets it only as `root` of done, which the wrapper uses to map paths in the output (`remoteOutput()`); any path works. The output file stays in `<home>/jobs/`, named by the job id (`<id>.out`), so two repos' folders `1` never share it.

## Steps

1. Read the merged code of plan 3 (#297) in `apps/test-worker/worker.mjs` and its test, and note in the run report each name that differs from this plan (for example the `platform` option). The next steps follow the merged code.
2. Create `apps/dashboard/core/install-step.mjs` with doc comments: `installStep(answers)` gives `null` when `answers?.stack?.installCmd` is not a non-empty string, else `{ cmd, args, manifest, files }` (`cmd`/`args` from `installCmd.trim().split(/\s+/)`; `manifest` = `stack.manifest` trimmed or `package.json`; `files` = `[manifest, ...stack.lockfiles]` as strings when `lockfiles` is an array); `installKey(list)` gives the SHA-1 hex of `list.join('\n')` (the body of today's `installKey()`).
3. In `apps/dashboard/features/test-line/branch-suite-core.mjs`, replace `installKey()` with `export { installKey } from '../../core/install-step.mjs';` (keep `sha1` when another function still uses it). In `branch-suite.mjs` `installIn()`, take `cmd`, `args`, `manifest` and `files` from `installStep(bootOf(wt))`; keep the blob-id key and the rest as they are. Run the branch-suite tests (Test (one file) on `apps/dashboard/features/test-line/branch-suite-core.test.mjs`, then on `branch-suite.test.mjs`).
4. Write `apps/dashboard/test/install-step.test.mjs` (cases under Tests) and run it.
5. In `worker.mjs`, add `gitAuthEnv(env, { ghPath })`: gives `env` unchanged when `ghPath` is null; else a copy whose `GIT_CONFIG_COUNT` is the old count (0 when missing or not a whole number) + 4, with the keys `credential.https://github.com.helper` = `''`, `credential.https://github.com.helper` = `!<ghPath> auth git-credential`, `url.https://github.com/.insteadOf` = `git@github.com:`, `url.https://github.com/.insteadOf` = `ssh://git@github.com/`, at the indexes after the old ones. Export it. Quote `ghPath` for the shell of the helper when it has a space.
6. In `parseOptions()`, accept `--gh-login` with no value (`o.ghLogin = true`; the value check of the other options stays). In `main()`, when `o.ghLogin`: run `git --version` (a version below 2.31 → log `test worker: --gh-login needs git 2.31 or newer`, return 2); find the absolute path of `gh` in the folders of `env.PATH` (`existsSync(path.join(dir, 'gh'))`, not `process.env.PATH`; a path with a character outside `[A-Za-z0-9._/+-]` → the log line of the decision and return 2); run `execFile(<gh path>, ['auth', 'status', '--hostname', 'github.com'], { env, timeout: 20000 })` (async); no `gh` or a non-zero exit → log `test worker: --gh-login needs gh logged in to github.com` and return 2, before `cleanHome()`. Pass `ghPath` to `makeWorker()`; `makeWorker()` builds `gitEnv = gitAuthEnv(env, { ghPath })` once, and every `git(…)` call of the worker uses `gitEnv` (the fetch, the clone, the commit check, the worktree calls).
7. In `worker.mjs`, add `runStep(j, cmd, args, cwd, env, logFile, timeoutMs)`: when `j.stopped`, gives `{ code: 143, timedOut: false }` and starts nothing; else spawns detached with `{ ...env, GIT_TERMINAL_PROMPT: '0' }` and stdout and stderr appended to `logFile`, sets `j.child`, on the timeout SIGTERM to the group, after 30 s SIGKILL to the group (by PID), and when a timed-out leader ends, SIGKILL to its group at once; it sets `j.child = null` when the child ends, and gives `{ code, timedOut }` (code 127 when it cannot start, 128 + signal number). A step succeeds only with `code === 0 && !timedOut`. Doc comment names `suiteRunner()` as its model. The test run of `runJob()` also sets `j.child = null` after its exit.
8. Replace the per-job worktree in `runJob()` with warm folders: a `free` map (repo key → list of idle folders) and a counter per key in `makeWorker()`. Inside the existing `serial(key, …)` after the commit check: take an idle folder and write `<folder>.busy`, or make a new folder by the counter rule of the decision "A busy mark survives a crash" (`next` file and `.busy` written, a left `.install-key` deleted, then `git worktree add -q --detach <folder> <sha>`). A taken folder runs `git checkout -q --detach --force <sha>` and `git clean -ffdq` (no `-x`: ignored files stay); when one of them fails, remove the folder (`git worktree remove --force`, `rmSync`) and add it again once; a second failure → `setup`. The output file becomes `<home>/jobs/<job id>.out` (the id with the same `[^0-9-]` filter as today), not `path.basename(folder)`. In `finally`: a job that ended with a done (sent or answered) or a refusal before any child step gives the folder back to `free` and deletes `<folder>.busy`; a stopped job (also a `stop()` of the worker while done is sent), a refusal after a child step started or a thrown error removes the folder first (`git worktree remove --force`, `rmSync`) and its `.busy`, `.install-key` and setup log files after (in `serial(key, …)`). Keep `<home>/jobs/` for the output file only.
9. Add `submodulesIn(j, key, folder, logFile)`: when `<folder>/.gitmodules` exists, run inside `serial(key, …)` (the git chain of the repo: these commands write the shared config of the warm clone), with `gitEnv` through `runStep()` (20 min each): `git submodule sync -q --recursive`, `git submodule update -q --init --recursive --force`, `git submodule foreach -q --recursive git clean -ffdq`. A non-zero code → `refused: REFUSED.submodules`. Replace the `.gitmodules` refusal with this call. `REFUSED.submodules` becomes `'submodules failed'`. (`git clean -ffdq` of step 8 also removes the folder of a submodule that the new commit no longer has: `-ff` removes an untracked nested repo.)
10. Add `installIn(j, key, folder, answers, logFile)`: `installStep(answers)`; null or no manifest file in the folder → delete `<folder>.install-key` and skip. The key: `installKey([cmd line, ...files.map(f => existsSync(p) ? sha1 of the file bytes : 'none:' + f), out of git submodule status --recursive])` (the last item empty with no `.gitmodules`). Same key as `<folder>.install-key` → skip. Else delete the key file, run the command in a promise chain per `'install:' + key` (as `serial()`), checking `j.stopped` first inside the chain (a stopped job starts no install), through `runStep()` with `{ ...gitEnv, HUSKY: '0', CHECK_SLOT_NO_REMOTE: '1' }` minus `CHECK_SLOT_HELD` and `CI` (as the test run env), 20 min. Success (code 0, no timeout) → write the key file; else → `refused: REFUSED.install` (`'install failed'`) and log `test worker: install failed for a job of <repo key>: see <logFile>`. Replace the `installCmd` refusal with this call, after the submodules. The `check-slot-remote.mjs` check (`old wrapper`) moves before the submodules: it reads only the checked-out folder, and a refusal there starts no child step, so the folder goes back to the free list. `j.stopped` is checked after each step.
11. The setup log: `<home>/logs/<key>-<n>-setup.log`, written new at the start of each job's setup (`openSync(…, 'w')`). `cleanHome()` keeps `trees/` and `logs/`, prunes the worktrees of each warm clone as today, and deletes `jobs/`. Add `warmFolders(home, env)` (exported; `main()` calls it after `cleanHome()` and gives its result to `makeWorker()` as the option `folders`, default `{ free: {}, next: {} }`): for each `<home>/trees/<key>/<n>` folder with a number name, a `.busy` file, a failed `git -C <folder> rev-parse --show-toplevel` or a top level that is not the folder's real path → remove the folder (`rmSync`) first, then its `.busy`, `.install-key` and setup log files, then `git worktree prune` in the clone; else the folder goes into the free list of `<key>`. A `.busy` or `.install-key` file with no folder is deleted. An error with one folder logs one line and skips it. It gives `{ free, next }` (`next[key]` = the larger of the `next` file and the highest `<n>` on disk + 1). Update the header comment of `worker.mjs` (the warm folders, `--gh-login`) and the doc comments of `makeWorker()` and `cleanHome()`.
12. Move the shared test helpers (the repo setup with `GIT_ENV`, `commit()`, `coordinator()`, `worker()` with a new `home` option, `job()`) from `apps/test-worker/test/worker.test.mjs` into `apps/test-worker/test/worker-helpers.mjs`; write the new cases in `apps/test-worker/test/warm-folders.test.mjs` (each file stays under about 800 lines; measure with `wc -l`); update the changed cases of `worker.test.mjs`; change the reason `install command` to `install failed` in `test/check-slot-remote.test.mjs` ("a refused job: …"). Run each file with Test (one file).
13. Update `docs/plans-dashboard.md` "Test workers": the worker command (`--gh-login`), the refusals (`install failed`, `submodules failed`; no refusal for an install command or submodules), the limits (drop "A project with submodules or an install command always runs locally"), one line for the warm folders (`<home>/trees`, the install key, the setup log), and in the guide part "Add a test worker computer" of plan 3 one step for a private repo: `gh auth login` on the worker computer, the package manager on its PATH (for example `corepack enable` for pnpm), `--repo https://github.com/example/acme-web.git --gh-login`, and `testWorkers: true` plus a bootstrap upgrade (`check-slot-remote.mjs`) in that project. One line: `gh` must read its token where the worker runs (a macOS keychain can be locked in an SSH session or a service; `gh auth status` in the same session shows it), else the worker stops at start with exit 2.
14. Add `changelog.d/20261215-test-workers-install-and-submodules.yaml` with `/changelog-entry`.

## Tests

### Unit tests

`apps/dashboard/test/install-step.test.mjs`:
- `installStep()`: no `stack`, an empty or blank `installCmd`, a non-string → null; `'pnpm install  --frozen-lockfile'` → `cmd 'pnpm'`, args `['install', '--frozen-lockfile']`; `manifest` default `package.json` and a set `manifest`; `files` with and without `lockfiles`.
- `installKey()`: the same list gives the same key; one changed entry gives another key; the value equals the old `installKey()` of `branch-suite-core.mjs` for one fixed list (a pinned hex), so the saved keys of the branch suites stay valid.

`apps/test-worker/test/warm-folders.test.mjs` (new cases) and `apps/test-worker/test/worker.test.mjs` (changed cases), both with the helpers of `worker-helpers.mjs` (file origins, made-up data; `GIT_ENV` of the test gets `GIT_CONFIG_GLOBAL` = an empty file of the test folder, so a `gh auth setup-git` line of the owner's `~/.gitconfig` does not change a result; a test that needs a file submodule passes `GIT_CONFIG_COUNT=1`, `GIT_CONFIG_KEY_0=protocol.file.allow`, `GIT_CONFIG_VALUE_0=always` in the worker `env`):
- **Install runs, then stays warm.** A commit with `installCmd: 'node install.mjs'` and a `.gitignore` with `node_modules/` (`install.mjs` appends one line with `HUSKY=<value>` to `FAKE_INSTALL_LOG` and writes `node_modules/marker`; the fake suite prints whether `node_modules/marker` exists). Job 1 → the install log has 1 line with `HUSKY=0`, the output says the marker exists, done has code 0. Job 2 at another commit with the same `package.json` → still 1 line and the marker exists. Job 3 at a commit with a changed `package.json` → 2 lines. Job 4 at a commit with the same `package.json` and `installCmd: 'node install.mjs --again'` → 3 lines (the command is in the key). Without the feature, job 1 is refused (`install command`): the test fails.
- **No install step clears the key.** Job A with an install (1 line), job B at a commit with no `installCmd` (no line, the key file is gone), job C with the install of job A again → 2 lines.
- **Output files of two repos.** Two origins, one job of each at the same time (`FAKE_SLEEP`), both in their folder `1`: each done has its own output (its own `cwd=` line), and `<home>/jobs/` has `<id>.out` names while they run.
- **Restart keeps the warm folders.** Worker 1 runs a job with an install (1 line) and stops; worker 2 with the same home (after `cleanHome()` and `warmFolders()`) runs a job of the same repo → it uses `<home>/trees/<key>/1`, no new install line, and no `setup failed`. A folder with a `.busy` file (a job that a killed worker left, or a crash inside `git worktree add`) is removed at the start: the test writes `1.busy`, runs `warmFolders()`, and asserts that folder `1` is gone, that the next job makes folder `2` (never `1` again, also when `1` was the highest number), and that the install runs (2 lines). A left `3.install-key` with no folder is deleted by `warmFolders()`. A folder `x` (not a number) and a plain subfolder of a warm folder are not read as warm folders.
- **A timed-out step fails, also with exit 0.** `runStep()` with a 300 ms timeout on a script that traps SIGTERM, starts a child that sleeps, and exits 0 → `{ timedOut: true }`, and the child's PID is gone (SIGKILL to the group). An install like that → `refused: REFUSED.install` and no key file.
- **A stop in the install chain.** Two jobs of one repo; job 1's install sleeps; job 2 gets a 410 beat while it waits in the chain → its install never starts (the install log has 1 start), no done.
- **No manifest → no install.** `installCmd` set and no `package.json` → no install line, the part runs.
- **A failed install → refused, no test run, no key file.** `install.mjs` exits 3 → done `{ refused: REFUSED.install }`, `REFUSED.install === 'install failed'`, the fake suite log has no start, the next job runs the install again.
- **Two jobs of one repo at the same time** (`FAKE_SLEEP`): two folders under `<home>/trees/<key>/`, both installs run, and the install log shows the second start after the first end (the install writes `start`/`end` lines with a 300 ms wait) — one at a time.
- **Submodules.** A second bare repo `sub` with a file `sub.txt`; a commit with `.gitmodules` (`url = <file path of sub>`) and the gitlink. The fake suite prints whether `x/sub.txt` exists → yes. A next job where `sub` moved to a new commit → the new content. A next job at a commit with no submodule → no `x/` folder. A submodule URL that does not exist → done `{ refused: REFUSED.submodules }` (`'submodules failed'`), no test start.
- **Two jobs with a submodule at the same time** (`FAKE_SLEEP`): both done with code 0 (no config lock failure).
- **The clean.** Job 1's fake suite writes `junk.txt` (not ignored) and `node_modules/keep.txt` (ignored); job 2 in the same folder sees no `junk.txt` and sees `node_modules/keep.txt`.
- **The test run gets no gh config.** With `ghPath` set to a fake script, the fake suite prints `GIT_CONFIG_COUNT` of its env → the same value as the worker `env` (not +4).
- **A stopped job drops its folder.** A 410 beat while the suite sleeps → no done, and the folder is gone from `<home>/trees/<key>/`; the next job makes a new folder and installs again.
- **A done job keeps its folder.** After done, `<home>/trees/<key>/1` exists, `1.busy` does not, and `<home>/jobs/` has no output file. An `old wrapper` refusal also gives the folder back (the next job uses folder `1`).
- **`gitAuthEnv()`**: null `ghPath` → the same env object; with a fake gh script path and an env with `GIT_CONFIG_COUNT=1` → count 5, key 0 kept, keys 1–4 as in step 5. A real git check with that env: `git ls-remote --get-url git@github.com:example/acme-contracts.git` prints `https://github.com/example/acme-contracts.git` (no network). `git credential fill` with the input `protocol=https`, `host=github.com` and a `GIT_CONFIG_GLOBAL` file whose `credential.helper` prints `password=global-0000`, under the built env with the fake gh (it prints `username=ana` and `password=sk-test-0000` for `get`) → the output has `password=sk-test-0000` (the gh helper answers, and the empty value cleared the global helper for github.com).
- **The refusal texts.** `REFUSED.install === 'install failed'`, `REFUSED.submodules === 'submodules failed'`, and both match `/^[a-z ]{1,40}$/` (the `reasonText()` rule of the wrapper).
- **`--gh-login` without a logged-in gh.** The test makes a bin folder with a symlink to the real `git` (from `command -v git` of the test env) and a fake `gh`, and gives `main()` an env whose `PATH` is only that folder. A fake `gh` that exits 1 → exit 2 and the log line; no `gh` in the folder → exit 2; a fake `git` that prints `git version 2.30.0` → exit 2 with the git line; a bin folder whose name has a space → exit 2 with the gh path line; a fake `gh` that exits 0 → the worker starts (stopped at once by SIGTERM as the existing command tests do).
- **A moved submodule tag does not install again.** Job 1 with a submodule (1 install line); a tag is added in `sub` at the same commit; job 2 → still 1 line.
- **The existing cases change:** "install command, submodules and an old wrapper are refused" becomes "an old wrapper is refused" (install and submodules are covered above); the asserts on the job folder (`root` of done, "the job folder is gone") read the warm folder path and the rules of step 8.
- The branch-suite tests (`branch-suite-core.test.mjs`, `branch-suite.test.mjs`, `watcher-branch-suite.test.mjs`) pass unchanged.

### End-to-end tests

None — the project has no end-to-end test harness ("Test (end to end)" is not available yet) and no HTTP endpoint changes. The worker tests start a fake coordinator over HTTP, which covers the request path.

### Harness constraints

- A real private GitHub repo and a real `gh` login cannot run in the tests (no network, no owner login in a test). The tests check the rewrite and the helper config with `git ls-remote --get-url` and `git config --get-all` under the built env, and `gh` is a fake script. The real check is in How to verify (owner, by hand, on the Mac mini).
- A real `pnpm install` is not run in the tests; `node install.mjs` stands in for it.

### AI output

None.

## Browser test

None — no screen changes. The worker is a command-line program.

## How to verify

```bash
node .claude/scripts/check-slot.mjs one apps/dashboard/test/install-step.test.mjs
node .claude/scripts/check-slot.mjs one apps/test-worker/test/worker.test.mjs
node .claude/scripts/check-slot.mjs one apps/test-worker/test/warm-folders.test.mjs
node .claude/scripts/check-slot.mjs one test/check-slot-remote.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-line/branch-suite-core.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-line/branch-suite.test.mjs
node .claude/scripts/check-slot.mjs full
```

The refusal texts are checked by the test "The refusal texts". After the merge (owner, by hand): `npm run restart`; on the Mac mini `git pull`, `gh auth status`, start the worker with `--repo <a private repo with pnpm and a submodule> --gh-login`, and check that a waiting part of that project prints `part <i>/<n> sent to worker mini` and ends with the worker's exit code, and that a second part starts its tests within a few seconds (the setup log shows no install).
