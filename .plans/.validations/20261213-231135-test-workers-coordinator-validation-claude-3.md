**Validation round:** 3

## Plan validation: 20261213-231135-test-workers-coordinator.md

**Verdict:** APPROVE WITH CHANGES

Most of the round 2 fixes are correct and appear the same way in each section: the `offering` and `confirming` states, the 410 `expired` answer and `<try>` + 1, the four `offerPart` kinds, the bind rule, the worker `--url` rule with `redirect: 'error'`, the `--prune` check that the commit is on an origin branch, the `pid` in `remote.json`, the 12 MB body and the two owner steps (15 and 16). The symbols, signatures and wiring that the plan names match the code. This round found two new loops in the wrapper's spill logic. Both come from round 2 changes and both are small to fix.

### Blocking issues

- [Edge cases / regression of round 2] A part that a worker refuses is offered again and again, and it loses its place in the line on every cycle. Evidence: step 5 says that on `refused` the wrapper calls `cancelJob()`, puts the part back in the line and sets `p.state = 'wait'`. Step 4 then sends a new offer at the next poll, because the 5 s gap applies only after `none`. The new ticket has a new number, so the id is new (`<pid>-<ticket number>-<try>`) and the coordinator reserves the same worker again. Every reason in Contracts line 75 (`origin not allowed`, `commit not on origin`, `install command`, `old wrapper`) gives the same answer every time. `enqueue()` (template `check-slot.mjs:649-689`) always takes `lastNumber(dir) + 1`, so each cycle sends the part to the back of the line and drops its `blocked` mark (`startHead()`, `check-slot.mjs:751-758`). Why it breaks: one missing `--repo` on the Mac mini makes every waiting branch suite loop like this: reserve, withdraw, a fetch on the worker, refuse, a new ticket at the back. Newer tickets backfill past the part, the worker fetches origin again and again, and each POST clears the `/api/state` build (Context line 38). Fix: after `refused`, the run sends no more offers (the spill is off for the rest of the run). In `test/check-slot-remote.test.mjs`, make the refused case a fake that refuses every job, and check exactly one offer and one local run.
- [Edge cases / contract mismatch] Every HTTP status other than 200, 204 and 410 makes the wrapper offer again at each poll (1 s). Contracts line 70 also refuses a valid `one` part with 400. Evidence: step 2 maps "another status" to `{ kind: 'error' }`, and step 4 says that `error` tries the same id again at the next poll. Contracts line 70 answers 400 when `args` has more than 20 texts. But `splitArgs()` (template `check-slot.mjs:210-223`) gives a part with up to 20 paths plus all options (`[...options, ...chunk]`, or all the arguments when there are 20 paths or fewer). So `check-slot.mjs one <20 files> --test-name-pattern x` has 22 args and gets 400. Why it breaks: a 400 (or a 500 from a handler bug) reaches the server, and the wrapper repeats it every second for the whole wait. Each request clears the shared `/api/state` build, which breaks the plan's own rule "at most one offer per run every 5 s" (Endpoint access line 54, Context line 38). Fix: (a) `offerPart()` gives `{ kind: 'bad' }` on 400, and after it the run sends no more offers; any other status that is not 200, 204 or 410 waits 5 s, as `none` does. Keep the retry at each poll only for a network error or a timeout, because only then can the answer be lost. (b) Make the `args` limit of the offer match `splitArgs()` (for example at most 64 texts, each at most 1000 characters), or let `spillable()` give null for a part with more args. Add tests for both cases.

### Non-blocking concerns

- [Discrepancies] The worked example and the Context use the wrong need value. Evidence: Goal step 3 says "its one part (need 10)", and Context line 33 says "need = the budget". `needOf()` for a suite with no shards gives `suiteBudgetOf(budget)` (`check-slot.mjs:247-259`), which is 10 − min(2, 4) = 8. Goal step 6 says "its own line, 6 cores", but the line of the Mac mini gives `suiteBudgetOf(6)` = 4. Step 13 copies "the example of the Goal" into `docs/plans-dashboard.md`, so these numbers would go into the docs. Suggestion: use need 8, "min(8, 6)" and "4 of its 6 cores". The coordinator then holds 6 cores of the Mac mini for a job that uses 4. Accept this on purpose (say so), or count min(suiteBudgetOf(worker budget), need).
- [Wiring / interface] `startWorkerPort()` gives only `{ close() }` (step 7). But step 8 writes `remote.json` "on its `listening`", logs on "a listen error", and deletes the file on "close". The routes test uses a fake `start`. Suggestion: name the interface, for example `{ ready: Promise<void> (rejects on a listen error), close() }`, so the fake and the real listener match.
- [Edge cases] A stale `remote.json` is deleted only in the no-`bind` case. Evidence: step 8 deletes a left file only when there is no `bind`. A bad `bind` and a listen error "write no `remote.json`", but they do not delete an old one. Suggestion: whenever no worker port listens, delete a left file by the pid rule. `remoteOf()` could also check that the `pid` of the file is alive, because the wrapper and the dashboard run on the same computer and the check costs almost nothing.
- [Edge cases] When the dashboard starts at login before Tailscale has its address, the bind address is on no interface yet. The dashboard logs the fixed line and starts no worker port until the next `npm run restart`. Suggestion: check again every 30 s (with `unref()`), or say this in the setup docs.
- [Consistency] Step 4 says "run `spillable(root)` once", but step 2b says that `spillable()` also gets the arguments. Use one signature, for example `spillable(root, args)`.
- [Consistency] Step 6 says the book cuts `output` over 4 MB and sets `cut`. The worker cuts first and sends its own `cut` (step 11, done body in Contracts). Say that the book keeps the worker's `cut` (and adds its own count when it cuts again). Also say what the worker does on a 413. Today the job just ends with no done, and after 30 s it is `lost`.
- [Edge cases] The book does not say how long it keeps the id of a dropped or cancelled reservation. A 410 for an old id works only while the book still knows that id. Suggestion: keep it 10 min, as for done, lost and refused jobs.
- [Tests] The wrapper has no time hooks, so the tests wait in real time: 10 s for "no confirm answer for 10 s" and 5 s for "a 204 → the next offer comes 5 s later". The "null answers for 30 s" rule has no test. The template already uses env hooks for times (`CHECK_SLOT_HEARTBEAT_MS`, `CHECK_SLOT_STALE_MS`, `check-slot.mjs:70-73`). Suggestion: add the same kind of hooks for the confirm window, the offer gap and the null limit, and test the 30 s rule.
- [Scope] The parent plan's item 3 includes "The worker's budget setting by hand (`--budget`)". Step 10 already adds `--budget`. This is small but should be named (taken early, with the reason), so plan 3 does not do it again.
- [Docs] `skills/bootstrap-project/references/checklist.md:22` says that `check-slot.mjs` "writes only the ticket, counter and budget files". With the spill it also reads `remote.json` and calls the local dashboard. Step 13 changes only the file list of that row. Change the description too.
- [Base state] `docs/roadmap.md` has the "Test workers" line (line 44) only as an uncommitted change in the main checkout (`git diff --stat HEAD -- docs/roadmap.md`: 1 insertion). `dash push` pushes only files below `.plans/`. A run based on `origin/main` may not find "the Test workers line" of step 13. Suggestion: the owner pushes the roadmap line before the launch, or step 13 adds the line when it is missing.
- [Template] Steps 4, 5, 8 and 11 are each much longer than 2–5 minutes. Earlier rounds accepted this; splitting them (for example step 4 into offer, withdraw and confirm) would make the run report easier to follow.
- [Hardening] `workers.json` is set to mode 0600 only when the token is added. Suggestion: set it to 0600 at each start, because the owner may create the file as 0644.

### Edge cases the plan should address

- A worker that always refuses (missing `--repo`, `installCmd` set) — without a stop, it creates an offer and refuse loop, and the part keeps losing its place in the line (blocking item 1).
- A `one` part with 20 paths plus options — Contracts refuses it with 400, and the wrapper repeats it every second (blocking item 2).
- The dashboard starts before Tailscale is up — no worker port until a manual restart.
- A dashboard stopped while it had a good `bind`, then started with a bad `bind` or a listen error — the old `remote.json` stays.
- Two worker processes with the same `--name` (the default is the host name) — each long poll ends the other with 204, and they take turns.
- The wrapper's confirm answers are lost and its cancel is lost too — the job runs on both computers. The local result counts. Say that this is accepted.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated (except the need numbers of the example)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: `cleanEntry` in `server.mjs:251`, `features/settings/routes.mjs:510`, the settings panel spreads the whole entry at `features/settings/panel.js:206`, so `testWorkers` survives a Settings save)
- [ ] Wiring & registration matches the code (declared, exported, imported, registered) — `FEATURES`, `featureRoutes()` and the CTX keys `json`, `ENV`, `allProjects`, `gitRaw`, `CENTRAL`, `PORT` exist; the `startWorkerPort()` return interface does not match step 8
- [x] Scope stays inside the goal; no open decision is taken silently (`--budget` from plan 3 is a small overlap)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (main port endpoints are loopback only with no auth; worker port 401/404/410/413 covered)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` at `.claude/settings.json:38`; no deny rule matches; every named test file exists or is created by the plan; `npm test` globs `apps/*/test/*.test.mjs`, `test/*.test.mjs` and `apps/dashboard/features/*/*.test.mjs`, so the new files run in "Test (full)")

```
Update the plan at .plans/20261213-231135-test-workers-coordinator.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. After a `refused` answer, stop all offers for the rest of the run (the spill is off for this run), so a worker that always refuses (missing --repo, installCmd, old wrapper, commit not on origin) cannot cause an offer and refuse loop that sends the part to the back of the line each time. Update step 5, the refused message in Contracts, and the refused test in test/check-slot-remote.test.mjs (the fake refuses every job → exactly one offer, one local run). (evidence: plan step 5 and step 4; enqueue() in skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:649-689 always takes a new last number)
2. Split the "other status" case of offerPart(): give { kind: 'bad' } on 400, and after it send no more offers in this run; treat any other status that is not 200/204/410 like `none` (wait 5 s); keep the retry at each poll only for a network error or a timeout. Make the `args` limit of the offer match splitArgs() (for example at most 64 texts of at most 1000 characters), or let spillable() give null for a larger part. Add tests for a 400 answer (one offer, then none) and a 500 answer (next offer after 5 s). (evidence: plan Contracts line 70 "args not a list of at most 20 texts"; splitArgs() in check-slot.mjs:210-223 gives up to 20 paths plus all options; plan Context line 38)

SHOULD FIX:
1. Fix the example numbers: a full suite with no shards needs suiteBudgetOf(budget) = 8 on a budget of 10, not 10; the worker's own line gives 4 of 6 cores. Fix Goal steps 3, 4 and 6 and Context line 33, and say whether the coordinator's min(need, budget) count of 6 is accepted. (evidence: needOf()/suiteBudgetOf() in check-slot.mjs:247-259)
2. Name the return interface of startWorkerPort() (for example { ready: Promise rejecting on a listen error, close() }) so step 8 can wait for `listening` and see a listen error, and the routes test fake matches it. (evidence: plan steps 7 and 8)
3. Delete a left remote.json by the pid rule in every case where no worker port listens (bad bind, listen error), not only when there is no bind; optionally let remoteOf() also check that the pid is alive. (evidence: plan step 8)
4. Use one spillable() signature (spillable(root, args)) in steps 2, 2b and 4. (evidence: plan steps 2b and 4)
5. Say that the book keeps the worker's `cut` value, and say what the worker does on a 413 answer to done. (evidence: plan steps 6 and 11)
6. Keep the ids of dropped and cancelled reservations for 10 min in the book, so a 410 `expired` is certain. (evidence: plan step 6)
7. Add env time hooks to the wrapper for the confirm window, the offer gap and the 30 s null limit (as CHECK_SLOT_HEARTBEAT_MS does), and add a test for the 30 s null rule. (evidence: check-slot.mjs:70-73)
8. Name --budget as taken early from parent plan item 3, with its reason. (evidence: .plans/20261213-231135-test-workers-parent.md line 30)
9. In checklist.md, change the description of the check-slot row too (it reads remote.json and calls the local dashboard), not only its file list. (evidence: skills/bootstrap-project/references/checklist.md:22)
10. In step 13, add the Test workers line of docs/roadmap.md when it is missing on the base branch (today it is only an uncommitted change in the main checkout). (evidence: docs/roadmap.md:44, git diff HEAD)
11. Set workers.json to mode 0600 at each start, not only when the token is added. (evidence: plan step 8)

ADD THESE EDGE CASES:
- The dashboard starts at login before Tailscale has its address: check again every 30 s, or document that the owner restarts.
- Two worker processes with the same --name end each other's long poll: document it, or refuse the second one.
- Lost confirm answers and a lost cancel make the job run on both computers; the local result counts (accepted).

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.
