# Validation round 2: 20261210-102246-big-file-read-rule.md

- Claude (plan-validator): ON — APPROVE WITH CHANGES (`-validation-claude-2.md`)
- Codex (validate-plan): ON — NEEDS REWORK (`-validation-codex-2.md`)

## Regressions from round 1 (step a)

- R1 (fixed before the validators ran): the round-1 edit script used `String.replace` with a replacement that held `$` + backtick (the regex of Step 3), so JavaScript pasted a copy of the plan text into Step 3. The duplicate was removed, the regex end restored, and the `-pre-round-2` snapshot taken again from the repaired file. The later edits use index slices, not `replace`.
- R2 (raised by both validators): the round-1 range rule reached Decisions and Steps but not Contracts (`reason`) and Context (the "only `offset` counts as no range" sentence). Fixed (C2-B1 below).

## Findings

| ID | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| C2-B1 / X2-N1 | Claude (blocking), Codex | Contracts `reason` and Context contradict the range rule of the decision and Step 1 | VALID (regression R2) | Contracts `reason` and Context rewritten to the range rule |
| X2-B1 | Codex (blocking) | `map` read-modify-write can lose a concurrent append; launcher lines land under `## File map` | PARTIALLY VALID | Lock part: RAISED BEFORE (round 1, X-B2), no new evidence. Placement part (new): same as `## Finish` today, readers take Timeline lines from the whole file; decision text extended and a `run-report.selftest.mjs` case added (launcher line after `## File map` survives `map` and is read by `readReport()`) |
| X2-B2 | Codex (blocking) | `$4` under `set -u` in the two-argument preflight call | VALID | Step 5 uses `"${4:-}"`; the write_run_settings test runs the two-argument call under `set -euo pipefail` |
| X2-B3 | Codex (blocking) | `logLine()` loop may not end when other fields are huge | VALID | `project`/`slug` max 200, `session` max 100, `offset`/`limit` cleaned numbers; loop stops at an empty `file`, then no line; test with a 10,000-character `session_id` |
| C2-N1 | Claude | `relFile()` needs `realpathSync` (macOS `/var` symlink) | VALID | Step 1 `relFile()` uses `realpathSync` on both paths |
| C2-N2 | Claude | `Buffer` needs an explicit `node:buffer` import; Hard rules list incomplete | VALID | Import added in Step 1; Hard rules list fixed |
| C2-N3 | Claude | `--test-name-pattern "big-file rule"` can match zero tests | VALID | Step 10 fixes the test title (starts with `big-file rule:`) |
| C2-N4 | Claude | Nullable `slug`/`project`; raw or cleaned `offset`/`limit` | VALID | Contract says both |
| C2-N5 | Claude | Big-file list incomplete, template `auto-pipeline.sh` is 1278 lines | VALID | Context list fixed (`wc -l`) |
| C2-N6 | Claude | Parent says item 14 is "Big files to split" | PARTIALLY VALID | Context names the parent title; "ranks the log" stays (the owner's words) |
| C2-N7 | Claude | Launcher appends after `## File map`; parallel-writer test wording | VALID | Same fix as X2-B1 placement; test reworded (40 processes, one call each) |
| C2-edge | Claude | `./src/...` map path; big file outside the checkout; `{offset: 100, limit: "150"}` | VALID | `setMapLines()` removes `./`; Step 2 cases added |
| X2-N2 | Codex | Real Claude Code behavior unverified | Already covered | Step 13 Open points |

Found only by Codex: X2-B1, X2-B2, X2-B3. Found only by Claude: C2-N1 to C2-N7. Found by both: the `reason` contradiction.

## Validation response

Accepted and applied: C2-B1, X2-B2, X2-B3, C2-N1 to C2-N5, C2-N7, the edge cases. Partially accepted: X2-B1 (placement test, no lock), C2-N6. Raised before: 1 (the lock part of X2-B1). Rejected: none.

## Final edits check

- Diff of `-pre-round-2` against the plan: 38 changed lines, all in Context, Decisions, Hard rules, Contracts, Steps 1, 2, 3, 4, 5, 10 and Tests. Each hunk does what its finding asked.
- Citations: `vscode-session-copy.mjs` (`node:buffer` import), `run-report.mjs` `main()` `edit` (`realpathSync`), `compact-hooks.mjs` `readReport()`, contracts.md **Run report** quote: names only, no line numbers.
- Cross-references: no step added or renumbered; "Step 10", "Step 13" and "Step 5" still point at the right steps.
- Propagation: the range rule now matches in Context, Decisions, Contracts, Step 1, Step 2 and Tests; the log bounds match in Contracts and Step 1.
- Unresolved problems: none.
