# Validation round 1 — 20261201-163115-suite-marks

- Claude: ON (`20261201-163115-suite-marks-validation-claude-1.md`, APPROVE WITH CHANGES)
- Codex: ON (`20261201-163115-suite-marks-validation-codex-1.md`, NEEDS REWORK)
- Regressions from the previous round: none (round 1)

## Findings

| # | Raised by | Finding | Verdict | Evidence / action |
| --- | --- | --- | --- | --- |
| F1 | Claude + Codex (blocking) | A version file that the mark does not hold is compared with the plain blob at the base, so a version-only raise reads as a change; the plan's own ship example fails | VALID | Plan Step 1 (`baseEntry`) hashes the base version file with `versionlessText`; new unit case |
| F2 | Codex (blocking) | Stale marks of an earlier run or a failed record can allow a wrong reuse | VALID | `auto-pipeline.sh` launch path (`echo "== $slug =="`) and `--cleanup` (`rm -f "$RUNS_DIR/$slug-settings.json"`) have no mark cleanup; plan: fresh launch and `--cleanup` delete `<slug>-suite-*.json`, `record` deletes first and writes atomically, `check` exits 2 on a bad mark; new tests |
| F3 | Codex (blocking) | Recording both suites after `/skill-3-test` returns can record a tree that differs from the tree a suite passed on | VALID | `skill-3-test` Step 3 item 2a fixes between full runs; plan: the test step records right after each pass (new Step 5, `--report`/`--base` arguments), no edit during a full run |
| F4 | Codex (blocking) + Claude (should fix: `--no-renames`, submodules) | Line-split, trimmed path output; mode, symlink and submodule changes not seen; renames | VALID | Plan Step 1: `-z`, `--no-renames`, entries `<mode>:<hash>` from `lstat`, submodule commit; new unit cases |
| F5 | Claude (blocking) | The new unconditional `run_commands()` line breaks the launch-preflight test, which allows only `RUN_EXTRA_ALLOW` | VALID | `test/bootstrap-project.test.mjs:282`; plan Step 3 also pushes the rule onto `runExtra` (as step-gate does, `render.mjs:462` and `:486`) |
| F6 | Claude (blocking) | `<record|check>` puts a `|` in a table cell | VALID | Plan Step 3: three rows, no `|` in a cell; the render test asserts two cells per row |
| F7 | Claude (should fix) | TOML version files never reuse a run | VALID | `changelog-validate.mjs` accepts TOML; plan `versionlessText` handles `.toml`; new unit case |
| F8 | Claude (should fix) | `check` should read the version file from the mark | VALID | Contract and Step 1: `check` has no `--version-file` |
| F9 | Codex + Claude (non-blocking) | `references/checklist.md:74` must name the new standard rows | VALID | Plan Step 10 |
| F10 | Codex (non-blocking) | "The project has no HTTP API" is wrong (the dashboard has one) | VALID | Plan End-to-end tests: "adds or changes no endpoint" |
| F11 | Claude (should fix) | The PR body mixes UTC and local time | VALID | `check` prints local `HH:MM` first; ship copies it |
| F12 | Claude (should fix) | The self-test needs a git identity, no signing, `init -b main` | VALID | Plan Unit tests header |

Found by one validator only: F3, F10 (Codex); F5, F6, F7, F8, F11, F12 (Claude).

## Validation response

All 12 findings are valid and applied to the plan. Changed sections: Goal, Example, Contracts, Reference implementation (deviations), Affected files (adds `skill-3-test/SKILL.md`), Wiring & registration, Breaking changes (`skill-3-test` arguments), Steps 1–14 (renumbered: new Step 5 for `skill-3-test`, Step 6 for the Phase 2 call), Tests (unit cases for version file, TOML, rename, mode, symlink, odd names, bad marks, failed record; render tests for rows, overlay rule, cleanup, `skill-3-test` text).
