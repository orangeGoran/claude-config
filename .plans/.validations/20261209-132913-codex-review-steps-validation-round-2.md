# Validation round 2: 20261209-132913-codex-review-steps

- Claude (plan-validator): ON — APPROVE WITH CHANGES — `20261209-132913-codex-review-steps-validation-claude-2.md`
- Codex (validate-plan): ON — NEEDS REWORK — `20261209-132913-codex-review-steps-validation-codex-2.md`
- Regressions from round 1 (diff pre-round-1 → pre-round-2): none. Citations, step numbers (Steps 4, 5, 10, 12.3, 13) and the propagation of the round-1 fixes checked. One extra edit before the validators: the Goal example names option A of Question 1.

## Findings

| # | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F22 | Claude B1 | Step 7 changes the `settingsDirty` line that `apps/dashboard/test/dashboard.test.mjs` asserts word for word | VALID (checked: the `settingsDirty = () => …` assertion in the openSettings page test) | Step 7 updates the assertion; Breaking changes and Affected files name it |
| F23 | Claude B2 | The new Codex skill fails the required `bare-commands` check (verify.mjs: every `.codex/skills/**/SKILL.md` needs the word "bare") | VALID (checked in verify.mjs) | Step 13 adds the rule line; the render test asserts it; Breaking changes |
| F24 | Codex B1 | With Codex OFF for the run, item 4 is skipped and a code-review round can run with no reviewer | VALID | Step 11: fallback whenever Codex is OFF in the round for any reason, also from an earlier round; render test asserts the case |
| F25 | Codex B2 | The tree mark misses gitignored files under `.claude/`, `.vscode/`, `.codex/` (for example `.claude/settings.local.json`) | VALID | Step 12 items 2 and 5: `git status --porcelain --ignored --untracked-files=all -- .claude .vscode .codex` and hashes (no content printed); render test |
| F26 | Codex B3 | The fallback engine line goes into the report that the Claude test review rewrites | VALID | Step 12 item 4: the line goes into the verify Tests row after the Claude test review returns; Step 10 copies it under `## Test review` |
| F27 | Codex B4 | The browser test does not check that the test dashboard is its own before it writes | VALID | Browser test: the `/api/state` root check (dashboard AGENTS.md) |
| F28 | Codex S1 | Deterministic checks of the fallback and tree mark | RAISED BEFORE (round 1, F10) | No change |
| F29 | Codex S2 | Keep the sandbox steps dependent on the owner answer | Already so (round 1, F8) | No change |
| F30 | Claude S | Browser test item 3: ✕ does not ask about unsaved edits; only ⚙ Settings again and ＋ Add project check | VALID | Item 3 rewritten |
| F31 | Claude S | Context: plan 9 exists (`.plans/20261209-132846-ship-by-script.md`); `.plans/20261207-154301-dashboard-routes-launch.md` and `.plans/20261207-212429-quota-guard.md` touch the same code | VALID (files exist) | Context bullet with the merge rule for each |
| F32 | Claude S | `pipelineBash()` passes `process.env`, so a run with the engine env breaks the "no env" cases | VALID | Tests: the block sets the three values to `''` |
| F33 | Claude S | Double alert on a failed engines save | VALID | Step 7: `if (!e.output)` guard as the gate save |
| F34 | Claude S | Step 10 does not name its `@@IF@@` blocks | VALID | Step 10 names them |
| F35 | Claude S | The page hard-codes the step labels | VALID | `ENGINE_LABELS` in engines.mjs, `labels` in `GET /api/engines`, the card reads them; tests |
| F36 | Claude S | contracts.md Fixed names lacks the env names | VALID | Step 14 and Affected files. The dashboard Environment table lists env that the server reads, so the launcher env is not added there (PARTIALLY VALID) |
| F37 | Claude S | The sub-parent names the line `engines: …` | VALID | Sub-parent Later bullet fixed |
| F38 | Claude S | `esc` does not escape quotes in `data-engine` | INVALID for this plan | The values are server constants (`ENGINE_STEPS`), validated on POST; no user text reaches the attribute |
| F39 | Claude edge | An old Codex reading with no reset time keeps a step near for good | VALID | `codexNear()` age rule (`CODEX_NO_RESET_MS`, 6 h); Decisions bullet; unit test |
| F40 | Claude edge | A leftover `codex exec` of a crashed session can still write on resume | PARTIALLY VALID | Context "Known limit": the tree check of item 5 stops the step; no new mechanism |
| F41 | Claude edge | Two runs share one Codex quota | Covered | The in-session quota fallback of Step 12 item 4 handles it |

Found by one validator only: F22, F23, F30–F41 (Claude); F24–F29 (Codex).

## Validation response

Accepted and applied: F22–F27, F30–F37, F39, F40 (partly). Raised before: F28. No change needed: F29, F41. Rejected: F38.

## Final edits check

Diff `pre-round-2` → plan read hunk by hunk.

- Citations: the step numbers named in the new text (Step 7 in Breaking changes, Step 10 in Step 12 item 4, Step 13 in Breaking changes, Step 14 for Fixed names) point at the right steps.
- Propagation: `ENGINE_LABELS` and `CODEX_NO_RESET_MS` reach Affected files, Step 1, Step 3 (import and GET), Step 6 and the unit tests; the `--ignored` inventory reaches Step 12 items 2 and 5 and the render test; the engine line move reaches Step 10, Step 12 item 4 and the render test.
- Fixes made in this check: none needed beyond the edits above.
- Unresolved problems: none.
