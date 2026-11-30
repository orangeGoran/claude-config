**Validation round:** 1

## Plan validation: 20261130-135209-launch-queue-resource-gate.md

**Verdict:** NEEDS REWORK

Read: the plan; `AGENTS.md`; `apps/dashboard/AGENTS.md`; `docs/roadmap.md`; `docs/plans-dashboard.md` ("Waits for and the event watcher", "Environment"); `apps/dashboard/server.mjs` (`listPlans()` 583-657, `invalidateState()` 706, `runLauncher()`/`launchPipeline()` 826-867, watcher block 2395-2493, `once()` 2564, `watchProject()` 2756-2915, `watchTick()` 2918-2974, `startWatcher()` 2976-2984, request handler 4606-4615 and POST block 4773-4915); `apps/dashboard/watch.mjs` (`runningCount()` 97-102, `canAutoLaunch()` 110-117); `apps/dashboard/groups.mjs` `planStep()` 114-127; `apps/dashboard/page/app.js` (355-382, 555, 1085-1150, 3495-3522, 3996-4093, 5101-5104, 5670-5672, 5734-5750); `apps/dashboard/test/watcher.test.mjs` harness (20-215), "the 4-run limit" (401-416), "DASH_WATCH_MS=0" (659-675), "one watcher per HOME" (784-844), "cross-repo tickets: a launch and a resume" (1533-1564); `apps/dashboard/test/conductor.test.mjs` env (376, 996, 1102); `package.json` scripts; the context plans 20261123-100855 (Q6 line 70), 20261129-172836 (line 28), 20261130-100001 (step 6, D4, D7).

Confirmed as stated: `WATCH_LIMIT` (server.mjs:2408) has one consumer (2859-2883); step 6 shape, `manualNew`, `startedNow`, `running` (2861-2889); `LOST_LOCK`, `holdsLock()`, `fence()`, `takeLock()` (2433-2486); `saveWatch()` tmp + rename (2487-2493); `startWatcher()` `WATCH_MS > 0` check (2981); the `if (!proj || !safeName(b.slug))` line (4864); `/api/launch` answers `{ ok: true }` (4780-4781); `invalidateState()` runs for every non-GET (4613-4614, 4914); the cross-site check runs before every route (4610-4611); `os` and `execFile` are imported already (31, 35); `once(cache, key, fn)` exists (2564); `npm test` globs `apps/*/test/*.test.mjs` (package.json:8); `dashboard.test.mjs` servers all run with `DASH_WATCH_MS: '0'`; the Q6 line and the conductor-parent bullet exist with the quoted text.

### Blocking issues

- [Discrepancy / logic] Step 6 drops every queued item at its first tick. Step 10 makes `listPlans()` return `launch: launches.get(key) || queuedLaunch(key)`, so a plan in line has `launch = { state: 'queued' }`. Step 6 drops the item when "its plan has `run`, `live`, `worktree` or a `launch` (one `listPlans()` of that project)". The item's own queued launch matches, so nothing in line ever starts. Also, a plan that failed to start before keeps `launches.get(key) = { state: 'failed' }` (server.mjs:846-850; it stays until a restart, docs/plans-dashboard.md:422). Today `runLauncher()` overwrites it (server.mjs:832). With the queue, that failed entry hides the queued state in `/api/state` (the `||` order), and step 6 drops the re-launch — evidence: apps/dashboard/server.mjs:611, 832, 846-850; plan steps 6 and 10 — the core feature does not work, and a re-launch after a failed start is lost with no message — fix: in step 6, check `launches.get(key)?.state === 'starting'`, `p.live`, `p.run`, `p.worktree` (not `p.launch`). In step 9, delete a `failed` entry of `launches` for each enqueued key (as `runLauncher()` replaces it today). Add a server test: a plan whose launch failed, launched again with the watcher on → it shows in line, then starts.

- [Race / lost update] Step 6 does not say that `queueTick()` reads the queue again after its awaits. Between `loadQueue()` and `saveQueue()` it awaits `gateNow()` (a `listPlans()` of every project plus `memory_pressure`) and one more `listPlans()`. During those awaits, `POST /api/launch` can add items, `POST /api/unqueue` can remove the head item, and the watcher can write `lastStartAt` (step 7). When step 6 saves the object it read first, it loses the new items, starts a plan that the owner removed, and starts a second plan inside the 30 s gap. Step 7 has a synchronous re-read for this race ("`loadQueue().lastStartAt` newer than the gate check → `break`"); step 6 has none. Also `launches.get(key)` is not checked again after the last await, as watcher step 6 does at server.mjs:2865-2868 — evidence: plan steps 6, 7, 9, 11; apps/dashboard/server.mjs:2865-2868 (the "no await from here to the launch" pattern) — owner launches are lost, or a removed plan starts — fix: after the last await in `queueTick()`, with no await before `launchPipeline()`: `fence()`, `q = loadQueue()`, check that the head item is still in `q.items` (else return), check that `q.lastStartAt` is not newer than the gate check (else return), check `launches.get(key)?.state !== 'starting'` and `!existsSync(worktreeOf(...))`, then remove the item, set `lastStartAt`, `saveQueue(q)`, launch. Write the same "load, change, save in one synchronous block" rule for `/api/launch`, `/api/unqueue` and `POST /api/launch-gate`.

- [Hard rule / Browser test] The Browser test starts the test dashboard without `HOME=<temp home>` and without `DASH_WATCH_MS=0`: `DASH_PORT=4911 DASH_NO_OPEN=1 DASH_QUEUE_MS=2000 DASH_LOAD_FILE=<file> node apps/dashboard/server.mjs`. With the real HOME, the real dashboard holds `watcher.lock`, so by D2 the test dashboard never drains the queue: "the plans start one per check" cannot be seen. Its `POST /api/launch` writes into the real `~/.claude/pipeline-dashboard/launch-queue.json`, and the made-up project must go into the real registry. docs/plans-dashboard.md:449 says a test dashboard on the real HOME must use `DASH_WATCH_MS=0`, which turns the queue off (D2) — evidence: plan "Browser test" → "Account and data"; docs/plans-dashboard.md:449; AGENTS.md Commands row "Run a test dashboard by hand" — the browser test fails, and it changes the owner's real state files — fix: run the test dashboard with `HOME=<temp home>` (its own registry with the made-up project, its own lock, so the watcher and the queue run there), as plan 20261130-100001 does in its Browser test. "Launch 3 plans" on the live dashboard on 4899 must not register a made-up project in the real registry: compare against a screenshot or against the same temp HOME on the old code instead.

### Non-blocking concerns

- [Tests] The test "A batch goes in line and starts one by one" cannot pass as written. The fake `auto-pipeline.sh` only logs its arguments and exits (watcher.test.mjs:82). It writes no `RUNNING` report, so `runningCount()` (watch.mjs:97-101) goes back to 0 when the launcher exits, and with gap 0 all 3 plans start — evidence: watcher.test.mjs:82, watch.mjs:97-101 — make the test write `report(root, slug, 'RUNNING')` for each started plan (or use a script that writes its report), and say so. The same applies to "Resume is not held (cap 1, one run)": the "one run" must be a `RUNNING` report.
- [Tests] The tests share one main server and one HOME (watcher.test.mjs:185-201). `maxRuns` is saved in that HOME's `launch-queue.json`, and `DASH_LOAD_FILE` is one shared file. A test that sets cap 1 or 2, or a high load, and fails (or does not reset) closes the gate for every later test that expects an auto-start (for example 418, 437, 528, 649, 1533) — make each new test restore `maxRuns: 6` and the calm load in a `finally`, as the group ledger tests do with `unregister()`.
- [Tests] The gap test posts to a second server, but the `post()` helper always uses the main `port` (watcher.test.mjs:180-182) — say that the test uses `fetch` to `p2` (or a port argument on `post()`), and that it registers its projects in `h2`.
- [Tests] Endpoint coverage: `POST /api/unqueue` has no test for a bad slug or unknown project (400) and no cross-site 403; `GET /api/launch-gate` has no test of the `gate` and `items` fields — add one case each.
- [Breaking changes] The new `launch.state === 'queued'` has a consumer that the Contracts line does not list: `planStep()` in apps/dashboard/groups.mjs:121-123 (the group ledger chain and the sidebar group counts). A plan in line gives `planned` there. Name it and say whether `planned` is correct, or count it as `running` (as the page's board does in step 12).
- [Edge case] A queued item stays "in line" with no drainer when the queue is off: the watcher is turned off later (`DASH_WATCH_MS=0` restart), or the page belongs to a server that does not hold the lock (there `lastGate` stays `null`, so the reason says "starts at the next check" when the gate is closed). Step 10 shows the queued launch in every case — give `queuedLaunch()` `null` when `WATCH_MS > 0 && QUEUE_MS > 0` is false, and in a non-holder take the reason from the file or show "the dashboard that runs the watcher starts it".
- [Edge case] `lastStartAt` in the future (the clock set back, or a bad value in the file) keeps the gap closed for a long time: `now - lastStartAt < gapMs` stays true. Treat `lastStartAt > now` as 0 in `gateCheck()` and test it.
- [Edge case] Step 6 does not drop or skip an item whose plan became `parked` or `proposed`, or whose plan file moved to `done/` (archived) while it waited. Name the rule (the watcher has it at server.mjs:2874).
- [Performance] `gateNow()` runs `listPlans()` for every project. `listPlans()` runs one `pgrep` per plan (`pipelineLive()`, server.mjs:485-492). It runs every `QUEUE_MS` while the queue has items (that is, when the machine is busy), once per watcher tick, and on each `GET /api/launch-gate` (⚙ Settings) — say that it is accepted, or compute the gate only when the head item passes its own checks first; do not compute it for a GET more than once per `QUEUE_MS`.
- [Page] Step 12 does not say where `'inline'` goes in the `stt` chain (app.js:1090-1093). It must come before the `p.run` branches and before the "fresh" branch, else "▶ Launch now" still shows for a plan in line. Also `openSettings()` calls `render()` again on many edits (app.js:4068, 4070, 4075, 4083): keep the "Runs at the same time" value in a variable of the closure, not only in the input.
- [Scope / behavior] Watcher auto-starts (step 7) do not go through the line: a met `Waits for` plan can start before plans that the owner put in line earlier. Write this into the "Launch queue" docs section, or let step 7 skip a start while the queue has items.
- [Verification] Not verified: the exact output of `memory_pressure -Q` (the review limits do not allow it). The manual "How to verify" check covers it.
- [Docs] docs/plans-dashboard.md:422 ("you launched it by hand and that launch failed") — add that a plan in line does not start by the watcher either (`canAutoLaunch()` needs `launch == null`, watch.mjs:113).

### Edge cases the plan should address

- A plan launched again after "⚠ didn't start" — the old `failed` entry must not hide or drop the new queued launch.
- `POST /api/unqueue` while `queueTick()` awaits for that same item — the removed plan must not start.
- `POST /api/launch` while `queueTick()` awaits — the new items must stay in the file.
- A corrupt `launch-queue.json` (`items` not an array, `maxRuns` a string) — `loadQueue()` must fall back per field.
- The same plan in line, then "▶ Launch now" again with another mode — keeps its place, takes the new mode (covered by `queueAdd`), and the page must not offer "Launch now" for it.
- A plan in line that is parked, archived or deleted while it waits.
- The queue is turned off (watcher off) while items are in line.
- The system clock set back (`lastStartAt` in the future).
- An empty queue: `queueTick()` returns before `gateNow()` (no `memory_pressure` call) — state it in a test (no reason computed).

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done) — `groups.mjs` `planStep()` missing
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [ ] Tests cover success / validation error / 401-403 / 404 / another scope (tenant or owner, when the project scopes data) per endpoint — `/api/unqueue` 400/403 missing
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [ ] Public repo: no private data respected — the Browser test writes into the real HOME
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected — the batch test cannot pass with the current fake launcher; test state leaks
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail

```
Update the plan at .plans/20261130-135209-launch-queue-resource-gate.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Step 6 drops every queued item, because step 10 gives a plan in line launch = { state: 'queued' } and step 6 drops a plan that "has a launch". In step 6, check launches.get(key)?.state === 'starting', p.live, p.run and p.worktree instead of p.launch. In step 9, delete a 'failed' entry of the launches map for each enqueued key (runLauncher() replaces it today), so a re-launch after "didn't start" shows in line and starts. Add a server test for that re-launch. (evidence: apps/dashboard/server.mjs:611, 832, 846-850; plan steps 6, 9, 10)
2. In queueTick() (step 6), after the last await and with no await before launchPipeline(): fence(), load the queue again, check that the head item is still in it, check that lastStartAt is not newer than the gate check, check launches.get(key) and the worktree again, then remove the item, set lastStartAt, saveQueue() and launch. Write the same "load, change, save in one synchronous block" rule for /api/launch, /api/unqueue and POST /api/launch-gate. (evidence: plan steps 6, 7, 9, 11; the pattern at apps/dashboard/server.mjs:2865-2868)
3. In the Browser test, run the test dashboard with HOME=<temp home> (its own registry with the made-up project, its own watcher.lock), so the queue drains there and nothing is written into the real ~/.claude. Do not register a made-up project in the real registry to compare with the live dashboard. (evidence: docs/plans-dashboard.md:449; AGENTS.md Commands "Run a test dashboard by hand")

SHOULD FIX:
1. In "A batch goes in line…" and "Resume is not held", make each running plan a RUNNING report (report(root, slug, 'RUNNING')); the fake auto-pipeline.sh writes none and exits at once, so runningCount() goes back to 0. (evidence: apps/dashboard/test/watcher.test.mjs:82; apps/dashboard/watch.mjs:97-101)
2. Make each new server test restore maxRuns 6 and the calm load file in a finally block; the main server and HOME are shared by all tests. (evidence: apps/dashboard/test/watcher.test.mjs:185-201)
3. In the gap test, post to the second server's port (post() uses the main port) and register its projects in h2. (evidence: apps/dashboard/test/watcher.test.mjs:180-182)
4. Add tests: POST /api/unqueue with a bad slug or unknown project → 400, cross-site → 403; GET /api/launch-gate gives gate and items.
5. Add groups.mjs planStep() to the consumers of launch.state 'queued' in Contracts and Breaking changes, and say whether a plan in line is 'planned' or 'running' there. (evidence: apps/dashboard/groups.mjs:121-123)
6. Give queuedLaunch() null when the queue is off (WATCH_MS or QUEUE_MS is 0), and give a correct reason in a server that does not hold the lock (lastGate is null there).
7. In gateCheck(), treat lastStartAt > now as 0, and test it.
8. In step 6, drop or skip an item whose plan became parked, proposed or archived while it waited. (evidence: apps/dashboard/server.mjs:2874)
9. Say where 'inline' goes in the stt chain (before the p.run and fresh branches), and keep the Settings maxRuns value in a closure variable because render() runs again on edits. (evidence: apps/dashboard/page/app.js:1090-1093, 4068-4083)
10. Say that gateNow() runs one listPlans() (one pgrep per plan) per project on each call, and limit GET /api/launch-gate to the last gate result or one computation per QUEUE_MS. (evidence: apps/dashboard/server.mjs:485-492)
11. Write in the "Launch queue" docs section that watcher auto-starts do not wait behind plans in line, or make step 7 skip a start while the queue has items. Add to docs/plans-dashboard.md:416-422 that a plan in line does not start by the watcher either.

ADD THESE EDGE CASES:
- A re-launch after "didn't start" (an old failed launch entry).
- /api/unqueue or /api/launch while queueTick() awaits.
- A corrupt launch-queue.json (items not an array, maxRuns a string).
- A plan in line that is parked, archived or deleted while it waits.
- The queue turned off while items are in line.
- lastStartAt in the future (clock set back).
- An empty queue: no gate check and no memory_pressure call.

Do not change anything the validation did not flag.
```
