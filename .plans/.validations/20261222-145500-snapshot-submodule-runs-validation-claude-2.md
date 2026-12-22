**Validation round:** 2

## Plan validation: 20261222-145500-snapshot-submodule-runs.md

**Verdict:** APPROVE WITH CHANGES

The safety core holds in every version mix of wrapper, dashboard and worker: I found no path where a run with submodule edits, once detected, becomes a patch job. One promise is not met: with ahead offers and a free local line, the run stays local and prints no reason.

### Blocking issues
- [Goal / printed reason] Step 13 says that after a failed `ahead` offer "the offer from the line goes on and prints the reason". That is true only when the ticket waits. When the local line is free, the join starts the ticket at once (`startHead()`), the loop runs the part, and `spillStep()` never offers it. — `.claude/scripts/check-slot.mjs:1352` (start at the join), `:1748-1763` (runs here, then the loop ends before `:1768`), `:974-977` (`none` ends the walk with no text); the test title at `test/check-slot-remote.test.mjs:1199` proves the path ("ahead: a 204 → one local run at once and no second offer"). — With the owner's order on, a cold root check over 1 s (or switch off, no snapshot worker, an old dashboard) gives a local run with no reason, which is the silent case that this plan must remove. The planned test of an `ahead` `none` covers only a part that waits. — Fix: `aheadOffers()` keeps the reason of a snapshot-only end (`none` with `r.reason`, `bad`, no `snapshot: true`, `error`/`other`) and prints it, or returns it so that `main()` prints it. `whySaid` and `whySnap()` are now planned beside `why()` at `:1439-1445`, after the join, so they must move above the `aheadOffers()` call to print each reason once. Add a wrapper test: `ahead: true`, a free line, `none` → the reason once, one local run.

### Non-blocking concerns
- [Wrong reason] Step 9 maps each null of `book.offer()` to `no snapshot worker`. For an `ahead` offer, null also means "the worker is busy" or "no worker above this computer" (`book.mjs:542`, `:560-561`). — Once ahead reasons are printed, the text would be wrong for a busy `mini`. — Use another fixed text for an `ahead` offer, for example `no snapshot worker free`.
- [Test harness] Step 10 lets `offerUntil()` repeat on each `200 { state: 'none' }`. A final reason (`root check timeout`, `no snapshot worker`) then repeats for 20 s and fails (`routes-snapshot.test.mjs:88-96`), and the planned timeout test expects exactly such an answer. — Repeat only for the reason `root check not ready`.
- [Shared list] The parts of one wrapper run share a file list for 60 s (`snapshot.mjs:224-227`, `:279-280`). Example: part 3 goes as a normal snapshot, then a `contracts` file is edited, and part 2 is offered as snapshot-only within 60 s: it gets the list from before the edit. `packBatch()` reports `changed` only for a file that the worker asks for, so a warm folder that has the old content tests it. — This is the documented design for all changes, but steps 16 and 17 create a new case. Do not share a build across the two kinds, or say in the plan that a run has one tree per 60 s.
- [Late root check, ahead] An `ahead` offer is sent once, so a cold root check over 1 s starts the run here when the line is free, also with a free worker that the owner ranked first. — The owner decision covers only "waits in the local line". Either repeat the ahead offer for a short time while the reason is `root check not ready`, or write this result under Decisions taken for the owner.
- [Stale comments] `subs` is described as the plain submodule status text in `apps/test-worker/snapshot-format.mjs:55`, `apps/test-worker/snapshot.mjs:336` and `apps/test-worker/worker.mjs:600-601`. — Update at least the comment of `snapshot-format.mjs` (the shared format) and add the file to Affected files.

### Edge cases the plan should address
- A submodule edit during the build or upload of a normal patch (up to 25 s) — the tree check runs before the build (`check-slot.mjs:1573-1600`, ahead `:982-992`), and `git diff-index` does not carry a dirty submodule at the same commit, so the worker tests the old submodule. A second `spillable()` check before the confirm closes this window.
- `status.showUntrackedFiles=no` in the user's git config — the `git status` of `spillable()` (`check-slot-remote.mjs:211`) sets no `--untracked-files`, so a run whose only change is a new submodule file can look clean and go to the git path with old code. Not verified in a repo; a `spillable()` test with this config proves it. The fix is `--untracked-files=normal`.
- A nested submodule with `ignore = all` in the `.gitmodules` of its parent submodule — `--ignore-submodules=none` acts on the top repo, and git reads the inner setting for the nested one, so the edit can be hidden. Not verified; the same test form proves it.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (tenant or owner, when the project scopes data) per endpoint (local endpoint; access unchanged; 400, other origin and no project covered)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (the ahead offer with a free line has no test)
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`.claude/settings.json:38`, `:53`)
- [x] Release note step present (or `no-changelog` justified)

```
Update the plan at .plans/20261222-145500-snapshot-submodule-runs.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Step 13 and step 14: print the reason of a snapshot-only run also when its ahead offer fails and the free local line starts the part at once. Keep the reason in aheadOffers() for the ends none, bad, no snapshot: true, error and other, move whySaid and whySnap() above the aheadOffers() call in main(), and print each reason once per run. Add a wrapper test: ahead: true, a free line, none with a reason → the reason once, one local run. (evidence: .claude/scripts/check-slot.mjs:974-977, 1352, 1439-1445, 1748-1768; test/check-slot-remote.test.mjs:1199)

SHOULD FIX:
1. Step 9: give an ahead offer with no free worker another reason than "no snapshot worker", for example "no snapshot worker free", and add it to Contracts and the docs step. (evidence: apps/dashboard/features/test-workers/book.mjs:542, 560-561)
2. Step 10: offerUntil() repeats a 200 none only for the reason "root check not ready". (evidence: apps/dashboard/features/test-workers/routes-snapshot.test.mjs:88-96)
3. Do not share a file list between a normal snapshot job and a snapshot-only job of one run, or state in the plan that the parts of a run share one tree for 60 s. (evidence: apps/dashboard/features/test-workers/snapshot.mjs:224-227, 279-280)
4. Repeat an ahead offer for a short time on "root check not ready", or add the result (the run starts here when the line is free) under Decisions taken for the owner. (evidence: .claude/scripts/check-slot.mjs:974-977)
5. Update the subs comment of apps/test-worker/snapshot-format.mjs and add the file to Affected files. (evidence: apps/test-worker/snapshot-format.mjs:55)

ADD THESE EDGE CASES:
- A submodule edit during the patch build or upload of a normal run: check spillable() again before the confirm, and cancel the job when the run became snapshot-only.
- status.showUntrackedFiles=no in the git config: spillable() passes --untracked-files=normal, with a test for a new submodule file.
- A nested submodule with ignore = all in its parent submodule: a spillable() test; when the edit is hidden, name the limit or fix it.

Do not change anything the validation did not flag.
```
