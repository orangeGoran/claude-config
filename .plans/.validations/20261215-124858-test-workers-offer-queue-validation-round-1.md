# Validation round 1: 20261215-124858-test-workers-offer-queue.md

- Claude: ON (APPROVE WITH CHANGES) — `20261215-124858-test-workers-offer-queue-validation-claude-1.md`
- Codex: ON (NEEDS REWORK) — `20261215-124858-test-workers-offer-queue-validation-codex-1.md`
- Regressions: 0 (first round of the run, no diff)
- Raised before: 0

## Findings

| # | Validator | Finding | Verdict | Evidence / action |
| --- | --- | --- | --- | --- |
| F1 | Codex B1, Claude S1 | A queued part's local ticket is never read: the start scan reads only `wait` parts | VALID | template `check-slot.mjs:1362-1363`. Step 5 now reads the ticket of a `queued` part: `run` → cancel, local start; gone → cancel, gone path. |
| F2 | Codex B2 | A new offer reserves "as today" before the queue: it can take cores before an older queued part that fits | PARTIALLY VALID | `book.mjs:125-139`. In practice `match()` runs at every change of free cores, but the rule must hold by design. Step 2: a new id joins the end of the queue, then the same `match()` runs. FIFO test added. |
| F3 | Codex B3, Claude B3 | `confirm()` of a queued id falls through to `given`; `cancel()` ends only `HOLDS` states | VALID | `book.mjs:153`, `:192`. Step 2 and Contracts: confirm → null (410), cancel → `cancelled`. Tests added. |
| F4 | Codex B4, Claude S6 | An old wrapper does not cancel a queued id and can offer another part: an orphan entry | PARTIALLY VALID | template `check-slot.mjs:1312,1323`. The orphan is real and bounded (one 10 s reservation). Documented in Breaking changes, Decisions and the docs step. "Test with the actual old wrapper" is rejected: no plan-1 wrapper is in the tree after the change (Claude B2); the routes call-sequence test covers it. |
| F5 | Codex B5, Claude B1 | Missing Reference implementation, Wiring & registration, Harness constraints | VALID | `skill-1-plan` template; plan 1 has them. Added. Tests split into Unit / End-to-end / Harness constraints. |
| F6 | Claude B2 | The "old-style flow with the plan-1 copy" test has no plan-1 wrapper to run | VALID | `test/check-slot-remote.test.mjs:20` runs the template. Replaced with a routes call-sequence test (real book) and a 503 wrapper test. |
| F7 | Codex N1 | Expiry is not at an exact instant (timer every 5 s) | VALID | `routes.mjs:22,156`. Goal example step 7 says "at the first expiry check after". |
| F8 | Codex N2, Claude S1 | `p.id` does not exist; the code uses `p.job` / `idOf(p)` | VALID | template `check-slot.mjs:1252,1342`. Step 5 uses `p.job`. |
| F9 | Claude S1 | Step 5 does not name `LIVE`, the one-offer guard, `cancelRemote()`, and must not use `toLine()` | VALID | template `check-slot.mjs:1251,1254,1311,1350,1399`. Named in step 5; `toLine()` deviation in Reference implementation. |
| F10 | Claude S2 | Goal example step 4: the reservation happens at `done()`, not at a later poll | VALID | `apps/test-worker/worker.mjs:380-397`. Fixed. |
| F11 | Claude S3 | 15 s `QUEUE_MS` is shorter than one slow wrapper loop | VALID | `JOB_BODY_TIMEOUT_MS` 20 s, line lock 10 s. Raised to 60 s (decision recorded with reason). |
| F12 | Claude S4 | A queued part whose ticket is gone should take the gone path | VALID | Step 5. |
| F13 | Claude S5 | "Seen in the last 60 s" misses a worker in a long poll | VALID | `book.mjs:112`, `worker-port.mjs:60`. Rule is now "has a poll now or seen in the last 60 s"; test added. |
| F14 | Claude S7 | `queued()` has no reader before plan 4 | VALID | Removed; decision recorded. |
| F15 | Claude S8 | "within about 2 s" is a timing assert on a loaded machine | VALID | Replaced with order and count of offers, wide limit. |
| F16 | Claude S9 | Endpoint access row for `/api/workers/offer` | VALID | Endpoint access section added (access unchanged). |
| F17 | Claude edge, Codex edge | Starvation of a large part | VALID | Named as a limit in Decisions and the docs step. |
| F18 | Codex edge | Cancel or expiry at the same time as a match | VALID | Step 2: `match()` runs after the drops; tests: a dropped or cancelled entry is not reserved by a later poll. |
| F19 | Codex edge | A dead poll at match time | INVALID (no change) | `match()` uses the same live-poll rule as `offer()` today; a poll whose socket closed is handled by `hand()` → `alive()` at confirm (`book.mjs:73-82`): the job becomes `waiting`. |
| F20 | Codex edge, Claude edge | Dashboard restart while queued (404) | VALID | Step 5 treats 404 (`lost`) at once; wrapper test with 404 added. |
| F21 | Codex edge | Stable FIFO tie-breaker | VALID | Insertion order of the job map; test with the same clock time. |
| F22 | Codex edge | A pool error ends the run while queued | VALID | Step 5: `cancelRemote()` cancels a queued part and its ticket is released. |

Found by only one validator: F2, F21 (Codex); F6, F10, F11, F13, F14, F15, F16 (Claude).

## Validation response

```text
Round 1 of /skill-auto-validate-plan on .plans/20261215-124858-test-workers-offer-queue.md.
Accepted (applied to the plan): F1, F3, F5, F6, F7, F8, F9, F10, F11, F12, F13, F14, F15, F16, F17, F18, F20, F21, F22.
Partially accepted: F2 (new ids join the queue and the same match runs), F4 (orphan entries documented; no test with a real plan-1 wrapper, none exists in the tree).
Rejected: F19 (the live-poll rule of offer() and hand() already covers a dead poll).
Decisions taken: QUEUE_MS 60 s; "a poll now or seen in 60 s"; no queued() export.
```
