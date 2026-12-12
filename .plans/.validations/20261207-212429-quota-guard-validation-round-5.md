# Validation round 5: 20261207-212429-quota-guard.md

- Run: 2026-12-12, round k=1 of 1 (`--max-rounds 1`), after the owner decision D1b (the guard also covers the Codex limits). The Codex additions are in the snapshot `-pre-round-5.md`.
- Claude (plan-validator): ON — APPROVE WITH CHANGES, 2 blocking (`-validation-claude-5.md`)
- Codex (validate-plan): ON — 3 blocking (`-validation-codex-5.md`)
- Regressions from the previous round: none checked (first round of this run).

## Findings

| ID | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Codex B1 | The Claude part of `quotaWatch()` returns before the Codex part when its state is unchanged | VALID | Step 8: "skip the Claude write and delivery", no return; Tests: Codex crossing with an unchanged Claude state |
| F2 | Codex B2 / Claude minor | `codexHold()` and `codexNear()` pick windows by different rules (order, unknown names, future time) | VALID (engines.mjs:53-61) | Step 8c: one rule `codexNearWindow()`; step 3a: `codexHold({ win, codexUsed })` formats it; D13; Contracts; Wiring; tests for unknown window, both high, future time |
| F3 | Codex B3 / Claude minor | `runLimit()` can blame an earlier session or launch | VALID (auto-pipeline.sh:1521 writes `resume requested`) | Step 15a: Codex lines only after the last `resume requested`; Claude evidence only in the last session (after the last `system`/`init`), which ended in an error, and only when its last `rate_limit_event` is `rejected`; D14; scope tests |
| F4 | Claude B1 | `engineEnv()` 4th parameter collides with `.plans/20261212-211909-sprint-engines.md` (`sprint`) | VALID (sprint-engines plan lines 46, 115, 117) | No `engineEnv()` parameter change: the limit travels as `usage.limitPct`; Contracts; Affected files; Breaking changes names the other plan |
| F5 | Claude B1 (part) | `codexUsed()` misses sprint Codex picks | VALID | D13 known limit (1), follow-up of the sprint-engines plan |
| F6 | Claude B2 | No source for `redact` in `quota-guard.mjs` | VALID (features/launch/routes.mjs:13) | Step 8: import from `../../core/watch.mjs` |
| F7 | Claude minor | The plan does not say that the Codex hold stops new Codex readings | VALID | D13 known limit (2) |
| F8 | Claude minor | `pipelineRunInfo()` reads 256 KB per failed run on each state build | VALID | D14 + step 15b: `statMemo()` memo by path, mtime, size |
| F9 | Claude minor | Step 8b `!used` branch must end the Codex part | VALID | Step 8b |
| F10 | Claude minor | A Codex limit in a review step gets no run note | VALID | D14 says so |
| F11 | Claude minor | `watcher-quota.test.mjs` may pass 800 lines | VALID | Step 21: size check and the `-a`/`-b` split |
| F12 | Claude minor | The launcher-env check passes on today's main | VALID | Marked as no revert check |
| F13 | Codex S1 | Live limit-event shapes cannot be checked read-only | NOTED | Context already says no `rejected` event exists in this repo's logs; the error-text fallback stays |

Only Codex found F1 and F3 as blocking. Only Claude found F4 and F6.

## Validation response

Accepted: F1–F12. Noted: F13. Rejected: none. Owner decisions: none needed (F4 avoids the collision without a design choice; F5 is a stated limit of the other plan's follow-up).

## Final edits check

Diff `-pre-round-5.md` → plan read hunk by hunk. Checked: no old `codexHold({ windows … })`, `noResetMs`, `limitPct = CODEX_NEAR_PCT` default or 4-argument `engineEnv()` call is left; the step references 3a, 8b, 8c, 8d, 15a, 15c, 11 point at the right steps; the `resume requested` citation (auto-pipeline.sh:1521) and the `redact` import (features/launch/routes.mjs:13) were re-opened. Fixes made in this check: none. Unresolved problems: none. No validator read the round-5 fixes (one round only).
