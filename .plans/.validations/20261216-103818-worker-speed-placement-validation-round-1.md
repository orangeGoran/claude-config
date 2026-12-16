# Validation round 1: 20261216-103818-worker-speed-placement.md

- Claude (plan-validator): ON — APPROVE WITH CHANGES (`-validation-claude-1.md`)
- Codex (validate-plan): ON — NEEDS REWORK (`-validation-codex-1.md`)
- Regressions: none (first round)

## Findings

| # | Validator | Finding | Verdict | Plan change |
| --- | --- | --- | --- | --- |
| F1 | Claude B1 | The Goal example breaks the slow-worker rule (`mini` 40 s is slower than this Mac 35 s) | VALID | This Mac scores 45 s in the example (wait 87.5 s for `pc`); test renamed; the parent example changed to 45 s too |
| F2 | Codex B1, Claude S1 | Long tests have no beats or reads, so the existing expiry ends the jobs | VALID (`book.mjs` `QUEUE_MS`, `BEAT_MS`, `READ_MS`) | Keep-alive rule for every long case; reads each 30 s, beats each 20 s |
| F3 | Codex B2, Claude S2 | `handedAt` changes on each hand, not the first | VALID (`book.mjs` `hand()`) | New `j.firstAt` set once; the stall rule moves it; retry test |
| F4 | Codex B3 | `Math.round()` can let a worker in before the minimum | VALID | `slowWait()` gives the value with no rounding; boundary test at 8571 / 8572 ms |
| F5 | Codex S1 | `changelog-validate.mjs` check missing | VALID (`changelog.d/AGENTS.md`) | Added to How to verify (also in plan 1, the sibling plan, which lacked it) |
| F6 | Codex S2 | Plan 1 not merged; recheck names | VALID (already step 1) | No change |
| F7 | Claude S3 | `branch-suite-merge-back.test.mjs` fixture uses `seen` | VALID (line 70) | Affected files, step 9, How to verify |
| F8 | Claude S4/S5 | Docs: the Spill free rule needs "not off"; the check text needs the slow-worker wait | VALID | Step 10 |
| F9 | Claude S6 | Breaking changes: the spill effect with only a slow worker | VALID | Breaking changes |
| F10 | Claude S7 | Plan 1's book case: stays or changes | VALID | It stays (no `benchV`); a test keeps it |
| F11 | Claude S8 | `here` option name clash with plan 1 | VALID | Book option renamed `hereSpeed` everywhere |
| F12 | Claude S9 | Full tie order | VALID | Stable sort, book order |
| F13 | Claude S10 | `hereMs <= 0` | VALID | No score; test |
| F14 | Claude edge cases | New id restarts the wait; patch window; local runs keep no time; an older waiting part must not block a younger one | VALID | Decisions, docs step 10, a test for the younger part (patch windows count from the reservation in `reserveLimit()`, no change needed) |

Only Codex: F4, F5, F6. Only Claude: F1, F7–F14. Both: F2, F3.

## Validation response

All findings VALID; F6 needed no change (step 1 already rechecks plan 1's names). No owner decision needed. No raw report was edited. Sibling fix outside this plan: plan 1 (`.plans/20261216-100659-worker-speed-score.md`) gets the same `changelog-validate.mjs` line, and the parent plan example now uses 45 s for this Mac.
