# Validation round 2 — 20261208-162759-bookkeeping-by-script

- Run: `--max-rounds 1` (new run after the owner's measurement notes); this is its only round.
- Claude: ON (`-validation-claude-2.md`, APPROVE WITH CHANGES)
- Codex: ON (`-validation-codex-2.md`, NEEDS REWORK)
- Regressions from round 1 edits: 2 (F1 and F2 below: two round 1 fixes did not reach the Tests section). Both fixed this round.

## Findings

| # | Validator | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| F1 | Claude B1, Codex B4 | REGRESSION: the `--row` test still used `=` | VALID | plan Tests vs Contracts | `--row` separator is now `::` everywhere (Contracts, Step 4, Tests) |
| F2 | Claude B2, Codex SF2 | REGRESSION: defects test still said "before `Checks:`" | VALID | `skill-auto-pipeline/SKILL.md` item 7.5.6 "added once at the end" | Test says "at the end of the body" |
| F3 | Claude B3 | Part 1 item 5 oscillation result has no writer after item 10 changed | VALID | `skill-6-finish/SKILL.md` Part 1 items 5, 10 | Step 4: item 5 writes it with `finish --line`; render test |
| F4 | Claude B4 | Exit 0 leaves Code review, Test review, Architecture, Merge conflicts, Summary stale | VALID | `skill-5-ship/SKILL.md` Step 5; `skill-6-finish` Part 4 item 3 | Step 4 Part 4 item 3: the model updates each of these only when its condition holds |
| F5 | Codex B1 | Path check lexical; symlinked folders unchecked | VALID | — | Contracts: `lstat` on the report, real-path check of its folder, `--out` in the real folder and not a link; tests |
| F6 | Codex B2 | Status and path steps stay stale after restored ticks | VALID | `decision-sheet/SKILL.md` Status and path rules | Contracts "Status and path" rule (recompute when the counts change); tests for a tick and an untick |
| F7 | Codex B3 | `### Changes` lists base commits after a merge | INVALID | `<base>..HEAD` excludes commits reachable from `<base>`, so merged base commits are not listed; same range as `skill-5-ship` Step 5 (`git log --oneline origin/<base>..HEAD`) | Contracts sentence that says so (no behaviour change) |
| F8 | Codex SF1 | The ticket read cannot be verified | INVALID | `gh issue list --label from-pipeline --state open` ran in this plan session (4 tickets, #95, #85, #84, #83) | none |
| F9 | Codex edge | Duplicate new-sheet keys, repeated markers | VALID | — | Fallback list and tests |
| F10 | Codex edge, Claude SF | Path step number | VALID | — | New number, live text; test |
| F11 | Codex edge | Renamed or deleted files in `edit --changed` | VALID | — | Tests (`--hash head`: deleted file gets its HEAD hash; rename gives two lines) |
| F12 | Claude SF | Checks line rule unclear | VALID | real PR body Verification table | Contracts: pass/fail/skip per row and line, names, one count per check |
| F13 | Claude SF | Affected files item list differs from Step 4 | VALID | — | Affected files list fixed |
| F14 | Claude SF | Part 2 item 1 in both template branches | VALID | `skill-6-finish` `@@IF HAS_TICKETS@@` / `@@IFNOT HAS_TICKETS@@` | Step 4 names both; render test with and without tickets |
| F15 | Claude SF | `finish --line` can reset a q line URL on a resume | VALID | — | `--question q<n> --text` pair, never replaces; `--line` never replaces a q line; tests |
| F16 | Claude SF | A quoted `|` may read as a pipe in a headless run | VALID (risk) | AGENTS.md "no pipes" rule | No argument has a `|`: `--row` uses `::`, q lines use `--question`; Rules bullets say "no `|`" |
| F17 | Claude SF | `node:url` not listed | VALID | — | Hard rules list |
| F18 | Claude Measurement | "`git hash-object` drops to 0" too strong | VALID | undo and resume checks keep it | Measurement wording |

Found by one validator only: F3, F4, F12–F18 (Claude); F5–F9, F11 (Codex). Both: F1, F2, F10.

## Validation response

Accepted: F1–F6, F9–F18. Rejected with evidence: F7, F8. No owner decision needed.

## Final edits check

Searched the plan for the old forms after the edits: no `'<check>|`, no `=reused`, no "before `Checks:`", no `--line '- q…'` call in the Steps, no "drops to 0". One test (old Tests line 164) and one test (old line 165) conflicted with a first draft of F6 (a fallback on changed counts); replaced the fallback with the recompute rule and rewrote both tests to match (Contracts "Status and path", Tests `pr-body` items). Added the `--question` and oscillation strings to the render test (Tests, `test/run-report.test.mjs`). Unresolved: none.
