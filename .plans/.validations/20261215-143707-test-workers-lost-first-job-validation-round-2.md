# Validation round 2: 20261215-143707-test-workers-lost-first-job.md

- Claude: ON (APPROVE WITH CHANGES) — `-validation-claude-2.md`
- Codex: ON (NEEDS REWORK) — `-validation-codex-2.md`
- Regressions from round 1 edits: none (Claude confirmed each round-1 fix against the code; my diff check found none)

## Findings

| ID | Raised by | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude B, Codex B3 | The note-order test needs a lost job to emit done | VALID (done() gives gone for a lost job) | Split into two orders |
| F2 | Codex B1 | The coordinator log prints a worker-set refusal text unchecked | VALID (done() keeps any string; worker-port passes the body) | Step 7: reason not matching `^[a-z ]{1,40}$` prints `unknown`; hostile-input test |
| F3 | Codex B2 | After a long stall, a lost cancel leaves the remote copy running, and the stall shift keeps it alive | VALID | New Step 5a: reader rule (READ_MS 60 s with no job() read → lost `no reader`), tests, propagated to Decisions, Contracts, Breaking changes, Affected files, docs step |
| F4 | Claude NB1 | wait() runs expire() before it replaces the old poll; a re-hand can go into the old poll | VALID | Step 5b, test |
| F5 | Claude NB2 | The worker test cannot read the pollTimeoutMs default | VALID | Test checks the exported constants |
| F6 | Claude NB3 | The timing rule types the 5000 back-off by hand | VALID | BACKOFF_MS exported, used in the timing rule |
| F7 | Claude NB4 | The deepEqual of the no-beat test gets the reason | VALID | Breaking changes |
| F8 | Claude NB5 | note() errors can leave a job half changed | VALID | Step 5: try/catch; test |
| F9 | Claude NB6 | A 410 stop and stop() share `j.stopped` | VALID | Step 10: `j.lost` flag; test |
| F10 | Claude NB7 | The Goal names the real host name | VALID (public repo rule) | `<mini>` placeholder |
| F11 | Claude NB8 | Context says items 1–6; the parent now has 7 | VALID | Fixed |
| F12 | Claude edge | `last` must start at now(); #311 queued clocks need the stall shift | VALID | Step 5; #311 conflict note |
| F13 | Codex edge | A beat at the second receipt timeout | VALID | Test: gone, expire runs first |
| F14 | Codex NB | A 404 can also be a forgotten job, not a restart | INVALID: the book forgets only 10 min after the end (KEEP_MS) and the wrapper reads every 1 s; the owner asked for `dashboard restarted` | Reason recorded in the stall decision |
| F15 | Claude edge | Poll failures make the worker nap 10–30 s, so a re-queued job can end `no poll` | VALID as a note, no change: the reason `no poll` names it | None |

Only Codex found F2, F3, F13, F14. Only Claude found F4–F12.

## Validation response

Accepted: F1–F13, F15 (note only). Rejected: F14.

## Final edits check

- Diff of round 2 read hunk by hunk. Problem found: the new reader rule (F3) was not in the Decisions reasons list, Contracts, Breaking changes, Affected files and the docs step. Fixed in those five sections; checked again with grep: every section names `no reader` or READ_MS.
- Step numbers: the new steps are 5a and 5b, so no later step number moved; the cross-reference "Step 5a" in Decisions and Contracts points at the right step.
- Unresolved problems: none.
- Lane: full (off: pipeline.fastLane is not set), unchanged.
