**Validation round:** 1

## Plan validation: 20261222-145500-snapshot-submodule-runs.md

**Verdict:** APPROVE WITH CHANGES

The core design is sound. I found no version mix of wrapper, dashboard and worker in which a run that is snapshot-only at its offer becomes a patch job or tests the base commit. One part of the key requirement is not met: some exits keep the run local with no printed reason.

### Blocking issues
- [Goal: the reason is printed] Three exits keep a snapshot-only run local with no reason, and no step covers them — `skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:1574-1580` (`takeReserved()`: a tree mismatch sets `noSpill = true` and prints nothing), `:983` with `:963-967` (`aheadOffers()`: `refuse(null)` sets `stop` and prints nothing; `main()` copies it to `noSpill` at `:1337`), and `:1704` (the kinds `error` and `other` only set the gap) — Steps 11 and 14 add `snapshotOnly` to both tree checks, so they add a new way into the silent exits. Example: a run with only a changed top-level file is offered as `patch: true` and queued; the OpenAPI export then writes into `contracts`; the reservation comes, `snapshotOnly` differs, the job is cancelled, and the run offers nothing more and says nothing while the worker is free. This is the silent wait that the Goal (plan line 10) and the owner decision exclude — Fix: in both tree checks, when the tree now is snapshot-only (or was), cancel the job and do not stop the offers: the part goes back to `wait` with the next try id, and the next offer uses the new tree. If the plan keeps the stop, it must print a fixed reason (for example `whySnap('files changed')`). For a snapshot-only run, the kinds `error` and `other` print `whySnap('no answer')` once and offer again after the gap. Add a wrapper test for each exit.

### Non-blocking concerns
- [Tests: flaky] The case `submodules` keeps its 2500 ms timer — `test/check-slot-remote.test.mjs:545`; the comment at `:585-586` says that a fixed timer lost this race under load — today the case needs no offer; after the plan it must reach an offer and a cancel before the ticket starts. Free the held ticket from the fake coordinator's cancel or offer handler (the function form of `h` in `spillRun()`, `test/check-slot-remote-helpers.mjs:147`), with a long `freeAfter`. Use the same form for the new `none`, 400 and "reserved with no snapshot" tests.
- [Tests: incomplete change] The same test also asserts zero offers for `submodules` (`test/check-slot-remote.test.mjs:566-569`), the exact line with only `SPILL_WHY.submodule` (`:571-572`), and says "a changed submodule → no offer" in its title (`:525`) — the plan names only the new offer expectation. Say that the reason line becomes `changes in a submodule, no snapshot support`, and that the title and the loop change.
- [Tests: harness] The `build()` helper always makes a worker with `patch` and `snapshot` caps (`apps/dashboard/features/test-workers/routes-snapshot.test.mjs:51`), and `offerUntil()` repeats only on 204 (`:88-96`) — the test "no worker with `snapshot` caps" needs a caps option, and the test "after the release the same id gets the snapshot" needs a helper that also repeats on 200 `none`.
- [Reason text] `book.offer()` gives null also for a worker that is off, a worker with another OS, and an `ahead` offer with no free worker above this computer (`apps/dashboard/features/test-workers/book.mjs:447-451`, `:542-543`, `:561`) — `no snapshot worker` is then not the full truth. Name in the guide that the text means "no worker that can take this part as a snapshot".
- [Book invariant] Step 5 lets a spec with `snapshotOnly` fit by caps only, but `reserve()` makes a snapshot job only when `spec.snapshot === true` too (`book.mjs:429`) — the route sets both, so this is safe today. Let `capsFit()` need `spec.snapshot === true` as well, so the book cannot make a patch job of such a spec.
- [Docs] `skills/bootstrap-project/references/contracts.md:116` still says that a root with `.gitmodules` gives null, which is already wrong, and `skills/bootstrap-project/references/checklist.md:22` says that a run with changes sends its base commit and a patch — step 17 edits the first file: correct "The patch rule" there too. Correct the checklist row, or say why it stays.
- [Steps] Steps 7, 13, 14, 15 and 18 each hold several changes and are longer than 2 to 5 minutes — split them (for example 15 into one step per test file).

### Edge cases the plan should address
- A lost offer answer, then a submodule edit — the wrapper sends the same id again (`check-slot.mjs:1698-1699`), and the book answers from the old patch spec (`routes.mjs:614`). The missing `snapshot: true` makes the wrapper cancel, so no old code is tested, but it then prints `no snapshot support` and stops the offers although a snapshot is possible. Cancel the unsure id and take the next try when `snapshotOnly` changed.
- The third job of the end-to-end test — parts of one wrapper pid share a list for 60 s (`snapshot.mjs:257-279`), so the third job also needs its own pid, or it proves nothing about a new list.
- A submodule path that is deleted, or replaced by a symlink, after the good root check (kept 5 min) — the list gives `failed`, the worker refuses `snapshot failed`, and the wrapper prints it. Add one list test for the throw of step 1.

### Version mixes checked
| Mix | Result | Evidence |
| --- | --- | --- |
| new wrapper, dashboard of today | 400, no job | `routes.mjs:231`, `:606` |
| new `check-slot.mjs`, old `check-slot-remote.mjs` | null and the reason | `check-slot-remote.mjs:197`, `:220` |
| old `check-slot.mjs`, new `check-slot-remote.mjs` | null and the reason (no `snapshot: true`) | `check-slot.mjs:1447` |
| new wrapper and dashboard, worker with only `patch` caps | `none`, no job | step 5, `book.mjs:320`, `:449` |
| the worker polls again without `snapshot` caps | lost, never a patch | `book.mjs:340-341` |
| a reservation with no `snapshot: true` | cancel, no upload | steps 11 and 14 |
| worker of #450, new `subs` lines | accepted; used only in the install key | `snapshot-format.mjs:59`, `worker.mjs:897`, `:619`; `subLines()` keeps the hash (`install-step.mjs:43-47`) |

### Not verified
- That `git ls-files --cached --recurse-submodules` lists a submodule on another commit and a staged new file: the plan says it was checked in a temp repo. The new list tests would prove it.
- That `workers.json` of the owner has `"snapshot": true`, and that the worker has the #450 code.
- Rules in `.claude/settings.local.json` or the user settings. No command of the plan depends on them.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [ ] Tests cover success / validation error / 401-403 / 404 / another scope (tenant or owner, when the project scopes data) per endpoint — success, 400 and another origin are covered, access does not change; the tests of the silent exits are missing
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`.claude/settings.json:38`, `:53`)
- [x] Release note step present (or `no-changelog` justified)

```
Update the plan at .plans/20261222-145500-snapshot-submodule-runs.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Remove the silent local exits of a snapshot-only run. In steps 11 and 14, when the tree check after a reservation fails and the tree is or was snapshot-only, cancel the job and let the part be offered again with the next try id (no stop), or print a fixed reason when the offers stop. In step 13, let the kinds `error` and `other` of a snapshot-only run print `whySnap('no answer')` once and offer again after the gap. Add a wrapper test for each exit, also for a submodule edit that comes while a normal patch offer is queued. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:1574-1580, :983, :963-967, :1337, :1704)

SHOULD FIX:
1. In the case `submodules` and in the new wrapper tests that end with a local run, free the held ticket from the fake coordinator's handler, not with a 2500 ms timer. (evidence: test/check-slot-remote.test.mjs:545, :585-586)
2. Name the other assertions of the test "the base: …" that change: the zero-offer loop, the exact reason line and the title. (evidence: test/check-slot-remote.test.mjs:525, :566-572)
3. Name the harness changes of routes-snapshot.test.mjs: a caps option for build(), and a repeat helper that also handles 200 none. (evidence: apps/dashboard/features/test-workers/routes-snapshot.test.mjs:51, :88-96)
4. Say in the guide what `no snapshot worker` covers (a worker that is off, another OS, no snapshot caps). (evidence: apps/dashboard/features/test-workers/book.mjs:447-451)
5. Let capsFit() need spec.snapshot === true for a snapshotOnly spec. (evidence: apps/dashboard/features/test-workers/book.mjs:429)
6. Correct the stale `.gitmodules` sentence of "The patch rule" and the check-slot row of the checklist. (evidence: skills/bootstrap-project/references/contracts.md:116, skills/bootstrap-project/references/checklist.md:22)
7. Split steps 7, 13, 14, 15 and 18 into smaller steps.

ADD THESE EDGE CASES:
- An offer whose answer was lost, then a submodule edit: cancel the unsure id and use the next try.
- The third job of the end-to-end test has its own wrapper pid.
- A submodule path that is gone or is a symlink when the list is made gives `failed`.

Do not change anything the validation did not flag.
```
