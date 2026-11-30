# Validation round 3 — 20261130-135209-launch-queue-resource-gate

- Claude (plan-validator): ON — APPROVE WITH CHANGES (`-validation-claude-3.md`)
- Codex (validate-plan): ON — NEEDS REWORK (`-validation-codex-3.md`)
- Regressions from round 2 edits: 1 (F44: the `continue` inside the new `withStartLock` callback, from the round 2 step 8 text)

## Findings

| ID | Raised by | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| F38 | Claude B1 | Batch items get the same `at`; tie order by slug breaks the batch order and the test | VALID | step 3 tie rule, step 10 loop | D14: strictly increasing `at`; batch test checks the order; unit test for equal `at` |
| F39 | Claude B2 | Step 19 misses "4-run limit" texts in plan 130001 (D1, Context, a test spec) and the conductor parent ("A plan with no sprint…") | VALID | `grep -n "4-run" .plans/20261130-130001-conductor-lead-chats.md .plans/20261129-172836-conductor-parent.md` | Step 19 lists each text; the 130001 test gets `setCap(4)` and a calm load file |
| F40 | Codex B1 | ID check and write/delete are separate file calls; a second server can interleave | PARTIALLY VALID | Only the lock holder starts (D2); a test dashboard on the real HOME runs with the queue off | D12 documents the residual window and its cost; `/api/unqueue` gives 409 when the queue is off. No lock across processes: cost higher than the risk |
| F41 | Codex B2 | A resume in another server between `loadLast()` and `noteStart()` | PARTIALLY VALID | same as F40 | D12: at most one extra start inside the gap; no run starts twice |
| F42 | Codex B3 | Chat background tasks (`ch.bg.size`) not in the busy guard | VALID | `listPlans()` `chatting` uses `ch.bg.size`; `runLauncher()` calls `chatEnd()` | `itemAction()` + re-check include `bg`; test "A chat with a background task holds its plan" |
| F43 | Codex B4, Claude S | Final re-check misses status, worktree, report, chat changed during the awaits | VALID | watcher no-await block in step 6 re-checks them | Step 6 no-await block re-checks worktree, report, status, chat |
| F44 | Codex B5 | REGRESSION-adjacent: `continue`/`break` cannot cross the `withStartLock` callback | VALID | step 8 text | Step 8: callback returns `'skip'`/`'stop'`/`'started'` |
| F45 | Codex B6 | Item removed right after `launchPipeline()`; an async launcher failure or a crash loses it | INVALID | `runLauncher()` spawns with `detached: true` and `child.unref()`: the launcher survives a server crash; an async failure shows "⚠ didn't start" through `launches`, as a manual launch today | D13 records it |
| F46 | Codex B7, Claude S | A plan in line whose `Waits for` becomes true: which path owns it; `canAutoLaunch()` and step 4 read `launch` | VALID (doc) | `watch.mjs` `canAutoLaunch()` `plan.launch == null`; step 4 `!p.launch` | D10: the line owns it; Breaking changes lists both consumers; test "The line owns a plan in line" |
| F47 | Codex B8 | 404 and method behavior of the new endpoints | VALID | request handler last line `json(res, 404, { error: 'not found' })` | Step 13 + test `GET /api/unqueue` → 404 |
| F48 | Claude S | `randomBytes` not imported | VALID | `server.mjs` imports only `createHash` from `node:crypto` | Step 4 |
| F49 | Claude S | Step comment still names `WATCH_LIMIT`, so the `git grep` check fails | VALID | `// 6. auto-starts, at most WATCH_LIMIT runs at the same time` | Step 8 changes the comment |
| F50 | Claude S | `writeItem()` must keep `startedAt` | VALID | — | Step 4 |
| F51 | Claude S | Generic batches bypass the queue | VALID (doc) | `app.js` `launchbtn` generic branch | D3 text |
| F52 | Claude S | Dropped items leave no trace | VALID | — | D11 log line + test "A drop leaves a trace" |
| F53 | Codex S1 | `memory_pressure -Q` not verified | INVALID | Claude round 2 and round 3 ran it: "System-wide memory free percentage: 70%"; How to verify keeps it | none |

Only Claude found: F38, F39, F48–F52. Only Codex found: F40–F42, F44, F45, F47, F53. Both: F43, F46.

## Validation response

Blocking findings F38, F39, F42–F44, F46, F47 are VALID and fixed. F40 and F41 are partially valid: the plan documents the residual cross-server window (D12) instead of adding a lock across processes. F45 is invalid (detached launcher, D13). No finding needs an owner decision.
