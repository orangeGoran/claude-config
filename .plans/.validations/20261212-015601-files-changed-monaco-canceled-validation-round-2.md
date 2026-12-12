# Validation round 2: 20261212-015601-files-changed-monaco-canceled

- Claude: ON (APPROVE WITH CHANGES) — `-validation-claude-2.md`
- Codex: ON (NEEDS REWORK) — `-validation-codex-2.md`
- Regressions from round 1 edits (step a): 0. Citations re-opened (main.js `const byId` / `let closedGroups` / `get closedGroups()`, monaco.js fold and keydown handlers); no step renumbered; fixes reached Goal, Decisions, Affected files, Steps, Tests, Browser test, How to verify.
- Raised before: 0

## Findings

| # | Finding | Raised by | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | A no-PR plan shows no "Not in the PR yet" group (`viewFiles()` sets `where = null`), so the fold/reload browser check and that sibling cannot run. | Claude (blocking) | VALID | Fold check removed from the browser test; Harness constraints explains it; save proved by the saveClosedGroups unit test + source check. |
| F2 | On the no-PR path the old code may cancel no diff (fewer paints); step 1 had no outcome for 0; the paint chain cited is the PR path. | Claude (blocking) | VALID | Step 1 uses a large file and layout/file clicks during the diff; Confirmed (≥1) / Not confirmed outcomes defined; Context notes the no-PR path. |
| F3 | Step 1 "different shape" path left the guard grep and the zero-error goal incoherent. | Codex (blocking) | VALID | Not-confirmed path: skip steps 2–3, their tests and the `watchMonacoCancel` verify line; report "#208 not fixed" under Open items; changelog names only the names fix. |
| F4 | Passing `localStorage` as an argument evaluates the getter outside the helper's `try`. | Codex (blocking) | VALID | saveClosedGroups(groups, getStore); fold calls it with `() => localStorage`; test with a throwing getter. |
| F5 | Old/new comparison used the real :4899 dashboard without the fixture or an ownership check. | Codex (blocking), Claude | VALID | Old side is step 1 on the same fixture with the old code; :4899 not used. |
| F6 | `HOME=` must come after `DASH_PORT=` to match the run allow rule. | Claude | VALID | Commands rewritten (rule verified in `.claude/scripts/auto-pipeline.sh` RUN_EXTRA_ALLOW). |
| F7 | Exact source-check regexes; the old line is `[...byId(` (spread dot). | Claude | VALID | Regexes written in Tests. |
| F8 | ResizeObserver stub + dynamic import in each new test. | Claude | VALID | Added to Tests. |
| F9 | Sibling search for the same undeclared-name defect. | Claude, Codex | VALID | Done while planning (`grep -rn -w -e byId -e closedGroups apps/dashboard/features/pr/`): only monaco.js has bare uses; result in step 4, grep repeated after the edit. |
| F10 | Real event shape and preventDefault effect on the page-error count not verifiable by reading. | Codex | VALID (note) | Already covered by step 1 and Harness constraints. |

Only Claude found F1, F2, F6, F7, F8; only Codex found F3, F4.

## Validation response

Accepted: F1–F10. Rejected: none. Owner questions: none.

## Final edits check

Diff of `-pre-round-2.md` against the plan read hunk by hunk.

- Fixed: Decisions bullet and Affected files still named saveClosedGroups(groups, store) after the step 4 change → now getStore (Decisions, Affected files).
- Fixed: step 1 did not count the keydown errors that the browser test compares against → step 1 now types in the search box and presses ↓ (Steps).
- Fixed: How to verify ran the `watchMonacoCancel` grep unconditionally → note that it runs only when step 1 confirmed (How to verify).
- Fixed: Context named only the PR paint chain → one sentence on the no-PR path (Context).
- Fixed: the sibling grep first written with `[^.]` would have missed the spread case in monaco.js itself → replaced by `grep -rn -w`, run once while planning (Steps).
- Citations checked: `localOnly()` (page/js/pr/tabs.js), `renderLocalTab()` (features/pr/selected-lines.js), `viewFiles()` (features/pr/not-pushed.js), RUN_EXTRA_ALLOW (.claude/scripts/auto-pipeline.sh).
- Unresolved: none.
