# Validation round 2 — 20261207-093511-unit-suite-reruns

- Claude (plan-validator): ON — NEEDS REWORK (`-validation-claude-2.md`)
- Codex: ON — NEEDS REWORK (`-validation-codex-2.md`)
- Regressions from round 1 (diff pre-round-1 → pre-round-2): none. Citations re-opened: selftest `covers` usage case, bootstrap-project test titles; step numbers 0–11 and the "step 11" references checked.

## Findings

| # | Source | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude B1 | `covers <e2e\|full>` in a Commands row puts a pipe in a table cell; the checklist row too | VALID | Row command `covers <suite>`, title "suite e2e or full"; checklist text in words; test asserts no pipe |
| F2 | Claude B2, Codex B1 | Self-test fixtures contradict the rule (1-char keys `a`, `x`; base fixture's `src/app.test.js`; half rule with 2 tests) | VALID | New `fullRepo()` fixture with 6 filler tests; keys ≥ 3 chars; `src/app.test.js` counted in each list; a short-key case added |
| F3 | Claude B3 | Ship's full run is not wrapped in `start`/`record`, so finish compares with an old mark | VALID | Step 5 wraps ship's full run (version-bump blocks); test assertion added |
| F4 | Claude B4 | `TEST_FILE_RE` also picks end-to-end spec files | VALID | Test files exclude an `e2e` path part and `pipeline.e2ePaths` matches; self-test added |
| F5 | Codex B2 | A name match does not prove that every dependent test runs (indirect imports) | PARTIALLY VALID | Not a redesign: the owner's idea (3) puts this on the project answer `pipeline.fullPaths` (shared code). Written as a "Known limit" decision with the reason; the Open point stays open until a later full run shows no missed failure |
| F6 | Claude O1 | Precision gaps: base-name list, root files, deleted tests, submodules, case, version-only raise | VALID | Selection rule names each: repo files list, root non-unique → no key, deleted test needs no test, unknown submodule → covered, case-sensitive, version-only raise out of the scope; self-tests for root, deleted, version |
| F7 | Claude O2 | Breaking changes misses more tests (2263, 2306 order list, 2128 Commands row) | VALID | Listed by test title |
| F8 | Claude O3 | Ship "One exception" sentence and the reuse opening condition need a rewrite | VALID | Step 5 rewrites both |
| F9 | Claude O4 | Stale "as in the regression gate" reference for the e2e wrap | VALID | Step 4 changes it to "as in the Unit-suite gate" |
| F10 | Claude O5 | contracts.md has no separate suite-mark text | VALID | Affected files and step 7: only the new row |
| F11 | Claude O6 | Smaller: start-line wording, `existsSync` import, other test names, multi-file "Test (one file)", two self-tests pass today | VALID | Start-line wording fixed; step 2 adds the import; contracts names the unfound test names; step 4(b) says how to pass several files; the merge-only-.plans case is marked as a guard |
| F12 | Codex S1 | The Open point needs both paths seen | VALID | Harness constraints say so |

Only Claude found: F1, F3, F4, F6–F11. Only Codex found: F5.

## Validation response

All blocking findings were applied, F5 as a stated limit of the owner's chosen design (no owner question: the owner's request already says a project answer decides when the full suite runs).

## Final edits check

Read each hunk of `diff -u pre-round-2 → plan`:

- Citations: the test titles in Breaking changes were taken from `grep -n "^test(" test/bootstrap-project.test.mjs` in this round; no `:line` citation was added.
- Cross-references: steps keep the numbers 0–11; "step 11" (Known limit, Harness constraints) points at the Open points step.
- Propagation: the `covers <suite>` row is in Contracts, Affected files (render.mjs), step 3 and the Tests; the e2e exclusion is in the rule, step 2 and the Tests; ship's wrap is in step 5 and the Tests. The prose usage `covers <e2e|full>` in Contracts and step 1 is not in a table, so it stays.
- Fix made in this check: none needed.
- Unresolved problems: none.
