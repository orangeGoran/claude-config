# Plan: the speed score of each test worker and of this Mac

- **Base**: main
- **Parent**: `.plans/20261216-100659-worker-speed-parent.md`
- **Tickets**: #342
- **Sprint**: test-workers
- **Lane**: full (off: pipeline.fastLane is not set)

## Goal

Each test worker and this Mac get a speed score: the average time of a fixed test workload, with the time it was measured. The worker sends its score with each poll, the dashboard measures this Mac, `GET /api/workers` gives both, and the 🧪 Test line drawer (the Shipyard workers view of #298) shows a Speed column and a "This Mac" line. The placement does not change in this plan: plan 2 of the parent uses the scores.

Example: at 09:00 the owner starts the worker on `mini`. It has no score file, so it runs the workload 3 times (40.2 s, 39.6 s, 40.2 s) before its first poll, saves `{"v":1,"ms":40000,"runs":[40200,39600,40200],"at":<09:02 in ms>}` in `~/.cache/claude-test-worker/speed.json`, and polls `GET /worker/next?name=mini&budget=6&os=darwin&caps=patch&speed=40000&speedAt=<ms>&speedV=1`. The dashboard on this Mac has the worker port on; at its 10-minute check the local test line is empty and this Mac has no score, so it measures 35 s and saves `~/.claude/pipeline-dashboard/test-speed.json`. The drawer shows `This Mac: 35 s, measured 1 min ago` and the row `mini · darwin · 0/6 · 40 s · … · on`.

## Context

- Parent plan sections: Decisions taken for the owner (the workload, the score, the refresh), Plans item 1.
- Decisions taken for this plan: the four decisions of the parent plan (workload, score, refresh; the placement rule waits for plan 2), and the items under Decisions taken for the owner below.
- Open decisions this plan does not take: the open decisions of the parent plan (they are for plan 2).
- #314 (`.plans/done/20261215-133937-test-workers-install-and-submodules.md`, PR #339) is merged: `apps/test-worker/worker.mjs` has `--gh-login` (a flag with no value in `parseOptions()`), `makeWorker()` takes `ghPath` and `folders`, `main()` passes `folders` from `warmFolders()`, and the fake coordinator of the worker tests lives in `apps/test-worker/test/worker-helpers.mjs`. This plan builds on that code. `worker.mjs` has 949 lines (`wc -l apps/test-worker/worker.mjs`), so the measure logic of the worker goes into `bench.mjs` (`makeWorkerBench()`), and `worker.mjs` gets only the calls.
- Pipeline tickets: #333 (two workers with the same name end each other's polls) touches `book.seen()` too, but has another cause; it is not part of this plan.
- Old data: none. The score files are new; a worker of an older version sends no `speed` and shows `–`.

## Decisions taken for the owner

- **The shared code lives in `apps/test-worker/bench.mjs`.** The worker and the dashboard use the same `measure()`, `readScore()`, `writeScore()`, `scoreStale()` and `lineMark()`; the worker side of the refresh is `makeWorkerBench()` in the same file, so `worker.mjs` grows only by a few calls. Reason: one workload and one score rule for every machine; the dashboard already imports code outside its folder (the check-slot template), so this adds no new kind of import.
- **The workload files end in `.bench.mjs`.** They live in `apps/test-worker/bench/`, so the `npm test` globs (`apps/*/test/*.test.mjs`, `test/*.test.mjs`, `apps/dashboard/features/*/*.test.mjs`) never run them. Reason: the workload is a measure, not a test of the repo.
- **A bad `speed` in a poll is no error.** The worker port answers the poll as before and stores no score (no 400). Reason: a worker with a broken score file must still get work.
- **The worker command gets `--bench <on|off>` (default `on`).** The command tests use `--bench off`, so they do not run the 1–2 min workload. Reason: the same option pair form as `--budget`.
- **This Mac is measured only while the worker port is on.** With no `bind` in `workers.json` the dashboard never measures, and `GET /api/workers` gives `here: null` (no This Mac line). A test dashboard with a worker port (`watcher-branch-suite.test.mjs`) gets a fresh `test-speed.json`, and the routes tests whose `ready` resolves get a fake `here`. Reason: without workers the score has no use, and no test starts the real workload.
- **A clean run: no ticket during the whole run.** `measure()` takes `quiet()` (true when the machine's own test line has no ticket and no live old slot file; a read error counts as false) and `mark()` (the text of `<pool>/line.seq`, the last ticket number that `check-slot.mjs` writes before it makes a ticket; a missing file is ''). A run counts only when `quiet()` is true before it and at each read once a second, and `mark()` is the same before and after it. A ticket that starts and ends between two reads still raises `line.seq`, so every ticket made during the run drops it (the parent rule). The first false read or changed mark stops the run at once (its group stops by its PID), so it does not slow the real test. Reason: `line.seq` gives an exact answer for one file read; the 1 s read stops a dirty run soon.
- **A measure can be stopped.** `measure()` and `runOnce()` take an `AbortSignal`; an abort stops the running workload by the PID of its own process group (`SIGTERM`, then `SIGKILL` of the group after 2 s when it has not ended) and `measure()` gives `{ ok: false, why: 'stopped' }` at once. The worker's `stop()` and `makeHereSpeed().stop()` abort it. A dashboard restart does not call `close()` (`routes.mjs`: only tests call it), so the current workload run outlives the dashboard; each workload test has `--test-timeout=60000`, so such a run ends by itself (about 20–40 s, at most the time limit of its tests). Reason: a worker stop must not wait minutes; a restart leaves at most one short run, and a run file for it costs more than it gives.
- **A failed measure says why.** `measure()` gives `{ ok: true, score }` or `{ ok: false, why }` with `why` `busy` (the line was not quiet), `failed` (a workload run did not end with exit 0 or passed its time limit, for example on a Node without `--test-concurrency`) or `stopped`. The log line names the reason. After `busy` or `failed`, and after a score write error, the next try waits one hour. Reason: the owner can tell a busy machine from a broken workload, and a busy machine does not measure before each poll.
- **The drawer shows seconds.** `Math.round(ms / 1000) + ' s'`, a title with the age from `seenText()` (`measured 3 h 0 min ago`), and `(old)` after a score whose `v` is not the `benchV` of the answer (no `benchV` in the answer: no `(old)` mark). Reason: the same time words as the Last seen cell.
- **The This Mac line shows also with no worker.** With an empty worker list, `workersHtml()` gives the section with only the This Mac line while this Mac has a score or measures; with no worker and no score it gives '' as today. Reason: the owner sees the first number before a worker starts.
- **A worker does not poll while it measures.** For the time of a measure (about 1–2 min at the start and once a day) the drawer shows it as `not seen` after 60 s. For 60 s after its last poll the coordinator still counts it as known (`SEEN_MS`), so an offer can be queued (202); but a queued part is reserved only for a worker with a live poll, so the measuring worker gets none, another worker can take it, and its local ticket still starts it here when cores are free (the wrapper then cancels the entry). The book does not change. Reason: the queue already keeps a part from waiting on a worker with no poll; a new "away" state would change the coordinator for no gain.
- **The pill line order.** A worker line of the pill title is `<name> (<os>): <held>/<budget> cores, <n> parts, seen <t> ago, speed 40 s` and then `, off` for an off worker. Reason: the speed belongs to the worker; the off mark stays last as today.

## Hard rules

- **Restart after dashboard changes.** The plan changes `apps/dashboard/features/test-workers/` and `apps/dashboard/features/test-line/workers-view.js`. The run is in a worktree, so its report lists `npm run restart` under Open items; the owner runs it after the merge and pull.
- **No npm dependencies.** The benchmark uses only Node built-ins (`node:child_process`, `node:crypto`, `node:fs`, `node:os`, `node:path`, `node:test` in the workload files).
- **Public repo: no private data.** The workload files hold made-up data only; the docs use the example names `mini`, `pc` and `laptop` of the existing guide. No real host name, path or token.
- **Global rules affect every project.** Not touched: no change to the root `CLAUDE.md` or `skills/`.
- **Never stop processes by name.** The benchmark stops a run that passes its time limit, or that an abort stops, by the child's PID (`process.kill(-pid)` of its own detached group), as `stopJob()` of `worker.mjs` does. Tests stop their servers with `stopServer()` / `close()`.
- **Tests for logic changes.** New `apps/test-worker/test/bench.test.mjs` and `apps/dashboard/features/test-workers/here-speed.test.mjs`; new cases in `apps/test-worker/test/worker.test.mjs`, `apps/dashboard/features/test-workers/book.test.mjs`, the `--bench off` and score-file changes of `warm-folders.test.mjs` and `watcher-branch-suite.test.mjs`, `worker-port.test.mjs`, `routes-test-workers.test.mjs` and `apps/dashboard/features/test-line/workers-view.test.mjs`.
- **Docs: current state only.** `docs/plans-dashboard.md` "Test workers" gets the score, the refresh, the poll query, the `GET /api/workers` fields and the drawer column, in ASD-STE100, one line per paragraph.

## Contracts

- The worker poll `GET /worker/next` gets three optional query keys: `speed` (ms, whole 1–3600000), `speedAt` (epoch ms, whole from 0 to the server time + 60000) and `speedV` (whole 1–1000). All three or none. Consumers: `startWorkerPort()` in `worker-port.mjs` (reader), `ask()` in `worker.mjs` through `makeWorkerBench().query()` (writer).
- `book.seen(name, { budget, os, caps, speed })`: the new optional `speed` (`{ ms, at, v }` or null). `book.workers()` items get `speed` (`{ ms, at, v }` or null).
- `GET /api/workers` gets `here: { speed, measuring }` (`speed` of this Mac, `{ ms, at, v }` or null; `measuring` true while a measure runs), or `here: null` when no worker port runs, and `benchV` (the workload version of this dashboard). Consumers: `apps/dashboard/features/test-line/drawer.js` (through `workersHtml()` and `workerPill()` of `workers-view.js`) and `apps/dashboard/page/js/workers-card.js` (reads only `workers[].name`, `os`, `budget`, `held`, `off`: unchanged).
- New files: `<worker home>/speed.json` and `<CENTRAL>/test-speed.json`, both `{ "v": <BENCH_V>, "ms": <average>, "runs": [<ms>, …], "at": <epoch ms> }`, with the same bounds as the poll query (`v` 1–1000, `ms` 1–3600000, `at` whole from 0 to now + 60000).
- `<pool>/line.seq` is read, not written (the last ticket number; `check-slot.mjs` documents it in its head comment and writes it before each new ticket).

## Reference implementation

- Closest existing pattern: the worker budget in the poll (`budgetOf()` in `ask()` of `worker.mjs` → the `budget` query → `book.seen()` → `workers()` → the Cores cell of `workersHtml()`), and the worker switch file (`readOff()` / `saveSwitch()` with `writeAtomic()` in `routes.mjs`).
- Files read end to end: `apps/dashboard/features/test-workers/book.mjs`, `apps/dashboard/features/test-workers/routes.mjs`, `apps/dashboard/features/test-workers/worker-port.mjs`, `apps/test-worker/worker.mjs` (before #339; its `parseOptions()`, `makeWorker()` options, `ask()` and `main()` were checked again after #339), `apps/dashboard/features/test-line/workers-view.js`; the test list of `apps/test-worker/test/worker.test.mjs`, `apps/test-worker/test/warm-folders.test.mjs`, `worker-port.test.mjs` and `workers-view.test.mjs`.
- Mirror:
  - `budget` query parse in `startWorkerPort()` → `speedOf(searchParams)` next to `capsOf()` in `worker-port.mjs`.
  - `w.budget` / `w.caps` in `book.seen()` and `workers()` → `w.speed`.
  - `writeBudget()` (temp file and rename) in `worker.mjs` → `writeScore()` in `bench.mjs`.
  - `readOff()` (a bad file gives the empty value) → `readScore()` (a bad file gives null).
  - The Cores cell and `seenText()` in `workersHtml()` → the Speed cell and `speedText()`.
  - The expire timer (`setInterval(...).unref()`) and `close()` in `testWorkersRoutes()` → the 10-minute check of `makeHereSpeed()`.
- Deviations:
  - `here-speed.mjs` is a new module, not more code in `routes.mjs` — it has its own state (the measure that runs) and tests with a fake clock and a fake `measure`, as `book.mjs` does.
  - The worker port keeps answering a poll with a bad `speed` (the `budget` and `caps` checks give 400) — a broken score file must not stop the work.

## Affected files

- `apps/test-worker/bench.mjs` — new: `BENCH_V`, `BENCH_FILES`, `runOnce()`, `measure()`, `readScore()`, `writeScore()`, `scoreStale()`, `lineMark()`, `makeWorkerBench()`, and the hand-run command (prints the runs and the average; `--json` prints the score).
- `apps/test-worker/bench/cpu.bench.mjs` — new: a fixed CPU workload (SHA-256 of fixed buffers, a sort of made-up records).
- `apps/test-worker/bench/json.bench.mjs` — new: JSON stringify and parse of a fixed made-up tree.
- `apps/test-worker/bench/files.bench.mjs` — new: write, read and delete small files in a temp folder.
- `apps/test-worker/bench/spawn.bench.mjs` — new: start short `node -e` children (as the server tests do).
- `apps/test-worker/worker.mjs` — modified: `--bench` in `parseOptions()`; `makeWorker()` options `bench` and `benchOpts`; the calls of `makeWorkerBench()` in `ask()` and `stop()`; the score in the poll query; `main()` passes `--bench`.
- `apps/test-worker/test/warm-folders.test.mjs` — modified: `--bench off` for its spawned worker (the `--gh-login with a logged-in gh` test).
- `apps/dashboard/features/test-line/watcher-branch-suite.test.mjs` — modified: a fresh `test-speed.json` next to its `workers.json`.
- `apps/test-worker/test/bench.test.mjs` — new: the tests of `bench.mjs`.
- `apps/test-worker/test/fixtures/tiny.bench.mjs` — new: one short `node:test` file for the real `runOnce()` test.
- `apps/test-worker/test/worker.test.mjs` — modified: the score in the poll, the measure at start and its skip, the daily measure with no job, and `--bench off` in the command tests.
- `apps/dashboard/features/test-workers/worker-port.mjs` — modified: `speedOf()` and the `speed` of `book.seen()`.
- `apps/dashboard/features/test-workers/worker-port.test.mjs` — modified: the speed query cases.
- `apps/dashboard/features/test-workers/book.mjs` — modified: `seen()` keeps `speed`; `workers()` gives it; the doc comment.
- `apps/dashboard/features/test-workers/book.test.mjs` — modified: the speed cases.
- `apps/dashboard/features/test-workers/here-speed.mjs` — new: `makeHereSpeed()`, the measure of this Mac.
- `apps/dashboard/features/test-workers/here-speed.test.mjs` — new: its tests.
- `apps/dashboard/features/test-workers/routes.mjs` — modified: builds `makeHereSpeed()` when the worker port starts, adds `here` and `benchV` to `GET /api/workers`, stops the check in `close()`.
- `apps/dashboard/features/test-workers/routes-test-workers.test.mjs` — modified: the `here` and `benchV` cases.
- `apps/dashboard/features/test-line/workers-view.js` — modified: `speedText()`, the Speed column and the "This Mac" line in `workersHtml()`, the speed in the `workerPill()` title lines.
- `apps/dashboard/features/test-line/workers-view.test.mjs` — modified: the Speed column, the This Mac line and the pill line cases.
- `docs/plans-dashboard.md` — modified: "Test workers": the speed score, the refresh, the poll query, the `GET /api/workers` fields, the drawer column, the `--bench` option.
- `docs/roadmap.md` — modified: one line under the test workers line that links the parent plan `.plans/20261216-100659-worker-speed-parent.md`.
- `AGENTS.md` — modified: the Commands row "Speed benchmark (this computer)".
- `.claude/bootstrap.json` — modified (owner, by hand): the extraCommands entry of the new Commands row.
- `changelog.d/20261216-test-workers-speed-score.yaml` — new: the release note.

## Wiring & registration

| Thing | Declared in | Exported by | Imported by the consumer | Registration points |
| --- | --- | --- | --- | --- |
| `measure` (imported as `benchMeasure`), `readScore`, `writeScore`, `scoreStale`, `lineMark`, `makeWorkerBench`, `BENCH_V` | `apps/test-worker/bench.mjs` | named exports | `apps/test-worker/worker.mjs` (`./bench.mjs`: `makeWorkerBench`), `apps/dashboard/features/test-workers/here-speed.mjs` (`../../../test-worker/bench.mjs`: `measure as benchMeasure`, `readScore`, `writeScore`, `scoreStale`, `lineMark`) and `apps/dashboard/features/test-workers/routes.mjs` (`../../../test-worker/bench.mjs`: `BENCH_V`, `lineMark`) | none |
| `makeHereSpeed` | `apps/dashboard/features/test-workers/here-speed.mjs` | named export | `apps/dashboard/features/test-workers/routes.mjs` | none: the `test-workers` entry of `FEATURES` in `features/index.mjs` already builds `testWorkersRoutes()`; no new route, no new `CTX` key (`lineNow` and `machineCores` come from `core/test-line.mjs`, which `routes.mjs` already imports `poolDir` from) |
| `speedOf` | `apps/dashboard/features/test-workers/worker-port.mjs` | named export | `startWorkerPort()` in the same file, and its test | none |

No new route, model, queue or `CTX` key.

## Breaking changes

- `book.seen()` gets an optional field: its callers (`startWorkerPort()`, `book.test.mjs`, `worker-port.test.mjs`) keep working without it.
- `GET /api/workers` gets two keys; `workers-card.js` and `drawer.js` read only the old keys or the new ones through `workers-view.js`.
- The poll query gets optional keys: a worker of an older version sends none and keeps getting work; a dashboard of an older version ignores unknown query keys (`startWorkerPort()` reads only `name`, `budget`, `os`, `caps`).
- None else.

## Steps

1. Add the workload files `apps/test-worker/bench/cpu.bench.mjs`, `json.bench.mjs`, `files.bench.mjs` and `spawn.bench.mjs`. Each is a `node:test` file with 4–8 `test()` cases of fixed, made-up work and no network, no time read and no random value (a fixed seed if one is needed). The files clean their temp folder in `after()`. Target size: one run of the four files at concurrency 2 takes about 20–40 s on this Mac (a measure of 3 runs then takes about 1–2 min); the real time of one run goes into the run report (see Harness constraints: by hand, or as an owner item under Open items).
2. Add `apps/test-worker/bench.mjs` with doc comments (ASD-STE100):
   - `BENCH_V = 1`; `BENCH_FILES` (the four absolute paths, from `import.meta.url`); `BENCH_CONCURRENCY = 2`; `RUN_LIMIT_MS = 3 * 60 * 1000`; `QUIET_MS = 1000`.
   - `runOnce({ files = BENCH_FILES, concurrency = BENCH_CONCURRENCY, limitMs = RUN_LIMIT_MS, env = process.env, signal })` → a promise of the wall time in ms, or null when the run fails (exit not 0), passes `limitMs`, or `signal` aborts (the last two stop the run by the PID of its detached group: `process.kill(-pid, 'SIGTERM')`, then `process.kill(-pid, 'SIGKILL')` after 2 s when the child has not exited; an error of a kill of a group that is gone is ignored). It spawns `process.execPath` with `['--test', '--test-concurrency=' + concurrency, '--test-timeout=60000', ...files]` and `detached: true`, stdio ignored, with an env that has no `NODE_TEST_CONTEXT`, `NODE_OPTIONS` or `CHECK_SLOT_*` key (other keys pass).
   - `lineMark(dir)` → the trimmed text of `<dir>/line.seq`, or '' when it cannot be read.
   - `measure({ runs = 3, tries = 6, quiet = () => true, mark = () => '', run = runOnce, now = Date.now, signal, quietMs = QUIET_MS })` → `{ ok: true, score: { v, ms, runs: [...], at } }` or `{ ok: false, why }`. Each try reads `quiet()` first (false: the try counts, no run), takes `mark()`, then calls `run({ signal: <a child signal> })` and reads `quiet()` every `quietMs` until it ends; the first false read aborts that child signal (the run stops at once) and drops the run; a `mark()` after the run that differs from the one before also drops it. A `quiet()` or `mark()` that throws counts as false or as a change. It stops after `runs` clean runs or `tries` tries. `ms` is the rounded average. Fewer clean runs give `why` `failed` when a run gave null with no abort of its own, else `busy`; an aborted `signal` gives `stopped` at once (also before the first try).
   - `makeWorkerBench({ name, speedFile, pool, measure = benchMeasure, now = Date.now, dayMs = 24 * 60 * 60 * 1000, log })` → `{ due(running), run(signal), query() }`, the worker side, so `worker.mjs` (949 lines) only calls it. `due(running)` is true when `running` is 0, `now() >= benchAfter` (0 at the start) and `scoreStale(readScore(speedFile, now()), now(), dayMs)` is true. `run(signal)` logs `test worker <name>: measures its speed`, runs `measure({ quiet, mark, signal })` with `quiet` = `lineTickets(pool, DEFAULT_STALE_MS)` is empty and `liveOldSlots(pool, DEFAULT_STALE_MS)` is 0 (import both from the check-slot template, as `worker.mjs` imports `budgetOf`; a throw counts as false) and `mark` = `lineMark(pool)`. On `ok` it calls `writeScore()` and logs `test worker <name>: speed <s> s (3 runs)`; on `busy` or `failed` it logs `test worker <name>: speed not measured (<why>)` and sets `benchAfter = now() + 60 * 60 * 1000`; a write error logs `test worker <name>: speed not saved` and sets `benchAfter` the same way; `stopped` logs nothing. `query()` gives `&speed=<ms>&speedAt=<at>&speedV=<v>` when `readScore(speedFile, now())` gives a score, else ''. The `measure` of `bench.mjs` is referred to as `benchMeasure` inside the module (a local alias), because a destructuring default `measure = measure` throws a `ReferenceError`.
   - `readScore(file, now = Date.now())` → the score when the file has whole `v` (1–1000), `ms` (1–3600000), `at` (0 to `now` + 60000) and an array `runs` of whole numbers; else null. `writeScore(file, score)`: a temp file and a rename (as `writeBudget()`).
   - `scoreStale(score, now, maxAgeMs = 24 * 60 * 60 * 1000)` → true for null, a `v` that is not `BENCH_V`, or `now - at >= maxAgeMs`.
   - The hand-run command (when the file is the main module): `--runs <n>` (1–10, default 3) and `--json`. It prints one line per run and `bench v1: average <s> s`, or the score JSON; exit 1 when no clean score came. It does no quiet check and writes no file.
3. Add `apps/test-worker/test/fixtures/tiny.bench.mjs` (one `test()` that passes at once) and `apps/test-worker/test/bench.test.mjs` with the cases of Tests → bench.
4. Change `apps/test-worker/worker.mjs`:
   - `parseOptions()`: `--bench` with the value `on` or `off` (else `{ error: '--bench must be on or off' }`), default `on`, as `o.bench`.
   - `makeWorker()` options: `bench = false` and `benchOpts = {}` (test hooks passed to `makeWorkerBench()`: `measure`, `speedFile`, `now`, `dayMs`). With `bench` on it builds `makeWorkerBench({ name, speedFile: path.join(home, 'speed.json'), pool, log, ...benchOpts })` and a worker `AbortController`.
   - `ask()`: before each poll, when `bench` is on and `wb.due(jobs.size)` is true, `await wb.run(controller.signal)`; then `continue` when `stopping`. The poll URL adds `wb.query()` (with `bench` off: nothing).
   - `stop()` also aborts the controller, so a running measure ends at once and its workload group is stopped by its PID.
   - `main()`: passes `bench: o.bench === 'on'`; the usage comment names `--bench`.
5. Pass `--bench off` to every `spawn(process.execPath, [WORKER, …])` in `apps/test-worker/test/` (today 3 command tests of `worker.test.mjs` and the `--gh-login with a logged-in gh` test of `warm-folders.test.mjs`) and to each `main()` call with real options that reaches `makeWorker()`. Add the cases of Tests → worker to `worker.test.mjs` (with the fake coordinator of `worker-helpers.mjs`, whose `calls.next` holds the poll queries).
6. Change `apps/dashboard/features/test-workers/worker-port.mjs`: export `speedOf(params, now = Date.now())` → `{ ms, at, v }` when `speed`, `speedAt` and `speedV` are all whole numbers in range (`speedAt` at most `now` + 60000), else null; `GET /worker/next` passes `speed: speedOf(url.searchParams)` to `book.seen()`. Update the doc comment of `startWorkerPort()`.
7. Change `apps/dashboard/features/test-workers/book.mjs`: `workerOf()` starts `speed: null`; `seen()` sets `w.speed` to the given `speed` or null; `workers()` adds `speed` (`null` for an off name that never polled). Update the doc comment of `makeBook()` (`seen` and `workers()`).
8. Add the cases of Tests → worker port and Tests → book to `worker-port.test.mjs` and `book.test.mjs`, and add `speed: null` to the deep-equal of the off worker that never polled in `book.test.mjs` (the `workers()` case with the off name; open it by its text, today near line 541).
9. Add `apps/dashboard/features/test-workers/here-speed.mjs`: import `measure as benchMeasure` (and `readScore`, `writeScore`, `scoreStale`, `lineMark`) from `../../../test-worker/bench.mjs`; `makeHereSpeed({ file, quiet, mark = () => '', measure = benchMeasure, now = Date.now, log, checkMs = 10 * 60 * 1000, firstMs = 60 * 1000 })` → `{ state(), check(), start(), stop() }`. `state()` → `{ speed: readScore(file, now()), measuring }`. `check()` does nothing while a measure runs, while `scoreStale()` is false, before its `nextTry` time, or while `quiet()` is false (a throw counts as false); else it runs `measure({ quiet, mark, signal })` with the signal of its own `AbortController`. On `ok` it writes the score with `writeScore()` and logs `test workers: this computer speed <s> s`; on `busy` or `failed` it logs `test workers: this computer speed not measured (<why>)` and sets `nextTry` one hour later; a write error logs `test workers: this computer speed not saved` and sets `nextTry` the same way. An error of `measure` is logged with a fixed text and ends the measure. `start()` runs `check()` after `firstMs`, then every `checkMs` (timers with `unref()`); `stop()` clears the timers and aborts a running measure (its workload group stops by its PID).
10. Change `apps/dashboard/features/test-workers/routes.mjs`: import `lineNow` and `machineCores` from `../../core/test-line.mjs` (next to `poolDir`), `makeHereSpeed` from `./here-speed.mjs`, and `BENCH_V` and `lineMark` from `../../../test-worker/bench.mjs`. Add the option `here` to `testWorkersRoutes()` (default: build the real one). In the `wp.ready.then(...)` success callback (after the `remote.json` write, not in the reject callback), build `here` when the option is not given: `makeHereSpeed({ file: path.join(ctx.CENTRAL, 'test-speed.json'), quiet: () => { const l = lineNow(ctx.ENV, machineCores()); return l.tickets.length === 0 && l.oldSlots === 0; }, mark: () => lineMark(poolDir(ctx.ENV)), log })`, and call `here.start()` (also on a given `here`, so a fake records the start). Keep the live `here` in a variable that is null until then; a rejected `ready` builds and starts nothing. `GET /api/workers` adds `here: live ? live.state() : null` and `benchV: BENCH_V`. `close()` calls `live?.stop()` after its `await started` (the callback builds it). Update the doc comment of `testWorkersRoutes()`.
11. Add `apps/dashboard/features/test-workers/here-speed.test.mjs` and the cases of Tests → routes to `routes-test-workers.test.mjs`. Pass a fake `here` (`{ state: () => ({ speed: null, measuring: false }), start() {}, stop() {} }`) to every existing test of that file whose `workers.json` has a `bind` and whose `ready` resolves (a real worker port, for example "a real worker port: a darwin offer with only a linux poll…", and a `fakeStart` that resolves), so no real workload starts inside `npm test`. Add `speed: null` to the deep-equal of the off name that never polled in that file (the `GET /api/workers` case with an off name; today near line 548).
11a. Change `apps/dashboard/features/test-line/watcher-branch-suite.test.mjs`: where it writes `workers.json` with `bind: '127.0.0.1'` into its central folder, also write `test-speed.json` with `{"v":1,"ms":35000,"runs":[35000,35000,35000],"at":<Date.now()>}`, so its real test dashboard never starts the real workload.
12. Change `apps/dashboard/features/test-line/workers-view.js`: add `speedText(speed, benchV, now)` → `{ text, title }` (`40 s` and `measured 3 h 0 min ago` from `seenText()`; `40 s (old)` when `benchV` is a number and `speed.v !== benchV`; `–` and `not measured yet` for null), a Speed column between Cores and Parts in `workersHtml()` (a `tl-nowrap` cell with the title), a line `This Mac: 35 s, measured 2 h 0 min ago` (or `This Mac: measuring…`, or `This Mac: not measured yet`) in the section head when `w.here` is an object (`here: null` or no key: no line), and `, speed 40 s` in each `workerPill()` title line of a worker with a score, after `seen … ago` and before `, off`. With an empty worker list `workersHtml()` gives the section with only the This Mac line while `w.here.speed` is not null or `w.here.measuring` is true; else '' as today. Keep the rule of the file head: no new top-level name that `drawer.js` also has (check with grep for `speedText` in `drawer.js`).
13. Add the cases of Tests → view to `workers-view.test.mjs`, and update the existing row checks for the new column: the full-row matches of the "an on worker with a job and an off worker that never polled" and "a hidden project shows +1 hidden" tests (a Speed cell between Cores and Parts), and the cell list of the "short cells never break" test (its regex `<td( class="tl-nowrap")?>` does not match a cell with a `title`: change it so it also matches the Speed cell, and add the Speed cell to the list).
14. Change `docs/plans-dashboard.md` "Test workers": a paragraph **The speed score.** (the workload, the 3 runs, the clean-run rule with `line.seq`, the stop rule, that a dashboard restart leaves the current run and it ends by itself, the files, the refresh of a worker and of this Mac, the one-hour wait after `busy`, `failed` or a write error, that a worker does not poll while it measures and shows `not seen` meanwhile, the `--bench` option, and the hand-run command `node apps/test-worker/bench.mjs`), add `speed`, `speedAt`, `speedV` to the poll example of step 2, add the Speed column and the This Mac line (also with no worker) to **The drawer.**, add `speed` to the worker fields and `here`, `benchV` to the `GET /api/workers` line, and `--bench <on|off>` to **The worker command.**
15. Change `docs/roadmap.md`: after the **Test workers** line add one line `- **Test worker speed** — [.plans/20261216-100659-worker-speed-parent.md](../.plans/20261216-100659-worker-speed-parent.md): each worker and this Mac get a speed score, and the coordinator places test parts by speed (#342). Two plans; plan 1 (the speed score) is written.`
16. Change `AGENTS.md` Commands: add the row ``| Speed benchmark (this computer) | `node apps/test-worker/bench.mjs` (options: --runs N, --json) |`` after the "Test cost per file" row. It is a hand-run command for the owner, with `"run": false` in `.claude/bootstrap.json` (step 17): no skill and no pipeline step runs it, so it gets no allow rule (the AGENTS.md rule ties the allow rule to `"run": true`). How to verify does not run it, and the run report lists the hand measure under Open items.
17. (owner, by hand) Add the entry `{ "label": "Speed benchmark (this computer)", "cmd": "node apps/test-worker/bench.mjs", "note": "(options: --runs N, --json)", "run": false }` to `.claude/bootstrap.json` `stack.extraCommands` after the "Test cost per file (one at a time)" entry, so `/bootstrap-project --upgrade` keeps the row. A headless run cannot write `.claude/`; the run report lists this step under Open items.
18. Add `changelog.d/20261216-test-workers-speed-score.yaml` with `/changelog-entry` (the speed score of each test worker and of this Mac, shown in the 🧪 drawer).

## Tests

### Unit tests

Bench (`apps/test-worker/test/bench.test.mjs`):
- `measure()` with a fake `run` that gives 40200, 39600, 40200 → `{ ok: true }`, `ms` 40000, `runs` of 3, `v` = `BENCH_V`, `at` from the fake `now`. Fails without the average.
- `measure()` with `quietMs: 10`, a fake `run` that takes 50 ms (or ends when its signal aborts), and a `quiet()` that is false for one read in the middle of run 2 only (true before and after it) → run 2 is dropped and the fake saw its signal abort, a 4th run is made, `runs` has 3 values. Fails with a rule that reads `quiet()` only before and after a run.
- `measure()` with a `mark()` that gives '7' before run 2 and '8' after it (a ticket that started and ended between two reads; `quiet()` always true) → run 2 is dropped, `runs` has 3 values. Fails without the mark rule.
- `lineMark()`: a folder with `line.seq` `12\n` → '12'; a folder with no file → ''.
- `measure()` with `quiet()` always false → `{ ok: false, why: 'busy' }` and the fake `run` is called 0 times. With a `quiet()` that throws → `busy`, no throw. With a `run` that gives null each time → `{ ok: false, why: 'failed' }` after 6 calls.
- `measure()` with a fake `run` that waits until its signal aborts: an abort after 20 ms → `{ ok: false, why: 'stopped' }` within 100 ms, and the fake `run` saw `signal.aborted`. An aborted signal before the call → `stopped`, no `run` call.
- `readScore()`: a good file → the score; a missing file, bad JSON, `ms` 0, `ms` "40000", `v` 0, `at` 10 min after `now`, and a missing `runs` → null. `writeScore()` then `readScore()` gives the same object, and no `.tmp-` file stays.
- `scoreStale()`: null → true; another `v` → true; 23 h 59 min old → false; 24 h old → true.
- The real `runOnce()` with `files: [<fixtures/tiny.bench.mjs>]` → a number above 0; with a file that fails (a temp file with `assert.fail()`) → null. A temp test file that writes its own `process.pid` to the file of the env key `BENCH_TEST_PID_FILE` and then waits 30 s: with `limitMs: 2000` → null within 6 s, and that pid is gone (`process.kill(pid, 0)` throws `ESRCH`, tried for up to 3 s), so the whole group was stopped; the same with an `AbortController` that aborts once the pid file exists (the test polls for it, up to 5 s). A temp test file that ignores `SIGTERM` (`process.on('SIGTERM', () => {})`, writes its pid, waits 30 s) with an abort → its pid is gone within 5 s (the `SIGKILL` after 2 s). The spawned env has no `NODE_TEST_CONTEXT` (the fixture writes `process.env.NODE_TEST_CONTEXT ?? 'none'` to a temp file that the test reads).

Worker (`apps/test-worker/test/worker.test.mjs`, the fake coordinator of `worker-helpers.mjs`; the fakes go in through `benchOpts`):
- `bench: true`, no `speed.json`, a fake `measure` that gives `{ ok: true, score: { v: 1, ms: 40000, runs: [40000, 40000, 40000], at } }` → the fake `measure` runs once before the first poll, `speed.json` holds the score, and the first poll URL has `speed=40000&speedAt=<at>&speedV=1`.
- `bench: true` and a fresh `speed.json` → `measure` is not called; the poll has the score.
- `bench: false` → `measure` is never called, and a poll with no score file has no `speed` key.
- A stale score with a running job → no measure while the job runs; after the job's done, the next poll comes after one measure.
- `measure` gives `{ ok: false, why: 'busy' }` → the log line `speed not measured (busy)`, no file, and no second measure before `benchAfter` (the fake `now` moves 30 min: no call; 61 min: one call). The same with `why: 'failed'` (log `speed not measured (failed)`), and with a score whose write fails (a `speedFile` in a folder that is a file: log `speed not saved`, no second call before 61 min).
- `stop()` while a fake `measure` waits for its signal → `loop()` resolves within 1 s, the fake saw `signal.aborted`, and no poll follows.
- `parseOptions(['--bench', 'maybe', …])` → the error `--bench must be on or off`; no `--bench` → `bench: 'on'`.

Worker port (`worker-port.test.mjs`):
- `speedOf()`: all three good → the object; one missing, `speed=0`, `speed=3600001`, `speedV=abc` → null. A `speedAt` more than 60 s after the server time → null (the same rule as `readScore()`).
- A poll with `speed=40000&speedAt=1&speedV=1` reaches `book.seen()` with `speed: { ms: 40000, at: 1, v: 1 }`; a poll with `speed=bad` gets the normal answer (204 after `pollMs`, not 400) and `speed: null`.

Book (`book.test.mjs`):
- `seen('mini', { budget: 6, os: 'darwin', caps: [], speed: { ms: 40000, at: 5, v: 1 } })` → `workers()[0].speed` deep-equals it; a later `seen()` with no speed → `speed: null`; an off name that never polled → `speed: null`.
- The match is unchanged: two workers with speeds 40000 (4 free cores) and 70000 (8 free cores) → a queued part goes to the one with 8 free cores (the rule of plan 1; plan 2 changes this case).

Here speed (`here-speed.test.mjs`, a fake clock, a fake `measure`, a temp `file`):
- No file and `quiet()` true → `check()` calls `measure` once and writes the score; `state()` gives it and `measuring: false`.
- A fresh file → no call. A file of another `v` → one call.
- `quiet()` false → no call and no log of a measure.
- A second `check()` while the first `measure` still runs → no second call, and `state().measuring` is true meanwhile.
- `measure` gives `{ ok: false, why: 'busy' }` → the log line `this computer speed not measured (busy)`, the old file stays, and a `check()` 30 min later makes no call (61 min later: one call). `why: 'failed'` → `(failed)` in the line. A write that fails → `this computer speed not saved`, the same one-hour wait.
- `quiet()` throws → no call, no throw.
- `measure` throws → one fixed log line, `measuring` back to false.
- `start()` / `stop()`: with `firstMs: 10, checkMs: 20` the fake `measure` is called after the first timer; `stop()` while the fake waits for its signal → the fake saw `signal.aborted`, and no more calls follow.
- With no `measure` option (the default `benchMeasure`), a missing file and `quiet: () => true`: `check()` sets `state().measuring` to true (with an undefined `measure` it would log the error and stay false), and `stop()` right after it ends the measure within 3 s: `measuring` false and no score file. (The group stop itself is proved by the `runOnce()` cases.)

Routes (`routes-test-workers.test.mjs`):
- Without a worker port, `GET /api/workers` gives `here: null` and `benchV: 1`; also with an off name in `test-workers-off.json` (the list has the off worker, `here` stays null).
- With the `here` option (a fake with `state()` → `{ speed: { ms: 35000, at: 9, v: 1 }, measuring: false }`) and a real worker port on `127.0.0.1` → `start()` of the fake is called once after `started` resolves, the answer has that `here`, and `close()` calls its `stop()`.
- A worker port whose listen fails (the port is taken by another server, as in the existing listen-error case of `worker-port.test.mjs`) with a fake `here` → `start()` is never called.

View (`workers-view.test.mjs`):
- `workersHtml()` with a worker with `speed: { ms: 40000, at: now - 3 h, v: 1 }` and `benchV: 1` → a `<th>Speed</th>`, a cell `40 s` with the title `measured 3 h 0 min ago`; with `v: 2` → `40 s (old)`; with `speed: null` → `–`.
- `w.here` with a speed → the line `This Mac: 35 s, measured 2 h 0 min ago`; `measuring: true` → `This Mac: measuring…`; `here.speed` null → `This Mac: not measured yet`; no `here` key (an old dashboard) → no This Mac line.
- An empty worker list with `here.speed` set → the section with only the This Mac line and no table; an empty list with `here.speed` null and `measuring: false` → '' (as today).
- No `benchV` in the answer and a worker score with `v: 7` → `40 s` with no `(old)`.
- `workerPill()` title line of a worker with a score ends with `, speed 40 s`; an off worker with a score and a job ends with `, speed 40 s, off`; with no score the line is as before.

### End-to-end tests

- None: the project has no end-to-end harness ("Test (end to end)" is "not available yet"). The worker port and `GET /api/workers` cases run against real HTTP servers in `worker-port.test.mjs` and `routes-test-workers.test.mjs`.

### Harness constraints

- The real workload takes about 1–2 min per measure (a target, step 1); the unit tests use a fake `measure` and the tiny fixture; every routes test whose `ready` resolves gets a fake `here`; every spawned worker gets `--bench off`; and the test dashboard of `watcher-branch-suite.test.mjs` gets a fresh score file. The implementer may run `node apps/test-worker/bench.mjs --runs 1` by hand when the run has a permission for it; else the run report lists the hand measure under Open items for the owner.
- Two real machines (a worker and this Mac) are not in the test harness: the poll query and the `GET /api/workers` answer are checked on loopback servers.

### AI output

None.

## Browser test

- Routes: `/` with the 🧪 Test line drawer open (⋯ → Test line), on a test dashboard. Setup (the Write tool makes the files in a throwaway folder `<tmp>`): `<tmp>/.claude/pipeline-dashboard/workers.json` with `{"bind": "127.0.0.1", "port": <free port B>, "token": "0000000000000000000000000000000000000000000000000000000000000000"}` (a made-up test token) and `<tmp>/.claude/pipeline-dashboard/test-speed.json` with `{"v":1,"ms":35000,"runs":[35000,35000,35000],"at":<now − 2 h>}`. Start it with `DASH_PORT=<free port A> HOME=<tmp> DASH_NO_OPEN=1 DASH_WATCH_MS=0 node apps/dashboard/server.mjs` (the form of the `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` rule; background). Put `mini` in the list with one poll in the form of the `Bash(curl -s -o /dev/null -w *)` rule: `curl -s -o /dev/null -w '%{http_code}' -m 3 -H 'authorization: Bearer 0000000000000000000000000000000000000000000000000000000000000000' 'http://127.0.0.1:<B>/worker/next?name=mini&budget=6&os=darwin&caps=patch&speed=40000&speedAt=<now − 3 h>&speedV=1'` (the poll waits 50 s, so `-m 3` ends it; the dashboard noted the worker at the start of the request). The row is `on` and the pill line shows only for 60 s after a poll, so send the same poll again right before each width is checked. Stop the test dashboard by its PID.
- Siblings: the ⚙ Settings card "Test workers (all projects)" (`workers-card.js`): it still shows `mini · darwin · 0/6` and its box; the header 🧪 pill title has `, speed 40 s`.
- Same in every place: None.
- Widths: 1440 px and 390 px with touch. At 390 px the worker table with the new column stays inside the drawer or scrolls inside its own box (compare with #321, the Branch suites table that is wider than the drawer: do not make it worse).
- Account and data: no sign-in; the made-up names `mini` and `this Mac`.
- What to compare: the old app on http://127.0.0.1:4899 shows the worker table with no Speed column and no This Mac line; the new code shows the column with `40 s` (title `measured 3 h 0 min ago`) and the line `This Mac: 35 s, measured 2 h 0 min ago`.

## How to verify

```bash
node .claude/scripts/check-slot.mjs one apps/test-worker/test/bench.test.mjs
node .claude/scripts/check-slot.mjs one apps/test-worker/test/worker.test.mjs
node .claude/scripts/check-slot.mjs one apps/test-worker/test/warm-folders.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-line/watcher-branch-suite.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-workers/book.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-workers/worker-port.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-workers/here-speed.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-workers/routes-test-workers.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-line/workers-view.test.mjs
node .claude/scripts/changelog-validate.mjs --base origin/main
node .claude/scripts/check-slot.mjs full
```
