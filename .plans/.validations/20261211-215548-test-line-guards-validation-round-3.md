# Validation round 3: 20261211-215548-test-line-guards.md

Run after the owner answer to question 1 (A: Codex test runs wait in the line).

- Claude: ON (APPROVE WITH CHANGES, no blocking) — `20261211-215548-test-line-guards-validation-claude-3.md`
- Codex: ON (NEEDS REWORK, 4 blocking) — `20261211-215548-test-line-guards-validation-codex-3.md`
- Regressions: none (first round of this run).

## Findings

| ID | Validator | Kind | Finding | Verdict | Action |
| --- | --- | --- | --- | --- | --- |
| H1 | Codex | Blocking | The plan takes option A of the open read-only question | PARTIALLY VALID | A is today's state, so no step depends on the answer (AGENTS.md Plans: continue with the steps that do not depend). The question now names the one step that answer B adds; Step 12 says "while the owner question is open". |
| H2 | Codex | Blocking | The self-test pass rule accepts any `.claude/scripts/<name>.selftest.mjs` | VALID | `CORE_SELFTESTS` list (the core template self-tests, checked by a `readdirSync` test); a non-core name is blocked. |
| H3 | Codex | Blocking | `env CI=1 npm test` is not matched | VALID | `env` skips its options and the `VAR=value` words after it; tests. |
| H4 | Codex | Blocking | Copied paths with spaces or shell characters | VALID | Copy only paths that match `^[A-Za-z0-9._/@+-]+$`, else the placeholder; tests. |
| H5 | Claude | Should fix | Breaking changes says "Steps 5–6" | VALID | Step 7. |
| H6 | Claude | Should fix | Step 8 says "Steps 8 and 9" | VALID | "Steps 7, 8 and 9". |
| H7 | Claude | Should fix | Step 11 adds to a section Step 12 writes | VALID | Swapped: Step 11 writes the section, Step 12 adds the Codex text; owner decision line names Steps 9, 10 and 12. |
| H8 | Claude | Should fix | Long-wait rule has no trigger Codex can know | VALID | Rule now: a row that stopped while still in line (`in line:` with no `started after`) is never `- failed:`; the watchdog covers the time limit. |
| H9 | Claude | Should fix | Test-review "Test (full)" reason no longer true | VALID | Reason changed, token kept. |
| H10 | Claude | Should fix | `description:` lines say "limited to the worktree" | VALID | Changed in Step 9; test. |
| H11 | Claude | Should fix | Sandbox hard link, `ps` EPERM, `$HOME` in a headless argument not verified | VALID | Harness constraints: owner checks of Step 16, with the fallback of each. |
| H12 | Claude | Should fix | `pool: EACCES` | VALID | `pool: …` (EPERM or EACCES). |
| H13 | Codex | Non-blocking | Plan 1 not merged | RAISED BEFORE (Waits for line covers it) | No change. |
| E1 | Claude | Edge cases | Missing pool folder; Codex command limit; implement wait with a Codex test step | VALID | Step 10 evidence text; Step 9 (d); the test step's scoped gate runs every file. |

Found by one validator only: H1–H4 (Codex); H5–H12 (Claude).

## Validation response

All four Codex blocking findings are applied (H1 as a wording change). No new owner question. The open owner question "The read-only Codex reviews stay outside the line" stays open.

## Final edits check

Read each hunk of `diff -u pre-round-3 plan`. Step references: Steps 4, 7, 8, 9, 10, 11, 12, 13, 16 point at the right steps after the swap of 11 and 12. Propagation: `CORE_SELFTESTS` reaches Decisions ("What passes"), Step 2 and Tests; the `env` rule reaches Decisions and Tests; the path rule reaches Decisions and Tests; the Codex texts reach Decisions, Steps 9, 10, 12, 16, Tests and Harness constraints. Fix made in this check: the Tests bullet about the rendered Codex skills had a broken sentence; rewritten (Tests). Unresolved problems: none.
