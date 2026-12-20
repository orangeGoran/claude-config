# Validation round 2: 20261220-102518-run-start-resume-reliability.md

- Claude (`plan-validator`): ON — `-validation-claude-2.md`, APPROVE WITH CHANGES
- Codex (`validate-plan`): ON — `-validation-codex-2.md`, NEEDS REWORK
- Regressions from round 1 edits (step a): 0. The three checks (citations, cross-references, propagation) found no broken anchor; the round 2 findings below that touch round 1 edits (F3, F5) are defects in the new text, fixed here.
- Raised before: 1 (F15)

## Findings

| ID | Source | Finding | Verdict | Evidence | Action |
| --- | --- | --- | --- | --- | --- |
| F1 | Claude B1 | `slotWhy` read after git work; `GATE_FRESH_MS` is 600 ms in the test server; exact checks become flaky | VALID | `server.mjs:335`, `watcher-helpers.mjs` env, `routes.mjs:721-732` | Step 7 reads `lastGate()` at the start; exact checks drop `slotWhy`; test (d) on its own server with `DASH_GATE_FRESH_MS: '60000'` |
| F2 | Claude S1, Codex B3 | An old held reason stays on the row when the stop is no longer due (quota hold, tries used) | VALID | `limit-resume.mjs:59-60`, `watcher.mjs:226-229` | D4 and new `pruneHolds()`: untouched record keeps `key`/`kinds`, `kind`/`reason` null; unit test; server test (d) |
| F3 | Claude S3, Codex B1 | `kind in kinds` checks indexes | VALID | plan Step 2 | `kinds.includes(kind)` |
| F4 | Claude S2 | `watcher.mjs` can pass 800 lines | VALID | 765 lines now, about 45 added | Step 3b moves into `limitResumeRecords()`; D7, Step 2, Step 5, Reference deviations |
| F5 | Claude S5 | The retry drop in step 4 sits after the `state !== 'pending'` continue | VALID | `watcher.mjs:243` | Step 4 places it before that line |
| F6 | Claude S4 | `pipelineBash()` passes the run's own engine env | VALID | `test/bootstrap-project-helpers.mjs:53` | Each engines test unsets the five names first |
| F7 | Claude note | Check the owner hold before the cached gate | VALID | `watcher.mjs:467-468` | Step 5 order: busy, hold, live, then gate |
| F8 | Claude note | `test/teardown.mjs` path | VALID | `apps/dashboard/test/teardown.mjs` exists | Hard rules path fixed |
| F9 | Claude note | 409 text for a plan whose lines changed | INVALID | a changed line with known old lines is reset by the watcher (D1) before `dash launch` matters; the 409 already says to change or remove the lines | No change |
| F10 | Codex B2 | `refused` cannot see a launcher that fails later | PARTIALLY VALID | `features/launch/routes.mjs:153`, step 3b `watcher.mjs:220` | D4 scopes `refused` to the synchronous refusals of `resumeRun()`; async failures stay with step 3b as today (no new retry rule) |
| F11 | Codex B4 | Character filtering can turn `co$dex` into `codex` | VALID | plan Step 11 | Only exact values are saved and restored; tests (e), (e1) |
| F12 | Codex B5 | The changelog check is missing from How to verify | VALID | `changelog.d/AGENTS.md:8`, allow rule `node .claude/scripts/changelog-validate.mjs*` | Added, must print PASS |
| F13 | Codex S1 | D6 claims a save before preflight failures | VALID | launcher launch branch | D6 now says: failures after the worktree exists; none before |
| F14 | Codex S2 | Browser test uses the live app on 4899 with no fixture | VALID | plan Browser test | Two isolated test dashboards with the same fixture |
| F15 | Codex S3 | Production data claim not verified | RAISED BEFORE (round 1, F25) | no new evidence | No change |
| F16 | Codex edge | A note near 160 characters plus two restores | VALID | plan Step 11 | Note cut to 120 characters, suffix once; test (c2) |
| F17 | Codex edge | `p.launch` in the tick snapshot still holds the retry | VALID | `watcher.mjs:103`, `core/watch.mjs:299` | Step 4 says the plan starts at the next tick at the latest; tests wait for the call |
| F18 | Codex edge | A failed engines file write | VALID | plan Step 11 | Temp file and `mv`; a failure removes the temp file and keeps the old file |

Only Claude found: F1, F4–F9. Only Codex found: F10–F18. Both: F2, F3.

## Validation response

Accepted and applied: F1–F8, F11–F14, F16–F18. Partially applied: F10 (scope of `refused` stated in D4). Rejected: F9 (with reason). Raised before: F15. No finding needs an owner decision.

## Final edits check

Read `diff -u -pre-round-2.md <plan>` hunk by hunk.

- Problem: D1 said "`dash launch` of a changed plan is then the way", but Step 7 refuses a plan with `Waits for:` lines and a failed start. Fix (Decisions, D1): the way out is to remove the lines and run `dash launch`.
- Problem: Step 9 guarded the record but not the `resumeHolds` map, and did not name the pruned `reason: null`. Fix (Steps, Step 9): guard the map, and a null reason gives null.
- Removed a planned test (e3, a `mv` into a folder) before writing it into the log: `mv` into a folder moves the file into it, so the test would not prove the failure path. The rule stays in Step 11.
- Cross-references: Steps keep numbers 1–17; D7 names Step 3b's move, which Step 2 and Step 5 carry out; Affected files lists the three helpers of `limit-resume.mjs`; How to verify lists the new test file and the changelog check.
- Unresolved: none.
- Lane check: `full (R1 size: 23 files, limit 4)`, unchanged.
