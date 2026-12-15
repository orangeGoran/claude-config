# Validation round 1: 20261214-145138-test-workers-shipyard-view

- Claude: ON (`-validation-claude-1.md`, APPROVE WITH CHANGES)
- Codex: ON (`-validation-codex-1.md`, NEEDS REWORK)
- Regressions: none (first round of the run)

## Findings

| # | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude (blocking) | A run whose parts all run on a worker: "The line is empty.", `waits, needs 1 core`, counted as waiting | VALID (`drawer.js` `lineHtml()` empty check before any merge; `stateText()`; the hidden-runs count) | Step 7: `withRemote()` before the empty check, a remote-only State text, not counted as waiting; drawer tests |
| F2 | Claude (blocking) | The pill rule for an off worker that polls contradicts Goal step 5; failed read text unclear | VALID | One rule (live = on and polled in 2 min, or holds a job) in Decisions, Goal and step 5; step 7 paints `8/10` only; test |
| F3 | Codex (blocking) | The worker table shows job details of hidden projects | VALID (`apps/dashboard/AGENTS.md` "Every view follows the project picker") | Decision: worker rows stay machine-wide, Parts cell filtered with `+<n> hidden`; `shown` argument; tests |
| F4 | Codex (blocking) + Claude | Browser test commands do not match the run allow rules; missing setup | VALID (`RUN_EXTRA_ALLOW` in `.claude/scripts/auto-pipeline.sh`: `DASH_PORT=* node apps/dashboard/server.mjs*`, `curl -s -o /dev/null -w *`) | Browser test rewritten in those forms, with the temp origin repo, the live poll, the beat, the `pc` poll |
| F5 | Codex (blocking) | The switch read-modify-write is not serialized | PARTIALLY VALID: one Node process, so a synchronous handler with no `await` is enough (as `saveMute()`); no lock needed | Contracts and step 3: a synchronous handler, `setOff()` after the rename, 500 with the book unchanged; tests for the same request twice and the write error |
| F6 | Claude | `settingsDirty` term breaks the regex of `budget-card.test.mjs` | VALID | Step 11: the worker term before the budget term |
| F7 | Claude | Goal step 3 shows a slug for a remote-only run | VALID (the plan-1 offer has no root) | Goal example fixed |
| F8 | Claude | Top-level name clash in the cut-out harness | VALID (`dashboard-test-line.test.mjs` `DRAWER_CODE`) | Step 5 rule, `seenText()` |
| F9 | Claude | `0/null` for an off worker that never polled | VALID | `–` in step 5 and step 10; tests |
| F10 | Claude | 404 `{ error }` from `GET /api/workers` must count as failed | VALID (`getJson()` gives any JSON) | Contracts line; step 5 and step 11 (`r.ok` form); tests |
| F11 | Claude | Missing tests: idempotency, 500, reserved job of an off worker, re-render keeps boxes, 403 with `raw()` | VALID | Tests added; Harness constraint 2 replaced |
| F12 | Claude | `withRemote()` must not change `l.runs` | VALID | Step 5 "gives a new list"; test |
| F13 | Claude | Parallel plan 2 changes the same files | VALID | Context line |
| F14 | Claude | Roadmap line says plans 2 to 4 not written | PARTIALLY VALID: this chat writes only `.plans/` files | Step 13 updates the roadmap line in the run; no edit now |
| F15 | Claude | 44 px touch target for the new Settings checkboxes | VALID | Step 8 CSS line |
| F16 | Codex | The coordinator code is not on main yet | VALID, already handled | Step 1 reads the merged code; no change |
| F17 | Codex | The fixture `["mini"]` vs `{"off":[…]}` | VALID | Test text fixed |
| F18 | Codex | Several remote parts of one run with no ticket → one row | VALID | Step 5 and test |
| F19 | Codex | Partial save then retry keeps saved switches | VALID | Step 10 `saved()` callback, step 11; test |
| F20 | Codex | A failed workers read keeps the line and suites | VALID | Step 7 line; test |
| F21 | Claude | Pid reuse: check the project too | VALID | `withRemote()` matches pid and project; test |

Only Codex found F3, F5, F19. Only Claude found F1, F2, F6–F12, F15, F21.

## Validation response

All blocking findings were accepted (F1–F4 VALID, F5 PARTIALLY VALID) and their fixes are in the plan. No finding needs an owner decision. F14 is left to step 13 because the lead chat edits only `.plans/` files.
