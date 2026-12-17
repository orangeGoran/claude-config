# Validation round 2 — 20261216-232519-worker-job-status-page

- Claude: ON (APPROVE WITH CHANGES, 1 blocking) — `-validation-claude-2.md`
- Codex: ON (NEEDS REWORK, 3 blocking) — `-validation-codex-2.md`
- Regressions from round 1 edits: 1 — the shared 5 s sample made the test phase reuse a setup-phase sample (F1).
- Raised before: 0

## Findings

| # | Raised by | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude (blocking) + Codex (blocking) | REGRESSION: no reset of the sample time on a phase change; a discarded sample can block a fresh one; three worker tests and the job-beat test would fail | VALID | mark() sets `sampledAt = 0`; `sampledAt` is set only for a kept sample; tests for both transitions; Breaking changes names the tests; How to verify runs job-beat.test.mjs. |
| F2 | Codex (blocking) | Terminal status lines in the ring can hold an absolute test path outside the home | VALID | New pageLine() in page.mjs: the home becomes `<home>`, other absolute paths their last part; unit tests. |
| F3 | Codex (blocking) | The Browser test command has no allow rule | VALID | The Browser test is `None for the pipeline run` (the test step skips it), with the reason; the owner's check stays below it and goes under Open items. |
| F4 | Claude | The "no home path" command check cannot fail | VALID | Replaced by unit tests of pageLine(). |
| F5 | Claude | Each page read adds to `st.seq` | VALID | Step 6 says so (harmless). |
| F6 | Claude + Codex | Step order of statusTextOf() and its wiring | VALID | statusTextOf() is Step 5 (before its use); the pageState sentence moved to Step 6; Wiring lists the import. |
| F7 | Claude | No linkOpen() exception | VALID | Named under Deviations with the reason. |
| F8 | Claude | The ps call count includes the 100 ms ticks | VALID | The test counts between two marks only. |
| F9 | Claude | Docs: a second worker, and `::1` with no IPv6 loopback | VALID | Step 12 names both. |
| F10 | Codex | Recheck plan 2's merged names first | VALID (already in Context) | No change. |

Only Codex: F2, F3. Only Claude: F4, F5, F7, F8, F9.

## Validation response

All valid findings applied. No owner decision needed.

## Final edits check

Diff `-pre-round-2.md` → plan, hunk by hunk:

- The sample rule (Step 5b), the tests and Breaking changes agree: a phase change resets the time, a discarded sample sets nothing, one sample at a time.
- pageLine() is in Step 2b, Affected files, Wiring, Step 8 and the Decisions ("No path of the worker home leaves the page").
- The Browser test starts with `None for the pipeline run — …`, so the run's test step skips it; the owner part keeps its routes and checks.
- Step labels: 1, 2, 2b, 3, 4, 5, 5b, 6 … 13; "Step 2b" and "Step 9" references point at the right steps. "Same file" in Step 6 follows Step 5b (worker.mjs): correct.

Fixes made in this check: none. Unresolved problems: none.
