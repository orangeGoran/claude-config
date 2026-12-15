**Validation round:** 1

## Plan validation: 20261215-143707-test-workers-lost-first-job.md

**Verdict:** APPROVE WITH CHANGES

The symbols, signatures and timing values in the plan match the code. `hand()`, `expire()`, `beat()`, `done()`, `confirm()`, `cancel()`, `job()`, `workers()` and `HOLDS` are in `book.mjs`. `alive()` and `pollMs = 50000` are in `worker-port.mjs:60,70`. `pollTimeoutMs = 70000` and `backoffMs [5000, 30000]` are in `worker.mjs:206`. `EXPIRE_MS = 5000` is in `routes.mjs:22`. `HTTP_TIMEOUT_MS = 2000` and the 404 → lost mapping are in `check-slot-remote.mjs:17,181`. The lost line is in `check-slot.mjs:1305`. Three problems block the run:

1. A late beat of a re-queued job breaks the exact case that the dedupe decision is for.
2. The conflicts section gives wrong merge guidance for #311 and #297.
3. The contract file of the wrapper's messages is not updated.

### Blocking issues

- [Edge cases / state machine] A late beat or done of a job that went back to `waiting` still gets 410. The worker then kills a job that it really got. Evidence: `book.mjs:162` (`if (j.state !== 'run') return 'gone';`), `book.mjs:173` (the same check in `done()`), `worker.mjs:287` (`if (r.status === 410 || r.status === 404) stopJob(j);`). Plan Step 2 makes only a `handed` job a receipt, and Step 3 moves a handed job to `waiting` after 15 s.
  - What goes wrong: this is the case named in the decision "The worker ignores a job id that it runs already … when the first copy arrived and only its beats failed". The first beat is in flight; its request timeout is 30 s, `worker.mjs:219`. The beat lands at T+16 s, when the job is `waiting` again. The book answers `gone` → 410, and the worker stops the running test. Then one of two things happens. If the second hand arrives while the first run still cleans up, the worker ignores it (`jobs.has`); the book has hands = 2, gets no beat, and makes the job lost with `not received`, although the worker was fine. If the second hand arrives after the cleanup, the part runs twice.
  - Fix: in `beat()` and `done()`, treat a `waiting` job with `hands >= 1` as a receipt, the same as `handed`: it becomes `run`, gives `ok`, and calls `note('received')`. Add a book test: hand, tick 15 s (the job is back in `waiting`), then a beat → `ok`, the job is `run`, and a later `wait()` does not hand it again.
- [Conflicts section accuracy] The #311 item says "its `queued` state and this plan's `handed` state must both be in `HOLDS` after the merge". That is wrong. Plan #311 says that `queued` is not in `HOLDS`: ".plans/20261215-124858-test-workers-offer-queue.md:107: Add the state `queued` (not in `HOLDS`: it holds no cores; a queued job has no `worker`)". If `/merge-parent` follows this plan, queued jobs hold cores that do not exist, and `workers()` counts them. Fix: write "`handed` goes into `HOLDS`; #311's `queued` stays out of `HOLDS`. `match()` of #311 also runs at the end of `expire()`, after this plan's `not received` path frees the cores."
- [Conflicts section accuracy] The #297 item says that #297 changes `offer()` with "no overlap with this plan's lines, but the same function body is near `hand()`". That is wrong. Evidence: `.plans/20261215-132248-test-workers-linux-pc.md:87` ("the OS check again in hand(); confirm() keeps a lost job lost; wait() tries every waiting job") and `:118`. In `hand()`, #297 ends the job as `lost` on an OS mismatch, changes the waiting fallback of `confirm()`, and changes the hand-out loop of `wait()`. This plan rewrites `hand()` (Step 1) and `confirm()` (Step 2), so the overlap is direct. The new `lost` path of #297 also needs a reason from this plan's list. Fix:
  - Name `hand()`, `confirm()` and `wait()` as overlaps with #297.
  - Say which reason #297's OS-mismatch lost gets (for example a new `wrong os`, which matches `^[a-z ]{1,40}$`, or `dropped`).
  - Say that the `hands` count and `note('handed')` happen only after the OS check passes.
- [Docs / Contracts: current state only] The plan changes the wrapper's lost message and the 404 meaning, but `skills/bootstrap-project/references/contracts.md` is not in Affected files. Evidence: `contracts.md:115` lists the message `part <i>/<n>: worker <name> lost; in line again`, and `contracts.md:113` describes the `lost` / 404 / no-answer paths. `routes.mjs:3` names this file as the guide of the feature. After the change, the contract file describes old behaviour, which breaks "Docs: current state only". Fix: add `contracts.md` ("Test line": the lost line with `(<reason>)`, the reasons list, the `handed` job state) to Affected files and to Step 15.

### Non-blocking concerns

- [Root cause / scope claim] The claim "the fix covers chain 1 and 2" is only partly true.
  - Evidence: the wrapper gives null after 2 s with no headers (`check-slot-remote.mjs:17,180`), and it calls a part lost after `CHECK_SLOT_LOST_MS` of nulls (`check-slot.mjs:1235,1291-1293`), then cancels it (`:1299`).
  - So a dashboard stall of 30 s or more still makes the wrapper print `lost (no answer)` and run the part locally, whatever the stall-aware book does. The stall-aware book helps only for stalls of about 20–30 s: a running job's last beat can be 10 s old, and `BEAT_MS` is 30 s.
  - The plan cites stalls of 89 s and 360 s. I did not verify them: I did not read `server.log`.
  - Suggestion: either write "chain 2: covered for stalls shorter than `CHECK_SLOT_LOST_MS`; longer stalls are named by `no answer`", or raise the wrapper's default lost window. The owner should take the second option, because it changes the template for every project.
- [Breaking changes / Tests] These existing asserts break, but the plan does not name them:
  - `book.test.mjs:36` expects `'run'` after confirm; it becomes `handed`.
  - The `running()` helper at `book.test.mjs:101-109` sends no beat. So in the test at `:111-123`, the first `tick(20_000)` moves the job back to `waiting`, and `beat()` at `:114` gives `gone`. Also, `:118` `deepEqual(..., { state: 'lost', worker: 'mini' })` gets the new `reason`.
  - `routes-test-workers.test.mjs:266` expects `'run'`.
  - `test/check-slot-remote.test.mjs:199` (404) and `:346` (no answer) get the reason text. The plan only says "3 asserts".
  - Suggestion: list each one with its new expectation. `running()` gets one beat after the hand, so the "no beat for 30 s" test keeps its meaning.
- [Timing argument] The formula 55 + 5 − 15 = 45 s covers the case where the worker has no live poll when the job goes back to `waiting`. It does not cover the case where the worker polls again during the 15 s receipt window (for example its socket reset at once, so it polled again after its 5 s back-off).
  - In that case the job goes back to `waiting` while a live poll exists. Step 3 does not hand it to that poll, so it waits until the poll ends: up to `pollMs` = 50 s (`worker-port.mjs:72`). This is still inside `WAITING_MS`, but up to 50 s are lost with a free poll.
  - Suggestion: in `expire()`, after the job goes back to `waiting`, call `hand(j)` when the worker has a live poll, as `confirm()` does at `book.mjs:146`. Add this case to the timing text.
- [Edge case / Step 3 wording] "`cancel()` sets `j.reason = 'cancelled'`" must apply only to a held job. The wrapper calls `cancelJob()` after every lost read (`check-slot.mjs:1299`). If the reason is set unconditionally, `no beat` / `not received` is overwritten with `cancelled` for a later read.
  - Also set `j.reason` before `end()`, so that `note()` (called in `end()`) carries the reason.
- [Tests / Harness] The fake coordinator of `worker.test.mjs` always answers `/worker/next`: the job, or a 204 after 30 ms (`worker.test.mjs:94`). The test "a poll that the fake coordinator never answers, with `pollTimeoutMs: 300`" needs a new "hang" mode in `next()`. Name it in Step 11.
  - This test also passes with the old code (it passes the option explicitly). Only the timing-rule test fails without the fix, and that is fine.
- [Tests / coupling] The timing-rule test in `apps/test-worker/test/worker.test.mjs` imports `RECEIPT_MS` and `WAITING_MS` from `apps/dashboard/features/test-workers/book.mjs`. That is a cross-app import of a feature file. `apps/dashboard/test/features.test.mjs:229` scans only `apps/dashboard`, so no test fails. But the spirit of the rule "Code outside a feature folder does not import the feature" (apps/dashboard/AGENTS.md) argues for the opposite direction: `book.test.mjs` imports `POLL_TIMEOUT_MS` from `worker.mjs`. The `5000` in the formula is typed by hand; export the back-off default or name it in a comment.
- [Context] "Parent plan sections: … Plans (items 1–6)": the parent plan now has item 7, this plan (uncommitted change in `.plans/20261213-231135-test-workers-parent.md:37`). Trivial.

### Edge cases the plan should address

- A beat or done that arrives just after the 15 s receipt window, while the job is `waiting` again (blocking item 1). The worker must not be told 410 for a job it really runs.
- A second hand that arrives after the first run's `jobs.delete()` (`worker.mjs:363`) but before the book saw its done. Today the dedupe misses it, and the part runs twice. With the blocking fix this cannot happen through a late beat, but say so.
- Laptop sleep: with `stallMs` on, a wake after hours adds the whole gap to every held job. The jobs then live up to 30 s (beat) or 60 s (waiting) after the wake, before they are lost. That is acceptable, but name it in the docs.
- `KEEP_MS` of ended jobs is not shifted by the stall rule. That is correct (the wrapper may already have read the end), but state it.
- `confirm()` of a job lost as `not received` or `no poll` after a hand: `j.beat` is defined, so `book.mjs:152` gives `'given'`, not null. Check that this is the wanted answer for a confirm that was retried.
- The OS-mismatch lost of #297 in `hand()` (conflict): give it a reason, and do not count it as a hand.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done): existing test asserts are not listed one by one, and `contracts.md` is missing
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no new endpoint; changed answers are covered)
- [x] Restart after dashboard changes respected (Open items: `npm run restart`, worker restart)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected (template change limited to the lost line text and the 404 reason)
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [ ] Docs: current state only respected (`contracts.md:113,115` stays old)
- [x] Contracts respected (no shared contract source)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` at `.claude/settings.json:38`, `Bash(grep *)` at `:25`; no deny rule matches; `grep -n "handed"` and `grep -n "lost ("` fail on today's files)

```
Update the plan at .plans/20261215-143707-test-workers-lost-first-job.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make a beat or a done of a `waiting` job that was handed before (hands >= 1) a receipt, the same as a `handed` job: the job becomes `run`, the answer is `ok`, and note('received') is called. Otherwise a late first beat (in flight up to 30 s) gets 410 and the worker stops a job it really runs; the second hand is then ignored by the dedupe and the job ends `not received`. Add a book test: hand, tick 15 s (back in waiting), beat → ok and state run, and the next wait() does not hand it again. (evidence: apps/dashboard/features/test-workers/book.mjs:162, :173; apps/test-worker/worker.mjs:219, :287)
2. Correct the #311 conflict item: `queued` of #311 is NOT in HOLDS (it holds no cores); only `handed` goes into HOLDS. Note that #311's match() at the end of expire() runs after this plan's `not received` path. (evidence: .plans/20261215-124858-test-workers-offer-queue.md:107)
3. Correct the #297 conflict item: #297 changes hand() (an OS check that ends the job as lost), confirm() (keeps a lost job lost) and wait() (tries every waiting job), so it overlaps this plan's Steps 1 and 2 directly. Say which lost reason the OS-mismatch path gets (for example `wrong os`, which matches ^[a-z ]{1,40}$), and that hands and note('handed') count only after the OS check passes. (evidence: .plans/20261215-132248-test-workers-linux-pc.md:87, :118)
4. Add skills/bootstrap-project/references/contracts.md to Affected files and to Step 15: the lost message with `(<reason>)`, the reasons list and the `handed` job state in "Test line". (evidence: skills/bootstrap-project/references/contracts.md:113, :115)

SHOULD FIX:
1. Change "the fix covers chain 1 and 2" to say that chain 2 is covered only for stalls shorter than CHECK_SLOT_LOST_MS (30 s): the wrapper still prints `lost (no answer)` and cancels after 30 s of null reads. Or put a longer wrapper lost window as a question for the owner. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:1235, :1291-1299; check-slot-remote.mjs:17)
2. List the existing asserts that change: book.test.mjs:36 ('run' → 'handed'); the running() helper at book.test.mjs:101-109 gets one beat after the hand, so the test at :111-123 keeps its meaning, and :118 gets reason 'no beat'; routes-test-workers.test.mjs:266 ('run' → 'handed'); test/check-slot-remote.test.mjs:199 (→ `lost (dashboard restarted)`) and :346 (→ `lost (no answer)`).
3. In expire(), after a handed job goes back to waiting, call hand(j) when the worker has a live poll (as confirm() does at book.mjs:146), and extend the timing text to the case where the worker polled again inside the 15 s window (today it would wait up to pollMs = 50 s, worker-port.mjs:72).
4. In Step 3, set `j.reason = 'cancelled'` only when cancel() ends a held job (the wrapper cancels after every lost read, check-slot.mjs:1299), and set j.reason before end() so note() carries it.
5. In Step 11, name the new "never answer" mode of the fake coordinator's next() (today it always answers within 30 ms, apps/test-worker/test/worker.test.mjs:94).
6. Prefer the timing-rule test in book.test.mjs importing POLL_TIMEOUT_MS from worker.mjs (or keep it, and name the cross-app import); do not type the 5000 back-off by hand.
7. Context: the parent plan now has item 7 (this plan); write "items 1–7".

ADD THESE EDGE CASES:
- A beat or done that arrives just after the 15 s receipt window, while the job is waiting again.
- A second hand that arrives after the first run's jobs.delete() but before the book saw its done.
- The laptop sleeps for hours with stallMs on: the held jobs live up to 30 s or 60 s after the wake.
- KEEP_MS of ended jobs is not shifted by the stall rule.
- A retried confirm() of a job that is lost after a hand gives 'given' (book.mjs:152), not null.
- The OS-mismatch lost of #297 inside hand() gets a reason and does not count as a hand.

Do not change anything the validation did not flag.
```
