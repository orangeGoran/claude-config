# Validation round 2: 20261212-002636-launch-gate-answer-under-load

- Claude: ON (`-validation-claude-2.md`, APPROVE WITH CHANGES, no blocking issues)
- Codex: ON (`-validation-codex-2.md`, NEEDS REWORK)
- Regressions (step a, diff pre-round-1 → pre-round-2): none. Citations re-opened (routes.mjs:349-350 lastGate, :362, :547-553; server.mjs:313-321, :109-115; core/watch.mjs:204); step numbers renumbered 1-12 and every "step <n>" reference re-checked (step 4, 5, 7, 10 references in Tests and Contracts point at the right steps). One stale name (`gateHint()` in Contracts consumers) fixed before round 2.

## Findings

| ID | Source | Finding | Verdict | Evidence | Action |
| --- | --- | --- | --- | --- | --- |
| F1 | Codex (blocking) | The timer cannot bound synchronous work | PARTIALLY VALID | true for sync work; but the live measurement shows /api/usage at 0.06 s during the 90-s gate answer, so the awaits are the slow part | Goal narrowed: the bound covers the awaits of the gate check; sync work named as outside it (docs step 11 already says so) |
| F2 | Codex (blocking), Claude #5 | Step 5 drops the handler log for readQueue/loadGate failures | VALID | routes.mjs:549-553 one catch for all | Step 5: race path answers 500 with no second log; other failures keep the logged catch; new test "failure outside the check"; timer cleared in finally |
| F3 | Codex (blocking) | No full-suite command in How to verify | VALID | AGENTS.md "Test (full)" row | `node .claude/scripts/check-slot.mjs full` added |
| F4 | Claude #1 | gateGet place not stated; module level makes tests order-dependent | VALID | routes.mjs:350 lastGate inside launchRoutes | Step 4: inside launchRoutes next to lastGate |
| F5 | Claude #2 | Wrong "fails without .catch()" claim | VALID | Promise.race handles the later rejection | Test claim reworded |
| F6 | Claude #3 | Env test passes with `+v \|\| 3000` | VALID | `+'' \|\| 3000` = 3000 | Added the `'0'` case and its failure reason |
| F7 | Claude #4 | Sharing test can join the old check | VALID | gateGet cleared in .finally after release | Test waits for both answers and one setImmediate tick |
| F8 | Claude #6 | AGENTS.md row is generated from .claude/bootstrap.json | VALID | .claude/bootstrap.json:116 `load <port>`; render.mjs builds the rows | AGENTS.md edit removed (step 11, Affected files, Hard rules) |
| F9 | Claude #7 | features.test.mjs scans core/ | VALID | test/features.test.mjs:239-253 | Added to How to verify; note on one-at-a-time runs |
| F10 | Claude #8 | No kill allow rule to stop the test dashboard | VALID | no `kill` rule in .claude/settings.json or RUN_EXTRA_ALLOW | Browser test: background task stopped by TaskStop |
| F11 | Codex (non-blocking) | "0-ms timer always wins" is not guaranteed | VALID | event-loop order with a child process is likely, not certain | Browser test wording conditional, with a retry and the unit test as proof |
| F12 | Codex (non-blocking) | Keep the post-merge load measurement as an open item | VALID (already in plan) | Harness constraints already lists it | No change |

Only Claude: F4-F10. Only Codex: F1, F3, F11, F12.

## Validation response

Accepted: F1 (in part), F2-F11. F12 needed no change. No owner decision needed.

## Final edits check

Diff pre-round-2 → plan read hunk by hunk.
- Citations: routes.mjs readQueue `readdirSync(QUEUE_DIR)` with a file at that path throws ENOTDIR (not ENOENT), so the new "failure outside the check" case can fail as described; `globalRunning()` wraps its own readQueue in try, so the check itself still ends — consistent.
- Cross-references: step numbers unchanged in this round (1-12); "step 4", "step 5", "step 10", "step 11" references still match.
- Propagation: AGENTS.md removed from Affected files, step 11 and Hard rules; How to verify has the two new commands; the Goal names the bound's scope, matching step 11 docs text.
- Unresolved problems: none.
