# Validation round 2: 20261216-103818-worker-speed-placement.md

- Claude (plan-validator): ON — APPROVE WITH CHANGES (`-validation-claude-2.md`)
- Codex (validate-plan): ON — NEEDS REWORK (`-validation-codex-2.md`)
- Regressions from round 1 (step a): one, raised by Codex as F1 below (the round 1 stall text for `j.firstAt` would add a gap to `undefined` on a reserved job); fixed this round.

## Findings

| # | Validator | Finding | Verdict | Plan change |
| --- | --- | --- | --- | --- |
| F1 | Codex B1 | Stall gap added to `j.firstAt` of a reserved job gives `NaN` (REGRESSION of round 1 F3) | VALID (`book.mjs` stall rule; `??=` keeps `NaN`) | Step 4: only when `j.firstAt !== undefined`; test of a stall while reserved |
| F2 | Claude B1 | The stall test passes without the new code (40 s < 60 s wait; `j.alive` already moves) | VALID (`book.mjs:256`) | Stall longer than the wait (70 s), reads each 10 s; a `j.firstAt` stall test |
| F3 | Claude S1 | Three cases miss scores and how the kept time is seen | VALID | Numbers for the first-hand, cap and refused cases |
| F4 | Claude S2 | Tie case passes without the tie-break | VALID | The worker with fewer cores is first in the book |
| F5 | Claude S3 | Old-score case has no failing setup | VALID | `mini` v2 / `pc` v1 setup |
| F6 | Claude S4 | A kept 0 would fall back to 60 s | VALID | `runs.has(key)`; a zero-kept test |
| F7 | Claude S5 | `hereSpeed()` reads a file on each call; `match()` runs often | VALID (plan 1 `state()` reads `test-speed.json`) | `hereMs()` once per `match()` run, passed to `bestFor()` |
| F8 | Claude S6 | `book.test.mjs` has 1024 lines (`wc -l`) | VALID (`apps/dashboard/AGENTS.md` about 800 lines) | New `book-placement.test.mjs`; Affected files, How to verify |
| F9 | Claude S7 | Routes case details (default book, `await made.started`, fake `start`/`stop`, poll query) | VALID | Routes test text |
| F10 | Claude S8 | `j.firstAt` stall for a `waiting` job too | VALID (`book.mjs:260` moves `handedAt` only for handed/run) | Step 4 |
| F11 | Claude S9 | `runKey` separator | VALID | `JSON.stringify([...])` |
| F12 | Codex S1 | Plan 1 not merged | VALID (step 1 already checks) | No change |
| F13 | Codex S2 | Routes offer doc comment says 202 = no worker free | VALID (`routes.mjs` doc of `testWorkersRoutes()`) | Step 8 |

Only Codex: F1, F12, F13. Only Claude: F2–F11.

Raised before: 0.

## Validation response

All findings applied (F12 needed no change). No owner decision needed. No raw report was edited.

## Final edits check

Ran `diff -u` of `-pre-round-2.md` against the plan and read each hunk. Checks: every `book.test.mjs` reference that meant the new cases now names `book-placement.test.mjs` (Hard rules, Wiring, Tests header); the remaining `book.test.mjs` mentions are the reference read, the size reason and the How to verify line for the unchanged old file (it must keep passing). Recomputed the new numbers: 112500 × 5/9 = 62500; 95625 × 5/9 = 53125; 56250 × 5/9 = 31250; 22500 × 5/9 = 12500; 33750 × 5/9 = 18750; 60000 × 5/9 = 33333.3; 1125 × 5/9 = 625. The stall cases use ticks of at most 10 s after the stall, so no later tick counts as a stall (`t − last > stallMs`). `wc -l` of `book.test.mjs` confirmed 1024. No fix needed; unresolved: none.
