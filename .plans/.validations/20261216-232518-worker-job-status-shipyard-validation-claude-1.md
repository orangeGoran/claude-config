**Validation round:** 1

## Plan validation: 20261216-232518-worker-job-status-shipyard.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Edge cases / Steps] The first beat runs before `drain()` and `status()` exist, so it always sends `status: null`, and the plan's own test then fails. — `apps/test-worker/worker.mjs:650-651` calls `beat(); const timer = setInterval(beat, beatMs);`, but `const drain = () => …` is declared only at `apps/test-worker/worker.mjs:662`, and Step 2 puts `status()` (which calls `drain()`) after it. `beat()` runs synchronously up to its first `await`, so the `status()` call in the body `{ id: job.id, status: status() }` (Step 3) runs at line 650. At that point `drain`/`status` are in the temporal dead zone, so the call throws `ReferenceError`. The `try { s = status(); } catch {}` wrapper in Step 3 hides this error. — The job-beat test ("the first beat (before any tick) has `cpu: null`", Tests section) expects a status object on the first beat. It gets `status: null`, so the test fails. A fix that only drops the assertion would hide the defect. For about 10 s per job the drawer shows no line, and the receipt beat carries no status. — Fix: in Step 2 or 3, say where `status()` goes. Option 1: move `beat(); const timer = setInterval(beat, beatMs);` below the declarations of `drain()` and `status()`. Option 2: declare `drain` and `status` before line 638. Keep the try/catch only for real read errors, and keep the test assertion on the first beat.
- [Commands / headless allow rules] The Browser test starts the worker with `node apps/test-worker/worker.mjs --url … --token-file … --repo … --home …`, and no allow rule matches that command. — `.claude/settings.json:7-53` (allow list: only `node apps/dashboard/state-load.mjs *` and `node apps/dashboard/dash.mjs *` under `apps/`), `.claude/scripts/auto-pipeline.sh:82` (RUN_EXTRA_ALLOW: only `DASH_PORT=* node apps/dashboard/server.mjs*` for apps), and `write_run_settings()` fixed rules at `.claude/scripts/auto-pipeline.sh:543-553` (no `node apps/test-worker/*`). — A headless run stops as BLOCKED when it reaches the Browser test. The section also does not say how "one job offered with the made-up project `example-app`" happens. The options are a POST to `/api/workers/offer`, which has no allow rule either, or a check-slot run in a registered project with `testWorkers: true`. It also does not say how the test dashboard gets a `workers.json` with a `bind`. — Fix: choose one. Option 1: add an allow rule for the worker start (owner, by hand, in `.claude/settings.json` or RUN_EXTRA_ALLOW). Option 2: change the Browser test to use a fake worker (for example a node script under the test folder that the worker-port tests already use) that sends beats with the token. Option 3: state that the owner runs this browser test by hand after the merge. Also name how the job is offered and where the test `workers.json` comes from.

### Non-blocking concerns

- [Edge cases] Step 2 says "in tick(), after the tree is read, store it (`st.tree = tree`)". If the store comes before the guard `if (st.ended || st.phase !== phase || j.child !== child) return;` (`apps/test-worker/worker.mjs:696`), a tree of the old phase can survive the reset in mark(). — Suggestion: say "after the guard on line 696", next to the peak update at lines 697-700.
- [Dashboard rules] The Browser test uses the fixed port 4911, and the worker start has no `--bench off`. — `apps/dashboard/AGENTS.md` asks a test dashboard to "Start it on a free port" and says "a test that spawns `apps/test-worker/worker.mjs` passes `--bench off`". A test dashboard with a worker port also measures this computer 60 s after start. — Suggestion: use a free port and `--bench off`, or write a fresh `test-speed.json` into the test CENTRAL.
- [Docs] Step 11 adds a paragraph but does not update the field list of `GET /api/workers` in `docs/plans-dashboard.md:260` ("the live jobs (`id`, `pid`, `worker`, `project`, `suite`, `part`, `parts`, `state`, `since`)"). The same applies to the doc comment of `GET /api/workers` in `apps/dashboard/features/test-workers/routes.mjs:232-233` and to the beat line of startWorkerPort() (`worker-port.mjs:88`; Step 6 covers it). — Suggestion: add `status` to the list at line 260 and to the routes.mjs comment.
- [Browser test expectation] "its seconds go up at each redraw (5 s)": the status changes only when a beat arrives (every 10 s), and the drawer draws the kept value again. Between two beats the seconds stay the same. — Suggestion: write "go up at each beat (about 10 s)".
- [Contract claim] Step 1 says "the terminal line and the object never disagree", but `files` keeps only the first 5 of `tree.files`. With more than 5 files, the `(+N)` of statusLine() is smaller than the `(+N)` of statusText() (`apps/test-worker/job-status.mjs:208-211`). — Suggestion: send a `more` count (or the full file count), or say that the `(+N)` is at most `(+3)`.
- [Helpers] statusLine() needs a seconds helper (statusText() uses `secs`, `job-status.mjs:195`). The Wiring section names only `statusLine` and `wvBytes` as new top-level names. — Suggestion: name the seconds helper too (for example `wvSecs`), or say that it is local to statusLine(). drawer.js has no `secs` today, so this is not a conflict yet.
- [Ambiguity] Step 4 says "when `status` is given". A worker sends `status: null` (status() gives null after `st.ended`, or the catch path). It is not clear whether `null` counts as given (clears the status) or as absent (keeps the old one). — Suggestion: say `status !== undefined`, and add one book test for `status: null`.
- [Lane header] "R1 size: 12 files" but Affected files lists 13 files. Not measured by a named command. — Suggestion: run `node .claude/scripts/lane-check.mjs plan <plan>` and copy its count.
- [Size] `apps/test-worker/worker.mjs` is 1106 lines (`wc -l`), and this plan and plan 3 both add to runJob(). The 800-line rule is in `apps/dashboard/AGENTS.md` only, so it does not bind here. — Suggestion: name a later split as an open item.

### Edge cases the plan should address

- First beat of a job (receipt) before any tick: the status must be an object with null cpu/rssKb/procs, not null (see blocking 1).
- A beat with `status: null` (job ended, or status() threw): does it keep or clear the kept status?
- A phase change between a tick's `ps` call and its store of the tree: the old tree must not carry into the new phase.
- More than 5 test files: the `(+N)` in the drawer.
- An old worker (no status) on a new dashboard, and a new worker on an old dashboard: both are covered in Breaking changes, but give the first one a port test (a beat with no `status` → `status: null` in liveJobs()).

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (statusText/bytesText/SILENT_WARN_MS/OUTPUT_PHASES, beat()/liveJobs()/BEAT_MS = 30 s, startWorkerPort beat branch at worker-port.mjs:131, workersHtml with 7 columns, `.tl-table tr.tl-off td` and `var(--warn)` in test-line.css, "**The status lines.**" paragraph at docs/plans-dashboard.md:245, test names in worker.test.mjs:901 and :929, coordinator `calls.beat` in worker-helpers.mjs:156; book.test.mjs is 1043 lines)
- [x] Reference implementation mirrored, deviations justified (check in the book, not the port: reason given)
- [x] Breaking changes for changed symbols listed (consumers of beat()/liveJobs(): routes.mjs, worker-port.mjs, book tests; workers-card.js reads only `workers`)
- [x] Wiring & registration matches the code (no new route/feature; `statusLine`/`wvBytes` not in drawer.js)
- [x] Scope stays inside the goal; no open decision is taken silently (parent plan item 2's two open decisions are taken and named)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no new endpoint; foreign worker → 'gone' in the book test; existing port tests cover 401/404)
- [x] Restart after dashboard changes respected (npm run restart and worker restarts under Open items)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected (made-up names; `claude-config` in the Goal example is the public repo)
- [x] Global rules affect every project respected (no skill or root rule change)
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [ ] Docs: current state only respected (the new paragraph is fine; the `GET /api/workers` field list at docs/plans-dashboard.md:260 is not updated)
- [x] Contracts respected (no shared contract source)
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (the How to verify rows are allowed: `Bash(node .claude/scripts/check-slot.mjs *)`, `Bash(node .claude/scripts/changelog-validate.mjs*)`; the Browser test worker start has no allow rule)

```
Update the plan at .plans/20261216-232518-worker-job-status-shipyard.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In Step 2 or 3, place status() so that the first beat can call it: move `beat(); const timer = setInterval(beat, beatMs);` below the declarations of drain() and status(), or declare drain() and status() before beat(). Today beat() runs at worker.mjs:650 and drain() is a const at worker.mjs:662, so status() throws a TDZ ReferenceError, the try/catch hides it, and the first beat sends status: null. Keep the job-beat test assertion that the first beat has a status with cpu: null. (evidence: apps/test-worker/worker.mjs:638-662)
2. Fix the Browser test so that a headless run can do it: `node apps/test-worker/worker.mjs …` has no allow rule. Choose one: (a) add an allow rule (owner, by hand, in .claude/settings.json or RUN_EXTRA_ALLOW), (b) use a fake worker script that sends token beats to the test dashboard's worker port, or (c) say that the owner runs it by hand after the merge. Also name how the job is offered to the test dashboard and where its workers.json (bind, token) comes from. (evidence: .claude/settings.json:7-53; .claude/scripts/auto-pipeline.sh:82 and :543-553)

SHOULD FIX:
1. In Step 2, store `st.tree = tree` after the phase/child guard of tick(), next to the peak update. (evidence: apps/test-worker/worker.mjs:696-700)
2. In the Browser test, use a free port instead of 4911, and start the worker with `--bench off`. (evidence: apps/dashboard/AGENTS.md, "A test dashboard proves it is its own" and "A test with a worker port turns off the speed measure")
3. In Step 11, also add `status` to the live job field list of GET /api/workers, and update the GET /api/workers doc comment in routes.mjs. (evidence: docs/plans-dashboard.md:260; apps/dashboard/features/test-workers/routes.mjs:232-233)
4. In the Browser test, change "its seconds go up at each redraw (5 s)" to "at each beat (about 10 s)".
5. In Step 1, fix the claim "never disagree": files keeps 5, so the (+N) differs from statusText() when more than 5 files run. Send a file count, or state the limit. (evidence: apps/test-worker/job-status.mjs:208-211)
6. In the Wiring section, name the seconds helper of statusLine() (for example wvSecs), or keep it local to statusLine().
7. In Step 4, define "given" as `status !== undefined`, and add a book test for `status: null`.
8. Correct the Lane header file count (13 affected files), measured with `node .claude/scripts/lane-check.mjs plan <plan>`.

ADD THESE EDGE CASES:
- The first (receipt) beat before any tick carries a status object with null cpu/rssKb/procs.
- A beat with status: null: keep or clear.
- A phase change during a tick's ps wait does not carry the old tree.
- More than 5 running test files: the (+N) text.
- A port test: a beat with no status field gives status: null in liveJobs().

Do not change anything the validation did not flag.
```
