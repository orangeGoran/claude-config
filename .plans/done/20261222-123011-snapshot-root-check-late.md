# Plan: a late root check no longer turns a snapshot run into a patch

- **Base**: main
- **Parent**: `.plans/20261221-130724-test-worker-snapshot-parent.md`
- **Tickets**: orangegoran/claude-config#462
- **Sprint**: night-1221
- **Lane**: full (R6 risky path: skills/bootstrap-project/references/contracts.md)

## Goal

With `snapshot: true` in `workers.json`, a run with changes goes to a snapshot worker as a snapshot also when this computer is loaded. Today the root check of the offer has 1 s; when it is late, the run silently becomes a patch job. After this plan a late check goes on in the background, the wrapper offers again 5 s later and finds the result, and the dashboard log says why an offer with a `root` stayed a patch. It serves child plan 1 of the parent plan (snapshot transport, #450, PR #460), which is built but not used in practice.

Example, step by step:

1. Ana starts ten `node .claude/scripts/check-slot.mjs one <file>` runs at once in `/Users/ana/claude-config`, which has changes. The load is high, so the git calls of the root check need 1.4 s.
2. Each wrapper sends `POST /api/workers/offer` with `patch: true` and `root: "/Users/ana/claude-config"`. The ten offers share one root check.
3. Today: after 1 s each offer becomes a patch offer, the ten checks are stopped, and no result is kept. After this plan: each offer gets 204 after about 1 s, and the one check goes on and ends good after 1.4 s.
4. Each wrapper waits 5 s (its normal gap after 204) and offers again. The result is there: `200 { state: "reserved", worker: "mini", snapshot: true }`, and the wrapper prints `part 1/1 sent to worker mini (snapshot)`.
5. When the check cannot end in 10 s, the next offer goes on as a patch. When a worker is reserved for it, the log has `test workers: 2026-12-22 12:18:24 job 64828-14568-1 stays a patch (root check timeout)`.

## Context

- Parent plan sections: Child plans (item 1).
- Root cause: `ROOT_CHECK_MS` (1000) of `apps/dashboard/features/test-workers/routes.mjs`, used by `goodRoot()` and `checkRoot()`.
  - The time counts from the start of the offer (`begin` in the offer handler), so the origin lookups of `projectOf()` (one `git remote get-url` for each registered project, one after the other, kept 5 min) use the same second. `projectOf()` itself has no short limit (60 s for each git call), while the wrapper stops the call after 2 s.
  - `checkRoot()` runs its git calls one after the other, and offers that come together each run the same calls: `roots` and `origins` keep only finished results.
  - A late check is stopped and not kept, so the next offer starts from zero. `goodRoot()` gives `null` for a late check and for a refusal, and nothing logs it.
- Measured on 2026-12-22 at a load of about 24 with the same git calls in a separate Node process (an inline `node -e` script, no repo change; a one-time measurement of the author): one offer with cold origins 327 to 923 ms; ten offers at once with cold origins 625 to 861 ms; the same ten with event loop stalls of 150 ms 816 to 1413 ms (15 of 30 over 1000 ms). The event loop of the live dashboard was late too: `GET /api/workers` took up to 764 ms (287 calls in 45 s).
- The other reasons were checked and rejected for the main checkout and for a worktree: the real path, the top folder, the origin, the common git folder and the submodule status all pass. The jobs of 12:18 came from the main checkout, whose wrapper sends `root`.
- Not observed directly: the 12:18 timeouts themselves, because no log line exists. The new log line shows it if another cause is left.
- Decisions taken for this plan: see **Decisions taken for the owner**.
- Open decisions this plan does not take: parent open decisions 2 to 6.
- Old data: none. The root check results live only in memory.
- The main checkout has uncommitted changes of another chat in `routes.mjs`, `routes-test-workers.test.mjs` and `docs/plans-dashboard.md` (the "Add a test worker" dialog). They touch other sections. This plan starts from `origin/main`, so a merge can be needed later.

## Decisions taken for the owner

- **A late check answers 204, not a patch.** The wrapper offers again after 5 s, so old wrappers need no change. Reason: a longer wait inside one offer cannot work, because the wrapper stops an HTTP call after 2 s.
- **An `ahead` offer with a late root check still goes on as a patch.** Reason: a wrapper sends an ahead offer only once, and a 204 would run the part here against the owner's worker order. The check goes on, so later offers get the snapshot. So under load the first ahead offer after the 5 min keep time can still be a patch, with the log reason `root check not ready`. When the project lookup is late, an ahead offer gets 204 too: with no project there is no job.
- **The check has its own limit of 10 s. A good result is kept 5 min, as today; every other result is good for 30 s, then the next offer starts a new check.** When that new check is late too, the offer goes on as a patch with the old reason, not with one more 204. Reason: a git that hangs must not hold a run back for ever, also with a long offer gap (`CHECK_SLOT_OFFER_GAP_MS`), and one short git error must not bring the defect back for 5 min.
- **A project whose origin lookup hangs can hold offers at 204 for up to 10 s, again after each 30 s.** Accepted: today it can hold them for 60 s, and the parts still run here.
- **One offer waits at most 1 s in total, for the project lookup and the root check together.** Reason: the answer must come inside the wrapper's 2 s, also when the event loop is late.
- **The book writes the log line when it reserves the job.** Reason: only the reservation decides between a patch and a snapshot, also for a queued job. So each job has at most one line, and an offer with a 204 or a cancelled queue entry has none.

## Hard rules

- **Restart after dashboard changes.** `apps/dashboard/features/` changes: the run report lists `npm run restart` in the main checkout after the merge under Open items. The run does not restart.
- **No npm dependencies.** Only Node built-ins; no new import.
- **Public repo: no private data.** The log line has only the job id and a fixed reason text: no path, no origin, no git output. Tests use made-up repos.
- **Global rules affect every project.** `skills/bootstrap-project/references/contracts.md` gets one generic sentence; no skill text or template changes.
- **Never stop processes by name.** Not touched: no process is started or stopped by hand.
- **Tests for logic changes.** `routes-snapshot.test.mjs`, `book-snapshot.test.mjs` and `routes-test-workers.test.mjs` get the tests. They are in the feature folder, as `apps/dashboard/AGENTS.md` asks (a feature folder holds its tests; code outside does not import a feature), and `npm test` runs `apps/dashboard/features/*/*.test.mjs`.
- **Docs: current state only.** The guide line is replaced by the new behavior, with no history.

## Endpoint access

| Endpoint | Method | Access |
| --- | --- | --- |
| `/api/workers/offer` | POST | Unchanged: this computer only, by the checks of the main port |

## Contracts

- `POST /api/workers/offer`: no new status or key. 204 has one more meaning: the project lookup or the root check of the offer is not ready yet. Consumer: `offerPart()` of `check-slot-remote.mjs` (kind `none`), used by `check-slot.mjs`, which already offers again after `CHECK_SLOT_OFFER_GAP_MS`.
- `note` of `makeBook()` and `jobLine()` get the event `patch` `{ id, worker, reason }`. The spec of `book.offer()` gets the optional key `stay` (a fixed text: why the offer cannot be a snapshot). The worker does not get it: `payload()` lists its keys.

## Reference implementation

- Closest existing pattern: `goodRoot()` and `origins` in `apps/dashboard/features/test-workers/routes.mjs`
- Files read: `apps/dashboard/features/test-workers/routes.mjs`, `apps/dashboard/features/test-workers/routes-snapshot.test.mjs`; the offer parts of `apps/dashboard/features/test-workers/book.mjs`, `.claude/scripts/check-slot.mjs` and `.claude/scripts/check-slot-remote.mjs`
- Mirror: the `roots` Map (key → `{ ok, at }`) → `roots` (key → `{ why, at }`) plus `rootRuns` (key → running promise); `rootCheckMs` option → `rootLimitMs` option; the `refused` text of `jobLine()` → its `patch` text; `say('handed', …)` in `hand()` → `say('patch', …)` in `reserve()`
- Deviations: a running check is shared and outlives its offer — a stopped check gives the same timeout again

## Affected files

- `apps/dashboard/features/test-workers/routes.mjs` — modified: the shared project lookup and root check with their own limit, the reasons, the 204 of a late check, the log text, the doc comments
- `apps/dashboard/features/test-workers/book.mjs` — modified: the patch event at the reservation, the stay key of a spec, the doc comment of makeBook
- `apps/dashboard/features/test-workers/book-snapshot.test.mjs` — modified: the tests of the patch event
- `apps/dashboard/features/test-workers/routes-snapshot.test.mjs` — modified: the tests of the late check, the shared check and the log reasons
- `apps/dashboard/features/test-workers/routes-test-workers.test.mjs` — modified: the new event in the jobLine test
- `docs/plans-dashboard.md` — modified: the items "When a run keeps the patch" and "The job lines"
- `skills/bootstrap-project/references/contracts.md` — modified: one sentence in the snapshot rule
- `changelog.d/20261222-snapshot-root-check-late.yaml` — new: the release note

## Wiring & registration

No new wiring — no model, module, route, queue or cross-module provider.

## Breaking changes

None. `goodRoot()` and `checkRoot()` are inside `testWorkersRoutes()` and have no other caller. `testWorkersRoutes()` gets one optional option. Old wrappers know 204.

## Steps

1. In `routes.mjs`, change the comment of `ROOT_CHECK_MS`: the time from the start of an offer that the offer waits for its project lookup and its root check (the wrapper waits 2 s for the answer). Add `ROOT_LIMIT_MS = 10000` (the time that one root check, or one origin lookup, can take) and `ROOT_BAD_KEEP_MS = 30000` (how long a result that is not good is kept), each with a doc comment. Change the comment of `ROOT_KEEP_MS` to a good result. Add the option `rootLimitMs = ROOT_LIMIT_MS` to `testWorkersRoutes()` and name it in the doc comment.
2. In `routes.mjs`, let `originOf()` share a running lookup: a Map root → promise beside `origins`; a second call for the same root waits for that promise; the entry goes in a `finally`. Give the git call `rootLimitMs` as its timeout. A found origin is kept 5 min as today; a `null` origin is kept `ROOT_BAD_KEEP_MS`.
3. In `routes.mjs`, change `checkRoot(root, origin, left)` so it gives a reason text in place of `true`, `false` and `null`: `''` for a good root, `root check timeout` when `left()` is 0 or less, `not a work tree` when `treeOf(root)` is empty or its top folder is not `root`, `other origin` when no project of `projectEntriesOf(origin, left)` has its common git folder, `git error` when the `submodule status` call fails, and `submodule not checked out` for a line that starts with `-`. Every text matches `REASON_RE`. `projectEntriesOf()` gets `left` as a second argument and starts no more lookups when `left()` is 0 or less; `checkRoot()` then gives `root check timeout`. A lookup that runs already goes on, because other offers can share it.
4. In `routes.mjs`, replace `goodRoot()` with `rootOf(given, origin, start)`, which gives `{ root, why }` (`why` `''` for a good root, a reason text, or `null` while the check still runs):
   - `realpathSync(given)` fails → `{ root: null, why: 'no run folder' }`.
   - Drop each kept result that is older than `ROOT_KEEP_MS`. A good result, and another result that is not older than `ROOT_BAD_KEEP_MS`, answers at once, also when `start` + `rootCheckMs` is over.
   - Else (no result, or a not-good result older than `ROOT_BAD_KEEP_MS`) take the running check of the same key from `rootRuns`, or start one: `Promise.race` of `checkRoot()` with its own deadline (now + `rootLimitMs`; a throw gives `git error`) and a timer of `rootLimitMs` that gives `root check timeout`. When the race settles, clear the timer, save `{ why, at }` in `roots` and delete the entry of `rootRuns`. The race settles once, so a `checkRoot()` that ends after the limit changes no later result. It never rejects.
   - Wait for that promise at most until `start` + `rootCheckMs`; then `why` is the text of the old not-good result when there is one, else `null`. Clear this timer too. `unref()` only the `rootLimitMs` timer, never the timer that an offer waits for: in a test nothing else keeps the process alive.
5. In `book.mjs`, let `reserve()` say why a patch job is no snapshot job: when `j.spec.patch` is true and the job gets no `snap`, and the spec has `snapshot: true` or a `stay` text, call `say('patch', { id: j.id, worker: j.worker, reason: j.spec.stay ?? 'no snapshot caps' })`. Add the event to the `note` part of the doc comment of `makeBook()`, and the `stay` key to the part about `spec.root`. A patch spec with neither key (the switch off, an old wrapper) gives no event.
6. In `routes.mjs`, add the `patch` text to `jobLine()` (`stays a patch (<reason>)`, with the checked `reason`) and to its doc comment.
7. Change the offer handler of `routes.mjs`:
   - First, when `book.job(spec.id)` is not null, answer with `book.offer(spec)` at once: the book gives the state of a known id, so no lookup is needed, no reservation is hidden from its wrapper, and no line is written.
   - Wait for `projectOf()` at most until `begin` + `rootCheckMs` (a race with a timer that is cleared after it, not `unref()`ed). Late → answer 204. The lookups go on and are kept, so a later offer finds them. `null` → 204, as today.
   - For an offer with `snaps`, `patch` and `root`, call `rootOf()`: `''` → `Object.assign(spec, { root, snapshot: true })`; a reason text → `spec.stay = why`; `null` on an `ahead` offer → `spec.stay = 'root check not ready'`; `null` on another offer → 204, except when `book.job(spec.id)` is not null now (the same id came again while this handler waited): then go on to `book.offer()`.
   - No `await` comes between this last `book.job()` and `book.offer()`, so two handlers of one id end in one job.
   - Update the `POST /api/workers/offer` part of the doc comment of `testWorkersRoutes()`: the 204 of a late lookup or check, the 10 s limit, the kept times and the log line.
8. In `routes-snapshot.test.mjs`, change `build()`: the option `rootLimitMs` (default 60000); each offer gets its own answer (the `json` of the context stores it on the `res` object of that call) and its own spec (a Map id → spec), so offers that run together do not mix; the real book gets a `note` that puts `jobLine()` texts in `logs`; `offer()` takes an `id` in `more`. `build()` also gives `book` and `logs`. Add `rootLimitMs: 60000` to the direct `testWorkersRoutes()` call of the test "a cancelled job drops its file list". Rewrite the test of a slow git and add the tests of **Unit tests**.
9. In `book-snapshot.test.mjs` and `routes-test-workers.test.mjs`, add the tests of **Unit tests**.
10. In `docs/plans-dashboard.md`, replace "The dashboard checks the root in at most 1 s." in "When a run keeps the patch": an offer waits at most 1 s for the check; when it is late, the wrapper of a waiting part offers again after 5 s and the check goes on for at most 10 s; when it does not end, or the root fails a rule, or the worker has no `snapshot` caps, the run sends its patch and the dashboard log says why. Name the reasons, and say that an offer before the line (`ahead`) is not sent again: with a late root check it goes as a patch (`root check not ready`) when a worker with `patch` caps is free, else, and with a late project lookup, the part joins the line here and is offered from there. Add `stays a patch (<reason>)` to the dashboard lines of "The job lines".
11. In `skills/bootstrap-project/references/contracts.md`, add to the snapshot rule: the coordinator can answer 204 while its check of the origin or the `root` still runs. A waiting part is offered again after the gap; a 204 of an `ahead` offer ends the ahead offers as always, and the parts join the line.
12. Add `changelog.d/20261222-snapshot-root-check-late.yaml` with `/changelog-entry` (`kind: fixed`, `audience: internal` as the entry of #450, `scope: test-workers`), with the ticket #462.

## Tests

### Unit tests

In `routes-snapshot.test.mjs` (real temp repos). "Git held" is a git wrapper in which the `rev-parse` and `submodule status` calls wait for a promise of the test; `remote get-url` goes through, except in the lookup test. Each test releases git in its `finally`, so no call stays open. A test with a small `rootCheckMs` and a held root check first repeats a clean offer (no `patch`) until it is not 204, so the origin is kept before the tested offer. A test that needs the check to run waits until `gits` has its `rev-parse` call. So no result depends on the speed of the computer:

- A late check: with git held and `rootCheckMs: 50`, the first offer gives 204 and the book gets no offer. The test releases git, then offers the same id again until the check has ended: the answer is `reserved` with `snapshot: true`, and only one `submodule status` call was made. Without the fix the first offer is a patch offer.
- The server's default wait: with git held and `rootCheckMs: null`, the offer answers 204 in less than 1.5 s.
- A late project lookup: with `remote get-url` held and `rootCheckMs: 50`, the offer gives 204; after the release a later offer gets the snapshot, with one lookup for each project root.
- Ten offers at once share one check: exactly one `submodule status` call and one `remote get-url` call for each project root, and each of the ten ids has its own answer with `snapshot: true` or a queue entry whose spec has `snapshot: true`.
- A check that never ends: with git held and small `rootCheckMs` and `rootLimitMs`, the offer is repeated until it is not 204; it gives 200 with no `snapshot`, and `logs` has one line `stays a patch (root check timeout)` for that id. The release of git after that does not change the kept result.
- A late retry: the same, with the clock moved past `ROOT_BAD_KEEP_MS` (`mock.timers` of node:test with only `Date`): the next offer starts a new check that is held too, and gives 200 with no `snapshot` and `root check timeout`, not 204.
- The deadline in the project loop: three projects, the first one with the origin and the common git folder of another clone, so `projectOf()` ends at it and only the root check looks up the other two. The lookup of the second project is held (the test checks that it started, with `rootLimitMs: 3000`) until the check ended by its limit; after the release `gits` has no lookup of the third project.
- An `ahead` offer with git held (after `build()` the test calls `book.setRank()` with `mini` above this computer, because `testWorkersRoutes()` sets the order from its file) gives 200 with no `snapshot`, not 204, and the line `stays a patch (root check not ready)`.
- The same id again: a reserved snapshot id that is offered again while git is held gives the same `reserved` answer with `snapshot: true`, with no new git call and no line.
- The reasons: another repo → `other origin`; a subfolder → `not a work tree`; a missing folder → `no run folder`; a submodule that is not checked out → `submodule not checked out`; a failed `submodule status` → `git error`. Each gives one line with the job id and no path. A good root, a clean offer, an offer with no `root` and the switch off give no such line.

In `book-snapshot.test.mjs` (a book with a `note` that collects the events):

- A snapshot spec on a worker with only `patch` caps gives one `patch` event with `no snapshot caps`; on a worker with `snapshot` caps it gives none.
- A patch spec with `stay: 'other origin'` that is queued first gives its one `patch` event at the reservation, not at the offer; the same id again gives no second event; a queued spec that is cancelled gives none.
- A patch spec with no `stay` and no `snapshot` gives no `patch` event.

In `routes-test-workers.test.mjs`:

- `jobLine('patch', { id: '1-2-1', worker: 'mini', reason: 'other origin' }, at)` gives `… job 1-2-1 stays a patch (other origin)`.

### End-to-end tests

- None: "Test (end to end)" is not available in this repo. The unit tests call the real handler of the endpoint with real git repos.

### Harness constraints

- The real load of the owner's computer is not in a test. The owner checks it after the merge and the restart: a run with changes prints `(snapshot)`, or the dashboard log says why not. A part whose local ticket starts in the 5 s gap runs here; that is normal.

### AI output

None.

## Browser test

None — no screen changes.

## How to verify

```bash
node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-workers/routes-snapshot.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-workers/book-snapshot.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-workers/book.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-workers/routes-test-workers.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-workers/routes-rank.test.mjs
node .claude/scripts/changelog-validate.mjs --base origin/main
node .claude/scripts/check-slot.mjs full
```
