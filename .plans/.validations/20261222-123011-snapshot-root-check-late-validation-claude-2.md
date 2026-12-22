**Validation round:** 2

## Plan validation: 20261222-123011-snapshot-root-check-late.md

**Verdict:** APPROVE WITH CHANGES

Checked against `origin/main` (the working tree has another chat's edits in `routes.mjs` and `routes-test-workers.test.mjs`).

### Blocking issues
- [Verify steps / tests] The `unref()` on the two timers that an offer waits on makes the plan's own "git held" tests stop before they end — plan step 4 ("`unref()` both timers"), step 7 ("a race with an `unref()`ed timer"); `apps/dashboard/features/test-workers/routes.mjs:391` (origin/main; the expire timer is already `unref()`ed), `:469` (the race timer of today is not) — In these tests git waits for a plain promise, so there is no child process; `build()` opens no port (its `conf` has no `bind`, `routes-snapshot.test.mjs:44-63`). An unref'd wait timer then leaves nothing that keeps the process alive: the event loop ends, and `node:test` cancels the test ("Promise resolution is still pending but the event loop has already resolved"). This hits the late check, the default wait, the late lookup, the check that never ends and the ahead test. Found by reading and from the known behaviour of `node:test`; not run. Running the late-check test once with the unref'd timer would prove it — Fix: keep the two timers an offer waits on (the lookup wait of step 7, the root wait of step 4) ref'd, and only clear them, as `goodRoot()` does today. They live at most 1 s. Only the `rootLimitMs` timer can be `unref()`ed.

### Non-blocking concerns
- [Tests] Tests that need a 200 from one offer with a small `rootCheckMs` depend on the speed of the computer — the wait now includes the real `git remote get-url` of the project lookup (step 7), so on a loaded computer the ahead test and the "never ends" test can get the 204 of a late lookup. The plan promises "no result depends on the speed of the computer" — Suggestion: first repeat a clean offer until it is not 204 (the origin is then kept 5 min), then send the tested offer; in the "never ends" test, repeat the offer until it is not 204.
- [Tests] The ahead test needs an owner's order, but `build()` gives only `{ offer, gits, close }` (`routes-snapshot.test.mjs:71`), and `testWorkersRoutes()` calls `book.setRank()` at build (`routes.mjs:322`), which replaces an order set before — Suggestion: step 8 also lets `build()` give the book and `logs`; the test calls `setRank()` after the build.
- [Docs] The sentence of step 11 is not true for an `ahead` offer: after a 204 the wrapper ends its ahead offers and the part joins the line (`.claude/scripts/check-slot.mjs:974-978`, `contracts.md:114`). A late project lookup gives an ahead offer 204 — Suggestion: say that an offer of a waiting part goes again after the gap, and that a 204 to an `ahead` offer ends these offers as before.

### Edge cases the plan should address
- A project whose origin lookup fails or hangs — a `null` origin is now looked up again every 30 s, one project after the other. A hanging project before the right one in the registry can hold offers at 204 for up to 10 s in each such period. State that this is accepted (today one hang can take 60 s), or look up the origins at the same time.

### Effect on the existing tests
- `routes-test-workers.test.mjs` and `routes-rank.test.mjs`: no break found. The early `book.job()` keeps the 410 of an ended id, the 202 of a queued id and the 200 of a held id; an unknown id stores nothing. The mocked clocks mock only `Date`, so the wait timers still work. The score read count stays 1, because `match()` reads the score only when a job is queued and the read is kept 1 s.
- `book.test.mjs`: its patch specs have no `snapshot` and no `stay`, so the exact note lists get no new event.
- `book-snapshot.test.mjs`: its book has no `note`; the answers of the book do not change.
- `routes-snapshot.test.mjs`: only the slow-git test (line 229) contradicts the new behaviour, and step 8 rewrites it. The kept bad results do not mix, because each `build()` has its own Maps.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no new endpoint; the 400 and 204 tests exist)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (all real and allowed by `.claude/settings.json`, no deny match; the snapshot file cannot pass with the unref'd wait timers)
- [x] Release note step present (`fixed`, `internal` and `test-workers` are valid values)

Not verified: the measured times and the `12:18` jobs in Context (one-time measurements of the author).

```
Update the plan at .plans/20261222-123011-snapshot-root-check-late.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In steps 4 and 7, do not unref() the timer that an offer waits on (the root wait and the project lookup wait, both until start + rootCheckMs); only clear it. Only the rootLimitMs timer may be unref()ed. With git held by a promise nothing else keeps the test process alive, so node:test cancels the tests. (evidence: apps/dashboard/features/test-workers/routes.mjs:391 and :469 on origin/main, routes-snapshot.test.mjs:44-63)

SHOULD FIX:
1. In Unit tests, warm the origin lookup first (repeat a clean offer until it is not 204) in the ahead test and the "never ends" test, and repeat the offer of the "never ends" test until it is not 204. (evidence: step 7 puts the lookup inside rootCheckMs)
2. In step 8, let build() also give the book and logs, and say that the ahead test calls setRank() after the build. (evidence: routes-snapshot.test.mjs:71, routes.mjs:322)
3. In step 11, limit "offers again after the gap" to the offers of a waiting part; a 204 to an ahead offer ends these offers and the part joins the line. (evidence: .claude/scripts/check-slot.mjs:974-978)

ADD THESE EDGE CASES:
- A project whose origin lookup hangs is tried again every 30 s and can hold offers at 204 for up to 10 s: accept it in the plan, or look up the origins at the same time.

Do not change anything the validation did not flag.
```
