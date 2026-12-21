# Validation round 1: 20261221-092950-replay-round.md

- Claude: ON (APPROVE WITH CHANGES) — `20261221-092950-replay-round-validation-claude-1.md`
- Codex: ON (NEEDS REWORK) — `20261221-092950-replay-round-validation-codex-1.md`
- Regressions from the previous round: none (first round).

## Findings

| # | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude B1 | A missing replay.mjs exits 1, not 2; callers keyed on exit 2 | VALID | Callers decide on the `replay:` summary line; run catches all errors and exits 2 (Breaking changes, steps 2, 4, 8, 10, 11, tests) |
| F2 | Claude B2, Codex B2 | One QA_DIR for all accounts reuses the first account's session (lib.mjs STATE_FILE, launch()) | VALID | `qaDir` per entry, set as QA_DIR per script; test with two accounts |
| F3 | Claude B3, Codex B6 | The sequential replay can pass the 600 s Bash limit | VALID | `--budget-s` default 540, SIGTERM then SIGKILL, not-run entries are broken, summary and result.json always written; test |
| F4 | Codex B1 | Results tied to a stored `was`; several steps of one finding not aggregated | VALID | `was` removed; kind from the current step; `decideFindings()` aggregates; tests |
| F5 | Codex B3 | Follow-up coverage by route match is too coarse; finish misses budget items | PARTIALLY VALID | Follow-ups: replay alone only when the turn changes only the code of the fixed findings and each is decided fixed; else the agent runs as before. Finish: agent also for the `incomplete` items. Round 2: agent also for a changed screen with no replay entry |
| F6 | Codex B4 | Replay ignores the exit code and the browser log | VALID | Script-level `broken` on exit ≠ 0; stored `log` line compared with `logCounts()`; `log` lines start a repair round or a finding |
| F7 | Codex B5 | Fixed from a passing check skips the visual review of shots | VALID | `--items` sets `result` only for findings with no `shots`; `look:` lines for the rest; caller opens after shots; compare.mjs runs again |
| F8 | Codex B7 | Fake step lines must match `step()` (`ok` + 3 spaces) | VALID | Regex and fixtures state the exact format; test that 2 spaces do not match |
| F9 | Codex B8 | The replay-list format is an open decision of the parent plan | INVALID | The lead chat's standing answer: a safe engineering question takes the recommended option and records it under Decisions taken for the owner. Recorded there; the parent plan item now names the decision |
| F10 | Codex NB | QA_DIR may not survive (temp folder, scratchpad) | VALID | Context says so; the fallback is the agent round |
| F11 | Claude NB1 | Round 2 with a clean replay skips screens a fix changed | VALID | See F5 |
| F12 | Claude NB2 | Finish misses `incomplete` items | VALID | See F5 |
| F13 | Claude NB3 | Finish replay-only path does not stop the server or run cleanup.mjs | VALID | Step 10 adds it |
| F14 | Claude NB4 | New failures not added to items.json; compare.mjs not rerun | VALID | Step 8 adds both |
| F15 | Claude NB5 | `no replay` for every open item starts needless agent rounds | VALID | `--retest <ids>`; no-replay only for those ids |
| F16 | Claude NB6 | Main guard misses `process.argv[1] &&` | VALID | Copied in full |
| F17 | Claude NB7 | pack accepts any source path, so a repo file can be run | VALID | Source must be inside the allowed roots |
| F18 | Claude NB8 | A child that ignores SIGTERM hangs run | VALID | SIGKILL after 5 s; test |
| F19 | Claude NB9 | Resume can leave two replay lines | VALID | Step 9 removes the earlier replay line |
| F20 | Claude NB10 | Lane says 16 files, Affected files has 14 | INVALID | 16 was the output of `node .claude/scripts/lane-check.mjs plan`; after the round 1 edits it gives 13, and the lane line says so |
| F21 | Claude NB | auto-pipeline.sh handoff rule 10 not named | VALID | Context names it as not changed, with the reason |
| F22 | Claude NB | Parent plan item 2 says "not written yet" | VALID | Parent plan item 2 names the plan file (lead edit of a plan file) |
| F23 | Claude edge cases | Test data, numeric id, no account or QA_EMAIL, QA_API_URL, relative imports, source = destination, multi-line errors | VALID | validateList rejects numeric ids and relative imports; account null allowed, QA_EMAIL scripts left out; QA_API_URL passed by the caller; pack skips same-file copy; first line of a multi-line error read; unique test data names in header and agent text |
| F24 | Codex edge cases | Mixed results, crash after steps, rate limit, budget, new behavior on a recorded route, folder removed | VALID | Covered by F3, F4, F5, F6, F10 (a 429 makes launch() throw: no step lines, so broken) |

Findings only one validator found: Claude F1, F13–F23; Codex F4, F6, F7, F8, F9, F10.

## Validation response

Accepted and applied: F1–F8, F10–F19, F21–F24. Rejected: F9 (standing answer of the owner for safe engineering questions), F20 (the number is the lane-check output). No owner question. Parent plan changed: item 2 names the plan file and the format decision.
