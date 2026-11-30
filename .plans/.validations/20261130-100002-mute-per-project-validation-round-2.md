# Validation round 2 — 20261130-100002-mute-per-project

- Claude (plan-validator): ON — APPROVE WITH CHANGES (`-validation-claude-2.md`)
- Codex: ON — NEEDS REWORK (`-validation-codex-2.md`)
- Regressions from round 1 edits: 0 (Claude re-checked the round-1 rework against the source; one wrong step number, C3 below, fixed)
- Raised before: 0

## Findings

| # | Source | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| C1 | Claude | Disabled bell loses focus; second Enter does nothing | VALID | Step 8: remember the focused `data-mute`, focus it again in `finally` |
| C2 / X2 | Claude, Codex (blocking) | A `/api/state` answer that started before the save brings back the old mute; `refresh()` skips while ticking | VALID | `muteLocal` (15 s) applied after `state = next;` (step 8a); `setTimeout(refresh, 1200)` |
| C3 | Claude | "page test of step 13" should be step 15 | VALID | Fixed |
| C4 | Claude | Caller regex matches comments and other variable names | VALID | Regex `/notifyMac\((?!proj, \|voice, )/`; step 6 forbids `notifyMac(` in comments and names `voice`; guard is "this one line exactly" |
| C5 | Claude | Harness `post()` cannot see status codes; 403 is plain text | VALID | Test adds `postRaw()` giving `{ status, text }` |
| C6 | Claude | Docs: "in a group" for triage; keyboard sentence for bells | VALID | Step 16 |
| C7 | Claude | Rename edge case (`_orig`) | VALID | Added to the first watcher test |
| X1 | Codex (blocking) | A mute saved during a watcher tick does not count until the next tick (`allProjects()` read once per tick) | VALID | `mutedNow(name)` reads the registry file at send time, also for the triage `voice`. No timing test (a save inside one tick cannot be timed in the harness); the second watcher test proves the file read path |
| X3 | Codex (blocking) | Guard before `await ringsHere()` misses a mute that lands during the await | VALID | Guard moved right after the await (step 12, test regex) |
| X4 | Codex (blocking) | Two servers on one HOME write the registry without a lock | INVALID for this plan | Pre-existing for every registry writer (⚙ Settings, `saveLaunchers()`, group form); a second server on one HOME is a test setup; recorded as a known edge under Decisions |
| X5 | Codex | Rationale says the parent still names `/api/registry` | VALID | Reworded: the parent first named it; its entry now names `/api/mute` |
| X6 | Codex | Add an unknown-route 404 assertion | INVALID | The plan changes no 404 behaviour; an unknown project gives 400 and is tested |
| X7 | Codex | Recheck callers after the prerequisite merges | RAISED BEFORE (round 1, X5) | Step 6 already greps at implementation time and the page test catches any caller without a project |

Only Claude found C1, C3–C7. Only Codex found X1, X3, X4.

## Validation response

Applied: C1–C7, X1, X2, X3, X5. Rejected with evidence: X4, X6. Raised before: X7. No owner question.

## Final edits check

Diff of `-pre-round-2.md` against the plan, read hunk by hunk:

- Propagation gap: Wiring & registration had no row for `mutedNow` and `muteLocal`, and the `proj.mute` row still named `notifyMac()` as consumer. Fixed (rows added, `proj.mute` consumer is `fullState()`).
- Propagation gap: Affected files (`app.js`) did not name `muteLocal` and the `refreshOnce()` step. Fixed.
- Propagation gap: Hard rules → Tests for logic changes did not name `mutedNow()` and the `muteLocal` step. Fixed.
- Citations re-opened: `if (!await ringsHere(key)) return;` (alertUser), `state = next;` (refreshOnce, one match), the docs sentence "Arrow Up and Arrow Down move between the rows, Enter picks, Esc closes the list." — all present.
- Cross-references: "step 6", "step 15", "step 8a" point at the right steps.
- Unresolved: none.

Status: READY (round 2 edits self-checked).
