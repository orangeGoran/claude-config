# Validation round 1 — 20261208-162824-fresh-session-every-step.md

- Claude: ON (`-validation-claude-1.md`, NEEDS REWORK)
- Codex: ON (`-validation-codex-1.md`, NEEDS REWORK)
- Regressions from the previous round: none (first round)

## Findings

| # | Validator | Finding | Verdict | Plan change |
| --- | --- | --- | --- | --- |
| C1 | Claude | `sh -c '<one command>'` execs `node`, the live mark leaves `ps` | VALID (validator proved it on macOS) | `; exit $?` in the `sh -c` text (Decisions, Goal example, step 4, Tests) |
| C2 | Claude | the liveness test cannot fail: the `bash -c` body of `pipelineBash()` holds the mark | VALID (`pipelineBash()` passes the body as `bash -c`; `chainSetup().run()` puts the prompt in it) | step 10: prompt, chain and report through env vars; test asserts `sh -c` + mark, with a negative control |
| C3 | Claude | `set -euo pipefail`: a failed `suite-mark start` or `record` stops the chain | VALID (`start_session()` background block; `suite-mark.mjs` exits 2) | Decisions (guards), step 4 (every command guarded; `start` failure runs no suite), Tests (start and record failures) |
| C4 | Claude | re-entry repeats or loses work at the Scoped-gate fallbacks, the decision-sheet test gate, finish Part 1 and Part 4, after a Fix round, and with an uncommitted file in ship | VALID (`skill-5-ship` Step 1 item 3; `skill-6-finish` Step 0) | the suite cut only at the first Final run, one per run, clean tree in pr mode (Goal item 2, Decisions, step 3, step 9, Tests) |
| C5 | Claude | more existing tests break than named | VALID | step 10 lists each assertion |
| C6 | Claude | expected `--base origin/main` is wrong for the example answers | VALID | Tests: base and version file from the rendered answers |
| C7 | Claude | `next_fresh_phase` matched `— handoff: written; ` but `handoff_cuts()` matches anywhere | VALID | step 3 and Decisions: the same match |
| C8 | Claude | How to verify used `npm test` | VALID (AGENTS.md "Test (full)" row) | `node .claude/scripts/check-slot.mjs full` |
| C9 | Claude | step 1 should name the new `usage()` range | VALID | step 1 names `2,36p` → `2,37p` |
| X1 | Codex | a failed result can be read twice after a Fix round | VALID | one suite cut per run; `suite result read` line; the result used once (Decisions, step 9) |
| X2 | Codex | a green suite with a failed `record`, or a failed `start`, has no defined re-entry | VALID | the session uses a result only for a failed run; any other case runs the suite in the session (Decisions, step 4, step 9, Tests) |
| X3 | Codex | the launcher hardcodes `check-slot.mjs full`; a project may have another or no "Test (full)" | VALID | the suite cut only when the AGENTS.md row is `node .claude/scripts/check-slot.mjs full`; exit 2 → run in session (Decisions, step 9) |
| X4 | Codex | the real `sh -c` process keeps the mark; check on a real run | VALID (non-blocking) | Harness constraints: the first upgraded run checks the dashboard card |

Only Claude found C1–C9 (C4 is the largest: it changed the scope of the suite cut). Only Codex found X1–X3.

## Validation response

All 13 findings are valid and applied to the plan. No finding needed an owner decision: narrowing the suite cut to the first Final run keeps decision 1A ("no wake-ups" for the full suite run that the parent's cause 4 measured) and is recorded under **Decisions taken for the owner**, with the remaining wake-ups named ("The other wake-ups stay").
