**Validation round:** 2

## Plan validation: 20261221-130725-test-worker-snapshot-transport.md

**Verdict:** APPROVE WITH CHANGES

All 26 round 1 fixes are in the plan, and none of them broke another part. The design fits the current code: `book.mjs` (capsFit, match, reserveLimit, payload, hand, confirm, patchBytes, job), `worker-port.mjs` (`startWorkerPort`, `ID_RE`, `readJson`, `BODY_MAX`), `routes.mjs` (`offerOf`, `projectOf`, `originOf`, the offer row), the `worker.mjs` `request()` (rawMax also works for a POST: the payload is JSON and the 200 limit applies), `serial()`, the keep rule in the `finally`, `installIn()`, `warmFolders()` and `cleanHome()`, and the template `takeReserved()`, `offerPart()` and `jobState()`. Old and new wrappers, dashboards and workers still work together: an old `offerOf()` reads only its own keys, the old book checks `caps.includes('patch')`, and `capsOf()` accepts `patch,snapshot`. I found one blocking item: a planned test that cannot pass as written. The rest are smaller.

### Blocking issues

- [Tests / discrepancy] The FIFO case of `snapshot.test.mjs` cannot pass as written. The plan makes the FIFO "with `mkfifo`, an untracked file" and expects `failed`. But `git ls-files --others --exclude-standard` lists no FIFO: git's untracked scan (`treat_path()` in `dir.c`) gives "none" for every entry type except a folder, a regular file and a symlink. So `listSnapshot()` never sees the FIFO, and the list builds as `ready`. — Evidence: `.plans/20261221-130725-test-worker-snapshot-transport.md:175` ("a FIFO in the run folder (made with `mkfifo`, an untracked file) gives `failed`"). Step 3 (`:153`) builds the list only from the `git ls-files` output. This comes from git's source behavior; I did not run it, because a review may not make a FIFO outside `.plans/.validations/`. — Why it breaks: the implementer gets a red test. The likely "fix" is a folder walk in `listSnapshot()`, which the design does not want. — Fix: make the FIFO a tracked path. Commit `a.txt`, delete it, run `mkfifo a.txt`; `ls-files --cached` then lists it, `lstat` sees a FIFO → `'type'` → `failed`. For `O_NONBLOCK`, add a `readEntry()` unit case where the path becomes a FIFO between the `lstat` and the `open` (the `fstat` check gives `'changed'`, and nothing hangs).

### Non-blocking concerns

- [Tests / signatures] Some planned tests need hooks that the signatures do not have. "300 s of 202 (a fake clock)" (`:180`) needs a clock and a sleep, but `runSnapshot({ request, q, job, folder, stage, env, stopped, onBuild })` (`:161`) has neither. "small limits through options" and "a limit of 10 → 2 records" (`:175`) need limit options, but `listSnapshot(root, { gitRaw })`, `packBatch(root, list, want)` and `makeSnaps({ gitRaw, now, keepMs, idleMs })` (`:153-154`) have none. — Suggestion: name the options, for example `runSnapshot({ …, now, nap, waitMs })` and `{ runMax, fileMax, filesMax, batchMax }` on the three dashboard functions.
- [Concurrency] `makeSnaps()` does not say what a second id of the same root and pid gets while the first build still runs (`:154`). The test "with one build (a counting `gitRaw`)" passes only when that id joins the running build, not when it queues a new one. — Suggestion: say that a build in progress is shared under the same rule as a ready list.
- [Wiring] `makeSnaps()` gives `drop(id)` (`:154`), but no step calls it. The book's `end()` (`book.mjs:276`) does not know `snaps`. Lists stay up to `idleMs` (10 min), and the plan does not say when the idle check runs. — Suggestion: call `drop()` from the worker port after a 410 or 404 of `book.snapshotOf()`, or remove it. Run the idle sweep on each `manifest()` and `batch()` call.
- [Performance] Step 11 copies every kept file to the stage and writes every list entry again (`:161`). Each job then writes about 2 × 80 MB for the client repo. It also changes the mtime of every file, so `git add -A` hashes them all again and test-tool caches that use mtime stop working. — Suggestion: when a path on disk already has the list's SHA-256 and mode (it was hashed in the need phase), leave it in place. Stage only the sources of paths that change, and keep the stage rule for renames and swaps.
- [Performance] The first `git add -A` and `git commit` of a new folder writes about 8,480 loose objects. That is more than the default `gc.auto` of 6,700, so the commit starts a background `git gc --auto` while the tests run, and maybe while the folder is dropped. — Suggestion: add `-c gc.auto=0 -c maintenance.auto=false` to the git calls of the build.
- [Robustness] `GIT_CONFIG_GLOBAL=/dev/null` (`:161`) needs git 2.32 or newer. `--gh-login` asks only for 2.31 (`worker.mjs:1151`). With an older git, the owner's global config still applies; for example, `commit.gpgsign=true` fails every build as `snapshot failed`. — Suggestion: also pass `-c commit.gpgsign=false -c core.hooksPath=/dev/null -c core.fsmonitor=false`, or refuse the snapshot caps on git below 2.32.
- [Safety, worker] The parent-folder symlink check covers only writes (`:161`). A delete of a kept path that is not in the new list does not check its parents. `git clean -ffdq` removes an untracked symlink first, so the risk stays only for an ignored symlinked folder. It is small, but the plan claims "no file outside the folder". — Suggestion: run the same `lstat` check on each parent before a delete. Also hash kept files only when they have no symlink parent.
- [Robustness, worker] The manifest request has no size limit (`request()` with no `rawMax` reads any size, `worker.mjs:421-446`). `listOk()` limits the count and the length of each path, but not their total. — Suggestion: read the manifest with a `rawMax` (for example 64 MB), then call `JSON.parse`.
- [Error mapping] Some errors have no mapping. Step 2 does not map an `open` error (ENOENT or ELOOP between `lstat` and `open`) to an error word. Step 11 does not map a thrown `request()` (network error, `too big`) or a `gunzip` `RangeError` to a refusal. — Suggestion: an open error → `'changed'` in a batch and `failed` in the list (or skip ENOENT in the list, as for a missing `lstat`). A thrown request or gunzip → `'snapFailed'`.
- [Book edge] `hand()` checks the snapshot caps for a snap job. A patch job whose spec has `snapshot: true` (reserved for a worker that had only `patch` caps) still uses `capsFit()`, and the new `capsFit()` passes it for a worker that now polls with only `snapshot`. The worker would then get a patch job that it cannot take. — Suggestion: in `hand()`, decide by `j.snap`: a snap job needs `snapshot` caps, and a patch job that is not a snap job needs `patch` caps (`book.mjs:301`).
- [Breaking changes, wrong text] "`capsFit` … Callers: `book.mjs` itself … and `book.test.mjs`" (`:141`). `grep -rn capsFit apps test` finds only `book.mjs:88,283,301,394`; `book.test.mjs` does not use it. — Suggestion: change the line.
- [Tests, portability] The `routes-snapshot.test.mjs` case "the root given through a symlink such as macOS `/var` for `/private/var`" (`:178`) does nothing on the Linux test worker (`os.tmpdir()` has no symlink there), so it can never fail there. — Suggestion: make a symlink to the temp repo in the test itself.
- [Compatibility] `offerOf()` gives null for a bad `root` (`:157`, test `:178`), so the offer gets 400. The wrapper turns `bad` into `noSpill = true` (template `check-slot.mjs:1551`), so one bad root stops all spills of the run. The root comes from `git rev-parse --show-toplevel`, so this is unlikely. — Suggestion: drop a bad root (the patch path) and do not refuse the whole offer, or state the 400 on purpose.
- [Consistency] The `book.mjs` comment at `:42-43` says "dashboard code imports nothing from apps/test-worker/". The new `worker-port.mjs` and `features/test-workers/snapshot.mjs` import `apps/test-worker/snapshot-format.mjs`; `routes.mjs:13` already imports `bench.mjs`. — Suggestion: name this precedent in Deviations, or narrow that comment to the book.
- [800-line rule] `worker.mjs` has 1,278 lines and grows a little more (step 13). The plan keeps new code in new modules, which is good. — Suggestion: list the split of `worker.mjs` as an open item in the run report.
- [Step size] Step 11 (the list, the need and the build) and step 13 are still each much longer than 2–5 minutes of work. — Suggestion: split step 11 into 11a (the list wait), 11b (the need and the download) and 11c (the build).
- [Estimate] "hashing 80 MB on the worker takes less than a second" (`:39`) has no measurement. This is acceptable as a design note.

### Edge cases the plan should address

- A multi-part run whose local parts write untracked, not-ignored files (test output) in the run folder while a remote part builds its list. Such a file gets into the list, or it is gone or changed at the batch read (409). The refusal then sets `noSpill` for the whole run (template `check-slot.mjs:1484-1487`). At least name this in the docs paragraph.
- A project with a registered submodule that its worktrees do not check out (a `-` line): with the switch on, `snapshot failed`, while the patch path of today works (the worker updates the submodules). The switch is global for every project of `workers.json`.
- Two registered projects with the same origin (two clones): `projectEntryOf()` takes the first one, so a run in a worktree of the second clone goes the patch path.
- A file name that is not UTF-8: `gitRaw` decodes stdout as UTF-8 (`server.mjs:426`), `lstat` does not find the changed name, and the file is skipped with no message. Make it `failed`, not a silent skip.
- A slow first patch offer: the root check (3 git calls) runs inside the wrapper's 2 s offer limit on a loaded machine. A timeout sends the same id again, which works (the book knows the id); the 5-min cache helps.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated (except the `book.test.mjs` caller of `capsFit`)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done; one wrong caller named)
- [x] Wiring & registration matches the code (declared, exported, imported, registered); `drop()` has no caller
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (no tenants; 410 covered) per endpoint
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (the FIFO case cannot pass as written; the clock and limit hooks are missing)
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)`, `Bash(node .claude/scripts/changelog-validate.mjs*)` in `.claude/settings.json:38,53`)
- [x] Release note step present

```
Update the plan at .plans/20261221-130725-test-worker-snapshot-transport.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Rewrite the FIFO case of apps/dashboard/features/test-workers/snapshot.test.mjs: `git ls-files --others` never lists a FIFO, so an untracked FIFO cannot give `failed`. Make the FIFO a tracked path (commit `a.txt`, delete it, `mkfifo a.txt`), so `ls-files --cached` lists it and `lstat` gives `'type'` → `failed`. Add a `readEntry()` case where the path becomes a FIFO after the `lstat` (the `fstat` check gives `'changed'`, and nothing hangs). (evidence: plan line 175; step 3 at line 153)

SHOULD FIX:
1. Give the test hooks names in the signatures: `runSnapshot({ …, now, nap, waitMs })` for the "300 s of 202" case, and limit options (`runMax`, `fileMax`, `filesMax`, `batchMax`) on `listSnapshot()`, `packBatch()` and `makeSnaps()` for the "small limits" cases. (evidence: plan lines 153-154, 161, 175, 180)
2. Say that `makeSnaps()` shares a build that is still running with a second id of the same root and pid, as it shares a ready list. (evidence: plan line 154)
3. Give `drop(id)` a caller (the worker port after a 410 or 404 of `book.snapshotOf()`) or remove it, and say that the idle sweep runs on each `manifest()` and `batch()` call. (evidence: plan line 154; book.mjs:276)
4. In step 11, leave a path in place when its file on disk already has the list's SHA-256 and mode. Stage only the sources of the paths that change, so a job does not write every file again or reset every mtime. (evidence: plan line 161)
5. Add `-c gc.auto=0 -c maintenance.auto=false -c commit.gpgsign=false -c core.hooksPath=/dev/null -c core.fsmonitor=false` to the git calls of the build, or refuse the snapshot caps below git 2.32 (`GIT_CONFIG_GLOBAL` needs 2.32). (evidence: plan line 161; worker.mjs:1151)
6. Run the parent-symlink check also before each delete of a kept path, and before a kept file is hashed. (evidence: plan line 161)
7. Read the manifest with a `rawMax` (for example 64 MB), then call `JSON.parse`. (evidence: worker.mjs:421-446; plan line 161)
8. Map the errors: an `open` error in `readEntry()` → `'changed'` (batch) or `failed` (list; a missing path is skipped). A thrown `request()` or a `gunzip` `RangeError` in `runSnapshot()` → `'snapFailed'`. (evidence: plan lines 152, 161)
9. In `hand()`, decide by `j.snap`: a snap job needs `snapshot` caps; a patch job that is not a snap job needs `patch` caps, also when its spec has `snapshot: true`. (evidence: book.mjs:301; plan line 155)
10. Correct Breaking changes: `book.test.mjs` does not call `capsFit` (only book.mjs:88,283,301,394 do). (evidence: plan line 141)
11. In routes-snapshot.test.mjs, make the symlink to the temp repo in the test; do not rely on macOS `/var`. (evidence: plan line 178)
12. Decide whether a bad `root` drops only the root (the patch path) or gives 400. A 400 sets `noSpill` for the whole wrapper run. Write the choice and its reason. (evidence: plan line 157; template check-slot.mjs:1551)
13. Name the import of apps/test-worker/snapshot-format.mjs by dashboard code in Deviations (precedent: routes.mjs:13 imports bench.mjs; the book.mjs:42-43 comment says dashboard code imports nothing from apps/test-worker/).
14. List the split of worker.mjs (1,278 lines) as an open item, and split step 11 into the list, the need and download, and the build. (evidence: plan lines 161, 163)

ADD THESE EDGE CASES:
- Local parts of the same run write untracked files while a remote part builds its list → a 409 and `noSpill` for the run; name it in the docs paragraph.
- A registered submodule that is not checked out in the run's worktree → `snapshot failed`, where the patch path works today; the switch is global.
- Two registered projects with the same origin → the second clone's worktrees take the patch path.
- A file name that is not UTF-8 → `failed`, not a silent skip.
- The root check runs inside the wrapper's 2 s offer limit; a timeout sends the same id again.

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.
