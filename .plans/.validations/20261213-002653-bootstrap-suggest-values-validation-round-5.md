# Validation round 5: 20261213-002653-bootstrap-suggest-values.md

Re-validation against main on 2026-12-16 (32 commits since the 2026-12-13 validation). This run: `--max-rounds 1`, round k = 1. Owner decisions 1A, 2A, 3C, 4B, 5A and the header (Tickets #246, Sprint pipeline-diet-3b) kept.

- Claude: ON (`-validation-claude-5.md`, NEEDS REWORK, 1 blocking)
- Codex: ON (`-validation-codex-5.md`, NEEDS REWORK, 2 blocking)

## Findings

| # | Finding | Validator | Verdict | Plan change |
| --- | --- | --- | --- | --- |
| K1 | `pipeline.unitPaths` no longer makes any run skip: no pipeline step calls `covers full` (commit 89a982ad) | Claude (blocking) | VALID (`references/contracts.md:284`, `references/checklist.md:84`; grep finds no caller outside suite-mark) | `unitPaths` leaves `SUGGEST_FIELDS` (lead-chat safe choice, the parent's own rule); step 5 now says so; the Markdown scan, `git ls-files`, `codeTexts`, `excluded` and their tests go; Goal, example, Context, step 12, 13c, 15, tests updated; new decision bullet |
| K2 | Markdown exclusion scan cannot prove Markdown is irrelevant | Codex (blocking) | Same claim as round 4 J3 (no new evidence); moot after K1 | none beyond K1 (the scan is gone) |
| K3 | Proof always starts with "Test (full)", also for a testScoped/testE2e-only change | Codex (blocking) | VALID (13c step 1 ran for any saved command) | 13c: steps 1–2 only when `stack.commands.test` was saved or the shards gap has a suggestion; step 3 runs alone; decision bullet |
| K4 | Shards gap offered while `stack.commands.test` is declined | Codex (should fix) | VALID (`needs` cannot be met) | step 6: no suggestion, reason names the declined command; unit test; decision bullet |
| K5 | `needOf()` now reserves cores (`suiteBudgetOf()`): budget 10 → 2 cores per part, all 4 start | Claude | VALID (template check-slot.mjs:290-305) | example step 8; effect text "whole suite budget" |
| K6 | render.mjs is 1727 lines, not 1721 | Claude | VALID (`wc -l`) | Reference implementation |
| K7 | contracts.md lenient-mode list not updated by step 11 | Claude | VALID (contracts.md "Owner values" paragraph) | step 11 + Affected files |
| K8 | `TEST_EXT_RE` could be imported, not copied | Claude | moot after K1 | none |
| K9 | CLI test should use `GIT_ID` of the helpers | Claude | VALID (`test/bootstrap-project-helpers.mjs:190`) | E2E setup |
| K10 | `--json` scans every code file on each call | Claude | moot after K1 (`repoFacts` reads no file list now) | step 2 says so |
| K11 | `pipeline.unitTestFiles` not covered | Claude | scope note only | Context "Not covered" |
| K12 | Test workers on (`remote.json`): a part can run on another computer, so the timing is wrong | Claude | VALID (`remoteOf()` template check-slot.mjs:898, use at 1266-1284) | step 7 `remote` field, lineFree not free; step 11 JSON; 13c; tests; decision bullet |

Only Claude found the moved facts (K1, K5–K7, K9, K12); only Codex found the proof-flow and declined-dependency gaps (K3, K4).

Regressions (step a): none (k = 1).
Raised before: 0 formally (k = 1); K2 repeats round 4 J3.

## Parent plan

Changed: scope line (no `unitPaths`), the "today" line (suite budget, no Final run), the field-list decision (why `unitPaths` left).

## Final edits check

- Searched the plan for `unitPaths`, `Final run`, `excluded`, `ls-files`, `codeTexts`, `4 gaps`, `core budget`, `TEST_EXT_RE`, `Markdown`: each left mention is intended (the "not covered" notes, step 5, the refusal tests).
- Fix in this check: Context "Decisions taken for this plan" still said "the four fields only" → now names the change.
- Step references 3, 5, 6, 7, 9 still point at the right steps (no renumbering; step 5 kept its number with new content).
- Lane check: unchanged (`full (off: pipeline.fastLane is not set)`).
- Unresolved: none.

## Validation response

All blocking findings are fixed (K1, K3; K2 is moot after K1). No owner question: the field list is a lead-chat safe choice in the parent plan, and the owner decisions 1A–5A did not change.
