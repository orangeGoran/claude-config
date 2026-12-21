# Validation round 6: 20261214-122554-compaction-restore-and-skill-list.md

- Claude: ON (`-validation-claude-6.md`, APPROVE WITH CHANGES, 0 blocking)
- Codex: ON (`-validation-codex-6.md`, NEEDS REWORK, 1 blocking)
- Regressions from round 5 edits (step a): none. Citations, cross-references (`step 5`, `step 7`) and propagation (PLAN_RULE text ↔ test bullet; owner note ↔ Owner note test) checked.

## Findings

| # | Source | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Codex (blocking) | A fence-like content line (`~~~javascript`) closes the block, so a fake heading or step after it gets parsed | VALID | Step 3: a closing fence holds only the fence character (at least as many), plus whitespace. Test bullet `planParts`: `~~~` block with `~~~javascript`, fake `## Fake` and fake `9. `. |
| F2 | Codex (should fix) | A skipped step answered later still counts as handled | RAISED BEFORE (round 1 F14, round 3 F9) | No change; Context known gap. |
| F3 | Codex (edge) | A repeated step number could drop work | PARTIALLY VALID | Step 3 says a repeated number starts no entry and stays in the text of the item above (no work lost); test bullet added. No fallback needed. |
| F4 | Codex (concern) | Hiding and range reading not proven by tests | RAISED BEFORE (round 5 F6) | No change. |
| C1 | Claude | Step-text budget does not count the label and owner-note lines | VALID | Step 5 counts both; step 7 says the same; Worst case test runs once more with an owner-marked step. |
| C2 | Claude | "33" owner-marked lines is stale; the step 12 example is a PR-body step | VALID | Step 3: "about 50 (2026-12-21)" and the right example. |
| C3 | Claude | Context names ddc8ff92, main is fb91b58c | VALID | Context names fb91b58c and the later commits. |
| C4 | Claude | Template selftest does not import `postText()`/`jsonPrefix()` today | VALID | Breaking changes consumers corrected (`compact-hooks.selftest.mjs:124,157,239` import `CONTINUE_RULE`, `guardEdit`, `timelineOf`, `readReport`). |
| C5 | Claude | `test/bootstrap-project.test.mjs` is 820 lines | PARTIALLY VALID | Keep the test next to the existing lean start test; step 12 says why (820 + about 60 is under the about-900-line limit of parent item 14). |
| C6 | Claude | Step 11(c) should use the empty-safe `${X[@]+…}` form | VALID | Step 11(c) uses it (as `auto-pipeline.sh:542,551`). |
| C7 | Claude | Short form: header printed or not | VALID | Step 7: no header and no owner note in the short form; Small room test checks no `Plan header:` line. |

Only Codex found F1–F4; only Claude found C1–C7.

## Validation response

- Accepted: F1, F3 (partly), C1, C2, C3, C4, C5 (partly), C6, C7.
- Raised before: F2, F4.
- Owner decisions: none.

## Final edits check

- Diff of round 6 read hunk by hunk; the three checks (citations, cross-references, propagation) done.
- Fix made: step 7 named only "index and header lines" for the step-text room after C1 changed step 5; step 7 now says "index, header, label and owner-note lines, as in step 5" (section Steps, step 7).
- Lane check: `full (R1 size: 6 files, limit 4)`; the lane line stays `full`.
- Unresolved problems: none.
