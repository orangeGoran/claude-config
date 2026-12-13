# Validation round 3 — 20261213-231135-test-workers-coordinator

- Claude: ON (`-validation-claude-3.md`, APPROVE WITH CHANGES, 2 blocking, 13 non-blocking)
- Codex: ON (`-validation-codex-3.md`, NEEDS REWORK, 4 blocking)

## Regressions (step a: round 2 edits)

- R1 (Claude F1): the round 2 refused path put the part back as `wait`, so the next poll offered it again → a refuse loop. Fixed (`noSpill` after `refused`).
- R2 (Claude F2): the round 2 `offerPart()` kinds mapped 400 to `error`, which retried each poll; with the 20-item `args` limit a valid `one` run got 400. Fixed (`bad` kind, gap on errors, `args` limit 64).
- R3 (Claude, non-blocking): the round 2 `spillable(root)` / `spillable(root, args)` mismatch. Fixed to `spillable(root, suite, args)` in both places.
- Citations: no new `:line` citations; step numbers 1–16 checked (2b kept); "step 16" in Harness constraints is right.

## Findings

| ID | Validator | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| F1 | Claude | refuse loop | VALID (REGRESSION) | `enqueue()` always takes a new last number | `noSpill` after `refused`; test |
| F2 | Claude | 400 retried every second; `args` limit below `splitArgs()` output | VALID (REGRESSION) | `splitArgs()` gives up to 20 paths plus all options | `bad` kind stops offers; gap for `error`/`other`; `args` ≤ 64; test with 20 files + option |
| F3 | Codex | submodules not set up on the worker | VALID | `ensureSuiteTree()` runs the submodule update | refuse `submodules` in plan 1; test; Context line |
| F4 | Codex | DNS can change between the check and the connection | VALID | `fetch` resolves the host again | `node:http` with a checking `lookup` per request; no redirects; test |
| F5 | Codex | a lost done answer leads to a local run again | VALID | — | idempotent done; retry every 5 s up to 2 min with the beat on; test |
| F6 | Codex | two workers with one home delete each other's jobs | VALID | — | `worker.lock` (`wx`, pid + start); cleanup only after the lock; tests |
| F7 | Codex (concern) | the dashboard binds `0.0.0.0` for low ports | VALID | `BIND` in `server.mjs` | Context text corrected |
| F8 | Claude | example numbers (need 8, Mac mini suite 4 cores) | VALID | `suiteBudgetOf()` | Goal example and Context |
| F9 | Claude | `startWorkerPort()` has no ready signal | VALID | — | `{ ready, close() }`; step 8 waits on `ready` |
| F10 | Claude | stale `remote.json` kept on a bad bind or listen error | VALID | — | the pid-rule delete runs first, always; test |
| F11 | Claude | the book's `cut`, the 413 path and the id keep time not defined | VALID | — | Contracts lines |
| F12 | Claude | no time hooks: real 5–30 s waits, the 30 s rule untested | VALID | `CHECK_SLOT_HEARTBEAT_MS` pattern | three `CHECK_SLOT_*_MS` hooks; tests use short values |
| F13 | Claude | `--budget` comes early from plan 3 | VALID | parent plan item 3 | Context line |
| F14 | Claude | `checklist.md` row description out of date | VALID | `checklist.md` core script row | step 13 |
| F15 | Claude | the roadmap line exists only in the main checkout | VALID (no plan change) | the line is in this change set | the owner commits the roadmap line with the plans (staging command) |
| F16 | Claude | mode 0600 only when the token is added | VALID | — | `chmodSync` at each start |
| F17 | Codex (concern) | the owner's two-computer try | VALID (no change) | — | step 16 |

Found by only one validator: Claude F1, F2, F8–F16; Codex F3–F7, F17.

## Validation response

All blocking findings are accepted and fixed. No owner decision was needed (refusing submodules in plan 1 matches the parent split: plan 1 is claude-config only, which has no `.gitmodules`).
