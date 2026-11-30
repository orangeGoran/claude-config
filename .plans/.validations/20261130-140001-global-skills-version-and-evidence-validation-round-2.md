# Validation round 2: 20261130-140001-global-skills-version-and-evidence

- Claude: ON (APPROVE WITH CHANGES), report `-validation-claude-2.md`
- Codex: ON (NEEDS REWORK), report `-validation-codex-2.md`
- Step a (diff of round 1 edits): no regression found by the self-check; Claude found two (R1, R2 below)

## Regressions

- R1 (Claude blocking 1): the round-1 test "Step 3a has no 'ask'" contradicts the planned text "Never ask the owner". Fixed: the test checks for "Never ask the owner" and no line ending with `?`, word-bounded.
- R2 (Claude blocking 2): round-1 "Order with conflicts" hand-merged lock file hunks, against `skills/merge-parent/SKILL.md:15,60`. Fixed: only the version file gets the rule; the lock file follows Step 3 item 3.

## Findings

| # | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude | Case order missing (`1.4.0/1.3.0/1.4.0`) | VALID | Ordered case list, first match wins |
| F2 | Claude | Keep with a conflict differs from plan 4 (its `t.keep` stop) without saying so | VALID | Named difference with reason |
| F3 | Claude | Changelog command from `changelog.d/AGENTS.md` has the bootstrap base fixed in | VALID (`render.mjs:425`) | The script with `--base origin/<parent>` first |
| F4 | Claude | Check during the uncommitted merge counts staged parent entries | VALID (`changelog-validate.mjs:165`) | Check after the commit, before the push; failure → no push |
| F5 | Claude + Codex (blocking) | Marker key not unique ("working tree", short hash), `contains` not exact, lookup failure, concurrency | VALID | Key = SHA-256 of the first after picture; full-marker match; lookup failure → no post; concurrency named as accepted limit |
| F6 | Claude | `issues` usually holds the PR and its issue, so auto would ask | VALID (`SKILL.md:137`) | The issue wins over the PR |
| F7 | Claude | Dry run loads the old skill through the symlink | VALID | Follow the tree's `SKILL.md` by path |
| F8 | Claude + Codex (blocking) | Step 3a exit not stated for clean and conflict paths | VALID | Exit line in Step 3a; flow in the order decision |
| F9 | Claude | Test setup: createRequire check, `repos` minItems, `QA_HOME` for children | VALID | Tests section |
| F10 | Codex (blocking) | Merge verification has no assertions, no conflict or stop case | PARTIALLY VALID | The skill is LLM text, so no automated harness exists; How to verify now has a clean, a conflict and a stop case with bare assertion commands, local remote only |
| F11 | Codex | README introduction still says it always asks | VALID (`README.md:3`) | Step 4, Affected files |
| F12 | Codex | Plan 4 is planned, not built | RAISED BEFORE (round 1, F19) | None |
| F13 | Codex | Ajv skip can hide the CLI tests | VALID | How to verify: run with packages, report skips |
| F14 | Claude edge | Keep case with a conflicted lock | VALID | Keep decision: Step 3a writes the kept value into the lock fields too |
| F15 | Claude edge | No PR → no labels | VALID | Changelog decision |
| F16 | Claude edge | `set-evidence` on a profile that fails the schema | VALID | Test case |
| F17 | Claude | roadmap "Six plans" | RAISED BEFORE (round 1, F16) | None; for the caller |

Only Claude: F1 to F4, F6, F7, F9, F14 to F16, R1, R2. Only Codex: F10, F11, F13. Both: F5, F8.

## Validation response

Accepted 15 findings and 2 regressions, all applied. F10 partly (no automated LLM harness). 2 raised before. No owner decision needed.
