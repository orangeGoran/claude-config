# Plan: The live job status of a test worker in Shipyard

- **Base**: main
- **Parent**: `.plans/20261216-102608-worker-job-status-parent.md`
- **Tickets**: #344
- **Sprint**: night-1217
- **Lane**: full (R1 size: 14 files, limit 4)

## Goal

Plan 2 of the parent plan. While a test worker runs a job, the owner sees in Shipyard (the 🧪 Test line drawer, section "Test workers") what the job does: the phase, the time, the CPU and memory, the test counts, the test files that run now, and the no-output warning. Today only the worker terminal and its log file show it (plan 1, PR #347).

Example: the Mac mini `mini` runs the job `4242-7-1` (claude-config, `full`, part 1/3). The drawer shows the row of `mini` and, under it, one status line per running job of a shown project: `claude-config full 1/3 · test 125 s · cpu 412% · mem 1.8 GB · 14 procs · tests 233 passed, 1 failed · now apps/dashboard/test/x.test.mjs · last output 4 s ago`. After 120 s with no output, the line ends with `WARNING: no output for 135 s` and has the warn colour. The worker sends a new status in each beat (every 10 s); the drawer draws again every 5 s (renderTestLine()) and adds the age of the status to its two times, so the seconds go up at each redraw.

How it flows, end to end:

1. The worker's beat (`POST /worker/beat?name=mini`, every 10 s) sends `{ id: '4242-7-1', status: { seq: 13, phase: 'test', elapsedMs: 125000, cpu: 412, rssKb: 1887436, procs: 14, pass: 233, fail: 1, skip: 0, files: ['apps/dashboard/test/x.test.mjs'], fileCount: 1, silentMs: 4000, warn: false } }`.
2. The worker port gives the body to `book.beat(name, id, status)`; the book checks the status and keeps it on the job with the time it got it (`at`), unless it already keeps a status with a higher `seq` (a late beat).
3. `GET /api/workers` gives `jobs: [{ id, …, status: { …, ageMs } }]` (liveJobs()); `ageMs` is the time since `at`.
4. workersHtml() in `features/test-line/workers-view.js` draws one status line per running job under its worker row, with `elapsedMs + ageMs` and `silentMs + ageMs`.

## Context

- Parent plan sections: Plans item 2, Owner decisions ("A GUI in both places"), Decisions taken for the owner ("Plan 2 sends the status in the existing beat, not in a new request"; "Status every 30 s; the warning after 120 s").
- Decisions taken for this plan: see ## Decisions taken for the owner.
- Open decisions this plan does not take: None. The two open decisions of the parent for plan 2 are taken below.
- Old data: none. The status lives only in the memory of the book (a running job); a dashboard restart drops it, and the next beat brings it back.
- Plan 3 (the worker page, `.plans/20261216-232519-worker-job-status-page.md`) waits for this plan: it reuses statusOf() and the per-job status() of this plan.

## Decisions taken for the owner

- **The status shows as one line under the worker row, one line per running job of a shown project (not in the Parts cell).** Reason: the status line is long (up to about 200 characters); the Parts cell is narrow and already wraps; a line under the row with `colspan` keeps the table readable at 390 px (the table box scrolls sideways). The Parts cell stays as it is.
- **The run row of the wrapper (lineHtml(), the "1 of 3 parts on mini" text) does not show the status.** Reason: the same job would show twice in one drawer; the worker section is next to it.
- **The worker sends the warn flag; the drawer does not know the 120 s limit.** Reason: the limit is SILENT_WARN_MS of `apps/test-worker/job-status.mjs` and only the worker knows which phases read output (OUTPUT_PHASES); a second copy of the rule in the page would drift. So the warning can show up to one beat (10 s) after the limit.
- **The drawer adds the age of the status to its two times.** Reason: the beat comes every 10 s and the drawer draws every 5 s; with the age added, the seconds go up at each redraw. The age comes from the dashboard's clock (`ageMs` of liveJobs()), so the page clock does not matter.
- **The status in the beat uses the CPU and memory of the last status tick (at most 30 s old); the counts and the times are read fresh at each beat.** Reason: one `ps` call every 30 s is the cost plan 1 chose; drain() only reads new bytes of a file, so it is cheap at each beat.
- **The status holds at most 5 test files plus the total count (`fileCount`); a file outside the job folder shows by its file name only.** Reason: the drawer's `(+N)` must count all files, as the terminal line does; and a path outside the job folder (treeOf() keeps it absolute) can name a private folder, so it does not leave the worker computer.
- **A late beat cannot replace a newer status: the status has a number (`seq`) that goes up by 1 per status of the job; the book keeps the highest `seq` it saw (`j.statusSeq`, apart from the shown status) and keeps a status only with a higher `seq`.** Reason: two beat requests can be in flight at the same time when the network is slow. A clear (`status: null`) or a dropped status hides the line but does not lower `j.statusSeq`, so an older beat that comes after it cannot bring old values back.
- **A status older than 30 s is not shown.** Reason: a job with no beat for 30 s is lost anyway (BEAT_MS of the book); the check keeps a stale line away when the drawer draws between the last beat and the loss.
- **The book keeps only a checked status.** Reason: the body comes from the network (with the worker token). The rules: a status that is not a plain object, or whose phase is not one of the 8 phases, is dropped (null); a number field that is missing, not a whole number, or out of range becomes null; `warn` that is not a boolean becomes false; `files` keeps at most 5 strings of 1 to 200 characters with no control characters. A bad status never makes the beat fail: the beat still counts (200). A beat with no `status` key (an older worker) keeps the job's status as it is; `status: null` clears it.

## Hard rules

- Restart after dashboard changes: `features/test-workers/` and `features/test-line/` change. After the merge and git pull: `npm run restart`, and a restart of each test worker (a worker that runs the old code sends no status; the drawer then shows no status line). The pipeline run lists both under Open items.
- No npm dependencies: not touched; Node built-ins and plain page JS only.
- Public repo: no private data: test data uses made-up names (`mini`, `demo-web`, a fake token); the status holds no path outside the job folder (only the file name of such a path).
- Global rules affect every project: not touched; no skill or root rule changes.
- Never stop processes by name: the tests close their fake servers with close(); the Browser test stops the test dashboard by its PID.
- Tests for logic changes: new tests in `apps/test-worker/test/job-beat.test.mjs`, `apps/test-worker/test/job-status.test.mjs`, `apps/dashboard/features/test-workers/book-status.test.mjs`, `apps/dashboard/features/test-workers/worker-port.test.mjs` and `apps/dashboard/features/test-line/workers-view.test.mjs`; the exact liveJobs() expectation of `apps/dashboard/features/test-workers/book.test.mjs` gets the new key.
- Docs: current state only: `docs/plans-dashboard.md` ("Test workers": the status in the drawer, and the `GET /api/workers` field list) in ASD-STE100, one line per paragraph.

## Endpoint access

| Endpoint | Method | Access |
| --- | --- | --- |
| `/worker/beat` (worker port, 4897) | POST | unchanged: a test worker with the worker token (`Authorization: Bearer <token>`, tokenOk() in startWorkerPort()); the body gets the optional `status` field |
| `/api/workers` (dashboard) | GET | unchanged: the local dashboard page (the server's local-host and same-site checks, crossSiteReason() in `apps/dashboard/server.mjs`); each job gets the optional `status` field |

No new endpoint and no new rate limit: the beat stays one request every 10 s per running job.

## Contracts

- Beat body (worker → coordinator): `{ id, status? }`. `status` = `{ seq, phase, elapsedMs, cpu, rssKb, procs, pass, fail, skip, files, fileCount, silentMs, warn }`. `cpu`, `rssKb` and `procs` are null before the first process sample of the phase; `pass`, `fail` and `skip` are null outside the test phase. Consumer: `book.beat()`.
- `GET /api/workers` → each item of `jobs` gets `status` (the checked status with `ageMs`, no `at`) or null. Consumers: workersHtml() (`features/test-line/workers-view.js`), withRemote() (it copies only named keys), the settings card (`page/js/workers-card.js`, reads only `workers`).

## Reference implementation

- Closest existing pattern: the worker's speed score — the worker sends a value in a request it makes anyway (the poll, `speed=` in ask() of `apps/test-worker/worker.mjs`), the port checks it (speedOf() in `apps/dashboard/features/test-workers/worker-port.mjs`), the book keeps it on the worker (seen() → `w.speed`), `GET /api/workers` gives it (workers()), and workers-view.js draws it (speedText()).
- Files read end to end: `apps/test-worker/job-status.mjs`; makeWorker() and runJob() of `apps/test-worker/worker.mjs` (the `st` object, mark(), beat(), drain(), tick()); `apps/dashboard/features/test-workers/worker-port.mjs`; beat(), liveJobs() and workers() of `apps/dashboard/features/test-workers/book.mjs`; the `GET /api/workers` row and its doc comment in `apps/dashboard/features/test-workers/routes.mjs`; `apps/dashboard/features/test-line/workers-view.js`; renderTestLine() of `apps/dashboard/features/test-line/drawer.js`; the tests of the status lines in `apps/test-worker/test/worker.test.mjs` ("a running job: …", "a ps hook gives …"), the fake coordinator of `apps/test-worker/test/worker-helpers.mjs` (coordinator(): calls.beat holds each beat body), and the Browser test of `.plans/done/20261214-145138-test-workers-shipyard-view.md` (beats by curl).
- Mirror: speedOf() (port check of a worker value) → checkStatus() in the book; `w.speed` → `j.status`; speedText() → statusLine() in workers-view.js; the parts of statusText() of job-status.mjs → the same parts in statusLine().
- Deviations: the check of the status sits in the book (not in the port) — the book owns the job and the time (`now()`), and its tests use a fake clock; the port only passes `b.status` on.

## Affected files

- `apps/test-worker/job-status.mjs` — modified: new statusOf() (the status object of one job)
- `apps/test-worker/worker.mjs` — modified: runJob() keeps the last process tree, adds status() to the job entry, sends it in the beat, and starts the beat after status() exists
- `apps/test-worker/test/job-status.test.mjs` — modified: tests of statusOf()
- `apps/test-worker/test/job-beat.test.mjs` — new: the beat bodies of a running job carry the status
- `apps/dashboard/features/test-workers/book.mjs` — modified: beat(name, id, status) keeps a checked status; liveJobs() gives it
- `apps/dashboard/features/test-workers/worker-port.mjs` — modified: the beat passes b.status to the book
- `apps/dashboard/features/test-workers/routes.mjs` — modified: the doc comment of GET /api/workers names the status
- `apps/dashboard/features/test-workers/book-status.test.mjs` — new: the status check, the keep, the order, the age and liveJobs()
- `apps/dashboard/features/test-workers/book.test.mjs` — modified: the exact liveJobs() expectation gets status null
- `apps/dashboard/features/test-workers/worker-port.test.mjs` — modified: a beat with a status, and a bad status that still gives 200
- `apps/dashboard/features/test-line/workers-view.js` — modified: statusLine() and the line under the worker row in workersHtml()
- `apps/dashboard/features/test-line/workers-view.test.mjs` — modified: the status line, the age, the warning, a hidden project, no status, the file count, the memory text
- `apps/dashboard/features/test-line/test-line.css` — modified: the style of the status line and its warn colour
- `docs/plans-dashboard.md` — modified: "Test workers": the status in the drawer and the GET /api/workers fields
- `changelog.d/20261217-worker-job-status-shipyard.yaml` — new: the release note

## Wiring & registration

No new wiring — no model, module, route, queue or cross-module provider. statusOf() is a new export of `apps/test-worker/job-status.mjs`, imported by `apps/test-worker/worker.mjs` (the existing import list from './job-status.mjs'). statusLine(), wvBytes() and wvSecs() are module-local functions of workers-view.js. Its head comment says that no top-level name may also be a top-level name of drawer.js (the drawer test puts both texts into one function body); `grep -n "statusLine\|wvBytes\|wvSecs" apps/dashboard/features/test-line/drawer.js` finds nothing today.

## Breaking changes

- `book.beat(name, id)` gets an optional third argument. Callers: the worker port (changed in Step 6) and the book tests (two arguments still work).
- The beat body gets an optional field; an old dashboard ignores it (beat() reads only `b.id`), and a new dashboard takes a beat with no status (an old worker): the job's status stays null.
- `liveJobs()` items get a `status` key. Consumers: `GET /api/workers`, withRemote() (copies only named keys), workersHtml(), and the exact expectation of the test "…liveJobs…" in `book.test.mjs` (the deepEqual with `id: '4242-7-1'`), changed in Step 10.

## Steps

1. `apps/test-worker/job-status.mjs`: add `export function statusOf({ seq, phase, elapsedMs, tree, counts, silentMs, silentWarnMs })` next to statusText(), with a doc comment in ASD-STE100. It gives `{ seq, phase, elapsedMs, cpu, rssKb, procs, pass, fail, skip, files, fileCount, silentMs, warn }`: cpu, rssKb and procs from `tree` (null with no tree); pass, fail and skip from `counts` (null with no counts); `files` = the first 5 of `tree.files`, each path that is absolute or starts with `..` (a file outside the job folder: treeOf() keeps such a path) replaced by `path.basename()` of it; `fileCount` = the length of `tree.files` (0 with no tree); `elapsedMs` and `silentMs` rounded to whole ms (`Math.round`: outputAt() keeps the fraction of a file time); warn = `silentMs >= silentWarnMs`. Also export `PHASES` (the 8 phases: `wait`, `fetch`, `checkout`, `patch`, `submodules`, `install`, `test`, `done`) with a doc comment; a test reads the text of `apps/test-worker/worker.mjs` and checks that each name in a `mark('<name>')` or `onStep('<name>')` call and each name of OUTPUT_PHASES is in PHASES. The cpu, the memory, the counts and the warning agree with statusText() on the same inputs; only the shown file names differ for a file outside the folder.
2. `apps/test-worker/worker.mjs`, runJob(): add `tree: null` and `seq: 0` to the `st` object. In tick(), store the tree after the existing guard `if (st.ended || st.phase !== phase || j.child !== child) return;` (`st.tree = tree`), so a tree of an old phase is never kept. In mark(), set `st.tree = null` (a new phase has a new child). After tick() is declared, add a function `status()` in runJob(): it gives null when `st.ended` is true; else it calls drain(), adds 1 to `st.seq` and gives statusOf() with `st.seq`, the phase, `Date.now() - started`, `st.tree`, the counts only in the test phase, the silent time, the warn limit of OUTPUT_PHASES (as tick() gives statusText()).
3. Same function: move the two lines `beat();` and `const timer = setInterval(beat, beatMs);` from their place after beat() to just after the new status() function (beat() is a function declaration by `const`: its body calls status(), which must exist before the first call; the clearInterval(timer) in the finally block stays as it is). Change the beat request body to `{ id: job.id, status: s }` with `let s = null; try { s = status(); } catch { /* the beat still goes */ }`. Put `j.status = status` on the job entry (the entry that `jobs.set(job.id, j)` holds), so plan 3 can read it.
4. `apps/dashboard/features/test-workers/book.mjs`: add the module-level `STATUS_PHASES` (the same 8 phases as PHASES of `apps/test-worker/job-status.mjs`; book.mjs is dashboard code and imports nothing from `apps/test-worker/` (only its test does), so the list is written again here and book-status.test.mjs checks that it equals PHASES) and `checkStatus(s, at)`, with the rules of ## Decisions taken for the owner (`seq` a whole number 0 to 1e9 else the status is dropped; `elapsedMs` and `silentMs` 0 to 7 days in ms; `cpu` 0 to 100000; `rssKb` 0 to 1e10; `procs` 0 to 100000; `pass`, `fail`, `skip` 0 to 1e7; `fileCount` 0 to 100000), plus `at`. In beat(name, id, status), on each path that gives 'ok' for a job that is or becomes `run` (also the receipt path): when `status !== undefined`, take `c = checkStatus(status, now())`; when `c` is null, set `j.status = null`; else when `c.seq > (j.statusSeq ?? -1)`, set `j.status = c` and `j.statusSeq = c.seq`; else keep both. A new job has neither key (undefined counts as none). Update the doc comment block of makeBook() (the items `beat(name, id)` and `liveJobs()`).
5. Same file: add `export const STATUS_MAX_MS = 30000;` with a doc comment (the age after which a kept status is old; the same as the beat limit). In liveJobs(), add `status: j.status && now() - j.status.at <= STATUS_MAX_MS ? { ...rest of j.status without at, ageMs: now() - j.status.at } : null`.
6. `apps/dashboard/features/test-workers/worker-port.mjs`: in the beat branch, call `book.beat(name, b.id, b.status)`. Update the doc comment of startWorkerPort() (the beat body may hold `status`).
7. `apps/dashboard/features/test-workers/routes.mjs`: in the doc comment of the routes, the `GET /api/workers` item names the `status` of each job.
8. `apps/dashboard/features/test-line/workers-view.js`: add module-local `wvSecs(ms)` (whole seconds) and `wvBytes(kb)` (the rule of bytesText() of job-status.mjs: `310 MB` below 1 GB, else `1.8 GB`; the page cannot import `apps/test-worker/`, so the 3-line rule is copied, with a comment that names the source), and `statusLine(j)`: from a job of GET /api/workers with a status it gives `<project> <suite> <part>/<parts> · <phase> <s> s · cpu <n>% · mem <size> · <n> procs · tests <p> passed, <f> failed[, <s> skipped] · now <file>, <file> (+N) · last output <s> s ago`, or `· WARNING: no output for <s> s` when `warn`; the times are `elapsedMs + ageMs` and `silentMs + ageMs`. A null field (the book can drop one) draws as: `elapsedMs` null → `<phase> - s`; `cpu` null → `cpu -`; `rssKb` null → `mem -`; `procs` null → no procs part; `pass` null → no tests part; `fail` or `skip` null (with a pass) → `-`; `fileCount` null → the count of `files`; `silentMs` null → `last output -` (no warning unless `warn`); `(+N)` with N = fileCount − 2 when more than 0; no project part when `project` is null. Gives null when the job has no status.
9. Same file, workersHtml(): after the row of a worker, add one `<tr class="tl-wstatus">` (with ` tl-warn` when warn) per visible job of that worker with a status line, with one `<td colspan="7">` holding the escaped text. A hidden project's job gets no line (it is in `+<n> hidden` already). Update the doc comment of workersHtml().
10. `apps/dashboard/features/test-workers/book.test.mjs`: in the test with `assert.deepEqual(book.liveJobs(), [{ id: '4242-7-1', …`, add `status: null` to the expected object.
11. `apps/dashboard/features/test-line/test-line.css` (it holds the `.tl-workers` and `.tl-table tr.tl-off td` rules): after `.tl-table tr.tl-off td`, add `.tl-table tr.tl-wstatus td { color:var(--dim); font-size:12px; }` and `.tl-table tr.tl-wstatus.tl-warn td { color:var(--warn); }` (`var(--warn)` as `.tl-table td.tl-flaky` uses it).
12. Add the tests (see Tests): `apps/test-worker/test/job-status.test.mjs`, `apps/test-worker/test/job-beat.test.mjs`, `apps/dashboard/features/test-workers/book-status.test.mjs`, `apps/dashboard/features/test-workers/worker-port.test.mjs`, `apps/dashboard/features/test-line/workers-view.test.mjs`.
13. `docs/plans-dashboard.md`, "Test workers": after the paragraph that starts with "**The status lines.**", add "**The status in Shipyard.**": each beat (every 10 s) carries the status of the job; the "Test workers" section of the 🧪 drawer shows one line per running job of a shown project under its worker row, with the same parts as the status line (a file outside the job folder by its name only) and the warning in the warn colour; the times go up at each redraw; a status older than 30 s and a worker that runs older code show no line. In the `GET /api/workers` paragraph, add `status` to the live job fields.
14. Add `changelog.d/20261217-worker-job-status-shipyard.yaml` with `/changelog-entry` (kind: added, audience: internal, scope: test-workers; no `customer` key: Shipyard is the owner's tool). Run `node .claude/scripts/changelog-validate.mjs --base origin/main`.

## Tests

### Unit tests

- `apps/test-worker/test/job-status.test.mjs`: statusOf() with a tree and counts gives the numbers, `seq`, at most 5 files and `fileCount` 7 for 7 files; an absolute file outside the folder and a `../private/x.test.mjs` file give their file name only; a fractional `silentMs` (1234.56) gives 1235; PHASES holds every `mark('<name>')` and `onStep('<name>')` name and every OUTPUT_PHASES name of worker.mjs; with no tree gives null cpu, rssKb and procs, `files: []` and `fileCount: 0`; with no counts gives null pass, fail and skip; warn is true at `silentMs === silentWarnMs` and false 1 ms before. A test compares statusOf() and statusText() on the same input: the cpu, the counts and the warning in the text match the object.
- `apps/test-worker/test/job-beat.test.mjs` (the fake coordinator of worker-helpers.mjs, `beatMs: 100`, `statusMs: 100`, a ps hook as in the test "a ps hook gives …" of worker.test.mjs): the first beat body has a status (not null) with `phase` and `cpu: null`; during the test phase a beat body has `status.phase === 'test'`, `cpu === 250`, `rssKb === 204800`, `files: ['x.test.mjs']` and `fileCount: 1` (the hook's file `/x/apps/a/test/x.test.mjs` is outside the job folder, so only its name goes) and, after the counts arrive, `pass === 3`; a ps hook with a file inside the job folder gives its relative path; `Number.isInteger(status.silentMs)` in every beat; the `seq` of the beats goes up; with `silentWarnMs: 300` and `FAKE_SLEEP`, a later beat has `warn: true`. Without Step 3 the bodies have no `status`; without the move of the first beat, the first status is null: each fails the test.
- `apps/dashboard/features/test-workers/book-status.test.mjs` (makeBook() with a fake clock, as book.test.mjs does; a new file because book.test.mjs is over 1000 lines): a beat with a good status → liveJobs()[0].status equals it with `ageMs: 0` and no `at`; 5 s later `ageMs: 5000`; a beat with no status key keeps the old one; `status: null` clears it; the first beat with a status (the receipt) keeps it; a status with a lower `seq` than the kept one is not kept; after a clear (`status: null`, seq 5 seen) a late beat with seq 4 is not kept, and seq 6 is; STATUS_PHASES equals PHASES of `apps/test-worker/job-status.mjs`; a phase `rm -rf` → status null; a number out of range or not whole → that field null; `warn: 'yes'` → false; 7 file names → 5; a file name with a newline → dropped; a beat without status at 25 s, then 31 s after the last status → `status: null` while the job still runs; a beat of a foreign worker gives 'gone' and keeps no status; a done job is not in liveJobs().
- `apps/dashboard/features/test-workers/worker-port.test.mjs`: a beat with `{ id, status }` gives 200 and the book's liveJobs() has the status; a beat with `status: 'x'` gives 200 and status null.
- `apps/dashboard/features/test-line/workers-view.test.mjs`: workersHtml() with a job that has a status (and `ageMs: 0`) → one `tr.tl-wstatus` after the worker row with the exact text of the Goal example; `ageMs: 5000` → the two times are 5 s higher; `warn: true` → the class `tl-warn` and `WARNING: no output for 135 s`; `fileCount: 7` with 5 files → `(+5)`; each null field draws as Step 8 says (`cpu -`, `mem -`, no procs part, `- s`, `last output -`), never `null` or `NaN`; a job of a hidden project → no status line; `status: null` → no line; text with `<` is escaped; the `mem` text for rssKb 204800, 1048575 and 1887436 equals bytesText() of `apps/test-worker/job-status.mjs` (a test may import that module; the page may not).

### End-to-end tests

The project has no end-to-end suite ("Test (end to end)" is not available yet). The two changed endpoints are covered by the port test (real HTTP on a free port with the token) and the book test above.

### Harness constraints

- The worker test cannot start a real dashboard: it uses the fake coordinator of worker-helpers.mjs, which records the beat bodies. The dashboard side is proven by the port and book tests; the joint view is checked in the Browser test with beats sent by curl (no real worker: the run has no allow rule for `node apps/test-worker/worker.mjs`).
- The redraw of the drawer (every 5 s) is not run by a unit test; workersHtml() is tested with fixed `ageMs` values.

### AI output

None.

## Browser test

- Routes: `/` with the 🧪 Test line drawer open (the header pill `#hdtestline`), section "Test workers".
- Siblings: the 🧪 pill title (workerPill(): unchanged, no status) and the settings card "Test workers (all projects)" (`page/js/workers-card.js`: unchanged).
- Same in every place: None.
- Widths: 1440 px and 390 px with touch. At 390 px the table box scrolls sideways and the status line wraps inside its cell.
- Account and data (every command in a form that the run allow rules match: `DASH_PORT=` first for the test dashboard, and `curl -s -o /dev/null -w '%{http_code}' …` for each HTTP call; `RUN_EXTRA_ALLOW` of `.claude/scripts/auto-pipeline.sh`), as the Browser test of `.plans/done/20261214-145138-test-workers-shipyard-view.md` does:
  1. A throwaway HOME `<tmp>` = `.plans/auto-runs/<slug>-browser-home/` of the run worktree (gitignored; files made with the Write tool). The dashboard files go in `<tmp>/claude/` (no `.claude` part: Claude Code refuses writes below a `.claude` folder; `DASH_CLAUDE_DIR` in step 2 points the dashboard there). `<tmp>/claude/pipeline-projects.json` with the project `demo-web` (root = the run worktree, `testWorkers: true`) and a second made-up project `demo-api` (root = the same worktree; it exists only so the picker can hide `demo-web`), and `<tmp>/claude/pipeline-dashboard/workers.json` with `{"bind":"127.0.0.1","port":<free worker port>}`.
  2. The test dashboard on a free port: `DASH_PORT=<free port> DASH_CLAUDE_DIR=<tmp>/claude HOME=<tmp> CHECK_SLOT_DIR=<tmp>/slots DASH_NO_OPEN=1 DASH_WATCH_MS=0 node apps/dashboard/server.mjs` in the background; read the token from its `workers.json` with the Read tool. Stop it by its PID at the end.
  3. A long poll of `mini` in the background: `curl -s -o /dev/null -w '%{http_code}' -H 'Authorization: Bearer <token>' 'http://127.0.0.1:<worker port>/worker/next?name=mini&budget=6&os=darwin'`; then at once the offer and the confirm on the main port with the body `{"id":"4242-1-1","origin":"<git remote get-url origin>","sha":"<git rev-parse HEAD>","suite":"full","part":1,"parts":1,"args":[],"need":4}` (both 200).
  4. Right before each screenshot: one beat with a status (`curl … -X POST -H 'Authorization: Bearer <token>' -H 'Content-Type: application/json' -d '{"id":"4242-1-1","status":{"seq":<n>,"phase":"test","elapsedMs":125000,"cpu":412,"rssKb":1887436,"procs":14,"pass":233,"fail":1,"skip":0,"files":["apps/dashboard/test/x.test.mjs"],"fileCount":1,"silentMs":4000,"warn":false}}' 'http://127.0.0.1:<worker port>/worker/beat?name=mini'`, `seq` one higher each time) and one new background poll of `mini`. For the warning shot, the same beat with `"silentMs":135000,"warn":true`. When the job is lost (30 s with no beat), repeat step 3 with the next id.
- What to compare: the old app on http://127.0.0.1:4899 shows the row of `mini` only. The new code shows the status line under it: `demo-web full 1/1 · test 125 s · cpu 412% · mem 1.8 GB · 14 procs · tests 233 passed, 1 failed · now apps/dashboard/test/x.test.mjs · last output 4 s ago` (the two times a few seconds higher after a redraw); the warning beat turns the line to the warn colour with `WARNING: no output for 135 s`; with the picker on `demo-api`, the line is gone and the Parts cell says `+1 hidden`; 30 s after the last beat the line is gone.

## How to verify

```bash
node .claude/scripts/check-slot.mjs one apps/test-worker/test/job-status.test.mjs
node .claude/scripts/check-slot.mjs one apps/test-worker/test/job-beat.test.mjs
node .claude/scripts/check-slot.mjs one apps/test-worker/test/worker.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-workers/book-status.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-workers/book.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-workers/worker-port.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-line/workers-view.test.mjs
node .claude/scripts/changelog-validate.mjs --base origin/main
```
