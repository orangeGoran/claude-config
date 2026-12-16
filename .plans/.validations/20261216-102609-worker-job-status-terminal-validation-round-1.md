# Validation round 1: 20261216-102609-worker-job-status-terminal.md

- Claude (plan-validator): ON — APPROVE WITH CHANGES (`-validation-claude-1.md`)
- Codex (validate-plan): ON — NEEDS REWORK (`-validation-codex-1.md`)
- Regressions from the previous round: none (first round)

## Findings

| # | Raised by | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude (blocking) | The first worker test uses a 3-shard commit with `parts: 1`: check-slot buffers the parts, so no live counts (worker.mjs `job.parts > 1` rule; check-slot.mjs `runPart()` `n > 1`) | VALID | Test uses `job(shas.red, { part: 1, parts: 3 })` |
| F2 | Claude + Codex (blocking) | A tick waiting on `ps` can print after the summary or read a replaced `j.child` | VALID | `st.ended`, capture child and phase before the wait, drop stale results; delayed-`ps` test |
| F3 | Codex (blocking), Claude (should fix) | `st.outcome` set before the lost/stopped checks and without `not sent` | VALID | Outcome set where the job line is said; lost paths set `lost`; tests for 410 and not sent |
| F4 | Codex (blocking) | `countsOf()` switches all values to totals when only `pass` is there | VALID | Each total on its own; partial totals test |
| F5 | Codex (blocking), Claude (should fix) | `readFrom()` drops bytes over 1 MB; `p.rest` not reset | VALID | Sequential chunk reads through `drain()`; test of 2.5 × max |
| F6 | Codex (edge case) | A UTF-8 character split between reads | VALID | `StringDecoder` in the progress state; split `✔` test |
| F7 | Claude (should fix) | The buffered-output decision names only `one` runs | VALID | Decision names `full`/`e2e` jobs with `parts: 1` on a sharded suite |
| F8 | Claude (should fix) | `inSummary` never resets; only the last totals block counts | VALID | Reset at a `[check-slot] ` line; totals add up; two-block test |
| F9 | Claude (should fix) | After a refusal the step line comes after the refused line | VALID | `mark('done')` at the start of `finish()`; order test after a failed install |
| F10 | Claude (should fix) | A failed rename in `fileLog()` can skip the append | VALID | Separate try blocks; test with `.1` as a folder |
| F11 | Claude (should fix) | The real `psList()` test is not in the test list | VALID | Test added |
| F12 | Claude (should fix) | The command test sends SIGTERM at the done call, before the 200 | VALID | Waits for the summary line in `worker.log` |
| F13 | Claude (should fix) | `ps -ww`; a missing `ps` | VALID | `-ww` added; a missing `ps` gives `cpu - · mem -` |
| F14 | Claude (should fix) | `worker-speed-score` plan also changes `makeWorker()` and `main()` | VALID | Merge note in Context |
| F15 | Codex (non-blocking) | Token-file errors after the lock do not go to the file | VALID | `out` made right after the lock and used for every later line |

Only Claude found F1, F7, F8, F9 to F14. Only Codex found F4 and F6.

## Validation response

All 15 findings are valid and applied to the plan: Decisions taken for the owner (F2, F3, F5, F6, F7, F8, F13), Context (F14), Steps 1, 2, 6, 7, 8, 9 (F2–F6, F8–F10, F13, F15), Affected files (warm-folders tests), Tests (F1–F6, F8–F12). No owner decision needed.
