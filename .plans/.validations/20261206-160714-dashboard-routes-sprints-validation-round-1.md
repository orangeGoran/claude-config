# Validation round 1 — 20261206-160714-dashboard-routes-sprints

- Claude (plan-validator): ON — `20261206-160714-dashboard-routes-sprints-validation-claude-1.md` (APPROVE WITH CHANGES)
- Codex (validate-plan): ON — `20261206-160714-dashboard-routes-sprints-validation-codex-1.md` (APPROVE WITH CHANGES)
- Regressions from the previous round: none (first round)

## Findings

| ID | Validator | Section | Finding | Verdict | Evidence | Action |
| --- | --- | --- | --- | --- | --- | --- |
| F1 | Codex (blocking) | Goal, Steps, Tests | "Eight" rows, but the list has seven (one GET, six POST) | VALID | server.mjs `GET /api/sprint` block + six `POST /api/sprint…` blocks | All "eight" → "seven" (Goal, Contracts, steps 1, 2, 5, unit test) |
| F2 | Codex (blocking) | Tests | Fake `groupProjects` shape does not match the call | PARTIALLY VALID | `ledgerState()` parses `buildStateBody().body` and calls `groupProjects(group, st)`; `groupProjects` filters an array (`stateProjects.filter`), so `st` is the array and the fake matches | No shape change; one sentence added that `st` is the parsed `/api/state` array |
| F3 | Claude (blocking) + Codex (non-blocking) | Goal, Wiring, Breaking changes, step 4 | `activeSprints(proj.group, cache)` is in `watchProject()`, not `watchTick()`; six call sites in five functions (`sprintHold()` named) | VALID | `const watchProject` above the `activeSprints(proj.group, cache)` line; `const sprintHold = (group, text, project)` | Callers named in Goal, Example, Decisions, Mirror, Deviations, Affected files, Wiring, Load order, Breaking changes, step 4 |
| F4 | Claude (blocking) | Step 6, How to verify | Step 6 grep finds only declarations; a call left behind is not found | VALID | `node --check` does not resolve names; `watchProject` errors are caught per project | Step 6 grep covers every moved name (only comments may match); a `node -e` check that fails on a left call added to How to verify |
| F5 | Claude | Tests | Unit fixtures collide (propose on an active file gives 409; lock case confirms an active sprint) | VALID | `sprintPropose` 409 on non-proposed; `sprintStatus` 409 on non-proposed | `fakeCtx(over)` with a fresh folder per case; lock case uses `next-demo`; note case proposes first |
| F6 | Claude | Decisions | "six" e2e sprint tests; there are seven | VALID | conductor.test.mjs `e2e: sprints:` tests at 2506–2771 | "seven tests" |
| F7 | Claude | Tests | Name the three dash board tests | VALID | conductor.test.mjs has nine `e2e: dash board:` tests | Three names added |
| F8 | Claude | Browser test | End sprint is in a `<details>` fold and uses native `confirm()` | VALID | page/app.js (validator cites the fold and `confirm()`) | Steps open the ⋯ fold and accept the dialog |
| F9 | Claude | How to verify | `grep sprintsRoutes(CTX)` passes after step 4 already | VALID | step order | `node -e` check added (fails while old calls exist) |
| F10 | Codex | Tests | Cross-site loop covers three of six POST paths | VALID | conductor.test.mjs, the `evil` loop | Three paths added to the loop; conductor.test.mjs in Affected files, Hard rules, step 8 |
| F11 | Codex | Harness | Cite the success case of `/api/sprint/open` | VALID | conductor.test.mjs `(await post({ group: w.g, name: 'demo' }, '/api/sprint/open')).body.ok` | Cited |
| F12 | Codex | Steps | Keep the merged-code check of plans 1 and 2 | VALID (already there) | step 1 | No change |
| F13 | Codex (edge) | Steps | Keep the fixed 500 of `GET /api/sprint` | VALID | `GET /api/sprint` block | Named in step 2 |
| F14 | Codex (edge) | Tests | Keep state while a sprint file is out of sight | VALID | `sprintTick` `gone` check | Unit case with `fileState` → `'error'` |

Found by one validator only: F2, F10, F11, F12, F13, F14 (Codex); F4, F5, F6, F7, F8, F9 (Claude). Both: F1 (Claude listed the routes as seven in its own check), F3.

## Validation response

Accepted and applied: F1, F3, F4, F5, F6, F7, F8, F9, F10, F11, F13, F14. Partially: F2 (clarifying sentence only). No change needed: F12. Rejected: none. No owner decision raised.
