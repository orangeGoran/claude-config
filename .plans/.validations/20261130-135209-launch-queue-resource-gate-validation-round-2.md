# Validation round 2 — 20261130-135209-launch-queue-resource-gate

- Claude (plan-validator): ON — APPROVE WITH CHANGES (`-validation-claude-2.md`)
- Codex (validate-plan): ON — NEEDS REWORK (`-validation-codex-2.md`)
- Regressions from round 1 edits: 2 (F21, F22 below: both came from the round 1 rewrite)

## Findings

| ID | Raised by | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| F21 | Claude B1 | REGRESSION: re-check `loadLast() <= gate.checkedAt` never passes after a clock set back; `gateNow()` returned no `checkedAt` | VALID | round 1 steps 5, 6, 8 | `gateNow()` returns the `lastStartAt` it read; re-check is `loadLast() === gate.lastStartAt` |
| F22 | Claude B2 | REGRESSION: step 8 removed `startedNow`/`manualNew`, which plan 100001 D4 uses as lane holders | VALID | `.plans/20261130-100001-watcher-lane-followups.md` D4, step (d) | Step 8 removes only their use in the count |
| F23 | Claude B3 | Missing consumers: plan 150001 (step 0 greps `WATCH_LIMIT` → BLOCKED), hands-off parent ("room under `WATCH_LIMIT`") | VALID | `.plans/20261130-150001-conductor-sprints.md` Goal, D11, step 0; hands-off parent `--update` bullet | Breaking changes, Affected files, step 19 edits their texts |
| F24 | Claude B4 | Batch test racy: fake script exits, `starting` entry deleted, `three` starts early | VALID | `runLauncher()` exit handler; `PIPE_SCRIPT` | `RUNNING_SCRIPT` writes a RUNNING report per plan |
| F25 | Codex B1 | Resume/generic starts during a gate check are not seen; they don't write `launch-last.json` | VALID | `/api/resume` route, `launchGeneric()` | D3 + step 8b: `noteStart()` on every start; test "A resume closes the gap" |
| F26 | Codex B2, Claude S (D9 citation) | Crash after spawn, before worktree: a new server can start the item again; the cited `pgrep` is in the resume path only | VALID | `auto-pipeline.sh` resume `pgrep`; normal launch checks worktree/branch later | D9: durable `startedAt` mark, wait `PENDING_MS`, then retry or drop; `itemAction()` + tests |
| F27 | Codex B3 | Existence check does not prove the same item; remove + re-add races | VALID | round 1 step 6 | D7 item `id`; `removeItem(…, id)`; test "Same slug removed and added again" |
| F28 | Claude S | Head-of-line blocking | VALID | round 1 step 6 checks only the head | D11: walk the line, skip waiting items |
| F29 | Claude S | Busy chat ended by `runLauncher()` | VALID | `runLauncher()` calls `chatEnd()` | `itemAction()` `'wait'` on busy chat |
| F30 | Claude S | Re-launch test cannot fail; second-server test proves nothing | VALID | — | Re-launch test closes the gate; second-server test asserts one start over 3 more ticks |
| F31 | Claude S | Restart test must reassign `server` | VALID | `watcher.test.mjs` "a restart keeps the state…" | Test text |
| F32 | Claude S | Unchecked inputs: `mode`, NaN env, unreadable load file, 0 cores | VALID | — | Contracts + steps 4, 5 |
| F33 | Claude S | `--help` env list; "in line #n" counts all projects (project picker rule) | VALID | `server.mjs` help text; `apps/dashboard/AGENTS.md` | Step 18 |
| F34 | Claude S | Type of `at` not given | VALID | — | Contracts |
| F35 | Codex S1 | Orchestrator parent phase 1 line and conductor parent still say 4 per project | PARTIALLY VALID | Conductor parent line is already in step 19. Orchestrator parent phase 1 line describes a done phase (history) | Step 19 says the done-phase line stays, with the reason |
| F36 | Codex S2 | Crash-window coverage claim | VALID | — | Harness constraints rewritten; test writes the crash state |
| F37 | Codex edge | Failure after the gap timestamp but before the spawn | VALID | — | D9: on a throw, `startedAt` is removed and the item stays in line |

Only Claude found: F21–F24, F28–F34. Only Codex found: F25, F27, F35. Both: F26.

## Validation response

All blocking findings are VALID and fixed in the plan. No finding needs an owner decision.
