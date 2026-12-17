**Validation round:** 1

## Plan validation: 20261217-125906-this-mac-in-worker-order.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues
- [Edge cases / wrapper exit paths] The plan puts `aheadOffers()` before the line join (step 8). It does not say what happens to parts that were already sent when the join then fails or a signal comes. Two exit paths of `main()` ignore them today. (1) The join is inside `try { mkdirSync; budget = budgetOf(...); ...; while (!joined) {...} } catch (e) { reason = \`pool: ${e.code || 'error'}\` }`. A pool error from `withLineLock()`/`enqueue()` after the walk sets `reason`, and the "no line" path then runs **all** `parts` here (`for (const p of parts) runPart(p, each, '/dev/null')`, or `runPart(parts[0], ...)` for n = 1). The sent parts run twice, their worker jobs are never cancelled, and the remote results are ignored. (2) The join loop does `if (ctl.signal) return signalCode(ctl.signal);` before `cancelRemote()` exists. A Ctrl-C between the walk and the join leaves the jobs on the workers until the book's reader rule (`READ_MS`, 60 s) loses them. — `skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:1172-1198` (join try/catch), `:1180` (signal return), `:1200-1231` (no-line path runs every part), `:1552-1561` (`cancelRemote()` is defined only after the join) — The ahead path then gives a double run, a worker that runs a part nobody reads, and an exit that does not clean up. Today a part can never be with a worker before the join, so these paths were safe. — Fix: in step 8, say what happens on both paths. On a signal in the join loop (and in the walk), call `client.cancelJob(remote, p.job)` for each sent part before the return. On a join error after sent parts, either cancel their jobs and run them here (say one line per part, for example `part <i>/<n>: no line; runs here`), or keep the sent parts out of the no-line path and wait for their jobs. Add one wrapper test per path (a signal right after `sent to worker`; a pool error after the walk, for example a pool folder made read-only after the walk).

### Non-blocking concerns
- [Discrepancy / TDZ] Step 8 says "move the existing `if (env.CHECK_SLOT_NO_REMOTE !== '1')` block up; the later code uses the same variables". `aheadOffers()` also needs `confirmMs`, `patchMax` and `patchWindowMs`. The `spill = r.spill; noSpill = r.stop` assignment needs `let spill` and `let noSpill`. All of these are declared after the join today, so using them earlier gives a `let` TDZ ReferenceError. — `check-slot.mjs:1268-1288` — Name every declaration that moves above the join: `gapMs`, `confirmMs`, `patchMax`, `patchWindowMs`, `client`, `remote`, `spill`, `osRead`, `noSpill`.
- [Edge case / unsure offer] Step 7 says "Any answer other than `reserved` ends the walk". An `error` answer (a timeout) can still leave a reservation in the book: the line path keeps it as `p.unsure` and cancels it in `dropUnsure()`. With no cancel, the worker's cores stay held for `RESERVE_MS` (10 s) for nothing. — `check-slot.mjs:1540`, `:1392-1397`; `book.mjs:5-6` — After an `error` answer, call `client.cancelJob(remote, id)` before the walk ends.
- [Edge case / confirm answers] Step 7 confirms "until `given` or `waiting` or for at most `confirmMs`". It does not name `dropped` (`confirmPart()` gives it on 410/409), and it does not say how long to wait between tries. — `check-slot-remote.mjs:373-379`; `confirmStep()` at `check-slot.mjs:1363-1375` — `dropped` should cancel and end the walk at once. Name the pause between tries (for example the 1 s `POLL_MS`).
- [Discrepancy / page] Step 10 says "`workersInnerHtml()` draws the same entry in both modes". In My order the row list is `ord.order.filter((n) => byName.has(n))`, and `byName` holds only `w.workers`. So `@here` is dropped unless `byName` (or the filter) gets the This Mac entry. — `apps/dashboard/page/js/workers-card.js:80-84` — Say that the This Mac entry goes into `byName` (or into the filter), and that its row uses its own label, not `workerLabel()`.
- [Wiring / routes] Step 5: `saveRank()` rewrites `remote.json` "only when the worker port listens". No variable says that today: `port` is set before `ready`, and `live` is set only after a successful write. — `routes.mjs:299-314` — Name the flag (for example set `listening = true` in the `ready` handler before the `otherLive()` check), or use only the pid check of `readJson(remoteFile)?.pid === process.pid`.
- [Cost] `aheadNow()` counts every name with a lower place. That includes off workers and stale names of the rank file (workers not seen for more than 10 min). Then every run makes the ahead walk: `spillable()` (git), `markedFiles()` (git grep) and one HTTP offer, all answered 204. — `routes.mjs:368-376` (the file keeps all names) — Acceptable. Either note it, or let `aheadNow()` count only names that are not in `offNames`.
- [Cost] For a tree with changes, step 7 builds and uploads the patch once per reserved part (the book already shares one Buffer per sha256). With many parts, this delays the local start of the remaining parts. — `book.mjs:439-445` — Consider building the patch once in the walk and uploading the same result for each reserved part.
- [Clarity] The walk computes the OS of the parts but does not set `osRead`/`p.os`, so `spillStep()` runs `markedFiles()` again later. — `check-slot.mjs:1517-1526` — Set `p.os` and `osRead = true` in the walk (the tree is the same), or say that the repeat is on purpose.
- [Step size] Steps 7 and 8 each take more than 5 minutes (a new module function with patch, confirm and signal paths; a restructure of the join). — plan Steps 7-8 — Split each step into two or three smaller steps.
- [Roadmap sync] `docs/roadmap.md:49` still says "Two plans" for Test worker speed, but the parent plan now lists plan 3. — `docs/roadmap.md:49` — Update the roadmap line in this plan (or in the parent's push).
- [Browser test command] The fake worker "polls (`curl` on the worker port with the token)". The only curl allow rule of a run is `Bash(curl -s -o /dev/null -w *)` (`RUN_EXTRA_ALLOW`, `.claude/scripts/auto-pipeline.sh:82`). A long poll also blocks the shell. — Write the exact command in that form, run it in the background, and say how the token is read from the throwaway `workers.json`.

### Edge cases the plan should address
- A signal during the ahead walk or between the walk and the line join: the sent jobs must be cancelled (blocking item above).
- A pool error at the line join after sent parts: no double run (blocking item above).
- An `error` (timeout) answer to an ahead offer: the possible reservation must be cancelled.
- A `dropped` confirm answer during the walk.
- An ahead offer while an older queued job of another run fits the same worker. The book's `expire()` → `match()` at the start of `offer()` reserves the older job first. Add one book test that proves an older queued part keeps its place before an ahead offer.
- The rank file names `@here` below only off or stale workers: `ahead: true` stays, and every run pays one 204 walk.
- Fastest first is saved while a run is in its walk: the run keeps `ahead` from its start read. This is fine, but say it.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated (book.mjs `offer()`/`match()`/`bestFor()`/`known()`/`setRank()`; routes.mjs `readRank()`/`rankOf()`/`offerOf()`/`saveRank()`; template `remoteOf()`, `spillStep()`, `takeReserved()`, `patchStep()`, `confirmStep()`, `toLine()`, `enqueue()`, `startHead()`; NAME_RE and ID_RE in worker-port.mjs; commits 83bef667 and 93c30363; the doc lines in plans-dashboard.md and contracts.md)
- [ ] Reference implementation mirrored, deviations justified (mirrored, but the exit paths of the new start-before-join deviation are not covered)
- [x] Breaking changes for changed symbols listed (consumer search done: `remoteOf` is used only by `main()`; the `remoteOf` of `scripts/artifact-copies.mjs` is another local function; no test deep-equals the GET answer or the `remote.json` content with an order file)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (local-only routes with unchanged access; offer: 200/204/400 for ahead)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected (the template change is off without `ahead: true`)
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (present; missing the signal and pool-error paths of the walk)
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` in settings.json and RUN_EXTRA_ALLOW; all seven test files exist; no deny rule matches)

```
Update the plan at .plans/20261217-125906-this-mac-in-worker-order.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In step 8, handle the parts that the ahead walk already sent when the line join then fails or a signal comes. On a signal in the join loop (and during the walk), call client.cancelJob(remote, p.job) for each sent part before `return signalCode(...)`. On a pool error at the join (the catch that sets `reason = pool: ...` and then runs every part in the no-line path), cancel the sent jobs and run those parts here, with one line per part, or keep the sent parts out of the no-line path and wait for their jobs. Add one wrapper test for each path in test/check-slot-remote.test.mjs. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:1172-1198, :1180, :1200-1231, :1552-1561)

SHOULD FIX:
1. In step 8, list each declaration that moves above the join (gapMs, confirmMs, patchMax, patchWindowMs, client, remote, spill, osRead, noSpill), so that no `let` is read before its declaration. (evidence: check-slot.mjs:1268-1288)
2. In step 7, cancel the job after an `error` answer to an ahead offer (it can hold a reservation), end the walk at once on a `dropped` confirm, and name the pause between confirm tries. (evidence: check-slot.mjs:1540, :1392-1397; check-slot-remote.mjs:373-379)
3. In step 10, say that the This Mac entry goes into `byName` (or into the filter) of workersInnerHtml(), because My order filters rows with `byName.has(n)`. (evidence: apps/dashboard/page/js/workers-card.js:80-84)
4. In step 5, name how saveRank() knows that the worker port listens (a flag that the `ready` handler sets), or rely only on the pid check. (evidence: apps/dashboard/features/test-workers/routes.mjs:299-314)
5. In step 7, set p.os and osRead = true in the walk, so that spillStep() does not run markedFiles() again, or say that the repeat is on purpose. (evidence: check-slot.mjs:1517-1526)
6. Split steps 7 and 8 into steps of 2-5 minutes each.
7. In the Browser test, write the exact fake-worker poll command in the form of the allow rule `curl -s -o /dev/null -w *`, run it in the background, and say how the token is read from the throwaway workers.json. (evidence: .claude/scripts/auto-pipeline.sh:82)
8. Update docs/roadmap.md:49 ("Two plans") to name plan 3 of the worker-speed parent.

ADD THESE EDGE CASES:
- A signal during the ahead walk or between the walk and the join: the sent jobs are cancelled.
- A pool error at the join after sent parts: no part runs twice.
- An `error` answer to an ahead offer: the possible reservation is cancelled.
- A book test: an older queued job that fits `mini` is reserved before a new ahead offer gets `mini` (expire() → match() at the start of offer()).
- The order has `@here` below only off or stale workers: `ahead: true` stays, and each run pays one 204 walk. Accept it or filter off names in aheadNow().
- Fastest first is saved while a run is in its walk: the run keeps the `ahead` value of its start.

Do not change anything the validation did not flag.
```
