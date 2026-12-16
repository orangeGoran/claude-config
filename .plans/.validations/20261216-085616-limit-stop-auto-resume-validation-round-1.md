# Validation round 1: 20261216-085616-limit-stop-auto-resume.md

- Claude: ON (`-validation-claude-1.md`, APPROVE WITH CHANGES)
- Codex: ON (`-validation-codex-1.md`, NEEDS REWORK)
- Regressions: 0 (first round of the run)

## Findings

| # | Source | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude B1, Codex B1 | The stop key is dropped when the run leaves failed; a resumed run that fails again with the same last session is resumed again and again | VALID | D4: the record stays while the plan has a run report; record states; test running → failed with the same log |
| F2 | Claude B2 (Claude only) | A launcher that exits 1 after resumeRun() leaves a failed launch record and the saved key: the run is lost with no word (ONE_RUN_AT_A_TIME, no worktree) | VALID | D4b: retry state, LIMIT_RESUME_TRIES 3, launch record delete as step 4, run-auto-resume-failed event and notification; test with a launcher that exits 1 |
| F3 | Codex B2, Claude S1 | No loadLast() re-check after the gate check (a start in another server during the awaits) | VALID | D6 and step 8: loadLast() check first in before(); testGateDelay(); race test |
| F4 | Codex B3, Claude S3 | The no-reset proof takes stale, future or extra windows | VALID | D3 and knownLow(): only five_hour and seven_day, fresh (QUOTA_EVENT_AGE_MS), not future, reset: true counts low; tests |
| F5 | Codex B4 (Codex only) | runLimitStop() must use the last rate_limit_event, as runLimit() does | VALID | Step 2 states the last-event rule; test of rejected then allowed |
| F6 | Claude S2 | "the first line of notNow()" is not callable; placement before push-wait refresh | VALID | Step 7: startBusy() helper; step 8 placed after the push-wait loop |
| F7 | Claude S4 | at:<mtime> key changes on any log write | VALID | D4: session:<id> key before at:<ms>; lastSession() gives the session id |
| F8 | Claude S5 | A weekly stop waits days after a subscription switch | VALID | D3: the known-low proof also opens a stop before its reset, for five_hour, seven_day or unknown windows |
| F9 | Claude S6, Codex S1 | conductor.mjs has 799 lines | PARTIALLY VALID | Step 10: two one-line cases; the run report names the split as an open item (the AGENTS.md rule allows that) |
| F10 | Claude S7 | Use the chat check of conductorResume() (bg.size) and the real calls of sprintBaseHold / mergeWait with a group | VALID | D6 rewritten with the real calls |
| F11 | Codex S2 | Release note audience should not be internal | INVALID | The dashboard is an internal tool; the quota guard entry (changelog.d/20261212-quota-guard.yaml) is `audience: internal`; changelog.d/README.md: customer is for customers of the product |
| F12 | Claude (not verified) | resetsAt in seconds | VALID (verified) | Checked in this session with grep on .plans/auto-runs: `"resetsAt":1797392400` (seconds) |

Found by one validator only: F2, F6, F7, F8, F10 (Claude); F5 (Codex).

## Validation response

- Accepted and applied: F1–F10, F12 (F9 partly).
- Rejected: F11 (precedent: the quota guard changelog entry, internal tool).
- Owner decisions: none.
- Next: round 2 (accepted blocking fixes).
