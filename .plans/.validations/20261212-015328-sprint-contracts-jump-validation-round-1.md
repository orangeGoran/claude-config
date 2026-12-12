# Validation round 1 — 20261212-015328-sprint-contracts-jump

- Claude (plan-validator): ON — NEEDS REWORK, 3 blocking (`-validation-claude-1.md`)
- Codex (validate-plan): ON — NEEDS REWORK, 3 blocking (`-validation-codex-1.md`)
- Regressions: none (first round)

## Findings

| # | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Codex B1, Claude S | `longActive()` filtered fields that live under `s.sprint`; it should build on the tick-cached read of `activeSprints()` / `sprintsOnce()` | VALID | Step 2: `longSprints(group, cache)` on `sprintsOnce()`, with `s.sprint.kind`, `s.sprint.status`, `s.sprint.errors`, `s.name`; exact test |
| F2 | Codex B2, Claude B3 | The explicit fetch fails first, so the D5 text for a missing branch never shows; `gitIn` has no exit code; a stale ref must not count | VALID | D5 and step 3: `gitRaw ls-remote --exit-code` through `once()` in the frontend and the submodule (code 2 = missing, other = cannot read); e2e for missing, deleted with a stale ref, and a read failure |
| F3 | Codex B3 | Dropping a paused sprint's record drops its `notedTip`, so a resume repeats the event | VALID | D4 and step 4: `subNoted` keeps the event memory while the sprint file is there and not ended; `longSprints()` gives the not-ended sprints with `active`; e2e pause/resume and End |
| F4 | Claude B1 | A merged sprint jump plan stays in the base branch's `.plans/` until the merge-back, so it blocks the sprint card for the rest of the sprint | VALID | D6 and step 5: a sprint-Base jump plan with a `MERGED` PR does not block; e2e |
| F5 | Claude B2 | The conductor cannot tell the cards apart (`contractsLine()`), `dash jump` sends no sprint, and the intro tells the conductor to run `jump` | VALID | New D8; steps 8 and 8a; Affected files; tests |
| F6 | Claude S | The base and sprint notifications share `sub=<project>/<path>` and replace each other | VALID | New D9; step 4a |
| F7 | Claude S | The new card key breaks the tests that pin the base key | VALID | Step 7 keeps the base key; the sprint key adds `\n<sprint>`; `dashboard-page-checklist.test.mjs` added |
| F8 | Claude S | D4's reason was wrong (3d-2 D4 accepts a paused sprint) | VALID | D4 now says paused plans are held by `sprintPaused()` |
| F9 | Claude S | The hash reason in Breaking changes was off | VALID | Breaking changes reworded |
| F10 | Claude S | Step 3 did not name the `once()` keys | VALID | Step 3 names `lsremote …` and `fetch <root> <branch>` |
| F11 | Claude S | No case for the jump PR filter by `baseRefName`; it must run before the `.map()` | VALID | D6, step 3, e2e |
| F12 | Claude S | How to verify missed test files | VALID | `routes-watcher-conditions.test.mjs` and `dashboard-page-checklist.test.mjs` added; `watcher-context-cleanup.test.mjs` has no NEEDS check of these lists (grep), not added |
| F13 | Claude S | Browser test against the real dashboard on 4899 | VALID | A second test dashboard from the main checkout |
| F14 | Claude note (1) | After End a jump plan that did not run stays held by 3d-2 D4 | VALID | Context and step 11 |
| F15 | Claude edge | A base jump and a sprint jump both move the pin, so the 3d-3a merge can stop on a pin conflict | VALID | Step 11 docs line |
| F16 | Claude edge | Two active long sprints, a project with no group | VALID | Step 4 (no group, no record), step 5 (one card per active sprint), e2e |
| F17 | Codex S1 | `changelog-validate.mjs --base origin/main` must print PASS (`changelog.d/AGENTS.md`) | VALID | How to verify (allow rule `Bash(node .claude/scripts/changelog-validate.mjs*)` exists) |
| F18 | Codex S2 | 3d-2 names are not merged yet | VALID | Context already tells the run to read the merged code first |
| F19 | Claude edge | The contracts sprint branch starts from an older commit than the pin (diverged) | PARTIALLY VALID | No change: today's `diverged` state and text cover it; the CI makes the branch from the backend sprint branch, which forks after the pin |

Found by one validator only: F4–F16, F19 (Claude); F3, F17, F18 (Codex). Found by both: F1, F2.

## Validation response

All findings applied except F19 (covered by today's state). No owner decision is needed: the fixes follow existing patterns (`sprintTick()` keeps state across a file out of sight, `activeSprints()` tick cache, `gitRaw` exit codes, `contractsLine()`). Accepted blocking fixes: F1–F5 → round 2 runs.
