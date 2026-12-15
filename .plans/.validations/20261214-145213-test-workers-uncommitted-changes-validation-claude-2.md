**Validation round:** 2

## Plan validation: 20261214-145213-test-workers-uncommitted-changes.md

**Verdict:** APPROVE WITH CHANGES

The round-1 fixes are in the plan: the empty patch, untracked ignored files only, the exact base64 limits, the pull before the restart, the background build, `patching` in the one-offer rule, `gone` → cancel, and the 409 → `dropped` mapping. I found nothing that gives wrong, broken or unsafe work. Every failure path I traced ends with the part running locally. There are four should-fix items. Each one makes a real tree or a slow tree lose the spill, or stay in a rebuild loop, when it could be avoided.

### Blocking issues

None.

### Non-blocking concerns

- [Edge cases / contracts] The coordinator's 30 s drop window and the wrapper's confirm window are counted from different moments. The plan counts the 30 s from the reservation (Contracts line 80; book step 6, line 141: "its reservation drop time is 30 s"). The wrapper counts `CHECK_SLOT_CONFIRM_MS` (10 s) from the end of the upload (Context line 41; step 5, line 140). Worst case: the build takes 20 s and the upload 10 s (line 41), the poll sees the settled promise up to `POLL_MS` = 1 s later (template `check-slot.mjs:144`), and `withdraw()` can wait up to `LOCK_WAIT_MS` = 10 s for the line lock (`check-slot.mjs:124`). That is about 41 s, more than 30 s. The confirm then gets 410 → `dropped`, and plan 1's dropped path cancels the job and puts the part at the back of the line again. The ticket was already withdrawn, so the part loses its place. It is not `noSpill`, so the next reservation builds the same slow patch again. "a slow tree never rebuilds in a loop" (line 41) holds only for `gone` at the upload, not for this path. Suggestion: the book drops a patch reservation 30 s after the reservation when no upload came, and else 10 s after the upload (plan 1's confirm rule, counted from `patch()`). Add a book test: upload at 29 s, confirm at 35 s → `given`.
- [Correctness] Step 3 (line 138) builds the patch with porcelain `git diff --cached --binary --full-index <base>`. Porcelain `git diff` reads the user's config: `diff.noprefix` (no `a/` `b/` prefixes), `color.diff=always` (ANSI codes), `diff.external` (an external diff runs unless `--no-ext-diff`), and textconv drivers (on by default for `git diff`; git's docs say such output "cannot be applied"). With any of these set, every patch fails `git apply` on the worker → `patch failed` → `noSpill`, and the feature never works on that machine. This is safe but silent. Suggestion: use plumbing, `git diff-index --cached -p --binary --full-index <base>`, which ignores these settings. Or add `--no-color --no-ext-diff --no-textconv --src-prefix=a/ --dst-prefix=b/` to the porcelain call. Add a wrapper test: set `diff.noprefix=true` in the temp repo, and the patch still applies in a fresh clone.
- [Contracts] `uploadPatch()` maps every status that is not 200/404/503/410/409 to `error` (Contracts line 90). On `error` the wrapper offers again after the gap with `<try>` + 1 (step 5, line 140). A 413 (the patch is over the coordinator's limit, for example with `CHECK_SLOT_PATCH_MAX` set above 8388608, which line 88 allows: "whole number ≥ 1") or a 400 then gives an endless loop: reserve, build, upload, 413, cancel, every 5 s. Suggestion: map 413 to the `too big` path (message and `noSpill`) and 400 to `noSpill` (as plan 1's `bad`). Or cap `CHECK_SLOT_PATCH_MAX` at 8388608.
- [Correctness] Step 3 sets `maxBuffer` to max + 1 MB. A patch larger than that makes `execFile` fail with `ERR_CHILD_PROCESS_STDIO_MAXBUFFER`. Under the rule "`failed` on a git error", the wrapper then prints `changes not sent (patch build failed)` and not `changes too big for a worker`. Both paths end with `noSpill`, so only the message is wrong. Suggestion: map the maxBuffer error code to `too big`.
- [Template gaps] Endpoint access (line 76) and Contracts (line 85: "401, 404, 410 as in Endpoint access") do not list the 400 that step 7 (line 142) and the worker-port test (line 156) give for a bad name or id on `GET /worker/patch`. Add 400 to both.
- [Naming] `book.patch(id, { sha256, bytes })` takes a Buffer as `bytes` (step 6, line 141). The job's `patch: { sha256, bytes }` (line 83) is a number. Two meanings for one key name is easy to get wrong. Suggestion: `patch(id, { sha256, data })`.
- [Tests] The book test "two patches that pass 64 MB together → the second gives `full`" (line 155) needs real Buffers of more than 32 MB each, because the book does not check the 8 MB limit. Or it needs nine 8 MB patches. Suggestion: a `makeBook({ patchStoreMax })` option (default 64 MB), so the test uses small Buffers.
- [Scope / parent] Parent item 2 (`.plans/20261213-231135-test-workers-parent.md:29`) still says "not written yet" and limits the plan to "a pipeline's scoped run (`check-slot.mjs one`)". This plan spills every suite (Decisions line 53, based on the owner decision "Spillover for every run", parent line 13). Round 1 (F16) moved the parent update to the lead after the loop. It is not done yet. Make sure the parent item names this file and "every suite" before launch. `docs/roadmap.md:44` also still says "plans 2 to 4 are not written yet". Step 11 changes that line only after the build.

### Edge cases the plan should address

- `spillable()` runs once at the start of the run (plan 1 step 4: "run `spillable(...)` once"). A run that starts with a clean tree at an origin commit (`dirty: false`) gets a clean offer with no patch. If the agent then edits or commits while the part waits, the worker runs the old commit. A local start at that moment would read the new tree. Plan 2 makes the dirty case read the tree late (the build after the reservation, line 41), but not this case. Suggestion: run `spillable()` again before each offer (the 5 s gap makes it cheap), or say in Context that this case is accepted.
- `git rev-parse --git-path index` and the later git calls use an inherited `GIT_INDEX_FILE`, `GIT_DIR` or `GIT_WORK_TREE`, for example when a git hook runs the tests. Remove these variables from the env of the build's git calls (keep only the temp `GIT_INDEX_FILE`).
- An untracked folder that is not ignored and has its own `.git` (an embedded repo) goes in as a gitlink with `git add -A`. The patch then has a `Subproject commit` change that `git apply` cannot reproduce on the worker. This is a refusal (safe). Mention it, or skip gitlinks with `--ignore-submodules`.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated. Existing code checked: `envWhole` at `check-slot.mjs:154`, `splitArgs` at `:215`, `main` at `:978`, `body()` at `server.mjs:486-491` (no size limit), the `changes` flag at `server.mjs:688-706`, the `## Test line` heading at `contracts.md:86`, the "Test line" section at `plans-dashboard.md:200`, the Test workers line at `roadmap.md:44`. The plan-1 names (`spillable`, `offerPart`, `confirmPart`, `cancelJob`, `makeBook`, `seen`, `startWorkerPort`, `testWorkersRoutes`, `runJob`, `withdraw`) match plan 1's text. They are not on `main` yet: `features/test-workers/` and `apps/test-worker/` do not exist, and step 1 checks them after the merge.
- [x] Reference implementation mirrored, deviations justified (JSON + base64 because `body()` parses JSON; 30 s wait)
- [x] Breaking changes for changed symbols listed (the consumers of `spillable()` are only plan-1 files; the plan-1 test cases whose result changes are named)
- [x] Wiring & registration matches the code (no new module; new rows in the plan-1 route list and the worker-port handler; `render.mjs` copies the template folder)
- [x] Scope stays inside the goal; no open decision is taken silently (the "every suite" scope is based on an owner decision; the parent text still needs the update)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (the 410 for another worker on `/worker/patch`; there is no tenant)
- [x] Restart after dashboard changes respected (Hard rules, step 14)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected (no `remote.json` → no git or HTTP call)
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (no shared contract source)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` in `.claude/settings.json:38` and `RUN_EXTRA_ALLOW` of `auto-pipeline.sh:81`; no deny rule matches; all of them use the test rows)

```
Update the plan at .plans/20261214-145213-test-workers-uncommitted-changes.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
(none)

SHOULD FIX:
1. Make the coordinator's drop time of a patch reservation match the wrapper. Drop it 30 s after the reservation when no upload came, else 10 s after the upload (plan 1's confirm rule, counted from book.patch()). Today the 30 s count from the reservation (Contracts, step 6), while the wrapper counts CHECK_SLOT_CONFIRM_MS from the end of the upload. Build 20 s + upload 10 s + POLL_MS 1 s + withdraw() lock wait up to 10 s is more than 30 s, so the confirm gets 410 and the withdrawn part goes to the back of the line and rebuilds. Add a book test: upload at 29 s, confirm at 35 s → given. (evidence: plan lines 41, 80, 141; check-slot.mjs:124, :144)
2. In buildPatch() use the plumbing command `git diff-index --cached -p --binary --full-index <base>`, or add `--no-color --no-ext-diff --no-textconv --src-prefix=a/ --dst-prefix=b/` to git diff, so the user's diff.noprefix, color.diff, diff.external or a textconv driver cannot make every patch fail to apply. Add a wrapper test with diff.noprefix=true in the temp repo. (evidence: plan line 138)
3. In uploadPatch() map 413 to the "too big" path (message, noSpill) and 400 to noSpill, or cap CHECK_SLOT_PATCH_MAX at 8388608. Today 413 and 400 are "error", which offers and rebuilds again every gap with no end. (evidence: plan lines 88, 90, 140)
4. In buildPatch() map the execFile maxBuffer overflow (ERR_CHILD_PROCESS_STDIO_MAXBUFFER) to { error: 'too big' }, not 'failed'. (evidence: plan line 138)
5. Add the 400 (a bad name or id, with the token) of GET /worker/patch to the Endpoint access row and to Contracts. (evidence: plan lines 76, 85, 142)
6. Rename the Buffer argument of book.patch(id, { sha256, bytes }) (for example to data), because the job's patch.bytes is a number. (evidence: plan lines 83, 141)
7. Give makeBook() a patchStoreMax option (default 64 MB), so the "store full" book test uses small Buffers. (evidence: plan line 155)
8. Before launch, make sure parent item 2 names this plan file and its "every suite" scope (round-1 F16 is still open). (evidence: .plans/20261213-231135-test-workers-parent.md:29)

ADD THESE EDGE CASES:
- spillable() runs once at the start (plan 1). A run that is clean at the start and changes while it waits sends a clean offer of the old commit. Run spillable() again before each offer, or say in Context that this case is accepted.
- Remove an inherited GIT_INDEX_FILE, GIT_DIR or GIT_WORK_TREE from the env of the build's git calls (for example a test run started by a git hook).
- An untracked, not ignored folder with its own .git goes in as a gitlink and the patch fails on the worker (a refusal). Mention it, or skip gitlinks.

Do not change anything the validation did not flag.
```
