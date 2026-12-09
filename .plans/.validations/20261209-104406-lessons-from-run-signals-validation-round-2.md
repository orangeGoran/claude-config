# Validation round 2 — 20261209-104406-lessons-from-run-signals.md

- Claude (plan-validator): ON — APPROVE WITH CHANGES — `.plans/.validations/20261209-104406-lessons-from-run-signals-validation-claude-2.md`
- Codex (validate-plan): ON — NEEDS REWORK — `.plans/.validations/20261209-104406-lessons-from-run-signals-validation-codex-2.md`
- Regressions from step a (round 1 edits): the round 1 example rule (F4) was written in three different forms (Goal, Context, Step 2, Tests) — REGRESSION, fixed by G1 below. No other regression: Claude confirmed the round 1 fixes F1–F3, F6, F7 landed.

## Findings

| # | Raised by | Finding | Verdict | Evidence | Action |
| --- | --- | --- | --- | --- | --- |
| G1 | Claude (blocking) + Codex (concern) | The stored example has three different rules; Step 2 fails the plan's own tests | VALID (REGRESSION of round 1) | plan Goal step 2, Context, Step 2, Tests | Examples removed: no free text is stored (see G2) |
| G2 | Codex (blocking) | Shape and example rules can keep secrets: a plain positional word (`echo hunter2-test`), full file paths, question titles, stopped reasons | VALID | `watch.mjs` `redact()` patterns; plan Step 1/2 | Context "No free text is stored or printed: only fixed categories"; `SUBCOMMAND_TOOLS` and `COMMON_FOLDERS` allowlists (Step 1); `needs you:` kind only, `(other kind)` for other text (Step 3); stopped reason keeps only plain lower-case words (Step 10); secret tests |
| G3 | Codex (blocking) | Quote rule: operators outside single quotes vs the test "pipe inside double quotes is not compound" | VALID | plan Step 1 vs Tests | Step 1: operators outside both quote types; substitution outside single quotes; escaped operators are text; tests |
| G4 | Codex (blocking) | The JSON shape of a lesson is not defined (Map/Set risk) | VALID | plan Step 10 | Contracts: full `--json` shape with an example; Step 10 returns it; test `JSON.parse(JSON.stringify(list))` and e2e values |
| G5 | Codex (blocking) | The 50-key cap can make counts short with no sign | VALID | plan Contracts | Cap 100 per part with `cut` counts; `cutRuns` in the output and a text line |
| G6 | Claude (should fix) | Step 8's fixture log has no `permission_denials` | VALID | `test/insights.test.mjs` fixtures (lines 31–37, 67) | Step 8 names the fixture entry |
| G7 | Claude (should fix) | `docs/plans-dashboard.md` `upgraded` sentence not named | VALID | `docs/plans-dashboard.md` line 925 | Step 12 |
| G8 | Claude (should fix) | Do `runs`/`projects`/`unread` count all lines or only after `--since`? | VALID | — | Contracts and Step 10: after `--since` |
| G9 | Claude (should fix) | `stoppedKey()` path not defined | VALID (superseded) | — | Reason keeps only `/^[a-z][a-z-]*$/` words |
| G10 | Claude (should fix) | "log is gone" test only for `v: 1` | VALID | `test/insights.test.mjs` 1015 | Step 8 and Tests: a `v: 2` case |
| G11 | Claude (edge) | Bash command missing or not a string; empty `needs you:` title; impossible `--since` date | VALID | — | Steps 1, 3, 10; tests |
| G12 | Codex (concern) | Missing-log wording: a log absent at the folder read is never visited | VALID | `insights.mjs` line 573 | Breaking changes wording |
| G13 | Codex (concern) | `permission_denials` format not verified | INVALID | Verified in planning (round 1 F19: `node -e` over two real logs, keys `tool_name,tool_use_id,tool_input`, no repeats); stated in Context | none |
| G14 | Codex (edge) | Malformed `permission_denials`; report with no Timeline; escaped operators; malformed phase costs, ties, bad dates | VALID | — | Steps 2, 3, 1, 10; tests |

Only Claude found: G6–G11. Only Codex found: G2–G5, G12–G14. Both: G1.

## Validation response

All blocking findings (G1–G5) are VALID and applied; the round 1 regression (G1) is fixed by dropping free-text examples. G13 is rejected with the planning evidence. No finding needs an owner decision: storing no free text is stricter than before and keeps the owner's "private" decision.

Round 2 has accepted fixes → round 3.
