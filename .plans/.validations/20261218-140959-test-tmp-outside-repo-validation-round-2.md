# Validation round 2 — 20261218-140959-test-tmp-outside-repo

- Claude (plan-validator): ON — APPROVE WITH CHANGES, no blocking issues (`-validation-claude-2.md`)
- Codex (validate-plan): ON — APPROVE WITH CHANGES, 2 blocking (`-validation-codex-2.md`)
- Regressions from round 1 (diff of pre-round-1 → pre-round-2): two stale step references after the renumbering ("steps 8–9" for the template change, now step 9) in Context and in Decisions. Fixed before the validators ran (REGRESSION R1, closed).

## Findings

| ID | Validator | Finding | Verdict | Evidence | Action |
| --- | --- | --- | --- | --- | --- |
| Y1 | Codex (blocking), Claude (concern 2) | "No restart is needed" breaks the rule, which names every file below `apps/dashboard/features/` | VALID | root `AGENTS.md` Hard rules "Restart after dashboard changes" | Hard rules line rewritten; `npm run restart` added to "After the merge (owner, by hand)" and to the run report's Open items. |
| Y2 | Codex (blocking) | "The run works with either engine" is not true for this plan's own Codex test step (old `.codex/` text) | PARTIALLY VALID | `.codex/skills/pipeline-test/SKILL.md:52` | The implement step works with either engine (templates only). The decision now says what happens in this run's Codex test step (a fast stop in `before()`, then the existing fallback to Claude) and that a Claude test engine at launch avoids it. No plan step: the engine is a launch choice. |
| Y3 | Codex | `holdLock()` "at most WAIT_MS" is not true for a hung request | VALID | `watcher-helpers.mjs:109-117` (`until()` checks the deadline between calls) | Decision text qualified: the node:test timeout ends a hung request. |
| Y4 | Codex (edge case) | An inherited TMPDIR inside a project needs a recovery text | VALID | — | Error text: "Unset TMPDIR, or set it to a folder outside any project." |
| Y5 | Claude (concern 1) | The repro case must accept another Node version's error | VALID | test workers can run another Node | Match `/require is not defined|ERR_UNKNOWN_FILE_EXTENSION/`. |
| Y6 | Claude (concern 3) | Wrong path `test/dashboard-helpers.mjs` in Context | VALID | the file is `apps/dashboard/test/dashboard-helpers.mjs` | Fixed. |
| Y7 | Claude (concern 4) | Context should say `dashboard-app-build.test.mjs` gets the guard through `setup()` | INVALID (no change) | The plan does not claim a cause for that file; a claim about its fakes would be a new unverified statement | No change. |
| Y8 | Claude (concern 5) | Lane line "25 files" vs 16 Affected files | INVALID | `node .claude/scripts/lane-check.mjs plan <plan>` prints `full (R1 size: 25 files, limit 4)` (it counts every path span); Step 5.5 says to copy its output | No change. |
| Y9 | Claude (concern 6) | Step 7 placement after line 49 | INVALID (no change) | Step 7 already says "in the test that asserts … (line 49)"; the implementer places the asserts there | No change. |
| Y10 | Claude (edge case) | A stray package.json or .git in the system temp folder makes every server test refuse | VALID (documented) | — | Step 1 says it is wanted and the text names the folder to clean. |

Found by one validator only: Y2, Y3, Y4 (Codex); Y5, Y6, Y7, Y8, Y9, Y10 (Claude).
Raised before: 0.

## Validation response

Accepted: Y1–Y6, Y10. Rejected with evidence: Y7, Y8, Y9. No owner decision needed. Lane check after the edits: `full (R1 size: 25 files, limit 4)`, unchanged.

## Final edits check

`diff -u pre-round-2 → plan` read hunk by hunk:
- Context path fix (Y6): correct.
- Decision "Templates in the run" (Y2): matches the "After the merge" section and the Harness constraints; no step reference changed.
- Decision "Wait for the lock" (Y3): consistent with step 3 (`until()` with `WAIT_MS`).
- Hard rules restart line (Y1): it reached "After the merge (owner, by hand)"; Goal and Steps do not mention the restart (no step needed: a pipeline run does not restart).
- Step 1 error text (Y4, Y10): the unit tests match only `test folders must be outside a project`, the folder and the marker, so the new tail text breaks no test line.
- Unit test regex (Y5): one fix in this check — the first wording called the text "Node 22+"; only Node 24 was measured in this session, so the line now says so.
Unresolved problems: none.

Status: round 2 = max rounds, accepted fixes in round 2, final edits check done → READY (round 2 edits self-checked).
