# Validation round 2: 20261216-085616-limit-stop-auto-resume.md

- Claude: ON (`-validation-claude-2.md`, APPROVE WITH CHANGES)
- Codex: ON (`-validation-codex-2.md`, NEEDS REWORK)
- Regressions from round 1 edits (step a): 0 found by me; the validators found two defects in round 1 text (F1, F2 below), handled as findings.

## Findings

| # | Source | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude B1 (Claude only) | The import of QUOTA_EVENT_AGE_MS from ../launch/quota-guard.mjs into watcher.mjs fails test/features.test.mjs (KNOWN_USES) | VALID | Plan step 6: launchRoutes() returns QUOTA_EVENT_AGE_MS; the watcher reads launch.QUOTA_EVENT_AGE_MS; routes.mjs in Affected files and Wiring |
| F2 | Claude B2 (Claude only) | knownLow() takes `reset: true` with no 60 s slack, so a stop is due at the reset itself | VALID | D3 and step 4: a reset window counts only at resetsAt + 60 s; tests 10 s and 61 s |
| F3 | Codex B1, Claude S (restart gap) | A pending record with no launch record (restart, crash before start) stays pending for ever | VALID | D4b and step 6: `at` in the record, PENDING_MS rule as watcher step 4; restart test |
| F4 | Codex B2, Claude S (lost lock) | fence() inside before() is swallowed by resumeRun() | VALID | D6 and step 8: catch LOST_LOCK in before(), throw it after resumeRun() returns; harness note |
| F5 | Codex B3, Claude S (same key after early resume) | reset:<ms> key first merges two stops with the same reset time | VALID | D4 and step 4: session:<id> key first; tests |
| F6 | Codex B4, Claude S (wrong reason in D4b) | 3 quick tries do not wait for a ONE_RUN_AT_A_TIME run to end | VALID | D4b: a retry is due only when no other run of the project runs (runningCount); test |
| F7 | Claude S | pr-update refusal has no RESUME_BUSY text | VALID | Step 8: fixed text per busy value |
| F8 | Claude S | D6 misses sprintPaused | VALID | D6: conductor.sprintPaused added |
| F9 | Claude S | tries come from next.limitResumes | VALID | Step 8 wording |
| F10 | Claude S | windows is an array: find by name | VALID | Step 4 wording |
| F11 | Claude S | Quota lines example for the conductor | VALID | Step 12 |
| F12 | Claude S | Hold test needs a weekly window | VALID | Server test bullet rewritten |
| F13 | Claude S, Codex edge | Test of the owner's ⟳ Resume while a stop is due | VALID | Server test added; D6 names the shared lock outcome |
| F14 | Claude S | Same or later tick for a retry | VALID | D4b says "in the same or a later tick" |
| F15 | Codex S1 | The fallback regex still gives a stop after rejected then allowed | VALID | Step 2 and unit test |
| F16 | Codex S2 | changelog-validate missing from How to verify | VALID | Added (allow rule `Bash(node .claude/scripts/changelog-validate.mjs*)` exists) |
| F17 | Claude S | Failed hand resume keeps startBusy() true until a restart | INVALID for this plan | Behavior of the existing ⟳ Resume path, not changed by this plan; the owner already sees the failed launch |
| F18 | Claude S | Age limit for old stops after the deploy | INVALID | The request wants every limit-stopped run resumed; Context "Old data" names the one-time resume |
| F19 | Codex edge | A later run with no session id or reset appends to the same log | VALID, covered | The at:<log mtime> key only applies with no init line; a later launch writes init lines, so it gets a session key |

## Validation response

- Accepted and applied: F1–F16, F19 (covered by F5).
- Rejected: F17 (outside scope, existing path), F18 (contradicts the request).
- Owner decisions: none.
- Round 2 is the last round (--max-rounds 2): step e ran.

## Final edits check

- Read the full diff of round 2 against `-pre-round-2.md`.
- Problem: "step 4", "step 6" and "step 8" were ambiguous between the watcher's own step numbers and the plan's steps after the steps were renumbered. Fix: each reference now says "watcher step N" or "plan step N" (Context, D4b, D6, Reference implementation deviations, plan steps 4, 6, 8, Harness constraints).
- Checked: Affected files lists routes.mjs; Wiring has the QUOTA_EVENT_AGE_MS and runningCount rows; Contracts names both events and the record shape `{ key, tries, state, at }`… the Contracts line still says `{ key, tries, state }`: fixed to add `at`.
- Unresolved: none.
