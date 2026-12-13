# Validation round 3: 20261213-134144-pipeline-drops-final-run

Run started after the owner answer 1A (2026-12-13): plan 2 waits for plan 1b (orangegoran/claude-config#277), and the fallback rule no longer names `too many tests`.

- Claude: ON (`-validation-claude-3.md`, APPROVE WITH CHANGES)
- Codex: ON (`-validation-codex-3.md`, APPROVE WITH CHANGES)
- Regressions from step a: none (first round of this run; the owner edits before it were read by both validators)

## Findings

| ID | Source | Finding | Verdict | Evidence | Action |
| --- | --- | --- | --- | --- | --- |
| W1 | both (Codex blocking, Claude should-fix) | The second Waits for line has text after `merged`, so the watcher reads it as `bad` and it stays unreadable also after the slug is filled in | VALID | `apps/dashboard/core/watch.mjs`: `PLAN_RE = /^(\S+) plan ([A-Za-z0-9_-][A-Za-z0-9._-]*) merged$/`, else `kind: 'bad'` | Line is now `claude-config plan 1b merged` (a plan condition that holds with `unknown plan` until the slug is put in); the explanation moved to Context; the parent item 1b says to update the line |
| W2 | Claude | Plan 1b merges first and may change quoted texts | VALID | parent item 1b changes the implement step and `scopedTests()` | Context: read the files again at the start, keep the 1b change |
| W3 | Claude | Step 8 quote of `pipeline-test` lacks the bold markers | VALID | `pipeline-test/SKILL.md`: `- **Do not run the full suite to see where you are.** The pipeline runs it.` | Quote fixed |
| W4 | Claude | Scoped gate sentence about a green full run goes stale | VALID | `unit-suite.md` Scoped gate item 2 | Step 1 replaces it |
| W5 | Codex (non-blocking) | Step 12: say that grep exit 1 with no output is the wanted result | VALID | step 12 | Note added |
| W6 | Codex (non-blocking) | Plan 1b is not written, so its effect cannot be checked now | VALID (no plan change beyond W2) | parent item 1b | Covered by W2 and by the Waits for hold |
| E1 | Codex (edge) | Fallback row kept after a resume; delayed batch run claims no result | RAISED BEFORE (round 2, E1; round 1, X5) | — | No change |

Found by one validator only: W2, W3, W4 (Claude); W5, W6 (Codex). Both: W1.

## Validation response

Accepted and applied: W1, W2, W3, W4, W5. W6 needs no more change. Raised before: E1. No owner question.
