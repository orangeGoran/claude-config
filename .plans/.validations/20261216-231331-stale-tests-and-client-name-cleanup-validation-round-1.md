# Validation round 1 — 20261216-231331-stale-tests-and-client-name-cleanup

- Claude: ON (APPROVE WITH CHANGES, 1 blocking) — `-validation-claude-1.md`
- Codex: ON (APPROVE WITH CHANGES, 0 blocking) — `-validation-codex-1.md`
- Regressions: 0 (first round of the run)

## Findings

| # | Raised by | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude (blocking) | GIT_CONFIG_GLOBAL=/dev/null does not stop git from reading the default ignore file (`$XDG_CONFIG_HOME/git/ignore`); the Step 5 test cannot see it | VALID | Step 4 also sets core.excludesFile=/dev/null through GIT_CONFIG_COUNT/KEY_0/VALUE_0; Step 5 has case B with XDG_CONFIG_HOME. Decisions, Reference deviations and Tests updated. |
| F2 | Claude | The name pattern matches 3 tests: assert pass ≥ 3 | VALID | Step 5 asserts ≥ 3 and names the 3 tests. |
| F3 | Claude | The guard test checks only client and paths | PARTIALLY VALID | Adds the group check (starts with acme). name and short stay free made-up words; the plan says so. |
| F4 | Claude | Step 6 (owner copy) belongs under Open items | VALID | Hard rules line names it next to the restart. |
| F5 | Codex | The guard passes on an empty projects array | VALID | The test asserts a non-empty array. |
| F6 | Codex + Claude | Test counts not verified by the validators | NO CHANGE | The counts come from runs of this session (2026-12-16, commands in ## Goal); the pipeline runs How to verify again. |

Only Claude: F1–F4. Only Codex: F5.

## Validation response

All valid findings applied. No owner decision needed.
