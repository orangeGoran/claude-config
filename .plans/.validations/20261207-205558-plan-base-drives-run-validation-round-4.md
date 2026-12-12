# Validation round 4 — 20261207-205558-plan-base-drives-run.md

- Claude (plan-validator): ON — APPROVE WITH CHANGES (`-validation-claude-4.md`)
- Codex (validate-plan): ON — NEEDS REWORK (`-validation-codex-4.md`)
- Regressions from round 3 edits: none. Claude confirmed all 12 round-3 fixes against today's main; the step-a diff check found no broken citation, step reference or missed section.

## Findings

| # | Validator | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| F1 | Claude B1 | Step 11 misses 4 assertions that steps 3 and 9 break | VALID | `test/bootstrap-project-fresh-sessions.test.mjs:325,338`, `test/bootstrap-project-pipeline-skill.test.mjs:135`, `test/bootstrap-project.test.mjs:717` | Step 11 list and search line |
| F2 | Codex B1 | `/code-review` gets no base: the run may review the wrong diff; stop the run instead | PARTIALLY VALID | Same topic as round 2 C3 (open item kept). New evidence `skill-4-verify/SKILL.md:61` (`high --fix`) is right, but the risk does not exist in a run: `skill-auto-pipeline/SKILL.md:24` (template) "Phases 1–3 commit nothing", so at Verify the whole change is uncommitted on a worktree made from `origin/<base>`, and a no-target review sees exactly the run's change on every base. Stopping the run is rejected. | Harness constraints: the reason, with both citations |
| F3 | Codex N1 | Empty `Base:` value and missing line look the same after command substitution | VALID | Bash `$(…)` drops trailing newlines | Step 1, step 2, Deviations, unit tests (`=` marker; real-path test) |
| F4 | Claude S1 | Free-text plan headers stop showing shipped under the new plan-lanes rule | VALID | 6 files in `.plans/done/` (`grep` of `**Base**: <x> <text>`) | Step 6: header value through the D2 check, else `BASE` |
| F5 | Claude S2 | Resume must set `RUN_BASE` before its `write_run_settings` | VALID | `auto-pipeline.sh` template :1446 | Step 5, resume e2e test checks the run settings |
| F6 | Claude S3 | Breaking changes: a Base line with extra text is now refused | VALID | same 6 done plans | Breaking changes |
| F7 | Claude S4 | Stale `fleet-new-wave-wait` sentence | VALID | `git status` clean for `skills/` | Removed from step 6 |
| F8 | Claude S5 | First full-launch test: name its needs, skip without `jq` | VALID | no existing launch test; `NO_JQ` in `test/bootstrap-project-helpers.mjs` | Harness constraints |
| F9 | Claude edge | `--cleanup` reads landed before its fetch | VALID (pre-existing on `main` too) | template :1391 before :1396 | Context: named as a known limit, no change |
| F10 | Claude edge | Old local `sprint/<name>` wins in the `/decision-sheet` rule | VALID | step 9 rule resolved local first | Step 9 and Breaking changes: a bare `sprint/…` always becomes `origin/…` |
| F11 | Claude edge | Plan stays in `.plans/` on the base branch after a sprint run | VALID (out of scope) | 3d-4 in parent plan | Context: one line, the rest is 3d-4 |

Only Claude found F1, F4–F11; only Codex found F2, F3.

## Validation response

10 findings accepted, F2 partly (reason added, the "stop the run" change rejected with evidence). No owner decision needed. D1–D5 and the owner answers are kept.

## Final edits check

- Read the full round-4 diff. Each hunk does what its finding asked. Citations rechecked: test lines 325, 338, 135, 717; launcher :1391, :1396, :1446; `skill-4-verify/SKILL.md:61`; `skill-auto-pipeline/SKILL.md:24` (template).
- Propagation fix made: the `=` marker of `plan_base_line()` also went into `## Reference implementation` → Deviations (it still said "prints the raw value").
- Unresolved problems: none.
