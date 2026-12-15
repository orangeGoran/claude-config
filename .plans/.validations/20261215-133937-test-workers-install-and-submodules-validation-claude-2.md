**Validation round:** 2

## Plan validation: 20261215-133937-test-workers-install-and-submodules.md

**Verdict:** APPROVE WITH CHANGES

The 21 fixes of round 1 (F1 to F21) are all in the plan, and the plan file is the same as `-pre-round-2.md` (`git diff --no-index --stat` shows nothing). The fixes do not break the claims I checked against the code. Round 2 found no blocking issue. It found a few gaps in the warm-folder bookkeeping and in the `--gh-login` test setup. If they stay, a test can fail by accident, or in rare cases an install is skipped when it should run.

### Blocking issues

None.

### Non-blocking concerns

- [Edge cases / warm folders] A stale `<n>.install-key` file can be picked up by a new folder with the same number. Step 11 sets `next[key]` to the highest folder `<n>` + 1 and looks only at folders. Step 8 makes a new folder with `git worktree add`, and step 10 skips the install when `<folder>.install-key` matches. Example: folder 2 is dropped (step 8 `finally`) and the worker is killed after `rmSync` of the folder but before the key file is deleted. At the next start `next` is 2 again, the new folder 2 gets the old `2.install-key`, the install is skipped, and the folder has no `node_modules`. — evidence: plan step 8, step 10, step 11 (`next[key]` = highest `<n>` + 1). — Fix: when step 8 makes a new folder, delete `<folder>.install-key` and `<folder>.busy` first. Also make `warmFolders()` remove `.busy` and `.install-key` files that have no folder, and count file names too when it computes `next`.
- [Edge cases / drop order] When a folder is dropped (step 8 `finally`, step 11 `warmFolders()`), the order of the deletes is not given. If `rmSync` of the folder fails (a child of a killed worker still writes, `ENOTEMPTY`) after `.busy` is already gone, the next start finds a folder that is still a worktree and has no busy mark, and uses it again. An error thrown from `warmFolders()` also stops `main()`. — evidence: worker.mjs:364-365 (today's cleanup has no retry); plan step 8 and step 11. — Suggestion: delete `.install-key` first, then the folder (`rmSync` with `maxRetries`, as `RM_RETRY` of `apps/dashboard/test/teardown.mjs` does), and `.busy` last, only after the folder is gone. Catch an error in `warmFolders()` and log it with a fixed text.
- [Tests / `--gh-login`] The PATH in the `main()` test is not specified correctly. Step 6 runs `git --version` before it looks for `gh`, so a test env whose `PATH` holds only the fake `gh` folder makes `git` fail too, and the test does not prove the gh check. The case "no `gh` in that PATH" must keep `git` reachable but hide the real `gh`. Homebrew and Ubuntu often install `git` and `gh` in the same folder (`/opt/homebrew/bin`, `/usr/bin`). — evidence: plan step 6 and the Tests item "`--gh-login` without a logged-in gh". — Fix: the test makes its own bin folder with a symlink to the real `git` (found in `process.env.PATH`) plus the fake `gh` when the case needs it, and sets `PATH` to that folder only. Step 6's `git --version` call must pass `{ env }`. Also add a case with a fake `git` that prints `git version 2.30.0` → exit 2 and the line `--gh-login needs git 2.31 or newer`. Today that branch has no test.
- [Edge cases / `warmFolders()`] `git -C <folder> rev-parse --is-inside-work-tree` walks up to the parent folders. A folder that lost its `.git` file still passes when `--home` is inside another git checkout. — evidence: plan "Decisions taken for the owner" ("A busy mark survives a crash") and step 11. — Suggestion: compare `git -C <folder> rev-parse --show-toplevel` with the folder's real path, or also ask for `<folder>/.git` to exist. Read only names that match `^\d+$` and are folders (`1.busy` and `1.install-key` are files in the same folder).
- [Edge cases / install key] The output of `git submodule status --recursive` has a `(describe)` part, for example `(v1.2.0)` or `(heads/main)`. That part changes when a tag or a branch moves in the submodule, even when the commit stays the same, so the worker runs extra installs. — evidence: plan step 10. — Suggestion: keep only the first two fields (the state character plus the sha, and the path), or use `git submodule foreach -q --recursive git rev-parse HEAD`.
- [Wiring / Breaking changes] `makeWorker()` also gets the option `folders` (step 11), and `warmFolders()` is a new export. The Wiring & registration table and the Breaking changes list name only `ghPath`. With the default `{ free: {}, next: {} }`, a caller that does not call `warmFolders()` (for example a test that makes a second worker on the same home) starts at folder 1. If folder 1 is still on disk, `git worktree add` fails and the job ends as `setup failed`. — evidence: plan step 11, the Wiring table (plan line 108), and Breaking changes (plan line 114). — Suggestion: list `folders` and `warmFolders()`, and let step 8 skip a number whose path exists on disk.
- [Breaking changes / consumer search] The grep in Breaking changes searches `apps skills` only. `test/check-slot-remote.test.mjs:208,213` uses the old text `install command` as the refusal reason of a fake coordinator. The test still passes, because the wrapper prints any `[a-z ]` reason. — evidence: test/check-slot-remote.test.mjs:208. — Suggestion: name that file in Breaking changes ("fixture text, no change needed"), or change it to `install failed`.
- [Tests / file size] `apps/test-worker/test/worker.test.mjs` already has 500 lines (`wc -l`). Plan 3 adds tests to it, and this plan adds about 17 cases, each with its own commits. The file will likely go past the 800-line limit of `big-file-guard.mjs` (`BIG_LINES = 800`). — evidence: .claude/scripts/big-file-guard.mjs:36. — Suggestion: put the warm-folder, install and submodule cases in a new file `apps/test-worker/test/warm-folders.test.mjs`, with the shared setup in a helper module. The `npm test` pattern `apps/*/test/*.test.mjs` picks it up.
- [Tests / harness] The restart test needs two workers on one home. The `worker()` helper always makes a new home with `mkdtempSync` (worker.test.mjs:106), and it returns its own `home`, not the one that `...over` passes. — evidence: apps/test-worker/test/worker.test.mjs:105-113. — Suggestion: say in the plan that the helper gets a `home` option and returns it.
- [Scope / docs, context only] `docs/roadmap.md:44` still says "Four plans … plans 2 to 4 are not written yet". The parent now lists six plans. This is not a defect of this plan; the conductor can fix it in a parent update.

### Edge cases the plan should address

- The worker is started over SSH on the Mac mini, and `gh` keeps its token in the macOS keychain, which can be locked in an SSH session. `gh auth status` then fails, and the worker exits with code 2. The guide step for a private repo should say how to start the worker in a logged-in session, or use `gh auth login --insecure-storage`. The same applies to plan 3's systemd unit on Linux, which has no keyring session.
- The setup logs `<home>/logs/<key>-<n>-setup.log` of dropped folders are never removed, because folder numbers are not used again. This belongs with the open decision "cleanup of old warm folders": name it there.
- A worker `stop()` (SIGTERM) while a job sends done marks the job as stopped, so the folder is dropped even though the run had ended. That costs one install after each worker restart that happens during a run. Say this in the decision "A stopped or failed job drops its folder".
- `CI` in the install env: the test run deletes `CI` (worker.mjs:336), but step 10 does not say what happens to it for the install. `pnpm install` behaves differently when `CI` is set. Say whether the install env also deletes `CI`.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (`installIn()`, `submodules()`, `suiteRunner()`, `bootOf()`, `SETUP_MS` in branch-suite.mjs; `installKey()` and `sha1` (still used by `suiteTreeName()`) in branch-suite-core.mjs:8,17,91; `REFUSED`, `serial()`, `stopJob()`, `cleanHome()`, `parseOptions()` in worker.mjs; `reasonText()` in template check-slot.mjs:1255; docs lines 230, 231, 234)
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done): `folders` / `warmFolders()` missing; test/check-slot-remote.test.mjs fixture not named
- [ ] Wiring & registration matches the code (declared, exported, imported, registered): `warmFolders()` → `main()` → `makeWorker({ folders })` not in the table
- [x] Scope stays inside the goal; no open decision is taken silently (folder cleanup and the cloud move stay open)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no new endpoint; the fake coordinator covers 404/410)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected (group kill by PID)
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` in .claude/settings.json:38; no deny rule matches)

```
Update the plan at .plans/20261215-133937-test-workers-install-and-submodules.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In step 8, when a new folder is made with git worktree add, delete <folder>.install-key and <folder>.busy first. In step 11, make warmFolders() remove .busy and .install-key files that have no folder, and compute next[key] from the folder names and the file names (evidence: plan steps 8, 10, 11).
2. Give the order of the deletes when a folder is dropped (step 8 finally and warmFolders()): .install-key first, then the folder (rmSync with maxRetries), then .busy last, only after the folder is gone. Catch an error in warmFolders() and log it with a fixed text (evidence: apps/test-worker/worker.mjs:364-365, plan step 11).
3. In the "--gh-login without a logged-in gh" test, make a bin folder with a symlink to the real git plus the fake gh (or no gh), and set PATH to that folder only. Make step 6 run git --version with { env }. Add a case with a fake git that prints "git version 2.30.0" → exit 2 and the version log line (evidence: plan step 6 and the Tests list).
4. In warmFolders(), read only folder names that match ^\d+$, and check the worktree with git -C <folder> rev-parse --show-toplevel equal to the folder's real path (or with <folder>/.git existing), not with --is-inside-work-tree (evidence: plan step 11).
5. In step 10, build the submodule part of the install key without the (describe) part of git submodule status (keep the state character plus the sha, and the path, or use git submodule foreach -q --recursive git rev-parse HEAD) (evidence: plan step 10).
6. Add the makeWorker() option folders and the export warmFolders() to Wiring & registration and Breaking changes. Let step 8 skip a folder number whose path exists on disk (evidence: plan line 108, line 114, step 11).
7. In Breaking changes, name test/check-slot-remote.test.mjs:208 (a fake reason 'install command'; it still passes) or change it to 'install failed' (evidence: test/check-slot-remote.test.mjs:208).
8. Put the new worker cases in a new file apps/test-worker/test/warm-folders.test.mjs with a shared helper module, so worker.test.mjs (500 lines today) stays under 800 lines (evidence: .claude/scripts/big-file-guard.mjs:36).
9. Say that the worker() test helper gets a home option and returns it, for the restart test (evidence: apps/test-worker/test/worker.test.mjs:105-113).

ADD THESE EDGE CASES:
- gh with its token in the macOS keychain fails in an SSH session or under systemd: the guide step for a private repo says how to start the worker in a logged-in session (or use gh auth login --insecure-storage).
- The setup logs of dropped folders stay: name them in the open decision about the cleanup of old warm folders.
- A worker stop() while a job sends done drops a folder whose run had ended: say this in the decision "A stopped or failed job drops its folder".
- Say whether the install env deletes CI, as the test run env does (worker.mjs:336).

Do not change anything the validation did not flag.
```
