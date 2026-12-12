# Validation round 1 — 20261212-004636-codex-step-protected-paths-move-review

- Claude (plan-validator): ON — APPROVE WITH CHANGES (`-validation-claude-1.md`)
- Codex (validate-plan): ON — NEEDS REWORK (`-validation-codex-1.md`)
- Regressions: none (round 1 of the run, no earlier edits)
- Raised before: 0

## Findings

| # | Raised by | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | both (blocking) | The move gate reads only `<base>...HEAD`; verify runs before the commit, so it never sees a move | VALID — skill-4-verify Step 0 and validate-implementation Input read uncommitted and untracked work | Gate now on the merge base with the work tree plus `git ls-files --others --exclude-standard`; Decisions, steps 5 and 7, rendering tests |
| F2 | Codex (blocking) | A live ES re-export keeps its binding; the prompt would flag valid code | VALID — the #112 case was a generated object that copies once | Decision "a copy, not a live re-export"; Goal, steps 5, 7, 8 name the exception; rendering test |
| F3 | both (Codex blocking, Claude non-blocking) | `answers.rules?.protectedPaths` throws on a JSON `null` root | VALID — fastLaneOf guards it (lane-check.mjs `if (!answers || typeof answers !== 'object')`) | Step 1 adds the guard; new unit case |
| F4 | Codex | Docs should state the gitignored-file limit | VALID | Step 9 contracts row and docs sentence name it |
| F5 | Claude | Step 9 would drop the `rules.extraAllow[]` text of the shared row | VALID | Step 9 keeps it |
| F6 | Claude | Non-Codex verify variant must not use the word "Codex" | VALID — test/bootstrap-project-run-rules.test.mjs (offV doesNotMatch /Codex/) | Decision and step 5 say so |
| F7 | Claude | Globs read after Codex — say why it is safe | VALID | Decision added |
| F8 | Claude | The second check after the lint refuses a lint rewrite with a "codex changed" Diagnosis | VALID | Decision added (keep the text) |
| F9 | Claude | test-review skill line says "the launcher refuses it" — it is the verify step | VALID | Step 4 split |
| F10 | Claude | test-reviewer "Ignore renames" — the new sentence must be an exception | VALID | Step 8 |
| F11 | Claude | Non-Codex variant has no "When to stop" anchor; is a move-check fix a behaviour fix | VALID | Step 5 anchors on "**Stop the loop**"; Decision: it is a behaviour fix |
| F12 | Claude | Step 3 should name the selftest import of globToRegExp | VALID | Step 3 |
| F13 | Claude (optional) | docs/roadmap.md names 8a and 8b, not 8c | VALID | Step 9 and Affected files add the roadmap line |

Found by one validator only: F2, F4 (Codex); F5–F13 (Claude).

## Validation response

All 13 findings accepted and applied to the plan. No owner decision needed: each fix follows an existing pattern of the repo (fastLaneOf guard, Step 0 diff sources, existing test constraints).
