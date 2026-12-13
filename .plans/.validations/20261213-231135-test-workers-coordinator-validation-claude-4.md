**Validation round:** 4

## Plan validation: 20261213-231135-test-workers-coordinator.md

**Verdict:** APPROVE WITH CHANGES

The round 3 fixes hold up. They agree with each other across Goal, Context, Endpoint access, Contracts, Steps and Tests: noSpill after a refused job or a 400, the six offerPart kinds and the offer gap, the three `CHECK_SLOT_*_MS` hooks, the args limit of 64, the submodules refusal, the worker on node:http with a lookup that checks each address, the done that is safe to send twice, `worker.lock`, `startWorkerPort()` giving `{ ready, close() }`, the remote.json delete by the pid rule that always runs first, chmod 0600 at each start, and the example numbers (`suiteBudgetOf(10)` = 8, `suiteBudgetOf(6)` = 4, check-slot.mjs:247-249). One real defect is left in the step 4 text. The rest are small consistency and implementation points.

### Blocking issues

- [Discrepancy / edge case] Step 4 says a false `withdraw()` means "the ticket started here", so "the part starts as a local part". But step 1 says `withdraw()` also gives false when the lock was lost ("a `run` ticket or a lost lock gives false"). `giveBack()` gives `!r.busy && r.value` (check-slot.mjs:795-805), so a busy line lock is the normal case. Then the ticket still has the state `wait`. If someone implements "starts as a local part" as written (`p.state = 'run'` plus `runPart()`), the part runs with no `run` ticket. Its cores are then never counted in `coresInUse()`, which breaks the core budget of the machine. Today a part starts only from the scan at check-slot.mjs:1121-1137, which reads `l.data.state === 'run'` and `l.data.cores`. — Evidence: plan step 1 and step 4; check-slot.mjs:795-805, 1121-1137. — Fix: after a false `withdraw()`, call `cancelJob()`, set `p.state = 'wait'` and leave the start to the normal scan. The scan starts the part only when its ticket reads `run`, with the cores of that ticket. For the next offer, take `<try>` + 1, because the old id is now cancelled and would only get 410. Add a test: the line lock is busy at withdraw → cancel, no local run before the ticket runs.

### Non-blocking concerns

- [Discrepancy] Contracts line 67 still says that the start-time delete of `remote.json` happens only "at start when `workers.json` has no `bind`". Step 8 and the routes tests say it always runs first. The Goal example (line 17) shows `remote.json` without `pid`. — Suggestion: make Contracts say "at each start, first", and add `"pid": <pid>` to the example.
- [Edge case] Nothing calls the route module's `close`. `server.mjs` does not change and has no SIGTERM or exit handler that closes features (the only `process.on('exit')` is in watcher.mjs:528). A `npm run restart` or a stopped service therefore leaves `remote.json` with a dead pid until the next start. If the dashboard stays stopped, every waiting run sends an offer to a dead port every 5 s. — Suggestion: `remoteOf()` also checks that `pid` is alive (`process.kill(pid, 0)`, as `isAlive()` at check-slot.mjs:329 does). Say in Contracts that only tests call `close`.
- [Security] Step 8 adds the token "through a temp file and a rename", then runs `chmodSync` at each start. If the temp file is made with the default mode, the token sits in a 0644 file until the chmod. — Suggestion: write the temp file with `{ mode: 0o600 }` and keep the chmod at each start for older files.
- [Implementation] The worker's checking `lookup` (step 10) runs under Node 20+, where `autoSelectFamily` is on by default. The connection then calls `lookup` with `{ all: true }` and expects a list of addresses. A lookup that answers only `(err, address, family)` fails. — Suggestion: say that the lookup handles `options.all`: it checks every address and gives a list, or turns `autoSelectFamily` off for the request.
- [Tests] The worker test "a `lookup` that answers `192.168.1.10` for the URL host at request time" needs a way to put in a fake resolver, and the plan names none. — Suggestion: name the hook, for example an exported request function that takes a resolve function, or a test-only option of `runWorker()`.
- [Tests] The routes test "with `bind` `127.0.0.1`" through `featureRoutes([entry], ctx)` uses the real `startWorkerPort`. With no `port` in `workers.json` it takes the fixed port 4897. That port is taken when the owner's own `workers.json` binds 127.0.0.1, or when two test runs overlap. — Suggestion: the test writes `port: <free port>` into its temp `workers.json` (the dashboard rule "Start it on a free port").
- [Edge case] The `worker.lock` replacement of a stale lock races: two workers can see the same stale lock, and the second one's delete removes the first one's new lock. — Suggestion: move the stale lock to a unique name before the `wx` create, as `breakReclaimLock()` does (check-slot.mjs:436), or exit 2 when the `wx` create fails after a replace.
- [Contracts] The book's answer to a beat of a job that is already `done` is not defined. The worker keeps its beat on while it sends done again. Any answer works (410 or 404 stops a job that has ended), but the book tests should fix one. — Suggestion: "a beat of a done job → 200 until the 10-minute keep time ends", or 410. Add it to the book test.
- [Wiring] The Wiring table does not list `normalizeOrigin()` as an import of `features/test-workers/routes.mjs` and `apps/test-worker/worker.mjs` from the template `check-slot-remote.mjs`. Steps 8 and 10 name it. — Suggestion: add both consumers to the "remote client" row.
- [Edge case] `spillable()` turns an SSH origin into an `https://` URL, and the worker clones that URL. A private repo that the worker can reach only by SSH then fails as `setup failed`. claude-config is public, so plan 1 is not affected. — Suggestion: one line in the docs part, "Limits of plan 1".

### Edge cases the plan should address

- `withdraw()` gives false because the lock is busy (ticket still `wait`) — today's step 4 text would start the part outside the line.
- The dashboard is stopped while `remote.json` stays — a waiting run sends offers to a dead port forever.
- Two worker starts replace one stale `worker.lock` at the same moment.
- A beat arrives for a job that the book already has as `done`, while the worker sends done again.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (check-slot.mjs 1213 lines; `giveBack`, `withLineLock`, `enqueue`, `ticketsAhead`, `DONE_RE`, `suiteBudgetOf`, `needOf`, `splitArgs`, `budgetOf`, `poolDirOf`; `poolDir` in core/test-line.mjs:15; `featureRoutes(list, ctx)` calls `entry.routes(ctx)` (index.mjs:49-51); `CTX` has `json`, `ENV`, `allProjects`, `gitRaw`, `CENTRAL`, `PORT`; `BIND`, `LOOPBACK` and `crossSiteReason` at server.mjs:181-225; `ensureSuiteTree` and `submodules` at branch-suite.mjs:261-307; `stack.installCmd`; no `pipeline.shards`; port 4897 unused)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: cleanEntry/resolveProject only in registry.mjs; the Settings save spreads each entry (`{ ...e }`, settings/panel.js:206), so `testWorkers` survives a save)
- [ ] Wiring & registration matches the code (the `normalizeOrigin` consumers are missing from the table; non-blocking)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` at .claude/settings.json:38; no deny rule matches; `npm test` globs `apps/*/test/*.test.mjs` and `apps/dashboard/features/*/*.test.mjs`, so the new files run in "Test (full)")

```
Update the plan at .plans/20261213-231135-test-workers-coordinator.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In step 4, change the false branch of withdraw(): false means "the ticket runs already, or the line lock was busy", not only "the ticket started here". After false: call cancelJob(), set p.state = 'wait', and let the normal start scan start the part only when its ticket reads `run` (with that ticket's cores); take <try> + 1 for the next offer. Never call runPart() for a part whose ticket is not `run`. Add a wrapper test: the line lock is busy at withdraw → a cancel reaches the fake and the part does not run before its ticket runs. (evidence: plan step 1 "a lost lock gives false" vs step 4 "the part starts as a local part"; check-slot.mjs:795-805, 1121-1137)

SHOULD FIX:
1. In Contracts (the remote.json line), say that the pid-rule delete runs first at each start (as step 8 says), not only when workers.json has no bind; add "pid" to the remote.json of the Goal example, step 1. (evidence: plan Contracts vs step 8; Goal line 17)
2. Make remoteOf() also skip a remote.json whose pid is not alive (process.kill(pid, 0), as isAlive() does), and say in Contracts that only tests call the route module's close: server.mjs has no shutdown hook. (evidence: server.mjs has no SIGTERM/exit handler; watcher.mjs:528 is the only process.on('exit'))
3. In step 8, write the temp file of workers.json with mode 0600 ({ mode: 0o600 }), and keep the chmod at each start. (evidence: plan step 8)
4. In step 10, say that the checking lookup handles options.all (Node 20+ autoSelectFamily calls it with { all: true } and expects a list), and checks every address. (evidence: plan step 10)
5. Name the test hook that puts a fake resolver into the worker's request function. (evidence: plan Tests, worker.test.mjs "a lookup that answers 192.168.1.10")
6. In the routes test with bind 127.0.0.1 and the real startWorkerPort, write a free port into the temp workers.json. (evidence: plan Tests, routes-test-workers.test.mjs; apps/dashboard/AGENTS.md "Start it on a free port")
7. Make the worker.lock replace free of races: move the stale lock to a unique name before the wx create (as breakReclaimLock() does), or exit 2 when the wx create fails after a replace. (evidence: plan step 10; check-slot.mjs:436)
8. Define the book's answer to a beat of a job that is already done, and test it. (evidence: plan Contracts done rule, step 6)
9. Add routes.mjs and worker.mjs as consumers of normalizeOrigin() in the "remote client" row of Wiring & registration. (evidence: plan steps 8 and 10)

ADD THESE EDGE CASES:
- withdraw() false because the line lock is busy (the ticket is still wait).
- The dashboard is stopped and remote.json stays with a dead pid.
- Two worker starts replace one stale worker.lock at the same moment.
- A beat for a job that the book already has as done.
- An SSH-only private origin turned into https on the worker (a limit of plan 1 in the docs).

Do not change anything the validation did not flag.
```
