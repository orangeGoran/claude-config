# Plan: a run with submodule edits goes to a snapshot worker

- **Base**: main
- **Parent**: `.plans/20261221-130724-test-worker-snapshot-parent.md`
- **Tickets**: orangegoran/claude-config#464
- **Lane**: full (R1 size: 7 files, limit 4)

## Goal

A test run whose repo has edited files in a git submodule goes to a test worker as a snapshot of its exact working tree. Today `spillable()` refuses it (`SPILL_WHY.submodule`), so it waits in the local line also while a worker is free. A patch cannot carry submodule edits, so such a run is **snapshot-only**: it never becomes a patch job and never tests old code. When no snapshot is possible, it waits in the local line and the wrapper prints why. It serves child plan 2 of the parent plan.

Example, step by step:

1. Ana's pipeline run works in `/Users/ana/worktrees/acme-api/add-x`. The OpenAPI export wrote 4 files in the submodule `contracts`: 3 changed files and the new file `contracts/schemas/order.yaml`. Nothing is committed.
2. The run starts `node .claude/scripts/check-slot.mjs full` and its part waits in the line. The worker `mini` is free.
3. Today: `[check-slot] not offered to test workers (changes in a submodule); waits in the line here`.
4. After this plan: the wrapper sends `POST /api/workers/offer` with `patch: "snapshot"` and its `root`. The dashboard answers `200 { state: "reserved", worker: "mini", snapshot: true }`, and the wrapper prints `[check-slot] part 1/1 sent to worker mini (snapshot)`.
5. `mini` gets the file list, with the 4 `contracts` files as they are on Ana's disk, downloads only the files that it does not have, and runs the suite.
6. When the root check of the dashboard is late, the answer is `200 { state: "none", reason: "root check not ready" }`. The wrapper prints `[check-slot] not offered to test workers (changes in a submodule, root check not ready); waits in the line here` once, and offers again after 5 s. The same happens with `snapshot switch off` and `no snapshot worker`.

## Context

- Parent plan sections: Owner decisions (2026-12-22, submodule edits), Child plans (item 2), Facts.
- Decisions taken for this plan: parent open decision 3 — send the edited submodule files in the snapshot (owner, 2026-12-22).
- Open decisions this plan does not take: parent open decisions 2 (leave-out rule), 4 (storage), 5 (install cache). The rest of the snapshot-only runs (no commit on origin, a worker with no git login) stays in the parent as item 3.
- What works already: `listSnapshot()` of `apps/dashboard/features/test-workers/snapshot.mjs` lists the tracked files of checked-out submodules as they are on disk (`git ls-files --cached --recurse-submodules` reads the index of the submodule, so also a submodule on another commit and a staged new file). Checked in a temp repo with a nested submodule on 2026-12-22.
- What is missing in the list: a new file in a submodule that is not staged. `git ls-files --others --exclude-standard` in the top folder does not look into submodules (same check: `contracts/new.txt` and `contracts/inner/deep.txt` were in no list). So lifting only the spill rule would test a tree without the new files.
- What can hide an edit from `spillable()` today: a Git setting `status.showUntrackedFiles = no` hides a new file in a submodule, and `ignore = all` for a nested submodule in the `.gitmodules` of its parent hides an edit in it, also with `--ignore-submodules=none` (checked in a temp repo on 2026-12-22). Such a run would go as a patch without the edit.
- What is missing in the install key: `installIn()` of `apps/test-worker/worker.mjs` uses the submodule status text of the list (`subs`), which has the commit of each submodule and no trace of uncommitted edits. An install step that reads or copies submodule files (a `file:` package, a generate step) would keep the old result in the warm folder.
- Old data: none. The answers and the offers live only in memory. A warm snapshot folder runs its install one more time, because its key text changes once.

### How the change reaches the other projects, and the update order

1. **Dashboard first.** Merge, pull in the main checkout, `npm run restart`. It accepts old wrappers with no change.
2. **Workers: no update.** The worker code does not change. A worker whose poll has `caps=patch,snapshot` (#450) is enough; an older worker gets no snapshot-only job.
3. **Switch.** `"snapshot": true` in `workers.json` must be on (it is read at the dashboard start).
4. **Wrappers last.** `check-slot.mjs` and `check-slot-remote.mjs` are core templates in `skills/bootstrap-project/templates/core/dot-claude/scripts/`. Each project, also claude-config, gets them with `/bootstrap-project --upgrade` (or the **bootstrap update ▶** button, which opens a draft PR). A run gets the new behavior when its branch has the new wrapper; a run on an older branch waits in the local line as today.

Each wrong order is safe:

| Wrapper | Dashboard | Result for a run with submodule edits |
| --- | --- | --- |
| old | old or new | no offer, `changes in a submodule` (as today) |
| new | old | `offerOf()` refuses `patch: "snapshot"` with 400: the run waits in the local line, reason `no snapshot support` |
| new | new, switch off | `none`, reason `snapshot switch off` |
| new | new, switch on, no worker with `snapshot` caps | `none`, reason `no snapshot worker` |
| new `check-slot.mjs`, old `check-slot-remote.mjs` | any | no offer: the old `spillable()` ignores the new option |
| old `check-slot.mjs`, new `check-slot-remote.mjs` | any | no offer: the new `spillable()` needs the option `snapshot: true` |

## Decisions taken for the owner

- **Split:** this plan has only the submodule part; "no commit on origin" and "a worker with no git login" stay in the parent as item 3 — they need other rules in the worker and in the offer, and the main case does not need them.
- **Wire form:** the offer says `patch: "snapshot"`, not a new key — an older dashboard answers 400 to it, so it can never hand out the base commit or an incomplete snapshot.
- **Reason in the answer:** a snapshot-only offer with no worker gets `200 { state: "none", reason }`, not 204 — 204 has no body, and the wrapper must print the reason. All other offers keep 204.
- **Install key:** the list adds one line with a hash of all submodule files, always, not only for edited submodules — no extra git call and no race between a status read and the list; the cost is one more install per warm snapshot folder after the update.
- **Tree that changes during an offer:** when submodule edits appear or go away between the offer and the reservation, the job is cancelled and the part is offered again — the rule of today (no more offers) would leave the run in the line with no reason.
- **Ahead offer with a late root check:** the offer is sent once, so with a free local line the part runs here at once and the wrapper prints the reason — a wait for the worker would hold a run that can start now.
- **One list per run:** the snapshot-only parts of one run share a file list for 60 s, as all snapshot parts do today — all parts of a run then test the same tree. The list is made when the worker asks for the first part.
- **Mac-only marks in submodules:** the marks of all checked-out submodules count, also for a run with no submodule edits — one rule for all runs, and the safe side.
- **Late root check:** a snapshot-only run is offered again every 5 s, also after a root check that timed out — each retry is one small HTTP call, and a patch is not possible.

## Hard rules

- **Restart after dashboard changes.** `apps/dashboard/features/` changes: the run report lists `npm run restart` in the main checkout after the merge under Open items. The run does not restart.
- **No npm dependencies.** Only Node built-ins; no new package.
- **Public repo: no private data.** Reasons are fixed texts with no path and no origin. Tests and docs use made-up repos (`acme-api`, `contracts`).
- **Global rules affect every project.** The templates `check-slot.mjs` and `check-slot-remote.mjs` and `references/contracts.md` and `references/checklist.md` change. They reach every bootstrapped project through its upgrade PR. The text stays generic.
- **Never stop processes by name.** Tests stop only their own child processes by PID, with the existing helpers.
- **Tests for logic changes.** The feature tests are in `apps/dashboard/features/test-workers/`, the worker test in `apps/test-worker/test/`, and the wrapper tests in `test/`.
- **Docs: current state only.** The guide items are replaced by the new behavior, one line per paragraph, with no history.

## Endpoint access

| Endpoint | Method | Access |
| --- | --- | --- |
| `/api/workers/offer` | POST | Unchanged: this computer only, by the checks of the main port |

## Contracts

- `POST /api/workers/offer`, body: `patch` can also be `"snapshot"` (a run with submodule edits: only a snapshot is allowed). Consumers: `offerOf()` of `routes.mjs`, `offerPart()` of `check-slot-remote.mjs`.
- `POST /api/workers/offer`, answer: only for `patch: "snapshot"`, `200 { state: "none", reason }`, where the other offers get 204. Reasons: `snapshot switch off`, `no snapshot worker`, `no test worker project`, `no snapshot worker free`, `root check not ready`, and the reasons of `checkRoot()` and `rootOf()` (`root check timeout`, `no run folder`, `not a work tree`, `other origin`, `submodule not checked out`, `git error`).
- `spillable()` option `snapshot: true` and answer key `snapshotOnly: true`. Consumers: `aheadOffers()` and `spillNow()` of `check-slot.mjs`.
- `submodulePaths(root)` is a new helper (not exported) of `check-slot-remote.mjs`; `markedFiles()` keeps its signature and also reads submodules.
- `book.snapshotOf()` gives `{ root, only }`, and `manifest()` of `makeSnaps()` gets the optional third argument `only`. Consumer: `snapshotRoute()` of `worker-port.mjs`.
- `offerPart()`: the kind `none` can have `reason`.
- The spec of `book.offer()` gets the optional key `snapshotOnly: true`, which needs `snapshot: true` beside it: a spec with only `snapshotOnly` fits no worker. The worker does not get it: `payload()` lists its keys.
- `GET /worker/manifest`: `subs` has one more line `files <sha256>` when the repo has submodules. The line has a fixed size, so the 1 MB limit of `listOk()` stays far away; a list over the limit gives `failed`, and the run goes back to the local line with that refusal. Consumer: `installKeyOf()` through `installIn()` of the worker, which uses the text only as a part of the key.

## Reference implementation

- Closest existing pattern: the snapshot of a run with changes (#450) and its late root check (#462).
- Files read end to end: `apps/dashboard/features/test-workers/routes.mjs`, `apps/dashboard/features/test-workers/snapshot.mjs`, `apps/test-worker/snapshot.mjs`, `apps/test-worker/snapshot-format.mjs`, `.claude/scripts/check-slot-remote.mjs` (equal to its template), `test/check-slot-remote-snapshot.test.mjs`, `test/check-slot-remote-helpers.mjs`; the offer, reservation and hand-out parts of `book.mjs`; the test-worker parts of `check-slot.mjs`; `runJob()` and `installIn()` of `worker.mjs`
- Mirror: the `patch: true` option of `spillable()` (a caller must say what it can send) → `snapshot: true`; the `spec.patch` rule of `capsFit()` → `spec.snapshotOnly`; `why()` of `main()` → `whySnap()`; the test "the real worker port, job book and snapshot module" → the same test with submodules
- Deviations: an answer 200 `none` in place of 204 — the reason must reach the wrapper

## Affected files

- `apps/dashboard/features/test-workers/snapshot.mjs` — modified: the new files of each submodule, the files line in subs, no shared list across the two kinds, the doc comments
- `apps/dashboard/features/test-workers/snapshot.test.mjs` — modified: the submodule list tests
- `apps/dashboard/features/test-workers/worker-port.mjs` — modified: the kind of the job goes to the list
- `apps/dashboard/features/test-workers/worker-port.test.mjs` — modified: the manifest call has the kind of the job
- `apps/test-worker/snapshot-format.mjs` — modified: one doc comment (the text about subs)
- `apps/dashboard/features/test-workers/book.mjs` — modified: the caps rule of a snapshot-only spec, the kind in the answer of snapshotOf, the doc comments
- `apps/dashboard/features/test-workers/book-snapshot.test.mjs` — modified: the snapshot-only spec tests
- `apps/dashboard/features/test-workers/routes.mjs` — modified: the offer check, the none answer with its reason, the doc comments
- `apps/dashboard/features/test-workers/routes-snapshot.test.mjs` — modified: the snapshot-only offer tests
- `skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot-remote.mjs` — modified: the submodule paths, the marks in submodules, the snapshot option of spillable, the offer body, the none reason, the doc comments
- `skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs` — modified: the snapshot-only run in the ahead offers and in the line, the reason lines, the header comment
- `test/check-slot-remote.test.mjs` — modified: the spillable and base tests with a changed submodule
- `test/check-slot-remote-snapshot.test.mjs` — modified: the snapshot-only wrapper tests
- `apps/test-worker/test/worker-snapshot.test.mjs` — modified: the end-to-end test with submodules
- `skills/bootstrap-project/references/contracts.md` — modified: the spill rule, the snapshot rule and the messages of "Test line"
- `skills/bootstrap-project/references/checklist.md` — modified: the check-slot row
- `docs/plans-dashboard.md` — modified: the items "The patch rules", "The snapshot files", "The snapshot folders" and "When a run keeps the patch"
- `docs/roadmap.md` — modified: the Test worker snapshot line
- `.plans/20261221-130724-test-worker-snapshot-parent.md` — modified: item 2 is built
- `changelog.d/20261222-snapshot-submodule-runs.yaml` — new: the release note

## Wiring & registration

No new wiring — no model, module, route, queue or cross-module provider. `/api/workers/offer` keeps its row in `routes`.

## Breaking changes

None for a caller that does not change. `spillable()` without `snapshot: true` still gives null for a changed submodule. `capsFit()` is exported by `book.mjs`; its answer changes only for a spec with `snapshotOnly`. The `subs` text of the manifest gets one more line: the only reader is the install key of the worker.

## Steps

1. `apps/dashboard/features/test-workers/snapshot.mjs`: add `submodulesOf(root, signal)`. It runs `git ls-files -z --stage` in `root` (same `spawn` and `nulSplit()` as `addPaths()`), takes each entry that starts with `160000 ` (the path is the text after the tab; an unmerged path comes more than once and counts once), and goes into each one, so nested submodules are found. It gives the paths relative to `root` with `/` separators. A submodule path that is not a real folder (`lstat`, no symlink) or has no `.git` throws: a git call there would read the parent repo.
2. Same file, `addPaths(root, args, paths, signal, prefix = '')`: the git call runs in `path.join(root, prefix)` and adds `prefix + p`. In `listSnapshot()`, after the two calls of today, call `addPaths(root, ['--others', '--exclude-standard'], paths, signal, sub + '/')` for each path of `submodulesOf()`. An untracked repo in a submodule comes as `x/` and gives `failed`, as in the top folder.
3. Same file, `listSnapshot()`: after the file loop, when `submodulesOf()` gave a path, add one line `files <sha256>\n` to `subs`. The hash is the SHA-256 of `JSON.stringify()` of the `[path, mode, sha256]` of each list entry below a submodule path, in list order. When the git text does not end with a new line, add one first. Keep the check for a line that starts with `-` on the git text only. Update the text about `subs` in the doc comment of `listOk()` in `apps/test-worker/snapshot-format.mjs`. Update the doc comment of `listSnapshot()` (new files also in submodules; what the extra line is for).
4. `snapshot.test.mjs`: add the list tests of **Unit tests**.
5. `apps/dashboard/features/test-workers/book.mjs`, `capsFit()`: a spec with `snapshotOnly: true` fits only when the spec has `snapshot: true` too and the worker has `snapshot` caps; this rule comes before the other rules. So the book never makes a patch job of such a spec: with no `snapshot: true` it fits no worker and `offer()` gives null. `hand()` ends the reserved job as lost (`no snapshot caps`) when the worker polls again without the caps, as today. Update the doc comments of `capsFit()` and `makeBook()`.
6. `book-snapshot.test.mjs`: add the book tests of **Unit tests**.
7. `apps/dashboard/features/test-workers/snapshot.mjs`, `makeSnaps()`: `manifest(id, root, only = false)` puts `only` in the key of a build, so a snapshot-only part never shares the list of a normal part of the same run (that list can be older than the submodule edit). `book.mjs`, `snapshotOf()` gives `{ root, only }` (`only`: `spec.snapshotOnly === true`), and `apps/dashboard/features/test-workers/worker-port.mjs`, `snapshotRoute()` passes `job.only`. Update the three doc comments, and the asserts on `snapshotOf()` and on the manifest call in `book-snapshot.test.mjs` and `worker-port.test.mjs`.
8. `apps/dashboard/features/test-workers/routes.mjs`, `offerOf()`: accept `patch: 'snapshot'` and give `patch: true, snapshotOnly: true`; another value than `true` and `'snapshot'` still gives null. Update its doc comment.
9. Same file, the offer handler: add `none(reason)`, which answers `200 { state: 'none', reason }` for a `snapshotOnly` spec and 204 for each other spec. The answer of a known id stays first. After it, for a `snapshotOnly` spec: no `snaps` → `snapshot switch off`; the project lookup late → `root check not ready`; no project → `no test worker project`.
10. Same handler, the root part, for a `snapshotOnly` spec: no `root` → `no run folder`; `why` null → `root check not ready`; `why` not empty → `why`. It never gets `stay`, also not for an `ahead` offer. When `book.offer()` gives null → `no snapshot worker free` for an `ahead` offer (no free worker above this computer can take it), else `no snapshot worker`. Each `none` after an `await` first checks `book.job(spec.id) === null`, as the late check does today; a known id gets the answer of the book. Update the doc comment of `testWorkersRoutes()`.
11. `routes-snapshot.test.mjs`: `build()` gets the option `caps` (default `['patch', 'snapshot']`), and `offerUntil()` also repeats on a 200 `none` with the reason `root check not ready`, and on no other reason. Add the offer tests of **Unit tests**.
12. Template `check-slot-remote.mjs`: add `submodulePaths(root)`. With no `.gitmodules` in `root` it gives `[]` with no git call; else it runs `git submodule foreach --quiet --recursive 'printf "%s\0" "$displaypath"'` and gives the paths of the checked-out submodules, also nested ones, or null on an error.
13. Same file, `markedFiles()`: run the `git grep` of today in `root` and in each folder of `submodulePaths(root)`, and put the submodule path before each found path. A null list or a failed grep gives null, so the part needs macOS (the safe side). `git grep --untracked` does not look into submodules, so today a marked test in a submodule could go to a Linux worker. Update the doc comment.
14. Template `check-slot-remote.mjs`, `spillable()`: add the option `snapshot = false`. A submodule counts as changed when the status of the top folder says so (as today), or when `git -c status.showUntrackedFiles=all status --porcelain --ignore-submodules=none` in one of `submodulePaths(root)` prints something. The status call of the top folder also gets `-c status.showUntrackedFiles=all`. A null list or a failed call gives `no(SPILL_WHY.git)`. A changed submodule gives `no(SPILL_WHY.submodule)` only when `snapshot` is not true; else the base rules run as today, and the answer has `snapshotOnly: true` (with `dirty: true`). No ancestor on origin still gives `noBase`. Update the doc comment and its example.
15. Same file, `offerPart()`: send `patch: 'snapshot'` when `body.patch` is `'snapshot'`. A 200 with `state: 'none'` gives `{ kind: 'none', reason }` (`reason` only when it is a string). Update the doc comment.
16. Template `check-slot.mjs`, `aheadOffers()`: call `spillable()` with `snapshot: true` both times, and send `patch: 'snapshot'` for a snapshot-only run. The tree check after the reservation also compares `snapshotOnly`. It gets `whySnap` (step 17) as a new option and calls it only for a run that is snapshot-only, because a part that finds a free line starts here at once and never comes to the offer of the line. `none` → `whySnap(r.reason)`; `error` and `other` → `whySnap('no answer')`; a tree check that fails because `snapshotOnly` changed or is true → `whySnap('run folder changed')`: these three cancel the open job where one can exist, and set no `stop`. `bad` and a reservation with no `snapshot: true` → `whySnap('no snapshot support')`, a cancel and `stop`. It never calls `buildPatch()` for a snapshot-only run.
17. Same file, `main()`: `spillNow()` passes `snapshot: true`. Move `whySaid` and `reasonOk()` above the call of `aheadOffers()`, and add `whySnap(reason)` there: it prints `not offered to test workers (changes in a submodule, <reason>); waits in the line here`, once per reason and run, with `unknown` for a reason that fails `reasonOk()`.
18. Same file, `spillStep()`, the offer: send `patch: 'snapshot'` for a snapshot-only run. The kind `bad` prints `whySnap('no snapshot support')` and stops the offers. The kind `none` prints `whySnap(r.reason)`, and the kinds `error` and `other` print `whySnap('no answer')`; they offer again after the gap. All of this only for a snapshot-only run.
19. Same function, an offer with no answer (`p.unsure`): the part also keeps whether that offer was snapshot-only. When the next offer has another kind, call `dropUnsure(p)` and take the next try id first, so the book never answers with the job of the old kind.
20. Same file, `takeReserved()`, the tree check: it also compares `snapshotOnly`. When the run was or is snapshot-only and the check fails, cancel the job, print `whySnap('run folder changed')`, set the part back to `wait` with the next try id, and offer again after the gap (no `noSpill`): the new offer has the right kind. For two normal trees the rule of today stays.
21. Same function: a snapshot-only run whose reservation has no `snapshot: true` (offer answer or job read) cancels the job, sets the part back to `wait`, prints `whySnap('no snapshot support')` and stops the offers. It never gets the state `patching`.
22. Same file, the patch of a normal run: after the upload and before the confirm, `patchStep()` and `aheadOffers()` run the spill rule once more. When the run is snapshot-only now, or the rule gives null, the job is cancelled and the part is offered again (`patchBack(p, {})`; the ahead walk ends with no `stop`): an edit in a submodule during the build or the upload is not in the patch.
23. Same file: update the header comment (the test-worker part) and the doc comments of `aheadOffers()` and `takeReserved()`.
24. `test/check-slot-remote.test.mjs`: change the `spillable()` test and the case `submodules` of the test "the base: …" (see **Unit tests**).
25. `test/check-slot-remote-snapshot.test.mjs`: add the wrapper tests of **Unit tests**. A test that ends with a local run frees the held ticket from the handler of the fake coordinator (the function form of `h` in `spillRun()`), not with a short timer.
26. `apps/test-worker/test/worker-snapshot.test.mjs`: add the end-to-end test.
27. `skills/bootstrap-project/references/contracts.md`, "Test line": the spill rule (a changed submodule needs `patch: "snapshot"`), the patch rule (its text "or a root with `.gitmodules`, gives null" is wrong today: only a changed submodule is refused for a patch), the snapshot rule (the `none` answer with its reasons, never a patch), and the new message form. `skills/bootstrap-project/references/checklist.md`, the `check-slot.mjs` row: a run with changes sends a patch or goes as a snapshot; with submodule edits only as a snapshot.
28. `docs/plans-dashboard.md`, "The patch rules" (a run with a changed submodule goes only as a snapshot) and "The snapshot files" (also the new files of submodules).
29. `docs/plans-dashboard.md`, "The snapshot folders" (the install key has the submodule commits and a hash of the submodule files) and "When a run keeps the patch" (a run with submodule edits never does; its reasons, where `no snapshot worker` means that no worker that is on, was seen in the last 60 s, and fits the OS has `snapshot` caps, and `no snapshot worker free` that no such worker above this computer in the owner's order has free cores now; the project needs the upgraded wrapper).
30. `docs/roadmap.md`: the Test worker snapshot line names this plan as built and the count of the plans in the parent (six). `.plans/20261221-130724-test-worker-snapshot-parent.md`, item 2: `built`, with the path of this plan in `.plans/done/`.
31. Run `/changelog-entry` for `changelog.d/20261222-snapshot-submodule-runs.yaml` (audience internal; it says: restart the dashboard, no worker update, then upgrade the bootstrap of each project).

## Tests

### Unit tests

`snapshot.test.mjs` (real git, a submodule with a nested submodule):

- An edited file, a new file, a staged new file and a deleted file in the submodule, and a new file in the nested submodule: the list has the contents on disk, and not the deleted file. A file that the submodule ignores is not in the list. Fails today: the new files are missing.
- The submodule on another commit with one more edit: the list has the files of that commit with the edit.
- The `files` line of `subs` (none in a repo with no submodule): the same tree gives the same line; an edit, a new file and an edit in the nested submodule each change it; a change outside the submodule does not. `installKeyOf()` gives another key for the edited submodule.
- An untracked git repo in the submodule, a submodule folder that is gone, and one that is a symlink now → `{ error: 'failed' }`.

- `makeSnaps()`: a normal part and a snapshot-only part of one wrapper pid get two builds; two snapshot-only parts share one.

`book-snapshot.test.mjs`:

- A snapshot-only spec with only a `patch` worker → null and no job; with a `patch` worker and a busy `snapshot` worker → queued, and later reserved with `snapshot: true` by the `snapshot` worker only.
- A spec with `snapshotOnly: true` and `snapshot` missing or false, with a worker that has both caps → null, no job and no patch reservation.
- `snapshotOf()` gives `only: true` for a snapshot-only job and `only: false` for another snapshot job.
- A reserved snapshot-only job whose worker polls again without `snapshot` caps → lost, never a job with a patch.

`worker-port.test.mjs`:

- `GET /worker/manifest` of a snapshot-only job calls `manifest(id, root, true)`; of another snapshot job with `false`.

`routes-snapshot.test.mjs`:

- `offerOf()`: `patch: 'snapshot'` → `patch: true, snapshotOnly: true`; `patch: 'other'` → null.
- A good root → 200 `reserved` with `snapshot: true`, also for an `ahead` offer.
- `none` with its reason, no job in the book and no `stays a patch` line: switch off, no worker with `snapshot` caps, an `ahead` offer with a busy worker (`no snapshot worker free`), no registered project, no `root`, another origin, a submodule that is not checked out.
- A held root check → `none` with `root check not ready`, also for an `ahead` offer; after the release the same id gets the snapshot. A root check that times out → `none` with `root check timeout`, also at the next offer, never a patch.
- A normal patch offer in the same cases still gets 204 or a patch job (the tests of today stay green).

`test/check-slot-remote.test.mjs`:

- `spillable()` with `snapshot: true`: an edited, a new and a moved submodule, also with `ignore = all`, give `snapshotOnly: true` and the base; without the option they give null and the reason; a clean submodule gives no `snapshotOnly`; no ancestor on origin gives `noBase`.
- `spillable()` with `status.showUntrackedFiles = no` and a new file in the submodule, and with a nested submodule with `ignore = all` and an edit in it → `snapshotOnly: true`; without the option → null and the reason.
- `markedFiles()` and `macOnlyOf()`: a tracked and a new marked file in a submodule and in a nested one → `darwin` for `full`, `e2e` and a `one` run of that file or its folder; `any` for a `one` run of another file. A failed `git submodule foreach` → `darwin`.
- The case `submodules` of the test "the base: …" now expects one offer with `patch: 'snapshot'`, a cancel (the fake coordinator answers with no `snapshot`), no upload, no confirm and a local run. The handler of the fake coordinator frees the held ticket, not the 2500 ms timer. The case leaves the loop that asserts zero offers, its reason line is now `changes in a submodule, no snapshot support`, and the title of the test changes.

`test/check-slot-remote-snapshot.test.mjs` (the real wrapper, a fake coordinator, a repo with an edited submodule):

- `reserved` with `snapshot: true` → no upload, a confirm, `(snapshot)`, the exit code of the worker, no local run. The same for an `ahead` offer and for a queued part.
- `none` with `root check not ready`, then `reserved` → the reason line once, then the worker run.
- `none` with `snapshot switch off` and with `no snapshot worker`, each answered several times → the reason line once, a local run, no upload.
- 400 → one offer, the reason `no snapshot support`, a local run.
- `reserved` with no `snapshot`, from an offer, an `ahead` offer and a job read → a cancel, no upload, no confirm, a local run.
- An `ahead` offer with a free line that gets `none` → one local run at once and the reason line. The same for 400.
- A file in the submodule changes during the patch upload of a normal run (the handler of the upload writes it) → a cancel, no confirm, then an offer with `patch: 'snapshot'`. The same during an `ahead` offer.
- No answer (`drop`) and a 500 → the reason `no answer` once, a second offer after the gap, then the worker run.
- A normal patch offer is queued, then a file in the submodule changes: the reservation is cancelled, and the next offer has the next try id and `patch: 'snapshot'`. The same during an `ahead` offer: the part joins the line and is offered from there.
- A normal patch offer gets no answer, then a file in the submodule changes: a cancel of that id, then an offer with the next try id and `patch: 'snapshot'`.
- An `ahead` offer that gets `none` → the part joins the line and is offered from there with `patch: 'snapshot'`.

### End-to-end tests

- `worker-snapshot.test.mjs`: the real worker port, job book, snapshot module and worker process. The repo has a submodule on another commit than HEAD names, with an edited file and a new file that is not staged. The suite prints both files: the output has the contents on disk, exit 0. Then the file is edited again with no commit and a second job of another wrapper pid runs in the same warm folder: the output has the newest content, and the fake install ran a second time. A third job of a third wrapper pid with no change installs nothing (the parts of one pid share a list for 60 s, so each job has its own pid).

### Harness constraints

- The worker test does not run the wrapper, and the wrapper tests use a fake coordinator. The offer route between them is tested with the real handler and the real book in `routes-snapshot.test.mjs`. The first real run with two computers is an owner check after the merge and the wrapper upgrade: a run with edited contracts files prints `sent to worker <name> (snapshot)`.

### AI output

None.

## Browser test

None — no screen changes.

## How to verify

```bash
node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-workers/snapshot.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-workers/book-snapshot.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-workers/routes-snapshot.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-workers/worker-port.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-workers/routes-test-workers.test.mjs
node .claude/scripts/check-slot.mjs one test/check-slot-remote.test.mjs
node .claude/scripts/check-slot.mjs one test/check-slot-remote-snapshot.test.mjs
node .claude/scripts/check-slot.mjs one apps/test-worker/test/worker-snapshot.test.mjs
node .claude/scripts/changelog-validate.mjs --base origin/main
node .claude/scripts/check-slot.mjs full
```
