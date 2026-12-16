# Validation round 2 — 20261216-230014-revert-checks-no-full-suite

- Claude: ON (APPROVE WITH CHANGES, no blocking issue) — `-validation-claude-2.md`
- Codex: ON (NEEDS REWORK, 3 blocking) — `-validation-codex-2.md`
- Regressions from round 1 edits: 0 (Claude checked F1–F13 against the repo; citations, step numbers and propagation hold)
- Raised before: 0

## Findings

| # | Raised by | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Codex (blocking) | The Codex NOT RUN rule sat in the Step 3 baseline bullet; an old Claude Step 2 can reject or drop the check first | VALID | New Codex bullet `**NOT RUN first**` for Step 2, before every Step 2 check and the `--max-checks` choice; order assert. |
| F2 | Codex (blocking) + Claude (non-blocking 1) | Codex `--fix` has no own rule; with an old Claude skill it can run "Test (full)" | VALID | One sentence in the Codex `--fix` bullet; assert. |
| F3 | Codex (blocking) + Claude (non-blocking 5) | A new test that cannot run shows only under `## Fixes` | VALID | It is "not verified" and goes under `Open for a human` (Claude and Codex). |
| F4 | Claude (non-blocking 2) | Step 4 item 2 reason always names the one-file row | VALID | Both reasons named; assert. |
| F5 | Claude (non-blocking 3) | Two "First" sentences in the Codex bullet | VALID | Moot: the NOT RUN rule is now its own bullet. |
| F6 | Claude (non-blocking 4) | Step 4 item 2 has no background/wait rule | VALID | Points to "as Step 3 item 4 says" (no second `SLOT_WAIT` text, count test stays 1). |
| F7 | Codex (non-blocking) | Keep the rendered-text limit visible in the run report | VALID | Harness constraints: the run report names it under Open items. |

## Validation response

All findings applied. No owner decision needed.

## Final edits check

Diff `-pre-round-2.md` → plan read hunk by hunk:

- Decisions, Affected files, Steps 4–7, Tests and Harness constraints all name the new Codex `**NOT RUN first**` bullet and the `--fix` rule; no section still says the rule sits in the Baseline bullet.
- Step 7's existing order assert of `bootstrap-project.test.mjs` (`INVALID (command)` before `Else run the check`, inside the Baseline bullet) still holds: the Baseline bullet keeps that text.
- `as Step 3 item 4 says` does not contain `the row can wait in the test line first` (`SLOT_WAIT` in `test/bootstrap-project-check-slots.test.mjs`), so the count of 1 stays.
- Step references (Step 3 item 4, Step 4 items 2–3, Step 7) still point at the right items.

Fixes made in this check: none. Unresolved problems: none.
