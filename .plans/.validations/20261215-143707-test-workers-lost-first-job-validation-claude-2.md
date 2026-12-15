**Validation round:** 2

## Plan validation: 20261215-143707-test-workers-lost-first-job.md

**Verdict:** APPROVE WITH CHANGES

All the round-1 fixes that the decision log accepted are in the plan, and they are correct:

- **Late receipt:** the decision "A late receipt counts", Step 2, and the book test "A late receipt …".
- **Immediate re-hand to a newer live poll:** Step 3 (`hand(j)` in `expire()`), and the book test "… while the worker already has a newer live poll …".
- **Cancel keeps an ended job's reason:** Step 3 ("`cancel()` sets `j.reason = 'cancelled'` only for a held job … Every path sets `j.reason` before `end()`"), and the book test "A cancel after the job ended `lost` keeps the reason".
- **contracts.md:** Step 15, Affected files and Breaking changes. The quoted items exist at `skills/bootstrap-project/references/contracts.md:113` and `:115`.
- **Timing rule:** the timing-rule test is in `book.test.mjs`, and it imports `POLL_TIMEOUT_MS` from `apps/test-worker/worker.mjs`. The `main()` of `worker.mjs:460` is guarded by `import.meta.url`, so the import has no side effect.
- **Conflict notes:** the notes for #297 and #311 now match `.plans/20261215-132248-test-workers-linux-pc.md:87,118` and `.plans/20261215-124858-test-workers-offer-queue.md:107-112`.

I checked the state machine again against `book.mjs`, `worker-port.mjs`, `worker.mjs` and `spillStep()`. I found one test bullet that contradicts itself and cannot pass. I also found one smaller race in `wait()` that the new re-hand creates.

### Blocking issues

- [Tests / state machine] The `note` order test contradicts itself. Plan, Tests, book bullet 12: "`note` gets `handed`, `received`, `again`, `lost` (with the reason) and `done` (with the code) in order for a job that is handed twice and then done."
  - Under the plan's own rules, no job can produce this order:
    - `again` comes only from a `handed` job that is not received (Step 3). After `received`, the job is `run` and never goes back to the queue.
    - `lost` and `done` cannot both happen: `done()` of a lost job gives `gone` (`book.mjs:173`, which the plan keeps).
  - So an implementer cannot write this test as specified, and must guess which sequence was meant.
  - Fix: split it into two sequences:
    - Handed twice, then done: `handed` (hands 1) → `again` → `handed` (hands 2) → `received` → `done` (code).
    - Handed twice and never received: `handed`, `again`, `handed`, `lost` with `reason: 'not received'`.

### Non-blocking concerns

- [State machine / race] `wait()` runs `expire()` before it replaces the old poll (`book.mjs:110-117`). With Step 3, `expire()` can now hand a re-queued job "at once to the worker's live poll". When that `expire()` runs inside `wait()`, the "live poll" is the previous request of the same worker.
  - A worker has only one poll in flight (`ask()` loop, `worker.mjs:378-402`), so it never reads the previous request again.
  - When that request still looks alive (`alive()` at `worker-port.mjs:70`: half-open, or its `close` event is not processed yet), the job uses a hand on a dead poll. The job ends `not received` sooner, although the worker's new poll is right there.
  - This needs the 15 s mark to pass exactly inside a `wait()` call, so it is rare. The fix costs one line.
  - Suggestion: in `wait()`, end the old poll with null before `expire()`. Or skip the re-hand when `expire()` runs from `wait()` (the hand-out at `book.mjs:119-120` then gives the job to the new poll). Add one book test: a handed job, tick 15 s, then `wait()` → the new poll gets the job (hands 2), and the old poll gets null.
- [Tests] "`POLL_TIMEOUT_MS` is 55000 and is the default of `pollTimeoutMs`" (worker bullet 5). Today a test cannot read the default: `makeWorker()` returns `{ loop, stop, runJob, jobs, request }` (`worker.mjs:411`). A test with the real 55 s default is too slow. Suggestion: say how the test proves the default. For example, `makeWorker()` returns its `pollTimeoutMs`, or `ask()` reads `POLL_TIMEOUT_MS` through the parameter default and the test checks only the export.
- [Tests / timing] The timing rule still types the 5000 back-off by hand (`POLL_TIMEOUT_MS + 5000 - RECEIPT_MS < WAITING_MS`). Round 1, should-fix 6, asked to stop that. Today the default is `backoffMs = [5000, 30000]` (`worker.mjs:206`). Suggestion: export `BACKOFF_MS` from `worker.mjs` and use `BACKOFF_MS[0]` in the test.
- [Tests] Breaking changes names the test "no beat for 30 s …" and the `running()` helper. It does not say that `book.test.mjs:118` `deepEqual(..., { state: 'lost', worker: 'mini' })` gets `reason: 'no beat'`. The implementer will see it fail. Name it for completeness.
- [Step 3 / note] `note` runs inside `expire()` and `end()`. A `note` that throws (a broken log stream) would leave a job half-changed (state set, other jobs not checked). Suggestion: call `note` in a `try`/`catch` in the book. The book stays pure, and a log error never changes job states.
- [Step 10] "`stopped` when the job ends with `j.stopped` by `stop()`". `stopJob()` (`worker.mjs:254`) sets the same `j.stopped` for a 410 beat and for `stop()`. Say which flag tells them apart, so that a 410 prints only the `lost (…)` line and not also `stopped`.
- [Public repo] The Goal quotes the real host name `Gorans-Mac-mini` twice (wrapper lines of #316). The plan goes to the public repo. It is not a secret, but it is a personal name. Suggestion: write `<mini host>`, or keep only the facts.
- [Context] "Plans (items 1–6)": the parent plan now has item 7, this plan (`.plans/20261213-231135-test-workers-parent.md:37`). Round 1 raised this (should-fix 7). The decision log neither accepts nor rejects it. Trivial.

### Edge cases the plan should address

- After the worker's 55 s poll timeout, the next poll can also fail (a Tailscale path that is still changing). The worker then naps 10 s, 20 s, up to 30 s (`worker.mjs:400-401`). The timing formula uses only the first 5 s nap. A re-queued job can then end `no poll` at 60 s. This is acceptable, but name it in the timing text: the reason `no poll` tells this case apart.
- A retried `confirm()` of a job that ended `not received` or `no poll` gives `'given'`, not null, because `hand()` set `j.beat` (`book.mjs:152`). The wrapper then reads `lost` and runs the part locally, which is correct. One line in Step 2 or 3 prevents a "fix" in the run.
- `last` of the stall rule needs a start value (`now()` at `makeBook()`). Without it, the first `expire()` computes `t - undefined` = NaN, so the comparison is false, which is safe. Say it, so that the implementer does not start at 0, which would shift every job on the first call.
- #311 merge: `queued` jobs keep their own `alive` clock (QUEUE_MS). The stall shift of Step 5 does not cover them. A stall of 60 s or more then drops queued entries. Name `alive` of `queued` in the #311 conflict note, so that `/merge-parent` adds it to the shift.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (`hand()`, `expire()`, `beat()`, `done()`, `confirm()`, `cancel()`, `job()`, `HOLDS` in `book.mjs`; `alive()` and `pollMs = 50000` at `worker-port.mjs:60,70`; `pollTimeoutMs = 70000` and `backoffMs` at `worker.mjs:206`; `EXPIRE_MS` at `routes.mjs:22`; the lost line at `check-slot.mjs:1305`; 404 → lost at `check-slot-remote.mjs:181`; the 3 asserts at `test/check-slot-remote.test.mjs:185,199,346`; the "A lost worker" and "The worker command" items at `docs/plans-dashboard.md:230,232`)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done; `worker-port.test.mjs:114-143` still passes: a beat or done of a `handed` job gives 200; `book.test.mjs:118` should be named)
- [x] Wiring & registration matches the code (no new wiring; `testWorkersRoutes()` default `book` at `routes.mjs:112`)
- [x] Scope stays inside the goal; no open decision is taken silently (parent Open decisions at `:39-45` untouched)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no new endpoint; the changed answers are covered; the note-order bullet must be fixed)
- [x] Restart after dashboard changes respected (Open items and Step 18)
- [x] No npm dependencies respected
- [ ] Public repo: no private data respected (a personal host name in the Goal; not a secret, non-blocking)
- [x] Global rules affect every project respected (template change limited to the lost line and the 404 reason)
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected (`docs/plans-dashboard.md` and `contracts.md` in the steps)
- [x] Contracts respected (no shared contract source)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` at `.claude/settings.json:38`, `Bash(grep *)` at `:25`; no deny rule matches; the test rows go through `check-slot.mjs`)

```
Update the plan at .plans/20261215-143707-test-workers-lost-first-job.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Rewrite the book test bullet "note gets handed, received, again, lost (with the reason) and done (with the code) in order for a job that is handed twice and then done". That order cannot happen: `again` comes only from a handed job that was not received, and a lost job cannot be done (book.mjs:173 gives gone). Write two sequences: (a) handed (hands 1) → again → handed (hands 2) → received → done (code); (b) handed → again → handed → lost with reason 'not received'. (evidence: plan Tests, book bullet 12; apps/dashboard/features/test-workers/book.mjs:173)

SHOULD FIX:
1. In wait(), end the old poll with null before expire() runs. Or skip the immediate re-hand of Step 3 when expire() runs from wait(). Otherwise the re-hand can go into the worker's previous, unread request; the worker has one poll in flight. Add a book test: a handed job, tick 15 s, then wait() → the new poll gets the job (hands 2) and the old poll gets null. (evidence: book.mjs:110-120; worker-port.mjs:70; worker.mjs:378-402)
2. Say how the worker test proves that POLL_TIMEOUT_MS is the default of pollTimeoutMs. makeWorker() does not return its options today (worker.mjs:411). (evidence: apps/test-worker/worker.mjs:206, :411)
3. Export the worker's first back-off (for example BACKOFF_MS) and use it in the timing-rule test instead of a typed 5000. (evidence: apps/test-worker/worker.mjs:206)
4. In Breaking changes, name book.test.mjs:118 (the lost deepEqual gets reason 'no beat').
5. Call note() inside a try/catch in the book, so that a log error never leaves a job half-changed inside expire() or end().
6. In Step 10, say how the worker tells a 410 stop apart from stop(), so that a 410 logs only `lost (…)` and not also `stopped`. (evidence: worker.mjs:254-257, :287)
7. Replace the real host name `Gorans-Mac-mini` in the Goal with a placeholder (public repo).
8. Context: write "Plans (items 1–7)". (evidence: .plans/20261213-231135-test-workers-parent.md:37)

ADD THESE EDGE CASES:
- After the 55 s timeout, the next poll can fail again, and the worker naps 10 s to 30 s (worker.mjs:400-401). A re-queued job can then end `no poll`; name it in the timing text.
- A retried confirm() of a job that ended `not received` or `no poll` gives 'given' (book.mjs:152). The wrapper then reads lost; this is correct, so keep it.
- The stall rule's `last` starts at now() in makeBook(), not at 0.
- #311 merge: the `alive` clock of queued jobs needs the same stall shift; name it in the #311 conflict note.

Do not change anything the validation did not flag.
```
