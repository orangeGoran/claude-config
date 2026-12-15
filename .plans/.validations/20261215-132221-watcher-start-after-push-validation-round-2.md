# Validation round 2: 20261215-132221-watcher-start-after-push

- Claude (plan-validator): ON — APPROVE WITH CHANGES, no blocking issues (`-validation-claude-2.md`)
- Codex (validate-plan): ON — NEEDS REWORK, 1 blocking issue (`-validation-codex-2.md`)
- Regressions from round 1 edits: 0. Checked: the citations of the edited hunks (`eventLine()` in `conductor.mjs`, `poCheck()`, `gitRaw()`, the apo8/web13/pu-autostart tests) exist as cited; the step numbers after the new step 7 (Breaking changes "step 8") point at the right steps; the fixes reached Decisions, Contracts, Affected files, Breaking changes, Steps, Tests and How to verify.

## Findings

| # | Validator | Finding | Verdict | Evidence | Action |
| --- | --- | --- | --- | --- | --- |
| F1 | Codex (blocking) | A met plan can start from an older origin copy during the `dash launch` push, or after the push fails with 409; the 409 does not hold the watcher | INVALID for this plan (pre-existing) | `watchProject()` starts every met Waits-for plan from its origin copy today, also after a local edit; no Waits-for start compares local and origin blobs. The plan does not add this path; round 1 F5 already chose the 409 as a message to the conductor, not as a hold | No hold added. The decision bullet now says plainly that the 409 does not hold the watcher. Follow-up ticket #315 (not planned) |
| F2 | Claude | Browser test names no throwaway HOME and compares against the real dashboard on 4899 | VALID | AGENTS.md "Test data", `apps/dashboard/AGENTS.md` "A test dashboard proves it is its own" | Two test dashboards with throwaway HOMEs; no real registry |
| F3 | Claude | The Sprints paragraph of `docs/plans-dashboard.md` about `dash launch` refusals becomes wrong for met plans | VALID | `docs/plans-dashboard.md` Sprints section | Step 10 (f) |
| F4 | Claude | `ls-tree` path and the launcher's `cat-file` can disagree (a project root inside a larger repo): endless retry | VALID | `auto-pipeline.sh` `cat-file -e "$BASE_REF:.plans/$plan_base"` | The check runs `rev-parse --verify` + `cat-file -e origin/<base>:.plans/<file>`, the launcher's own check |
| F5 | Claude | A custom `plansDir` shows "waits for the push" for ever | VALID | `server.mjs` registry `plansDir` | No hold when `plansDir` is not `<root>/.plans` |
| F6 | Claude | apo8: the `settle(() => argsOf(r.root).length …)` would wait to its timeout | VALID | `watcher-ask-po.test.mjs` apo8 | Step 7 replaces it with a settle on `pushWaits.loc` |
| F7 | Claude | The notifier line has the link after the message; "ends with" fails | VALID | `watcher-waits.test.mjs` existing failed auto-start check uses `includes` | Test uses `includes` |
| F8 | Claude | The new dash-launch test with `setLoad(HIGH)` needs a reset in `finally` | VALID | go3 test pattern | `setLoad(CALM)` and `unregister()` in `finally` |
| F9 | Claude | Step 6 holds about six edits | VALID | skill-1-plan step size | Split into 6a–6c |

Claude found no other existing test that the hold changes, beyond the three of step 7. Only Codex found F1; only Claude found F2–F9.

## Validation response

- Applied: F2–F9 (all non-blocking).
- Rejected: F1 (pre-existing behaviour, outside this plan; ticket #315).
- Owner decisions: none.

## Final edits check

- Read every hunk of `diff -u` pre-round-2 → plan. Each hunk does what its finding asked.
- Citations: `parseSprintLine` is imported in `features/conductor/routes.mjs` (6b uses it); `gitRaw()` gives `{ ok, code, out }`; `goBlob()` and `pushWhy`, `base`, `rel` are names of `conductorLaunch()`.
- Cross-references: the steps keep their numbers (6 split into 6a–6c inside step 6); "step 8" in Breaking changes still points at the run of the existing tests.
- Propagation: no `ls-tree` text is left in the plan (the hold uses `cat-file -e` everywhere); the Browser test and the Hard rules agree on stopping by PID.
- Fixes made in this check: none needed beyond the follow-up number #315 in the decision bullet.
- Unresolved problems: none.
