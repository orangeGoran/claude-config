# Validation round 1: 20261220-102518-run-start-resume-reliability.md

- Claude (`plan-validator`): ON — `-validation-claude-1.md`, NEEDS REWORK
- Codex (`validate-plan`): ON — `-validation-codex-1.md`, NEEDS REWORK
- Regressions: 0 (first round of the run)
- Raised before: 0

## Findings

| ID | Source | Finding | Verdict | Evidence | Action |
| --- | --- | --- | --- | --- | --- |
| F1 | Claude B1 | `core/watch.mjs` must have no imports; the crypto import breaks `watch.test.mjs` | VALID | `apps/dashboard/core/watch.mjs:2`, `apps/dashboard/test/watch.test.mjs:12-16` | New module `core/failed-start.mjs`, new test file `apps/dashboard/test/failed-start.test.mjs`; D7, Hard rules, Wiring, Affected files, Steps 1, 3, 7, Tests |
| F2 | Claude B2 | The plan-lanes text test is missing | VALID | `test/bootstrap-project-plan-lanes.test.mjs:155-160` | Test file added to Affected files, Step 13, Tests, How to verify |
| F3 | Claude B3, Codex B3 | `if (r.closed) break` stays, so the second stopped run gets no event | VALID | `watcher.mjs:473`, `watcher.mjs:494` | Step 5: record gate hold and continue at `r.closed`; D5; server test (c) with three due plans and an uncached closed gate |
| F4 | Claude B4 | The failed launch record of this server keeps the retry plan held | VALID | `features/launch/routes.mjs:83-86`, `watcher.mjs:390` | Step 4 clears `launch.launches` in both drop paths; test (a) uses a real failed launcher start |
| F5 | Claude B5, Codex B5 | `bash -n` and `wc -l` have no allow rule; `wc -l` cannot fail | VALID | `.claude/settings.json` allow list (no `bash`, no `wc`) | Dropped both; the rendered-launcher test runs `bashN()`; a unit test asserts `watcher.mjs` ≤ 800 lines |
| F6 | Codex B1 | `rel` is used before its declaration | VALID | `features/conductor/routes.mjs:722` | Step 7 moves the declaration up |
| F7 | Codex B2 | `w.resumeHolds[slug]` with no map guard | VALID | `routes/project-runs.mjs:254` | Step 9 already said "the record is an object" but not the map: Tests now check an old watch.json and a bad map; Contracts names the guard |
| F8 | Codex B4 | One kind per record repeats an event on `gate → hold → gate` | VALID | plan D4 | D4 and Step 2: `kinds` list per stop; unit test of the sequence |
| F9 | Claude S | D1 drop needs no run and no worktree | VALID | `watcher.mjs:295`, launcher keeps the worktree on some failures | D1 and Step 4; server test of the worktree guard |
| F10 | Claude S | A go plan's failed start (`waits: null`) with new lines is a dead end | VALID | plan D1 | `failedStartRetry()` counts `waits: null` plus lines as changed; unit test (e) |
| F11 | Claude S | Engines file saved too late at launch | VALID | `auto-pipeline.sh` launch: install and preflight before `engine_line` | Step 12 saves before the worktree is made; D6; test (f) |
| F12 | Claude S | The restore note grows with each resume | VALID | plan Step 11 | Note added once; test (c2) |
| F13 | Claude S | A restore skips the Codex near-limit guard | PARTIALLY VALID | `engines.mjs` `engineEnv()` | Documented in D6 as a known limit (only a dashboard resume applies the guard); no code change |
| F14 | Claude S | `refused` reason is raw launcher output | VALID | `watcher.mjs:503` | Step 5 uses `redact(why)`; D4 |
| F15 | Claude S | Shape check of `saved.resumeHolds`; clear it with no pipeline | VALID | `watcher.mjs:552` | Step 5 |
| F16 | Claude S | `conductor.mjs` is at 797 lines and is not in D7 | VALID | `grep -c "" conductor.mjs` = 797 | D7 and Step 17 name its split as an open item |
| F17 | Claude S | `deepEqual` of success answers can break with `slotWhy` | PARTIALLY VALID | `watcher-dash-launch.test.mjs` | Step 7: update the checks where the gate is closed; `slotWhy` is left out when the gate is open |
| F18 | Claude S, Codex edge | `%ct` seconds against `at` in ms; same second | VALID | plan Step 1 | Same second = no change (conservative); unit test (h); test (c) writes `at` one hour back |
| F19 | Claude S | #394 asks for the list row | PARTIALLY VALID | `page/js/slot-wait.js` | New D8: plan view only, reason given; no owner decision needed (the ticket's "plan row" is the `/api/state` row, which gets the field) |
| F20 | Claude S | The 409 text is wrong for a plan with Waits for lines | VALID | plan Step 7 | Separate 409 text for a plan with lines; test (c2) |
| F21 | Codex S1 | Resume order of `engines_save` and `engine_line` disagrees with the test | VALID | plan Steps 12, Tests (f) | Order fixed: restore, save, engine_line |
| F22 | Codex S2 | plan-lanes text is wrong for old records with no lines | VALID | plan Step 13 | Text says "and it knows the old lines" |
| F23 | Codex edge | Engines file missing, unreadable or with a bad value | VALID | plan Step 11 | Step 11 states the fallback; tests (e), (e2) |
| F24 | Codex edge | A run or worktree after a retry go record | VALID | `watcher.mjs` `notNow()` | D2 names the guards; server test (b2) |
| F25 | Codex NV | Production-data claim not checked | INVALID | the planner ran `grep -n -B4 '"state": "failed"' ~/.claude/pipeline-dashboard/state/claude-config/watch.json` in this session (5 records) | No change |

Only Claude found: F1, F2, F4, F9–F20. Only Codex found: F6, F7, F8, F21–F25. Both: F3, F5.

## Validation response

Accepted and applied: F1–F12, F14–F16, F18, F20–F24. Partially applied: F13 (documented), F17 (scoped), F19 (decision D8). Rejected: F25 (the claim was measured in this session). No owner decision is needed: each fix is a local engineering choice, recorded under the plan's Decisions taken for the owner.
