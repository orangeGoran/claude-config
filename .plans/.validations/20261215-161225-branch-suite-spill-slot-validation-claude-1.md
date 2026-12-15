**Validation round:** 1

## Plan validation: 20261215-161225-branch-suite-spill-slot.md

**Verdict:** NEEDS REWORK

The design (one job per project, a `local` and a `spill` start kind, a lazy `workersNow` CTX key) is sound and matches the parent plan (plan 8). Three blocking items. They are small text fixes, but as written they give broken work. (1) With one job per project, the leftover check reads the in-memory job of another project as a suite of an earlier dashboard, so ▶ Run now gives 409 in the exact #319 case. (2) The plan names a client project. (3) The server test rests on two false harness claims.

### Blocking issues

- [Edge cases / races] With one job per project, the leftover loop of `runNow()` (and of `mergeBackRun()` of #318) reads the live job of another project as a leftover. Evidence: `apps/dashboard/features/test-line/branch-suite.mjs:536-540` runs the loop only when `!job`, so today no in-memory job exists while it reads the saved `running` entries. Step 5 changes this to "runs when the project has no job", and #318's `mergeBackRun()` has the same loop (`if (!job) { for (const p of ctx.allProjects()...) ... return { wait: 'leftover' } }` on branch `auto/20261213-224917-merge-back-suite-hold`). After the change, the job of `acme-web` that runs in this dashboard has `running` saved with a live child PID (`leftoverAlive`), or phase `setup` with a fresh `startedAt` (`setupFresh`, `branch-suite.mjs:195-198`). So ▶ Run now of `acme-api` gives 409 "a suite of an earlier dashboard still runs", and `mergeBackRun()` gives `{ wait: 'leftover' }`. That is the exact #319 case. The planned unit test does not catch it: the fake runner's PIDs are not in `alive` (`branch-suite-helpers.mjs` on the #318 branch: `pidAlive: (pid) => alive.has(pid)`, `onSpawn(++pid)`), and the test waits until phase `full`. Fix: in step 5, in the `mergeBackRun()` step and in `recover()`, the leftover loop skips each project that has an entry in `jobs`. Add a unit test: the `acme-web` job runs with its PID in `t.alive` (and once while it is still in phase `setup`), and then ▶ Run now of `acme-api` gives 202 and `mergeBackRun()` of `acme-web`'s other project does not give `leftover`.
- [Public repo: no private data] The plan names a client project, but `.plans/` files are committed to the public repo (`dash push`). Evidence: plan lines 15 and 20 ("`galileon-solver-api` `develop`", "The Galileon job"); `scripts/pipeline-projects.example.json:5` marks Galileon as a `client`. The plan's own Hard rules line 44 says "The issue example names stay in the issue". Fix: use made-up names in the Goal example and in the Context (for example `acme-api` `develop` and `claude-config` `main`, or `acme-web`).
- [Tests / Harness constraints] The server test (End-to-end tests, Harness constraints) relies on two false claims.
  - (a) "the test repos have no Test (full) command, so a started run ends `skipped`" is false. `suiteWorld()` writes `commands.test` (`apps/dashboard/features/test-line/watcher-branch-suite.test.mjs:29-30`) and copies the real `check-slot.mjs` (line 28). With the server's worker port on, `remote.json` lands in the test pool (`features/test-workers/routes.mjs:137-141`). The spill job's `check-slot.mjs full` part then waits behind the fake `full` ticket and offers itself to the fake poll. The book hands it the job, and the fake worker never beats, so the job is lost after `BEAT_MS` (30 s, `book.mjs:8`) and goes back to the line behind the fake ticket. The test hangs to its `until()` timeout and leaves a running suite.
  - (b) "on a machine with no Tailscale address the worker port does not start" is false. `bindOk()` accepts `127.0.0.1` (`features/test-workers/routes.mjs:37-38`), and `routes-test-workers.test.mjs:153` already starts a real worker port on `127.0.0.1`.
  - Fix: in the server test, use a world with no `commands.test` (a `suiteWorld` variant) so the run ends `skipped` before `check-slot.mjs`. Write `workers.json` with `bind: '127.0.0.1'` and a free port into the test HOME's central folder before the start. Read the token the server writes. Poll `GET /worker/next?name=mini-test&budget=6&os=darwin` with `Authorization: Bearer <token>` and an `AbortController` that the `finally` aborts. Give the server its own `CHECK_SLOT_DIR` (the shared `tmp/check-slots` of `envFor()` would carry the fake ticket and `remote.json` into the other tests of the file). Remove the fake ticket and `unregister()` both repos in the `finally`. Drop the "moves to the unit tests" fallback, because the port can always start on loopback.

### Non-blocking concerns

- [Edge cases] The free-worker rule does not match `book.offer()`. Evidence: `book.mjs:130-134`: an offer takes only a worker with a live poll (`w.poll`) and with `budget − held ≥ min(need, budget)`. A full part's need is the local suite budget (check-slot.mjs:35), so on a budget-6 worker the offer needs all 6 cores free. With the plan's rule (`seen < 60 s` or polling, `budget − held ≥ 1`), a spill job can start on a worker that has 5 of 6 cores free, or is between polls, and then cannot spill now. Suggestion: count a worker as free only when `polling` and `held === 0`, or state that a start on such a worker relies on the part's later offers (and on #311 for the queue, which is not merged: `book.mjs` has no queue).
- [Edge cases, not verified] `lineBusy()` (`branch-suite.mjs:489`) counts every `full` ticket in the pool. When the ticket of a spill job's part stays in the pool while the part runs on the worker (check-slot.mjs:1251 keeps `remote` among the live states; not verified whether the ticket file stays), a remote run blocks every local start of the tick for its whole length. Suggestion: check this, and when it holds, let `lineBusy()` skip the tickets of parts that run on a worker, or name it as an accepted limit.
- [Breaking changes] The tests of #318 and #276 also cover the slot code that this plan changes: `branch-suite-merge-back.test.mjs` (#318 branch) and `branch-suite-culprit.test.mjs` (#276 plan, line 217). They are not in Affected files or How to verify. The case "mergeBackRun: a job of the same branch of another project is not this branch" (asserts `{ wait: 'queued' }`) and the #276 case "while a report job runs no full suite starts" depend on the slot rule. Suggestion: list both files and add a `check-slot.mjs one` line for each to How to verify.
- [Reference implementation] #276 marks the report job with `why: 'report'` (`.plans/20261213-224917-suite-culprit-ticket.md:183-184`), while this plan adds `kind: 'report'`. Say that `kind` is set from `why` (or that `why` stays the only mark), so `view()` and `runNow()` read one field.
- [Scope / clarity] Step 4 does not say whether #276's rule "one report job per tick, then the tick returns" (culprit plan line 183) stays. Say it.
- [Edge cases] Step 4 runs `startWaiting()` after the `off()` check. With `DASH_BRANCH_SUITE=0`, ▶ Run now still works (`branch-suite.mjs:492-494`), so a waiting request that waits for a free worker starts only when some job ends. Suggestion: run `startWaiting()` before the `off()` check.
- [Commands] Step 6 runs `wc -l`. It has no rule in `.claude/settings.json` `permissions.allow` or `RUN_EXTRA_ALLOW` (`.claude/scripts/auto-pipeline.sh:81`). It may be in the owner's user settings (not readable here). Suggestion: count the lines with the Read tool or `grep -c '' <file>` (`Bash(grep *)` is allowed).
- [Steps] Step 6's split into `suite-slots.mjs` moves closures (`startJob`, `startWaiting`, `kindFor`) that read `jobs`, `waiting`, `runJob`, `tipsOf` and `lineBusy`. Name the factory shape (for example `makeSlots({ jobs, waiting, ... })`). After #318 (+83 lines) and #276 (about +120), the file will be about 780 lines before this plan, so the split is likely.
- [Owner decision boundary] The fallback "a spill job that does not get the worker stays in the local line" lets two full suites wait in the local line. In practice the line runs them one after the other (a full part needs the suite budget, check-slot.mjs:24-35), so "one local full suite at a time" holds through the cores, not through the slot. State this in the docs line of step 9, so the owner sees it.
- [Overlaps] The #298 line ("if `book.workers()` or the book gives that") is vague. Name the field, or say "not handled; the worker refuses".
- [Steps] Steps 4 and 5 are each longer than 2–5 minutes. Consider splitting the tick, ▶ Run now and `mergeBackRun()` changes into their own steps.

### Edge cases the plan should address

- The job of another project in phase `setup` (fresh `startedAt`) or with a live PID during ▶ Run now or `mergeBackRun()`. This is blocking item 1.
- A spill job whose worker gets taken by the part of a local job of a testWorkers project (the local job's part also offers itself) between the start and the offer.
- `workersNow()` gives a book with no worker port (no `workers.json`): `book.workers()` is `[]`, so no spill start. Add one unit case.
- A project removed from the registry while it has a waiting request: `startWaiting()` must drop it (today `projOf()` gives null in `startQueued()`).
- `testWorkers` turned off while a spill job of that project runs: the next tick must not count it as a local job.
- A waiting request of a project whose only job is a report job (#276): it starts when the report job ends, and it does not count as local or spill.
- The fake `full` ticket and `remote.json` in the server test pool: remove them in the `finally`, with a pool of the test's own.
- Starvation of local-only projects: back-to-back spill jobs keep a `full` ticket in the line, so `lineBusy()` stays true for the local start of other projects. Name the limit or test it.

### Checklist

- [ ] All referenced files, lines, sections and symbols exist as stated: the harness claims are false (blocking 3); the other references checked: `branchSuite()`, `suiteNow`, `TEST_LINE_NEEDS`, `book.workers()` shape, `FEATURES` order, `testWorkers` in `allProjects()`, the parent plan 8, decision 2A, the docs lines 237/247, and the `Waits for` formats (`core/watch.mjs:6-7`).
- [x] Reference implementation mirrored, deviations justified (the `kind`/`why` mapping is a small gap).
- [ ] Breaking changes for changed symbols listed (consumer search done): `branch-suite-merge-back.test.mjs` and `branch-suite-culprit.test.mjs` are missing.
- [x] Wiring & registration matches the code: a lazy `workersNow` next to `suiteNow` (`server.mjs:525`), and `test-workers` after `test-line` in FEATURES (`features/index.mjs:44-45`); `testWorkersRoutes()` returns `book` (`features/test-workers/routes.mjs:214`).
- [x] Scope stays inside the goal; no open decision is taken silently (the parent's open decisions stay open).
- [ ] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint: no new endpoint; the 409 leftover misread is not covered.
- [x] Restart after dashboard changes respected.
- [x] No npm dependencies respected.
- [ ] Public repo: no private data respected: a client project name is in the plan file.
- [x] Global rules affect every project respected.
- [x] Never stop processes by name respected.
- [x] Tests for logic changes respected.
- [x] Docs: current state only respected.
- [x] Contracts respected (no shared contract source).
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)`, `Bash(grep *)`); the step 6 `wc -l` has no rule found.

```
Update the plan at .plans/20261215-161225-branch-suite-spill-slot.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In step 5 and in the mergeBackRun() part, and in recover() of step 4, make the leftover loop skip every project that has an entry in `jobs` (the live job of another project in this dashboard is not a leftover). Add a unit test: the acme-web job runs with its PID in t.alive (and once in phase setup with a fresh startedAt); ▶ Run now of acme-api then gives 202 (with a free worker) or 202 queued, and mergeBackRun() of a project with no job does not give { wait: 'leftover' }. (evidence: apps/dashboard/features/test-line/branch-suite.mjs:536-540 and :193-198; mergeBackRun() on branch auto/20261213-224917-merge-back-suite-hold)
2. Replace the client project names in the Goal example and the Context ("galileon-solver-api", "The Galileon job") with made-up names; the plan file is committed to the public repo. (evidence: plan lines 15, 20; scripts/pipeline-projects.example.json:5)
3. Rewrite the server test and its Harness constraints: use a suiteWorld variant with no commands.test (so the run ends skipped before check-slot.mjs; today suiteWorld writes a test command and the real check-slot.mjs, so the part would offer itself to the fake worker and hang); write workers.json with bind 127.0.0.1 and a free port before the start (bindOk accepts loopback; no Tailscale address is needed); poll GET /worker/next?name=mini-test&budget=6&os=darwin with the server's token and an AbortController; give the server its own CHECK_SLOT_DIR; remove the fake ticket and unregister both repos in the finally; drop the "moves to the unit tests" fallback. (evidence: apps/dashboard/features/test-line/watcher-branch-suite.test.mjs:28-30; apps/dashboard/features/test-workers/routes.mjs:37-38, 137-141; routes-test-workers.test.mjs:153; book.mjs:8)

SHOULD FIX:
1. Align freeWorkers() with book.offer(): count a worker as free only when it polls and has held 0 (offer needs a live poll and free ≥ min(need, budget)), or state why a looser rule is kept. (evidence: apps/dashboard/features/test-workers/book.mjs:130-134)
2. Check whether the pool ticket of a part that runs on a worker stays as a full ticket; if yes, let lineBusy() skip it or name the limit (it blocks local starts for the whole remote run). (evidence: branch-suite.mjs:489; check-slot.mjs:1251)
3. Add branch-suite-merge-back.test.mjs (#318) and branch-suite-culprit.test.mjs (#276) to Affected files and How to verify (a check-slot.mjs one line each). (evidence: #318 branch file list; .plans/20261213-224917-suite-culprit-ticket.md:217)
4. Say how `kind: 'report'` maps to #276's `why: 'report'`, and whether #276's "one report job per tick, then the tick returns" stays. (evidence: .plans/20261213-224917-suite-culprit-ticket.md:183-184)
5. Run startWaiting() before the off() check in suiteTick(), so ▶ Run now requests also start on a tick with DASH_BRANCH_SUITE=0. (evidence: branch-suite.mjs:492-500)
6. Replace `wc -l` in step 6 with the Read tool or `grep -c '' <file>`; no allow rule for wc was found. (evidence: .claude/settings.json permissions.allow; .claude/scripts/auto-pipeline.sh:81)
7. Name the factory shape of the optional suite-slots.mjs split (the moved functions are closures over jobs, waiting, runJob, tipsOf, lineBusy).
8. In the step 9 docs text, say that a spill job that misses the worker waits in the local line, and that the line's core budget keeps the full suites one after the other.
9. Make the #298 overlap line concrete or say "not handled; the worker refuses".
10. Split steps 4 and 5 into smaller steps (tick; ▶ Run now; mergeBackRun()).

ADD THESE EDGE CASES:
- Another project's job in phase setup or with a live PID during ▶ Run now / mergeBackRun().
- The worker gets taken by a local job's part between the spill start and its offer.
- workersNow() gives a book with no workers (no workers.json): no spill start.
- A project removed from the registry while its request waits: startWaiting() drops it.
- testWorkers turned off while that project's spill job runs.
- A waiting request behind a report job of the same project.
- Back-to-back spill jobs keep lineBusy() true for local-only projects (starvation limit).

Do not change anything the validation did not flag.
```
