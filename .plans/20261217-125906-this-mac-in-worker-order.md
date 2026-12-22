# Plan: This Mac in the owner's order of test workers

- **Base**: main
- **Parent**: `.plans/20261216-100659-worker-speed-parent.md`
- **Tickets**: orangegoran/claude-config#449
- **Sprint**: night-1221
- **Lane**: full (R1 size: 16 files, limit 4)

## Goal

The owner can put **This Mac** (the computer of the dashboard) in the list of ⚙ Settings → "Test workers (all projects)", **My order** mode, and move it up and down like a worker. A test part goes to the first free computer of that list: a worker above This Mac gets the part **before** it starts here; This Mac runs it when no worker above it is free; a worker below This Mac gets a part only when the part waits in the local line (the spill of today).

Today a part always starts here when this Mac has free cores. The wrapper offers a part to the dashboard only while its ticket waits in the local line (`spillStep()` in the template `check-slot.mjs` offers only parts in the state `wait`). So the owner cannot say "run on the Mac mini first, then on my laptop".

Example: the owner picks **My order**: 1. `mini`, 2. This Mac, 3. `pc`, and saves. The laptop has free cores. `check-slot.mjs full` (1 part) starts in a pipeline worktree. The wrapper offers the part with `ahead: true` before it joins the line. `mini` has 8 free cores, so the dashboard reserves it, and the wrapper prints `[check-slot] part 1/1 sent to worker mini` and never takes a local ticket. When `mini` is full, the answer is 204 and the part starts here at once, as today. `pc` gets a part only when it waits in the local line.

This serves the parent plan "the speed of each test worker, and placement by speed": the owner's order (plan 2, `Your order`) now also places this Mac.

## Context

- Parent plan sections: `.plans/20261216-100659-worker-speed-parent.md` → Plans (plan 2, placement; the owner's order was added after it); `.plans/20261213-231135-test-workers-parent.md` (the coordinator, the queue and the spill).
- Decisions taken for this plan (owner, 2026-12-17):
  - 1A — Only **My order** changes the placement. In My order, parts are offered to the workers above This Mac before they start here; with none of them free, the part runs here at once. Workers below This Mac get a part only when it waits in the local line. **Fastest first** keeps today's behaviour (this Mac runs each part it has room for first); This Mac shows in that list at its speed place, with a note that it takes a part first in that mode.
  - The speed score is only for the owner to see; this plan places by the order only. The order does not use the speed.
- Technical choices taken in this plan (the owner leaves technical choices to the planner):
  - **The ahead offer before the line join** (chosen) against two other approaches: (b) a hold field in the ticket file that `startHead()` reads (a change of the shared ticket contract: the wrapper of each other project on this computer would have to know it, and an old wrapper would start the held ticket anyway); (c) offer after the line started the ticket, then give the cores back (the cores stay held during the patch build, up to 25 s, and other runs wait for nothing). The chosen approach changes only the wrapper's own start and the dashboard's answer, and an old wrapper or an old dashboard keeps today's behaviour.
  - **The reserved name `@here`** for This Mac in the order file. `NAME_RE` of `worker-port.mjs` (`^[A-Za-z0-9._-]{1,40}$`) refuses `@`, so no worker can have that name. The page takes the name from `GET /api/workers` (`hereName`), not from a literal.
  - **`remote.json` gets `"ahead": true`** while the order has This Mac below at least one worker. The wrapper makes the ahead offers only then, so a run in **Fastest first** mode makes no extra git call and no extra HTTP call.
- Open decisions this plan does not take: None.
- Old data: the order file `test-workers-rank.json` of today holds only worker names; it reads the same after this change (no `@here` → This Mac has no place → today's behaviour; the card shows This Mac at place 1 in My order, so a later Save keeps that behaviour, step 13). No fix-up.
- Pipeline tickets: none of the open `from-pipeline` issues touches the order or the offer (`gh issue list --label from-pipeline --state open`: #333 and #316 are about worker names and a lost job).

## Hard rules

- **Restart after dashboard changes.** The change touches `apps/dashboard/features/` and `apps/dashboard/page/js/`. The pipeline run does not restart; its report lists `npm run restart` under Open items, after the merge and pull.
- **No npm dependencies.** Node built-ins only; no package.
- **Public repo: no private data.** Test data uses made-up worker names (`mini`, `pc`) and temp folders.
- **Global rules affect every project.** The template `check-slot.mjs` reaches every project at its upgrade. With no `remote.json`, or with a `remote.json` that has no `ahead: true`, the wrapper does exactly what it does today. An old wrapper ignores the `ahead` key; an old dashboard never writes it. This repo's `.claude/scripts/check-slot.mjs` gets the change through `/bootstrap-project --upgrade` (owner, by hand; step 15).
- **Never stop processes by name.** The tests stop their test servers and children by PID (the existing helpers); no step stops a process.
- **Tests for logic changes.** The book, the routes, the wrapper and the card each get tests (section Tests).
- **Docs: current state only.** `docs/plans-dashboard.md` ("Test workers": step 1 of the example, **Your order.**, the `GET /api/workers` line) and `skills/bootstrap-project/references/contracts.md` ("Test line": the `remote.json` line) and the "Test worker speed" line of `docs/roadmap.md` describe the new state in ASD-STE100, one line per paragraph.

## Endpoint access

| Endpoint | Method | Access |
| --- | --- | --- |
| `/api/workers/offer` | POST | Unchanged: the local main port of the dashboard (127.0.0.1), the same access as all `/api/workers/*` routes today; no rate limit. Only the body gets the optional key `ahead`. |
| `/api/workers/rank` | POST | Unchanged access; it now also accepts the name `@here`. |
| `/api/workers` | GET | Unchanged access; the answer gets `hereName` and `hereRank`. |

## Contracts

- `<pool>/remote.json` (contract: `skills/bootstrap-project/references/contracts.md`, "Test line"): new optional key `"ahead": true`. Consumers: `remoteOf()` in the template `check-slot.mjs` (the only reader), `test/check-slot-remote.test.mjs`.
- `POST /api/workers/offer` body: new optional key `ahead` (`true` only). Answer for a new ahead offer: 200 `{ state: 'reserved', worker }` or 204; never 202 (an ahead offer is never queued). The same id again gives 200 while it holds, else 410, as every offer id today. Consumers: `offerPart()` of the template `check-slot-remote.mjs` (sends the body keys as they are, so it needs no code change; its doc comment names the key).
- `POST /api/workers/rank`: `name` may also be `@here` (`HERE_NAME`).
- `GET /api/workers`: new keys `hereName` (`'@here'`) and `hereRank` (a place or null). Consumers: `apps/dashboard/page/js/workers-card.js`, `apps/dashboard/features/settings/panel.js`. The drawer (`features/test-line/workers-view.js`) reads `workers`, `jobs`, `here` and `benchV` and ignores other keys; it does not change.
- `test-workers-rank.json`: may hold the key `@here`.

## Reference implementation

- Closest existing pattern: the owner's order (commits 83bef667 and 93c30363: `rank` in `book.mjs`, `readRank()`, `rankOf()`, `saveRank()` and `POST /api/workers/rank` in `routes.mjs`, the Order select and the move buttons in `workers-card.js` and `panel.js`), and the offer path of the template `check-slot.mjs` (`spillStep()`, `takeReserved()`, `patchStep()`, `confirmStep()`).
- Files read end to end: `apps/dashboard/page/js/workers-card.js`; `apps/dashboard/features/test-workers/here-speed.mjs`; the routes part of `apps/dashboard/features/test-workers/routes.mjs` (`readRank()` to the end); `bestFor()`, `match()`, `offer()`, `setRank()` and `workers()` of `book.mjs` and its header comment; `main()` of the template `check-slot.mjs` from the line join to the end, `enqueue()`, `startHead()`, `withdraw()`, `stillWaits()`, `remoteOf()`; `offerPart()`, `confirmPart()`, `jobState()`, `cancelJob()` of the template `check-slot-remote.mjs`; the helpers of `test/check-slot-remote-helpers.mjs` (`repo()`, `hold()`, `remoteFile()`, `launch()`, `coordinator()`) and the first test of `test/check-slot-remote.test.mjs`.
- Mirror:
  - `readRank()` / `rankOf()` name check → the same check, plus the name `HERE_NAME`.
  - `bestFor(spec, j, here)` → `bestFor(spec, j, here, below)`: with `below` (the place of This Mac) only the workers with a place lower than `below` take part in the list.
  - `offer(spec)` → the same function; an ahead spec runs the match for its one job and is deleted again when no worker took it.
  - The `remote.json` write in `testWorkersRoutes()` → one helper `writeRemote()` that the start and `saveRank()` both call.
  - The `spillStep()` offer → a new module function `aheadOffers()` in the template `check-slot.mjs`, with the same offer body, the same patch build and upload (`buildPatch()`, `uploadPatch()`), the same confirm (`confirmPart()`) and the same "sent to worker" line.
  - The worker row of `workersInnerHtml()` → the This Mac row (the same `<li>`, number and move buttons; no checkbox).
- Deviations:
  - The ahead offer runs before the line join, not in the poll loop — a part that the line starts cannot be withdrawn (`withdraw()` works only while the ticket waits), so the offer must come before the ticket exists.
  - The ahead offer id is `<pid>-0-<part>` — the part has no ticket number yet; ticket numbers start at 1 (`lastNumber(dir) + 1`), so the id never equals a line offer id, and it matches `ID_RE` (`^[0-9]+-[0-9]+-[0-9]+$`) of `routes.mjs` and `worker-port.mjs`.
  - An ahead offer is never queued (no 202) — a queued part would hold its local start for nothing; the line spill already queues a waiting part.

## Affected files

- `apps/dashboard/features/test-workers/book.mjs` — modified: HERE_NAME, the ahead offer in offer(), bestFor() with the place of This Mac, hereRank(), the header comment.
- `apps/dashboard/features/test-workers/routes.mjs` — modified: readRank() and rankOf() accept HERE_NAME, offerOf() accepts ahead, writeRemote() with the ahead key, saveRank() rewrites remote.json, GET /api/workers adds hereName and hereRank, the doc comment.
- `apps/dashboard/features/test-workers/book-placement.test.mjs` — modified: the ahead offer cases.
- `apps/dashboard/features/test-workers/routes-rank.test.mjs` — modified: @here in the rank route, the file and remote.json; GET keys; the offer route with ahead.
- `skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs` — modified: remoteOf() gives ahead, aheadOffers(), main() runs it before the line join, the header comment.
- `skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot-remote.mjs` — modified: the doc comment of offerPart() (the ahead key and its answers).
- `test/check-slot-remote.test.mjs` — modified: the ahead cases.
- `apps/dashboard/page/js/workers-card.js` — modified: the This Mac row, startOrder(), speedOrder() input, the foot texts.
- `apps/dashboard/features/settings/panel.js` — modified: the order names and the saved places include This Mac; the live line names This Mac.
- `apps/dashboard/test/workers-card.test.mjs` — modified: the This Mac row and order cases.
- `apps/dashboard/features/settings/workers-panel.test.mjs` — modified: a move of This Mac and its save.
- `docs/plans-dashboard.md` — modified: Test workers (example step 1, Your order, GET /api/workers).
- `docs/roadmap.md` — modified: the Test worker speed line names plan 3.
- `skills/bootstrap-project/references/contracts.md` — modified: the remote.json line of Test line.
- `changelog.d/20261217-test-workers-this-mac-order.yaml` — new: the release note.
- `.claude/scripts/check-slot.mjs` — modified (owner, by hand, through /bootstrap-project --upgrade): the same change as the template.
- `.claude/scripts/check-slot-remote.mjs` — modified (owner, by hand, through /bootstrap-project --upgrade): the same doc comment as the template.

## Wiring & registration

No new wiring — no model, module, route, queue or cross-module provider. `HERE_NAME` is a new export of `book.mjs`, imported by `routes.mjs` (already imports `makeBook` from it). `aheadOffers()` is a new function of the template `check-slot.mjs`, called only by its own `main()`; it uses the `client` module that `main()` already imports (`check-slot-remote.mjs`). The page gets the name through `GET /api/workers` (`hereName`), so `workers-card.js` imports nothing new.

## Breaking changes

- `bestFor()` (inner function of `makeBook()`) gets a fourth parameter; its only caller is `match()` and the new ahead path in the same closure.
- `remoteOf()` (export of the template `check-slot.mjs`) gives `{ url, ahead }` in place of `{ url }`. Callers: `main()` of `check-slot.mjs` and `skills/bootstrap-project/scripts/suggest.mjs` (a null check only; it does not change); no caller in `apps/` (verify again in step 6).
- `GET /api/workers` gets two keys; no reader breaks on extra keys.
- None of the changes alters the behaviour with no `@here` in the order file.

## Steps

1. In `apps/dashboard/features/test-workers/book.mjs`: export `HERE_NAME = '@here'` with a doc comment ("the name of this computer in the owner's order; `NAME_RE` of `worker-port.mjs` refuses `@`, so no worker has it"). In the `makeBook()` closure add `const hereRank = () => rank.get(HERE_NAME) ?? null;`.
2. In `bestFor(spec, j, here, below = null)`: when `below` is a number, skip each candidate whose `rank` is null or not lower than `below` (keep the sort and the slow-worker rule as they are; a ranked candidate has no slow-worker wait anyway). `match()` passes no `below`.
3. In `offer(spec)`: after the `had` checks, when `spec.ahead === true`: give null when `hereRank()` is null or `!known(spec)`; else make the job as today (`state: 'queued'`, `queuedAt`, the patch wait), run `bestFor(j.spec, j, hereMs(), hereRank())`; with a result reserve it exactly as `match()` does (`state`, `worker`, `hold`, `at`, `since`) and give `{ state: 'reserved', worker }`; with no result delete the job and give null (nothing stays in the queue). Keep the reservation code in one inner function `reserve(j, best)` that `match()` and this path both call (no copy). Update the `offer(spec)` and `setRank(places)` bullets of the header comment (the ahead spec; `HERE_NAME` in the Map is This Mac).
4. In `apps/dashboard/features/test-workers/routes.mjs`: import `HERE_NAME` from `./book.mjs`. `readRank()` and `rankOf()` accept a name that passes `NAME_RE` or equals `HERE_NAME` (one helper `rankName(n)`); `@here` counts in the OFF_MAX (64) names of the order file. `offerOf()` accepts `ahead` missing or `true` (another value → null) and passes `ahead: true` on. Update their doc comments.
5. In `testWorkersRoutes()`: add `let listening = false` (set to true in the `wp.ready.then()` callback after the `remote.json` write, before `startHere()`), `aheadNow()` (true when `ranks` has `HERE_NAME` and at least one other name with a lower place) and `writeRemote()` (writes `{ url, pid, ...(aheadNow() ? { ahead: true } : {}) }` with `writeAtomic()`); the start after `ready` calls `writeRemote()` in place of its inline write (same `otherLive()` check and the same log line on an error). `saveRank()` calls `writeRemote()` after `book.setRank(next)` only when `listening` is true and the file names this process (`readJson(remoteFile)?.pid === process.pid`); a write error there, or in the start write after `ready`, logs `test workers: remote.json could not be written` once (no log on a later failed retry), does not fail the save, and sets `remoteStale = true`. One helper `retryRemote()` writes again while `remoteStale` is true: only when `listening` is true and `remote.json` is missing or names this process (`otherLive()` false); when another live dashboard owns the file it clears `remoteStale` and writes nothing. It clears `remoteStale` after a good write. The expire timer (every 5 s) and each `GET /api/workers` call it, so the wrappers follow the saved order within seconds after the pool is writable again (the route test calls GET and needs no 5 s wait). `GET /api/workers` adds `hereName: HERE_NAME` and `hereRank: ranks.get(HERE_NAME) ?? null`. Update the route doc comment (the offer bullet: a new ahead offer gives 200 or 204, never 202; the same id again gives 200 while it holds, else 410, as every offer id; the GET keys; the rank name).
6. In the template `skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs`: `remoteOf()` gives `{ url, ahead: j.ahead === true }`; update its doc comment and example. Run `grep -rn "remoteOf" --include=*.mjs .` and confirm the users: `main()`, the tests, and `skills/bootstrap-project/scripts/suggest.mjs` (it only checks `remoteOf(dir) !== null`, so the extra key does not change it); `scripts/artifact-copies.mjs` has an unrelated local function of the same name.
7. In the same file, add the module function `aheadOffers({ client, remote, root, suite, extra, parts, n, need, say, signal, confirmMs, patchMax, patchWindowMs })` with a doc comment and an example. Part 1 of 2 — the offer: it computes the spill rule once (`client.spillable(root, suite, extra, { patch: true })`; null → give `{ sent: [], spill: null, stop: false }`) and the OS of each part as `spillStep()` does (`client.markedFiles()`, then `client.macOnlyOf()`; it sets `p.os`), then walks the parts, the highest part number first. For each part it sends `client.offerPart(remote, { id, origin, sha, suite, part, parts, args, need, os, ahead: true, ...(dirty ? { patch: true } : {}) })` with `id` = `<pid>-0-<p.i>` and `part`/`parts` exactly as `spillStep()` builds them (`one ? p.i : p.shard`, `one ? n : p.shards`). `need` is the need of that part, `need(p)` of `main()` (the function that builds `plan`). `none`, `expired` or `bad` ends the walk (the rest join the line; `bad` also sets `stop`). `queued` (an older dashboard that ignores `ahead` queues the entry), `other` and `error` (no answer: the book can hold a reservation of that id) call `client.cancelJob()` for the id, then end the walk.
8. Part 2 of 2 of `aheadOffers()` — the reservation: after `reserved` it checks the tree again with `client.spillable()` as `takeReserved()` does; a changed sha, origin or dirty state cancels the job, sets `stop` and ends the walk. A part with changes builds and uploads its patch (`client.buildPatch()`, `client.uploadPatch()`, the patch window from the offer time), then confirms; a build or upload result maps to the same text and `stop` value as `patchStep()` (`part <i>/<n>: <text>; runs here`), cancels the job and ends the walk. The confirm calls `client.confirmPart()` every `POLL_MS` until `given` or `waiting`; `dropped`, or `confirmMs` with no such answer, cancels the job and ends the walk. A confirmed part says `part <i>/<n> sent to worker <name>` (plus ` (with changes)`). A signal (`signal()` not null) at any point cancels the open job and ends the walk. With changes, the patch is built once per walk (the first reservation) and uploaded for each reserved job; the book keeps one Buffer per sha256 (`keptBy()`), so a run with 3 parts pays one build. The function never throws: its body is in a `try`, and an error cancels the open job and gives the parts sent so far (so `main()` still tracks them). It gives `{ sent: [{ i, job, worker, withPatch }], spill, stop }`.
9. In `main()` of the same file — the setup move: move the test-worker setup to function scope, before the `if (!reason)` block of the line join: the `gapMs`, `confirmMs`, `lostMs`, `patchMax`, `patchWindowMs` constants and the `client`, `remote`, `spill`, `osRead`, `noSpill`, `nextOffer` variables, and the `if (env.CHECK_SLOT_NO_REMOTE !== '1')` block that sets `remote` and `client`. Keep `spillNow`, `osNow` and the closures after the join where they are; they read the same variables. Tests of today must still pass after this step alone (it changes no behaviour).
10. In `main()` — the ahead call: inside the `try` of the `if (!reason)` block (so a run with a no-line reason makes no ahead offer), after `budgetOf()` and `need` are set and before the join loop: when `client` and `remote?.ahead` are set, call `aheadOffers()`. Each sent part gets `state: 'remote'`, `job`, `worker`, `withPatch`, `try = 1`, `nullSince = null` and a stub ticket `{ number: 0, need: need(p), part: p.i, parts: n, released: true, file: null }` (so `toLine()` and the gone loop put it in the line after a lost or refused job). Set `spill = r.spill`, `noSpill = r.stop` and `osRead = true` when `r.spill` is not null. Only the other parts go into `plan` and `enqueue()`; when no part is left, skip the join and set `joined = { made: [], used: null, ahead: 0 }`. `joined.made.forEach` maps the made tickets to the parts that joined, in their order, not by the index of all parts.
11. In `main()` — the sent parts on the two early exits: (a) a signal that comes during or right after `aheadOffers()`, or in the join loop (`if (ctl.signal) return signalCode(ctl.signal)`), first calls `client.cancelJob()` for each sent part, then returns the signal code; (b) a pool error of the join (the `catch` that sets `reason`) when at least one part was sent: cancel each sent job with `client.cancelJob()`, run no part here, say `cannot run: pool <code>` and return 2, as the lasting pool error of the poll loop does (`poolFail`). A cancel can fail, so a local copy of a sent part must not start. With no sent part, the no-line path runs as today. Update the header comment ("Test workers") with one sentence on the ahead offer and these two exits.
12. In the template `check-slot-remote.mjs`: the doc comment of `offerPart()` names the `ahead` key (a new ahead offer gives `reserved` or `none`; `queued` comes only from an older dashboard that ignores the key, and the wrapper cancels it).
13. In `apps/dashboard/page/js/workers-card.js`: `startOrder(w)` treats This Mac as one more entry `{ name: w.hereName, rank: w.hereRank, speed: w.here?.speed ?? null }` when `w.hereName` is a string and the worker list is not empty; `mode` is `'mine'` when a worker or This Mac has a place. This Mac with no place goes to place 1 of `order` (before the ranked workers), not into the speed part, in both modes (the Fastest first rows still come from `speedOrder()`): an order file of today (`{"mini":1}`) shows This Mac at place 1, and a switch from Fastest first to My order starts with This Mac at place 1, so the behaviour of today stays (This Mac first, no ahead offer) until the owner moves it down. A tie of places (a hand-edited file) sorts This Mac before a worker with the same place, as the book does (step 2: only a lower place is above This Mac); two workers with the same place keep the sort of today. `workersInnerHtml()` adds the same entry to `byName` and to the speed list, so My order keeps its row (today it keeps only names in `byName`) and Fastest first places it by its speed. Its row: the label `This Mac` with its speed (no checkbox, no OS or cores), the move buttons in My order (`aria-label` "Move This Mac up (place 2 of 3)"). The foot: My order → "A test part goes to the first free computer of your list. A worker above This Mac gets it before it starts here; a worker below This Mac gets it only when it waits here. "; Fastest first → "This Mac runs each test part it has room for first. A waiting part goes to the fastest free worker; a worker slower than this Mac gets it only when it still ends it sooner. ", then the cleared-box sentence of today. Update the doc comments and examples.
14. In `apps/dashboard/features/settings/panel.js`: push `wk.hereName` to `wkNames` and set `rankSaved[wk.hereName] = wk.hereRank ?? null` when the worker list is not empty (not to `offSaved`/`offNow`). `rankSaved` stays the real server places, and Save posts `rankChanges(rankSaved, rankNow())` as today, so every name whose shown place differs from its server place is posted (no tie is left in the file). Add `rankOpen = ranksOf(ord, wkNames)` (the places shown at open) and use it only in `workersDirty()` (`rankChanges(rankOpen, rankNow())`), so an order file of today does not make the form dirty when it opens; after a good save set `rankOpen` to the saved places too. The live line after a move names `This Mac` for `wk.hereName`. `saveRanks()` posts `{ name: '@here', rank }` through the existing loop (the name comes from the answer).
15. (owner, by hand, on the PR branch before the merge) `/bootstrap-project --upgrade`, so `.claude/scripts/check-slot.mjs` and `.claude/scripts/check-slot-remote.mjs` get the template change.
16. In `docs/plans-dashboard.md`, "Test workers": step 1 of the example names the `ahead` key of `remote.json`; rewrite **Your order.** with This Mac (the example of the Goal; Fastest first keeps This Mac first; the order file key `@here`; `POST /api/workers/rank` `{"name":"@here","rank":2}`); the `GET /api/workers` line adds `hereName` and `hereRank` and the rank name `@here`. In `skills/bootstrap-project/references/contracts.md`, "Test line": the `remote.json` line adds `"ahead": true` and what the wrapper does with it. In `docs/roadmap.md`, the "Test worker speed" line: three plans; plan 3 (This Mac in the owner's order, this plan) is built.
17. Add the release note `changelog.d/20261217-test-workers-this-mac-order.yaml` with `/changelog-entry` (kind changed, scope test-workers).

## Tests

### Unit tests

- `apps/dashboard/features/test-workers/book-placement.test.mjs`:
  - order `mini` 1, `@here` 2, `pc` 3; both workers poll with free cores → an ahead offer reserves `mini`; with `mini` full → null and `jobs` holds no entry for that id (a later `job(id)` gives null), and `pc` gets nothing; a plain offer of the same part then reserves `pc` (the line spill still works below This Mac).
  - no `@here` in the order (only `mini` 1) → an ahead offer gives null; with `@here` at place 1 → null (no worker above).
  - an off worker above This Mac, or one whose OS does not fit, is not reserved by an ahead offer.
  - the same ahead id again while reserved → `{ state: 'reserved' }`; after its reservation expired → `{ state: 'expired' }` (the `had` path).
  - an older queued plain job that fits `mini` and a new ahead offer → the queued job gets `mini` (the `expire()` → `match()` at the start of `offer()`), the ahead offer gives null.
- `apps/dashboard/features/test-workers/routes-rank.test.mjs`:
  - `POST /api/workers/rank` `{ name: '@here', rank: 2 }` → 200, the file holds `@here`, `GET /api/workers` gives `hereName: '@here'` and `hereRank: 2`; `{ name: '@other' }` → 400.
  - `remote.json` (a test with a worker port: `build()` with `fakeStart()` and `fakeHere()` as in `routes-test-workers.test.mjs`, so no speed measure starts): after the saves `mini` 1 and `@here` 2 it has `ahead: true`; after `@here` null it has no `ahead` key; a file of another live pid is not rewritten; a save while the pool folder is read-only gives 200, the log line once and the old file, and after the folder is writable again the next `GET /api/workers` writes the new `ahead` value (both directions: on and off; skip as root); a `remote.json` of another live pid (the test process pid) written while the retry waits stays as it is.
  - `POST /api/workers/offer` with `ahead: true` and no free worker above → 204 (not 202); with `ahead: 'yes'` → 400; the same reserved ahead id after its confirm window → 410.
  - the rank file `{"rank":{"@here":1,"mini":2}}` at build → `hereRank` 1.
- `apps/dashboard/test/workers-card.test.mjs`:
  - `startOrder()` with `hereRank: 2` → `mode: 'mine'`, `This Mac` at place 2; with no place and no ranked worker → `mode: 'speed'` and This Mac at place 1 of `order`, while `workersInnerHtml()` in Fastest first draws it at its speed place; a tie (`mini` 2, `hereRank` 2) → This Mac before `mini` (the book's rule: a worker with the same place is not above This Mac); `mini` rank 1 and This Mac with no place (an order file of today) → `mode: 'mine'`, This Mac at place 1, and `ranksOf()` gives `@here` 1.
  - `workersInnerHtml()` in My order: the This Mac row has move buttons named "Move This Mac up (place 2 of 3)", no checkbox; the foot text of My order. In Fastest first: the This Mac row with its speed and no buttons; the new speed foot.
  - an empty worker list → no This Mac row, the start hint of today.
  - `ranksOf()` with `@here` in the order → its place; Fastest first → null.
- `apps/dashboard/features/settings/workers-panel.test.mjs`:
  - an answer with `mini` rank 1, `pc` rank 2 and `hereRank: null` → the form opens with This Mac at place 1 and is not dirty; move This Mac down once (shown: `mini`, This Mac, `pc`) and Save → the posts are `{ name: '@here', rank: 2 }` and `{ name: 'pc', rank: 3 }`, and no post for `mini` (its server place is already 1), so the file is `{"mini":1,"@here":2,"pc":3}` with no tie.
  - an answer in Fastest first with no place → a switch to My order shows This Mac at place 1.
  - an answer with `mini` rank 1 and `hereRank: 2` → move This Mac up once, Save → `POST /api/workers/rank` with `{ name: '@here', rank: 1 }` and `{ name: 'mini', rank: 2 }`; the live line says `This Mac moved to place 1 of 2.`

### End-to-end tests

- `test/check-slot-remote.test.mjs` (fake coordinator, real wrapper process; the line is free, no `hold()`):
  - `remote.json` with `ahead: true`, offer → reserved `mini` → the first offer has `ahead: true` and the id `<pid>-0-1`; a confirm; `part 1/1 sent to worker mini`; no ticket file was ever made (`ownTickets()` empty, `r.starts()` empty); the exit code is the job's code.
  - `ahead: true`, offer → 204 → one local run at once (`r.starts()` has one line), and no second offer (the line is free, so the part never waits).
  - no `ahead` key in `remote.json` and a free line → no offer at all and one local run (today's behaviour; proves the ahead path is off without the key).
  - `ahead: true`, 3 shards, offers → reserved, reserved, 204 → parts 3 and 2 go to the worker, part 1 runs here; the offers name parts 3, 2, 1 in that order.
  - `ahead: true`, a reserved part whose job later answers `lost` → `part 1/1: worker mini lost (...); in line again` and one local run (the stub ticket path).
  - `ahead: true` and a dirty tree → the ahead offer has `patch: true`, the upload comes before the confirm, `sent to worker mini (with changes)`; an upload answer 413 → `changes too big for a worker; runs here`, a cancel, one local run, no further offer.
  - `ahead: true`, the confirm never answers → a cancel after `CHECK_SLOT_CONFIRM_MS`, one local run; a confirm answer 410 (`dropped`) → a cancel, one local run.
  - `ahead: true`, the offer answer never arrives (`'drop'`) → a cancel of the id `<pid>-0-1`, one local run.
  - `ahead: true`, a commit between the offer and the reservation check (the fake offer handler commits a file in `r.root` before it answers reserved) → a cancel, no confirm, one local run, no later offer of the run.
  - `ahead: true`, an offer answer 202 (an older dashboard) → a cancel of that id, one local run.
  - `ahead: true`, 3 shards, offers → reserved, 204 (so parts 2 and 1 join the line), then SIGTERM while the wrapper waits for the busy line lock of the join (the test takes it with `tryLineLock(r.pool)` before the launch) → a cancel of the sent job of part 3 reaches the fake, the exit is 143.
  - `ahead: true`, 3 shards, offers → reserved, 204, then a pool error at the join (the fake offer handler makes the pool folder read-only before its 204 answer) → a cancel of the sent job of part 3, `cannot run: pool <code>`, exit 2, no local run of any part (skip as root, as `routes-rank.test.mjs` does).

### Harness constraints

- The wrapper tests use the fake coordinator of `test/check-slot-remote-helpers.mjs`, not the real book: the real book and the wrapper meet only through the route tests (offer route with `ahead`). The book's answer to an ahead offer is proved in `book-placement.test.mjs`.
- The Settings card is tested through its pure functions and the panel harness of `workers-panel.test.mjs`; a real worker poll is not needed.

### AI output

None.

## Browser test

- Routes: `/` → ⚙ Settings → the card "Test workers (all projects)".
- Siblings: the 🧪 Test line drawer, section "Test workers" (`features/test-line/workers-view.js`): it must still show the worker rows and the `This Mac:` line unchanged (it does not list `@here` as a worker).
- Same in every place: None.
- Widths: 1440 px and 390 px with touch.
- Account and data: a test dashboard (the "Run a test dashboard by hand" row, `DASH_PORT=<free port> DASH_NO_OPEN=1 DASH_WATCH_MS=0 node apps/dashboard/server.mjs`, allowed by `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)`) with a throwaway `HOME` and `CHECK_SLOT_DIR` set to a temp folder (both written after `DASH_PORT=…` in the command, so the allow rule matches), a `workers.json` with `bind: 127.0.0.1` and a free `port` (not 4897, the worker port of the real dashboard), a fresh `test-speed.json` (so no measure starts) and `test-workers-off.json` `{"off":["mini","pc"]}`: `workers()` lists an off name with no poll, so the card shows two workers with no worker process and no token call. Before the first click or Save, read `/api/state` of the test dashboard and check that every project root is in the test's own folder (apps/dashboard/AGENTS.md, "A test dashboard proves it is its own before it writes"). Stop the test dashboard by its PID.
- What to compare: the old app on http://127.0.0.1:4899 shows only the workers in the list. The new code (with the seeded data) shows `mini`, `pc` and `This Mac`; in My order each row has ↑ ↓ buttons, This Mac has no checkbox; move This Mac to place 2, Save; reload: the order stays, `remote.json` of the test pool has `"ahead": true`; pick Fastest first and Save: `ahead` is gone. The foot text changes with the mode. At 390 px the buttons are 44 px high and the row does not wrap its label.

## How to verify

```bash
node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-workers/book-placement.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-workers/routes-rank.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-workers/routes-test-workers.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-workers/book.test.mjs
node .claude/scripts/check-slot.mjs one test/check-slot-remote.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/test/workers-card.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/settings/workers-panel.test.mjs
node .claude/scripts/check-slot.mjs full
```
