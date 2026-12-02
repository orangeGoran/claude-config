# Validation round 1 — 20261130-135209-launch-queue-resource-gate

- Claude (plan-validator): ON — NEEDS REWORK (`-validation-claude-1.md`)
- Codex (validate-plan): ON — NEEDS REWORK (`-validation-codex-1.md`)
- Regressions from the previous round: none (first round of the run)

## Findings

| ID | Raised by | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| F1 | Claude B1, Codex B1 | The drainer drops every item, because `listPlans()` shows the item itself as `launch.state === 'queued'` | VALID | plan step 6 + step 10 (old); `server.mjs` `listPlans()` `launch:` line | Step 6: the drop check uses `launches.get(key)?.state`, `p.live`, `p.run`, `p.worktree`, `p.archived`, the status; test "An eligible item starts" |
| F2 | Claude B1 | A `failed` entry in `launches` hides the queued state and drops a re-launch | VALID | `runLauncher()` exit handler keeps `failed`; `listPlans()` `launches.get(key) \|\| …` | Step 10: `/api/launch` deletes `failed` entries; test "Re-launch after didn't start" |
| F3 | Codex B2 | Read-modify-write of one queue file from several servers loses writes; fixed `.tmp` name | VALID | `saveWatch()` pattern is single-writer | D7: one file per item, cap and `lastStartAt` in their own files, `<file>.<pid>.tmp`; test "A second server adds while the holder starts" |
| F4 | Claude B2, Codex B3 | Queue tick and watcher can both pass the gate during awaits; queue tick saves a stale queue object | VALID | old step 6 awaits `gateNow()`, `listPlans()` then saves the object read before | D8 + steps 6–8: one in-process start lock, then a no-await block that re-reads item file, `launch-last.json`, `launches` |
| F5 | Codex B4 | Removing the item before the launch loses it on a crash | VALID | old step 6 order | D9: launch first, then remove; the drop rule and the launcher's `pgrep` check prevent a second start |
| F6 | Codex B5 | Archived plans with a live run are not counted | PARTIALLY VALID | `listPlans()` archived rows have `live: false`; the pipeline moves the plan to `done/` in the worktree, so this is rare in the main checkout | Step 5: archived rows with a worktree are checked with `pipelineLive()` |
| F7 | Claude B3, Codex B6 | Browser test uses the real HOME / launches on the live dashboard | VALID | `docs/plans-dashboard.md` test dashboard rule; AGENTS.md "Test data" | Browser test: two temp-HOME dashboards, baseline from the main checkout |
| F8 | Claude S | Batch and resume tests cannot pass: the fake script writes no RUNNING report | VALID | `watcher.test.mjs` `PIPE_SCRIPT`; `runningCount()` | Step 17 + tests: `report(root, slug, 'RUNNING')` |
| F9 | Claude S | Shared main server: cap and load must be restored | VALID | `watcher.test.mjs` `before()` one server | Step 17: `finally` restores |
| F10 | Claude S | Gap test posts to the main port | VALID | `post()` uses `port` | `postTo()` helper |
| F11 | Claude S | `planStep()` in `groups.mjs` reads `launch.state` (unlisted consumer) | VALID | `groups.mjs` `planStep()` | Step 11, Affected files, Contracts, groups test |
| F12 | Claude S, Codex S2 | `/api/unqueue` error tests missing | VALID | — | 400/400/403 cases |
| F13 | Claude S | `stt` chain order; Settings value must survive `render()` | VALID | `app.js` `stt` chain, `openSettings()` `render()` | Steps 14, 15 |
| F14 | Claude S | `queuedLaunch()` when the queue is off / no lock | VALID | — | Step 12 + Contracts (`reason` null when no check) |
| F15 | Claude S | Clock set back keeps the gap closed | VALID | — | Step 2 + unit test |
| F16 | Claude S | Parked, proposed or archived plans in line | VALID | — | Step 6 drop rule |
| F17 | Claude S | Cost of `gateNow()` | VALID (note) | `pipelineLive()` one `pgrep` per plan | Step 5 cost comment; runs only while the line is not empty |
| F18 | Claude S | Watcher starts do not wait behind the line | VALID (doc) | — | D10 + docs step 18 |
| F19 | Codex S1 | `grep` for absence exits non-zero | VALID | — | How to verify: `git grep -c`, exit codes explained |
| F20 | Codex edge | Malformed queue files | VALID | — | Contracts + step 4 + test "A bad queue file" |

Only Claude found: F2, F8–F11, F13–F18. Only Codex found: F3, F5, F6, F19, F20.

## Validation response

All blocking findings of both validators are VALID (F6 partially) and fixed in the plan. No finding needs an owner decision: D7–D10 are engineering choices inside owner decisions 1A/2A/3A.
