# Validation round 2: 20261207-204621-fleet-new-wave-wait

- Claude: ON (`-validation-claude-2.md`, APPROVE WITH CHANGES)
- Codex: ON (`-validation-codex-2.md`, NEEDS REWORK)

## Regressions (round 1 edits)

| ID | Found by | Regression | Action |
| --- | --- | --- | --- |
| R1 | Claude (blocking) | Round 1 Step 3 added `watcherOn` inline in `CTX` (`watcherOn: () => …`); the test "CTX names every key that the route modules need" (`dashboard.test.mjs:679`) splits `CTX` on commas and expects bare names, so it would fail | Fixed: `const watcherOn` next to `ownsWatcher`, bare name in `CTX`, the test added to Step 3 and How to verify |

## Findings

| ID | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Codex (blocking) | `pending` matched by hash only: a dashboard that lost the lock, or an earlier `seen` of the same hash, could expose old memory | VALID | `pending` also needs `lastWait.since === f.seen.at` and `ctx.holdsLock()` (already in `FLEET_NEEDS`); `since` asserted in the watcher test; the lock term noted under Harness constraints |
| F2 | Codex (blocking) | How to verify has no full suite run | VALID | `node .claude/scripts/check-slot.mjs full` added |
| F3 | Codex (non-blocking) | First-tick test could hit the same millisecond (`checkFrom >= since`) | VALID | `await sleep(20)` before the push (a real-time need, allowed by `apps/dashboard/AGENTS.md`) |
| F4 | Claude | Browser test: main checkout templates are dirty now; use a throwaway repo | PARTIALLY VALID | No allow rule for `git init`/`git commit` in `.claude/settings.json`, so a run cannot build one; kept the "not run" fallback, reason under Harness constraints |
| F5 | Claude | `fakeCtx()` throws for `watcherOn` | VALID | `watcherOn: () => true` in `fakeCtx()` (Step 4) |

Only Codex: F1–F3. Only Claude: R1, F4, F5.

## Validation response

Applied R1, F1–F3, F5; F4 in part (fallback kept, reason written).

## Final edits check

Read the diff `pre-round-2` → plan. Each hunk does what its finding asked. Citations: the CTX test name opened again (`dashboard.test.mjs:679`), `sleep` exists in `watcher.test.mjs` (line 22), `holdsLock` is in `FLEET_NEEDS`. Step numbers unchanged this round. Propagation: Wiring row updated for `const watcherOn`; How to verify has the new commands. No unresolved problem.
