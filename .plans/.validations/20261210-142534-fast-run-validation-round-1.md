# Validation round 1 — 20261210-142534-fast-run.md

- Claude: ON (`20261210-142534-fast-run-validation-claude-1.md`, APPROVE WITH CHANGES)
- Codex: ON (`20261210-142534-fast-run-validation-codex-1.md`, NEEDS REWORK)
- Regressions (step a): none (round 1)

## Findings

| # | Raised by | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude + Codex (blocking) | `bash -n` in How to verify and step 6 has no headless allow rule | VALID — `.claude/settings.json` and `write_run_settings()` have no `bash -n` rule | Removed from How to verify; step 6 points to the existing `bash -n` test assertion |
| F2 | Claude (blocking) | Resume after `NEEDS DECISION` skips the answered Implement steps: the fast row comes first, item 1 writes `fast: implement done` even with a question left | VALID — `needs-decision.md` stops the run after Implement | `fast: implement done` / `fast: review done` only when no question is left; **Resume** reads `needs-decision.md` first |
| F3 | Claude + Codex (blocking) | Resume names "all four" items, only three have done lines | VALID | Resume uses items 1, 3, 4; the guard runs again before item 3 |
| F4 | Codex (blocking) | Guard 2 runs only when the review changed a file; check and browser fixes escape it | VALID | Guard 2 always runs after the review |
| F5 | Codex (edge case) | A Final run fix changes the diff after the review | VALID | `fast guard (final run)`; failure → `BLOCKED: fast guard (final run): <reason>` (no fall back after the commit); decision added |
| F6 | Claude | Run overlay test cannot fail: `run_commands()` does not list lane-check | VALID — `auto-pipeline.sh` `run_commands()` | Step 6 adds the line; test mirrors the check-slot test (FATAL without the rule) |
| F7 | Claude | noSheet render names cut (d) and item 7.6, which exist only with the sheet | VALID | Wrapped in `@@IF MOD_DECISION_SHEET@@`; noSheet test assertions |
| F8 | Claude | `--no-codex` exists only with the Codex module | VALID — decision-sheet argument-hint lines 6 and 9 | Inside `@@IF MOD_CODEX@@`; codex-off test |
| F9 | Claude | Fall back keeps `ticket: none (fast run)`; the full run would open no ticket | VALID — `phase-ship-finish.md` item 7.5.2 | Fall back sets them to `ticket: open` |
| F10 | Claude | Fall back then resume can read `fast: checks done` / `TESTED` as Test done | VALID | Row also matches a `lane: fast → full` line; **Resume** counts only lines after it; fall back sets `IMPLEMENTED`; decision added |
| F11 | Claude | Insights reads `- Round <n>` and `F<n>.` lines (`insights.mjs` `ROUND_RE`, `FINDING_RE`) | VALID — `apps/dashboard/AGENTS.md` contract | Item 4 writes those forms; `deferred (pre-existing)` in place of `open (pre-existing)` |
| F12 | Claude | The ⏭ lines make the sheet 🟡, not green | VALID (wording) | Decision: 🟡 with 0 Needs you is expected; CI passes |
| F13 | Claude | `compare.mjs` warns `no "old" shot` | VALID | Item 3 says the warning is expected |
| F14 | Claude | `defects.md` says every defect becomes a ticket | VALID | `defects.md` added to Affected files and step 8 |
| F15 | Claude | `/code-review medium` not used in the repo yet | VALID (note) | Already in step 13 (first-run check); parent decision asks for medium |
| F16 | Codex (non-blocking) | Tests do not prove a real launch/resume/fall back | PARTIALLY VALID | The launcher functions and the empty chain are tested; a real model session is the step 13 check; Harness constraints say so |

Found by one validator only: F2, F6–F15 (Claude), F4, F5, F16 (Codex). Both: F1, F3.

## Validation response

Accepted: F1–F15 (applied to the plan). Partially accepted: F16 (Harness constraints text). Rejected: none. Owner decisions: none.

## Final edits check

Not run: round 2 follows.
