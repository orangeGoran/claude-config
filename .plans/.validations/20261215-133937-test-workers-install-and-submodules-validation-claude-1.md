**Validation round:** 1

## Plan validation: 20261215-133937-test-workers-install-and-submodules.md

**Verdict:** APPROVE WITH CHANGES

TLDR: The design matches the parent plan item 6 and mirrors `installIn()` / `submodules()` of the branch suite well. Four gaps would give broken work: the "How to verify" grep can never pass, a restarted worker cannot use its warm folders, two jobs of different repos would share one output file, and two folders of one repo race on the shared `.git/config` during the submodule step.

### Blocking issues

- [Commands / verify] The last verify command `grep -n "install command" apps/test-worker/worker.mjs docs/plans-dashboard.md` "must find nothing", but `docs/plans-dashboard.md:243` (the Branch suites "Where." line: "The install command of `.claude/bootstrap.json` runs only when the worktree is new…") matches, and the plan does not change that line. — docs/plans-dashboard.md:243 — the verify step fails on correct work, so the run stops or reports a false failure. Also step 13 asks for the text "no refusal for an install command or submodules", which would match too. — Scope the grep to the old texts, for example `grep -n "'install command'\|install command or submodules\|submodules or an install command" apps/test-worker/worker.mjs docs/plans-dashboard.md`, and word step 13 so the new doc text does not contain "install command" (or drop that half sentence).

- [Edge case / restart] After a worker restart, the warm folders on disk are not known to the new process. Step 8 makes "a `free` map … and a counter per key in `makeWorker()`" (both empty at start), and step 11 makes `cleanHome()` keep `trees/`. The first job after a restart then runs `git worktree add -q --detach <home>/trees/<key>/1 <sha>` on a folder that exists and is a registered worktree: git fails, and step 8 only has a retry for a failed checkout or clean of a taken folder, not for a failed add. — .plans/20261215-133937-test-workers-install-and-submodules.md:122, :125; apps/test-worker/worker.mjs:414-419 (today `cleanHome()` deletes all job folders) — every restart (and plan 3's systemd unit has `Restart=always`) gives `setup failed` refusals or cold folders, so the goal "only the first job is slow" breaks. — Add to step 8 / 11: at start, list `<home>/trees/<key>/` of each `--repo` key, put each folder that is a worktree of the clone (`git -C <folder> rev-parse --git-common-dir` equals the clone) into `free`, start the counter after the highest number, and remove a folder that is not a valid worktree (`worktree remove --force` + `rmSync` + `worktree prune`). Add a test: a second `makeWorker()` on the same home takes folder 1 and runs no install.

- [Concurrency / wrong data] The output file name comes from the folder name: `const outFile = path.join(home, 'jobs', \`${path.basename(folder)}.out\`)`. With warm folders the basename is `<n>`, so folder 1 of repo A and folder 1 of repo B both write `<home>/jobs/1.out` at the same time. Step 8 says only "Keep `<home>/jobs/` for the output file only" and does not change this line. — apps/test-worker/worker.mjs:339 — two concurrent jobs of two repos mix or delete each other's output, and the coordinator gets the wrong test output for a part. — In step 8, name the output file by the job id (`<home>/jobs/<sanitized job id>.out`, the value of today's `folder` basename at worker.mjs:295), and add a test with two repos and two concurrent jobs whose outputs stay apart.

- [Concurrency] `submodulesIn()` runs `git submodule sync --recursive` and `git submodule update --init --recursive --force` outside any per-repo chain (step 9; step 8 holds `serial(key)` only for the fetch, the commit check and the folder take). In a linked worktree, `submodule.<name>.url` and `submodule.<name>.active` are written to the shared config of the warm clone (`<clone>/config`), so two folders of one repo (the plan's own example step 7) write the same config file at the same time; git fails on the config lock with a non-zero exit. — .plans/20261215-133937-test-workers-install-and-submodules.md:27, :123 — the second part gets a `submodules failed` refusal, runs locally, and the run offers nothing more. — Run the sync and the `update --init` of one repo one at a time (a chain per `'submodules:' + key`, like the install chain of step 10), and add a concurrent-jobs test with a submodule.

### Non-blocking concerns

- [Stop safety] `runStep()` sets `j.child` (step 7) but the plan does not clear it when the step ends. Between steps (for example while the job waits minutes in the install chain behind another folder), a 410 beat calls `stopJob()`, which sends SIGTERM to `-j.child.pid` of a finished process group (worker.mjs:254-257); a reused PID can be another process group. — Clear `j.child` on the exit of each step, and check `j.stopped` inside the chain before the install starts, not only after it.
- [Test isolation] The test env sets `GIT_CONFIG_NOSYSTEM` but not the global config (worker.test.mjs:18-19). `gh auth setup-git` writes exactly `credential.https://github.com.helper` (an empty value and `!gh auth git-credential`) into `~/.gitconfig`, so the planned assert "`git config --get-all credential.https://github.com.helper` prints an empty line and `!/opt/example/gh auth git-credential`" gets 4 lines on the owner's computer. A global `url.*.insteadOf` changes `git ls-remote --get-url` too. — Set `GIT_CONFIG_GLOBAL` to an empty temp file (or `HOME` to a temp folder) in these checks.
- [Git behavior, not verified here] The plan claims that an empty `credential.https://github.com.helper` clears the helpers of the other config files for that URL, and the test only reads `git config --get-all`, which cannot prove git's helper selection. — Add a check with `git credential fill` (input `protocol=https`, `host=github.com`; no network) under a temp global config that has a fake helper, and assert that only the fake gh helper answers.
- [Git behavior] `GIT_CONFIG_COUNT` reaching the git children of `git submodule update`: the planned file-submodule test passes `protocol.file.allow=always` through `GIT_CONFIG_COUNT=1`, so it would fail if the variable did not reach the submodule clone. That test proves it for the count of the job env; with `--gh-login` the same variables carry 4 more keys. Good. `GIT_CONFIG_COUNT` needs git 2.31+: an older git ignores it, and a private clone then fails as `setup failed`. — With `--gh-login`, check `git version` at the start and exit 2 below 2.31, or say the minimum in the guide.
- [Env] Step 6 runs `execFile('gh', …)` with no `env` and scans "the `PATH` folders". `main(argv, env)` gets its env as a parameter; without `{ env }` and `env.PATH`, the test's fake `gh` on a fake `PATH` is not found and the real `gh` runs. — Say `execFile('gh', [...], { env, timeout: 20000 })` and scan `env.PATH`.
- [Env] `runStep()` for the submodule update and the install does not name `GIT_TERMINAL_PROMPT=0` (the `git()` helper sets it at worker.mjs:191; `suiteEnv()` sets it for the branch suite, branch-suite.mjs:36-39). Without it a private submodule without `--gh-login` can wait for a credential prompt or a GUI helper until the 20 min timeout. — Add `GIT_TERMINAL_PROMPT: '0'` to the env of both steps (and consider `GIT_SSH_COMMAND='ssh -o BatchMode=yes'` for SSH URLs without `--gh-login`).
- [Cost] A refusal after the folder was taken removes the folder (step 8), also a deterministic `old wrapper` refusal with no child running, which throws away a warm `node_modules`. — Give the folder back for a refusal that started no child; remove it only after a stop, an error or a failed step.
- [Breaking changes] The plan lists `watcher-branch-suite.test.mjs` as an importer of `installKey`; `grep -rln installKey apps test` finds only `branch-suite-core.mjs`, `branch-suite-core.test.mjs`, `branch-suite.test.mjs` and `branch-suite.mjs`. Harmless, but the stated grep result is wrong.
- [Ambiguity] Step 8 does not say what happens to the folder when `sendDone()` gives up (status 0 after `doneMaxMs`). The test run has ended, so giving it back is safe; say so.
- [Tests] No test checks the decision "the test run does not get the gh config" (plan line 55) or `HUSKY=0` for the install. Both are one assert with the fake suite / fake install printing the variable.

### Edge cases the plan should address

- Install output outside `node_modules` — the clean (`git clean -ffdx -e node_modules`) removes files that the install made elsewhere (a `prepare` script that builds `packages/*/dist`, Yarn PnP `.pnp.cjs` and `.yarn/install-state.gz`), and the same install key then skips the install, so job 2 runs without them. Either name this limit in the guide, or keep a list of extra kept paths, or run the install again when such a path is missing.
- Install key and submodules — a workspace that includes a submodule's `package.json` (for example `contracts/`) does not change the key when the submodule moves; the install does not run.
- Worker killed by a second signal (`process.exit`, worker.mjs:436) while a job runs — its detached test group can still write in the folder when the next start re-adopts it (after the blocking fix above). Remove folders that were busy (for example a `<folder>.busy` mark written at take time and removed at give-back).
- A stop while the job waits in the install chain behind another folder's install (up to 20 min) — the job must leave the chain without running the install.
- A crash between "delete the key file" and the install end — covered (no key file → install again); keep a test.

### Checklist

- [ ] All referenced files, lines, sections and symbols exist as stated (all exist; the `watcher-branch-suite.test.mjs` importer claim is wrong)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoint change)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (missing: restart re-adopt, two repos' outputs, concurrent submodule jobs)
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (allow rules exist: `Bash(node .claude/scripts/check-slot.mjs *)` and `Bash(grep *)` in .claude/settings.json; no deny rule matches; but the grep cannot pass)

```
Update the plan at .plans/20261215-133937-test-workers-install-and-submodules.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Change the last "How to verify" grep so it can pass: docs/plans-dashboard.md:243 (Branch suites "Where.") contains "install command" and stays. Grep only for the old texts (for example "'install command'", "install command or submodules", "submodules or an install command"), and word step 13 so the new doc text does not contain them. (evidence: docs/plans-dashboard.md:243, plan line 177 and 127)
2. Make a restarted worker use its warm folders: at start, list <home>/trees/<key>/ for each --repo key, put each valid worktree of the clone into the free list, start the counter after the highest number, and remove a folder that is not a valid worktree. Add a test: a second makeWorker() on the same home takes folder 1 and runs no install. (evidence: plan steps 8 and 11; apps/test-worker/worker.mjs:414-419)
3. Name the output file by the job id, not by path.basename(folder): with warm folders, folder 1 of two repos gives the same <home>/jobs/1.out. Add a test with two repos and two concurrent jobs. (evidence: apps/test-worker/worker.mjs:339)
4. Run git submodule sync and git submodule update --init of one repo one at a time (a chain per 'submodules:' + key): they write the shared config of the warm clone, and two folders at the same time fail on the config lock. Add a concurrent test with a submodule. (evidence: plan step 9, example step 7)

SHOULD FIX:
1. Clear j.child when each runStep() ends, and check j.stopped inside the install chain before the install starts. (evidence: apps/test-worker/worker.mjs:254-257)
2. In the gitAuthEnv() git checks, set GIT_CONFIG_GLOBAL to an empty temp file (gh auth setup-git writes the same credential key into ~/.gitconfig). (evidence: apps/test-worker/test/worker.test.mjs:18-19)
3. Add a git credential fill check (no network, a fake helper in a temp global config) that proves the empty helper value clears other helpers.
4. In step 6, pass { env } to execFile('gh', …) and scan env.PATH, so the test's fake gh is used. Check git version >= 2.31 with --gh-login (or name the minimum in the guide).
5. Add GIT_TERMINAL_PROMPT=0 to the env of the submodule and install steps. (evidence: apps/test-worker/worker.mjs:191, branch-suite.mjs:36-39)
6. Give the folder back after a refusal that started no child (for example old wrapper); say what happens to the folder when sendDone() gives up.
7. Fix the Breaking changes line: watcher-branch-suite.test.mjs does not import installKey.
8. Add asserts that the test run gets no GIT_CONFIG_* keys of --gh-login and that the install gets HUSKY=0.

ADD THESE EDGE CASES:
- Install output outside node_modules (prepare builds, Yarn PnP files) is cleaned while the install key stays the same.
- A submodule's package.json in the workspace does not change the install key.
- A worker killed by a second signal leaves a busy folder that the next start must not reuse.
- A stop while the job waits in the install chain.

Do not change anything the validation did not flag.
```
