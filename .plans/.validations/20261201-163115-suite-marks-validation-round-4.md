# Validation round 4 — 20261201-163115-suite-marks

- Claude: ON (`20261201-163115-suite-marks-validation-claude-4.md`, APPROVE WITH CHANGES, 1 blocking)
- Codex: ON (`20261201-163115-suite-marks-validation-codex-4.md`, NEEDS REWORK, 4 blocking)
- Regressions from round 3 (step a, diff pre-round-3 → pre-round-4): 1 — F34. The round-3 edit was done with JavaScript `String.replace`, and the replacement text held `` $` `` (from the suite regex `^[a-z0-9-]+$` and a backtick), which inserts the text before the match: a second copy of the plan head (title to Hard rules) landed inside the Contracts line. Both validators found it.
- Raised before: 0

## Findings

| # | Raised by | Finding | Verdict | Evidence / action |
| --- | --- | --- | --- | --- |
| F34 | Claude + Codex (blocking) — REGRESSION | The plan file holds a duplicated head inside the Contracts line; the suite regex lost its `$` | VALID | Removed the copied block by index (no replacement string); one `## Goal`, one `# Plan` left; later edits used the Edit tool only |
| F35 | Codex (blocking) | The cleanup glob `<slug>-suite-*.json` also deletes marks of a slug that starts with `<slug>-suite-` | VALID | Suite names `^[a-z0-9]+$` (no `-`); `drop_suite_marks` deletes only names whose rest matches `^[a-z0-9]+(\.pending)?\.json$`; test with `<slug>-suite-other-suite-full.json` |
| F36 | Codex (blocking) + Claude (should fix: wording) | A clean untracked nested repository gets a stable `160000:<HEAD>` entry | VALID | `entryOf`: a directory that is not a registered submodule (no mode `160000` in the index or at the base) → `160000:unregistered`, always changed; unit case |
| F37 | Codex (blocking) + Claude (should fix) | Pending and completed marks need separate field rules (`recordedAt`); `record` wording differed between Contracts and Step 1 | VALID | Contracts: one rule set plus `recordedAt` only for a completed mark; `record` writes a temp file, renames it, and deletes the pending mark in every outcome (one wording in both places); unit cases |
| F38 | Claude (should fix) | A pending mark left by a failed run could be recorded later | VALID | `record` uses a pending mark once; skill text: never `record` after a failed run or a retry pass; unit case "record twice → second exits 2" |
| F39 | Codex (should fix) | Keep the first real run as an open item | VALID, no change | Step 14 (round 3) |

Found by one validator only: F35, F39 (Codex); F38 (Claude). Both: F34, F36, F37.

## Validation response

5 findings applied, 1 valid with no change. Changed sections: Contracts (suite regex, `record` wording, mark rules, exact cleanup), Affected files (cleanup wording), Steps 1 (`entryOf`, `record`, nested repository), 4 (`drop_suite_marks`), 5 (failed run and retry), Tests (record twice, pending vs completed, nested repository, suite with `-`, overlapping slugs).

## Final edits check

`diff -u .plans/.validations/20261201-163115-suite-marks-pre-round-4.md .plans/20261201-163115-suite-marks.md` (34 changed lines) read hunk by hunk:

- Citations: the call sites `echo "== $slug =="` and `rm -f "$RUNS_DIR/$slug-settings.json"` and `pipelineBash` (`test/bootstrap-project.test.mjs:118-123`) are unchanged by this round; no `:line` was added.
- Cross-references: no step was added or renumbered this round; "as in step 5" (Step 7) and "steps 7 and 8" (Step 11) still point at the right steps.
- Propagation: the old glob text was still in Affected files ("deletes `<slug>-suite-*.json`") — fixed to "deletes the marks and pending marks of exactly that slug" (Affected files). The suite regex appears only in Contracts and the unit tests, both updated. `160000:unregistered` was in Step 1 and Tests but not in the Contracts entry list — fixed (Contracts: the three always-changed entries `uninitialized`, `dirty`, `unregistered`).
- One structure check: `grep '^## '` shows each section once; `bash -n` on the planned `drop_suite_marks` passes.
- Unresolved problems: none.
