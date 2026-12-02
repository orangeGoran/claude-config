# Validation round 2 — 20261201-163115-suite-marks

- Claude: ON (`20261201-163115-suite-marks-validation-claude-2.md`, APPROVE WITH CHANGES, 0 blocking)
- Codex: ON (`20261201-163115-suite-marks-validation-codex-2.md`, NEEDS REWORK, 2 blocking)
- Regressions from round 1 (step a, diff pre-round-1 → pre-round-2): none. Claude confirmed every round-1 fix landed in all sections; the step cross-references (Step 7 → step 5, Step 11 → steps 7 and 8) point at the right steps.
- Raised before: 0

## Findings

| # | Raised by | Finding | Verdict | Evidence / action |
| --- | --- | --- | --- | --- |
| F13 | Codex (blocking) + Claude (edge case) | A submodule entry of only its HEAD misses edits and untracked files inside it, and an uninitialized submodule | VALID | Plan Step 1 `entryOf`: `160000:dirty` / `160000:uninitialized`, always counted as changed; unit cases with a real submodule |
| F14 | Codex (blocking) | JSON re-serialization hides formatting changes; the TOML rule can remove a dependency's `version` line | VALID | Plan Step 1 `versionlessText`: replace only the top-level value (JSON, checked by a deep-equal), only in `[package]`/`[project]`/`[tool.poetry]` (TOML), else raw bytes; unit cases |
| F15 | Codex (should fix) | Explain how the merge-base file set differs from the tree mark | VALID | Reference implementation → Deviations: new bullet |
| F16 | Codex (should fix) | Keep the first real run as an open verification | VALID, no change | Already in Tests → Harness constraints ("checked after the merge on the first pipeline run …") |
| F17 | Codex (edge case) | A valid-JSON mark with bad fields must fail closed | VALID | Contracts (bad mark fields) and Step 1 `check`; unit case |
| F18 | Claude (should fix) | The cleanup test cannot run top-level launch code through `pipelineBash` | VALID | `test/bootstrap-project.test.mjs:118-123` runs only CONFIG and named functions; plan: function `drop_suite_marks`, tested directly, plus a source-text check of both call sites |
| F19 | Claude (should fix) | Steps 7 and 8 say "as in step 5" and can lose `--version-file` | VALID | Steps 7 and 8 now carry the full command with the `@@IF HAS_VERSION_BUMP@@` part; render test for both variants |
| F20 | Claude (should fix) | The success summary line is not defined | VALID | Step 5: `suite mark: <suite> recorded (<n> files)` and the failure line; Step 7 Timeline line |
| F21 | Claude (should fix) | The parent plan still says "records after the test step" | VALID | Step 12 fixes those words when it edits item 1 (this loop edits only the plan file) |
| F22 | Claude (edge case) | A TOML version line with a trailing comment | VALID | Step 1 TOML rule allows a trailing comment; unit case |
| F23 | Claude (edge case) | A suite that writes files that are not ignored | VALID | Step 1: the mark holds them (record runs after the suite) |

Found by one validator only: F14, F15, F16, F17 (Codex); F18, F19, F20, F21, F22, F23 (Claude). Both: F13.

## Validation response

10 findings applied, 1 valid with no change (F16, already covered). Changed sections: Contracts, Reference implementation (deviations), Affected files, Wiring & registration, Steps 1, 4, 5, 7, 8, 12, Tests (unit and render cases).
