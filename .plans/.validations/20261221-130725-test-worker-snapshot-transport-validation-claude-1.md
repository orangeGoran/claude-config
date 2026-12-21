**Validation round:** 1

## Plan validation: 20261221-130725-test-worker-snapshot-transport.md

**Verdict:** NEEDS REWORK

The design is sound and nearly every reference checks out. Three gaps in the worker folder build and in the dashboard list cache can test old code and report its result, or can make every later snapshot job of a repo refuse. Each fix is a small change to one step, not a redesign.

### Blocking issues

- [Edge case / wrong data] A list is reused by root for 60 s, across runs. This can test stale code and report its result as the result of the new code. — Plan Decisions "The list is built when the worker asks for it" (plan line 38: "the parts of one run (the same root) share one build for 60 s") and Step 2 `makeSnaps()` ("a ready list of the same root younger than `keepMs` is used again for another id"). The id of an offer is `<wrapper pid>-<ticket>-<try>` (`skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:1307`), so the cache key "root" also matches a new `check-slot.mjs` run of the same worktree. — An example: run A tests `x.test.mjs` on the worker, and it fails fast. The agent edits `test-line.mjs` and starts `check-slot one x.test.mjs` again within 60 s. The dashboard gives the cached list with the OLD SHA-256 of `test-line.mjs`. The worker's folder already has that old file (it is in its kept list), so it asks for nothing. `packBatch()` never re-reads the file, so the 409 `changed` check never runs, and the worker tests the old code and reports exit 0. — Fix: key the shared list by root plus the first number of the id (the wrapper pid), so only the parts of one run share it. Or, before each reuse, `lstat` every listed path and rebuild when a size or mtime differs. Add a test: two ids with different pids, the same root, a file changed between them → two builds, and the second list has the new SHA-256.
- [Edge case / wrong data] Local copies are read from the folder while the build deletes and overwrites the same folder. — Step 7: "takes a file whose SHA-256 another kept file of the folder has … as a local copy". Then the build does "delete each kept path that is not in the new list; write each new or changed file". Only downloaded files go to `<stage>/<sha256>`. — A rename (`git mv a.js b.js`: `b.js` has the old SHA-256 of `a.js`, and `a.js` is not in the new list) deletes `a.js` before `b.js` is copied from it. The result is a `snapshot failed` refusal for an ordinary rename, so the run offers nothing more (`noSpill`, check-slot.mjs:1486). A swap of two files (a.js ↔ b.js) copies from a file that the build has already overwritten, so a wrong file is written with no SHA-256 check. — Fix: in the need phase, copy each local source into `<stage>/<sha256>` and check its SHA-256 there. The build then writes only from the stage. Add worker tests for a rename and a swap.
- [Edge case / broken] A failed build leaves a folder that the next job takes again and fails again. — Step 8 says the `finally` "gives the folder back or drops it with the snapshot functions by the same keep rule". The keep rule of today is `keep = !bad && !threw && !j.stopped && (ended === 'done' || (ended === 'refused' && !stepStarted))` (`apps/test-worker/worker.mjs:953`), and `stepStarted` is set only by `onStep()` (submodules or install, worker.mjs:808-811). So a `snapshot failed` refusal from inside the folder build keeps a half-built folder with its old `<folder>.manifest.json`. Step 7 also deletes the kept paths that are not in the new list, but it removes no folder that this leaves empty (and `git clean -ffdq` runs before the deletes). An example: old list `a/b`, new list `a` (a file). The build deletes `a/b`, the empty folder `a` stays, and the rename of the new file `a` fails. The result is `snapshot failed`, the folder is kept, and `takeSnapFolder()` takes the same lowest folder for the next job, which fails again. — Fix: (1) delete `<folder>.manifest.json` (or mark the folder bad) before the build changes the folder, and drop the folder on any refusal after the build started. (2) After the deletes, remove the parent folders that became empty, before the writes. Add a worker test for "file `a/b` then file `a`".

### Non-blocking concerns

- [Breaking changes] An existing assertion breaks, and the plan does not name it. — `apps/test-worker/test/worker.test.mjs:197` has `assert.equal(c.calls.next[0].caps, 'patch')`, and the test title at worker.test.mjs:175 says "the poll sends caps=patch". After Step 8 the poll sends `caps=patch,snapshot`. — List it under Breaking changes, and in Step 8 change it to `'patch,snapshot'`.
- [800-line rule] Some test files go over, or further over, the limit. — `routes-test-workers.test.mjs` has 753 lines (`wc -l`) and gets new offer cases. `book.test.mjs` already has 1,055 lines, and `apps/test-worker/test/worker.test.mjs` has 1,554. `apps/dashboard/AGENTS.md` says: "A change that takes a file over about 800 lines splits that file first, or names the split as an open item". The precedent is the split files `book-placement.test.mjs` and `book-status.test.mjs`. — Put the new cases into `book-snapshot.test.mjs`, `routes-snapshot.test.mjs` and `apps/test-worker/test/worker-snapshot.test.mjs`, and update Affected files and How to verify.
- [Contracts] The worker cannot read the `x-snapshot-files` header. — `request()` of `makeWorker()` resolves only `{ status, raw }` (worker.mjs:440), with no headers. Step 7 does not use the header, because it counts the records. — Remove the header from the contract, or say that it is for tests and debugging only.
- [Clarity] Step 8 does not say whether `runSnapshot()` runs inside `serial(key)`. — The text "take a snapshot folder in serial(key) (`mark('fetch')` before `runSnapshot()` asks …)" can mean either. Inside the chain, a download of up to 256 MB holds the git chain of the repo (worker.mjs:455-459), so clean jobs and other parts of the same repo wait. — Say that only `takeSnapFolder()` runs in `serial(key)`. The download and the build run outside it, because the `.busy` mark protects the folder.
- [Git env] Step 7 gives `GIT_CONFIG_GLOBAL=/dev/null` and `GIT_CONFIG_NOSYSTEM=1` only to `git add` and `git commit` ("each with"). — `git init` reads `init.templateDir` and `init.defaultBranch` from the global config, and `git clean` reads `clean.requireForce`. — Use the same fixed env for `git init` and `git clean` too.
- [Root check] Only the top-level folder is compared with `realpathSync()`. The common git folder is compared as git prints it. — Step 5. On macOS, temp folders are `/var/…` ↔ `/private/var/…`, and the routes test makes a `git worktree add` of a temp repo. — Pass both `--git-common-dir` values through `realpathSync()` before the compare.
- [Root check] The root check also runs for a clean offer. — Step 5 sets `spec.snapshot = true` for any spec with a `root`, but only `patch: true` specs can become snap jobs (Step 3). — Check the root only when `spec.patch === true`, so a clean part does not spend two git calls inside the wrapper's 2 s offer timeout (`call()`, check-slot-remote.mjs:335-358).
- [Global rules] The plan says "No change to … a skill text", but `skills/bootstrap-project/references/contracts.md` is below `skills/`, which is linked into `~/.claude/`. — Plan Hard rules line 53. — Say that the reference doc changes, and keep its new lines short and generic.
- [Docs] `docs/roadmap.md` has no link to the new parent plan yet (`grep -n snapshot docs/roadmap.md` finds nothing). Root AGENTS.md says: "`docs/roadmap.md` links each parent plan". Step 9 adds the link only when the run merges. — This is acceptable, because the lead cannot edit `docs/`. Name it in the report as a known gap until the merge.
- [Compat] Only a mixed upgrade can fail: a new `check-slot.mjs` with an old `check-slot-remote.mjs` in one project gets a snap reservation, but `offerPart()` drops the `snapshot` flag. The wrapper then uploads a patch, `book.patch()` gives `bad`, and the part runs locally. — This is a safe fallback. Add one sentence to Breaking changes.
- [Steps] Steps 2, 7 and 8 are much longer than 2 to 5 minutes. — Split each into sub-steps (for example 7a folders, 7b need list and download, 7c build).

### Edge cases the plan should address

- A FIFO, socket or other special file that is untracked and not ignored in the run folder. Step 2 handles only missing paths, folders, symlinks and files. A `readFile` of a FIFO blocks, and builds run one at a time, so every later snapshot build waits forever. Give `{ error: 'failed' }` for any type that is not a file, a symlink or a folder.
- An active but uninitialized submodule. Git's `ls-files --recurse-submodules` skips a submodule whose repo cannot be opened, and prints the gitlink path of an inactive one (not verified in this review: a temp-repo test would prove it). In the first case the list has no submodule files and no error, so the worker tests without them. Compare the `--cached` gitlinks (`git ls-files -s` mode 160000) with the listed prefixes, and give `failed` when one is missing.
- A tracked path whose parent folder in the run folder is a symlink now. `lstat(root/a/b)` follows the symlink `a`, so the dashboard reads a file outside the root. Check that each listed path's `realpath` stays below the root, as the worker does for writes.
- Builds wait in one queue, and the worker waits at most 120 s. Several runs (or one run of 256 MB) waiting behind each other can pass 120 s and give `snapshot failed`. Say what the worker does at 120 s, and test it.
- A tracked file that a test changes in place with the same size and mtime keeps its kept SHA-256. Consider `git checkout -f HEAD` (or `git reset -q --hard` in the local repo, outside the deny list of the run's own shell) before `git clean`, because the folder's HEAD is the last snapshot.
- Tests of the target repo that read `origin`, a remote branch or the base commit see a one-commit repo with no remote in a snapshot folder. A patch folder is a worktree of a clone with `origin`. Name this difference in the docs paragraph.
- A path that macOS (HFS+) folds to `.git` with ignorable Unicode characters. `entryOk()` compares only the case. Name the rule (APFS does not fold these), or refuse paths that git's own `verify_path` refuses.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (book.mjs `capsFit`, `match()`, `reserveLimit()`, `payload()`, `hand()`, `patch()`, `patchBytes()`; worker-port.mjs `startWorkerPort()`, `BODY_MAX`; routes.mjs `offerOf()`, `projectOf()`, `originOf()`, `TEST_WORKERS_NEEDS` has `gitRaw`; server.mjs:423 `gitRaw(wt, args)` → `{ ok, out }`; worker.mjs `request(…, { rawMax })` with a POST payload works (worker.mjs:421-452); `takeReserved()` check-slot.mjs:1423; worker.mjs 1,278 lines)
- [ ] Reference implementation mirrored, deviations justified (the keep rule is mirrored as-is, which is wrong for a snapshot build: blocking 3)
- [ ] Breaking changes for changed symbols listed (consumer search done: worker.test.mjs:197 `caps` assertion not listed)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently (size limits marked provisional under Questions for the owner)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (tenant or owner, when the project scopes data) per endpoint (400, 401, 404, 410 and success per worker-port endpoint; no tenants)
- [x] Restart after dashboard changes respected (step 12; the run's report lists it)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected (example root `/Users/ana/...` is made-up)
- [ ] Global rules affect every project respected (contracts.md is under `skills/`; the plan says no skill text changes)
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (no shared contract source)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` and `Bash(node .claude/scripts/changelog-validate.mjs*)` in `.claude/settings.json`; no deny rule matches)
- [x] Release note step present (step 10)

```
Update the plan at .plans/20261221-130725-test-worker-snapshot-transport.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Stop the dashboard from reusing one file list for different runs: key the shared list of makeSnaps() by root plus the wrapper pid (the first number of the job id), or lstat every listed path before a reuse and rebuild when a size or mtime differs. Change the Decision "The list is built when the worker asks for it" and Step 2 to say this, and add a snapshot.test.mjs case: two ids of different pids, the same root, a file changed between them → two builds, and the second list has the new SHA-256. (evidence: plan Step 2 "a ready list of the same root younger than keepMs is used again for another id"; check-slot.mjs:1307 id = `${process.pid}-${ticket}-${try}`)
2. In Step 7, copy each local source (a kept file with the wanted SHA-256) into <stage>/<sha256> and check its SHA-256 during the need phase, before the build deletes or writes anything. Make the build write only from the stage. Add worker tests for a rename (git mv a.js b.js) and a swap of two files. (evidence: plan Step 7 "takes a file whose SHA-256 another kept file of the folder has … as a local copy", then "delete each kept path that is not in the new list; write each new or changed file")
3. In Steps 7 and 8: delete <folder>.manifest.json (or mark the folder bad) before the build changes the folder, and drop the snapshot folder on any refusal after the build started; the keep rule of today keeps a folder on a refusal before a setup step. After the deletes, remove the parent folders that became empty, before the writes. Add a worker test: job 1 has the file a/b, job 2 has the file a → the job runs, and a failed build does not make the next job fail. (evidence: apps/test-worker/worker.mjs:953 keep rule; worker.mjs:808-811 stepStarted is set only by onStep)

SHOULD FIX:
1. Name the assertion `assert.equal(c.calls.next[0].caps, 'patch')` under Breaking changes, and change it to 'patch,snapshot' in Step 8. (evidence: apps/test-worker/test/worker.test.mjs:175,197)
2. Put the new test cases into new files (book-snapshot.test.mjs, routes-snapshot.test.mjs, apps/test-worker/test/worker-snapshot.test.mjs), as book-placement.test.mjs and book-status.test.mjs do, and update Affected files and How to verify. (evidence: routes-test-workers.test.mjs has 753 lines, book.test.mjs 1,055, worker.test.mjs 1,554; apps/dashboard/AGENTS.md 800-line rule)
3. Remove the x-snapshot-files header from the contract, or say that the worker does not read it: request() gives no headers. (evidence: apps/test-worker/worker.mjs:440)
4. Say that only takeSnapFolder() runs in serial(key); the manifest wait, the downloads and the build run outside the git chain. (evidence: worker.mjs:455-459; plan Step 8)
5. Give the fixed git env (GIT_CONFIG_GLOBAL=/dev/null, GIT_CONFIG_NOSYSTEM=1, GIT_TERMINAL_PROMPT=0) to git init and git clean too, not only to add and commit. (evidence: plan Step 7)
6. In the root check of Step 5, pass both --git-common-dir values through realpathSync() before the compare, and check the root only when spec.patch === true. (evidence: plan Step 5; check-slot-remote.mjs:335-358 has a 2 s offer timeout)
7. In Hard rules, say that skills/bootstrap-project/references/contracts.md (below skills/, linked into ~/.claude/) changes, and keep its new lines short and generic. (evidence: plan line 53 "No change to the root CLAUDE.md or a skill text")
8. Split Steps 2, 7 and 8 into sub-steps of 2 to 5 minutes.

ADD THESE EDGE CASES:
- A FIFO, socket or other special file in the run folder → listSnapshot gives { error: 'failed' } and never calls readFile on it (a blocked read stops the one-at-a-time build chain).
- An active submodule whose files are missing (git ls-files --recurse-submodules skips it with no error) → compare the 160000 gitlinks of `git ls-files -s` with the listed prefixes, and give failed when one is missing.
- A tracked path whose parent folder in the run folder is now a symlink → the realpath of each listed path must stay below the root.
- The 120 s manifest wait of the worker runs out while builds wait in the dashboard queue → name the refusal and test it.
- A tracked file that a test changed with the same size and mtime → consider `git checkout -f HEAD` in the local repo before `git clean`.
- Target-repo tests that read origin or the base commit see a one-commit repo with no remote → name this in the docs paragraph.
- A path that HFS+ folds to .git with ignorable Unicode characters → name the rule, or refuse what git's verify_path refuses.

Do not change anything the validation did not flag.
```
