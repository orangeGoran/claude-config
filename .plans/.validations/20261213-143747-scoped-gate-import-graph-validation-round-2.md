# Validation round 2: 20261213-143747-scoped-gate-import-graph

- Claude: ON (NEEDS REWORK) — `.plans/.validations/20261213-143747-scoped-gate-import-graph-validation-claude-2.md`
- Codex: ON (NEEDS REWORK) — `.plans/.validations/20261213-143747-scoped-gate-import-graph-validation-codex-2.md`
- Regressions from round 1 edits: 1 (F1 below: the round-1 folder rule let `'/'` through)
- Raised before: 2

## Findings

| ID | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude (blocking) | REGRESSION: a `'/'` text (`apps/scout/scout.mjs:57`, `server.mjs`, `get('/')` in `dashboard-helpers.mjs:262`) passes the round-1 folder rule and links whole parent folders; two real-repo asserts would fail | VALID | Folder link needs a non-empty last part (not `.`/`..`), no leading `/`, and only from the file-folder or root candidate; case for `split('/')` and `` `/${slug}` `` |
| F2 | Claude (blocking) | The "Folder text" case cannot fail: the text holds `new`, the key of `new.js` | VALID | Changed file `src/feature/tax.js`; assert on `importGraph()` too |
| F3 | Claude | money, alias and tsconfig-string cases pass through the name key | VALID | Asserted on `importGraph()` |
| F4 | Claude | Parent-folder candidates folder-link `..` runs (`watcher-helpers.mjs:343`) | VALID | Folder links only from file-folder and root candidates |
| F5 | Claude | Step 2: the walk continues through test files | VALID | Sentence added |
| F6 | Claude | Step 4 count: write the setup exactly (4 fillers + `src/app.test.js` = 5 of 7) | VALID | Setup written |
| F7 | Claude | Comma run of plain array words can join into a folder path | VALID (note only) | Named as an accepted over-match in the decisions |
| F8 | Codex (blocking) | Implement folder rule omits `pipeline.e2ePaths` | VALID (`isUnitTestPath()`, `suite-mark.mjs:356`) | Step 6 and the decision name `pipeline.e2ePaths`; harness constraint: skill text, no test |
| F9 | Codex (blocking) | Graph hit drops the name key for JS/TS tests with run-time paths; asks for an owner decision | RAISED BEFORE (round 1, F4) | No new evidence. The owner's 1A says "import graph, not the name-key text match"; the residual risk and the non-JS fallback are in the plan |
| F10 | Codex (blocking) | Changelog validator not in the root Commands table | RAISED BEFORE (round 1, F16) | Rejected again: allow rule in `.claude/settings.json`, named in `changelog.d/AGENTS.md` |
| F11 | Codex | Trailing-comma removal must be string-aware | VALID | One string-aware scan for comments and trailing commas; case with `,}` in a value |
| F12 | Codex | The "exactly half" scenario of the replaced case (`:960`) | VALID | Dropped, with the reason |

Only Claude found F1–F7; only Codex found F8, F11, F12.

## Validation response

Accepted: F1–F8, F11, F12. Raised before: F9, F10 (no plan change). No owner question.

## Final edits check

- Read every hunk of `diff -u pre-round-2 plan`. Each does what its finding asked.
- Citations: `apps/scout/scout.mjs`, `server.mjs`, `apps/dashboard/test/dashboard-helpers.mjs` hold `'/'` (round-2 Claude report, lines 57/206/262); `apps/dashboard/test/features.test.mjs:89` holds `'../features/'` (checked this session). No `:line` was added to the plan.
- Cross-references: no step was added or renumbered; "the grep of Step 8" still points at Step 8.
- Propagation: the folder rule is the same in Decisions and Step 1; the e2e rule is the same in Decisions and Step 6; the dropped "4 of 8" scenario is named in Step 4; the Tests section uses `tax.js` in both the `importGraph()` and the CLI parts.
- Fixes made in this check: none needed. Unresolved: none. The real-repo negative asserts (scout tests not in the `watcher.mjs` list; `dashboard-helpers.mjs` not a direct importer of `sprint-issue.mjs`) depend on the F1 fix; no validator re-read them after it.

## Status

READY (round 2 edits self-checked)
