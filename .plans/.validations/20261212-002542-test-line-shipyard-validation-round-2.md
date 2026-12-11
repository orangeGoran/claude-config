# Validation round 2: 20261212-002542-test-line-shipyard.md

- Claude: ON (APPROVE WITH CHANGES, no blocking) — `20261212-002542-test-line-shipyard-validation-claude-2.md`
- Codex: ON (APPROVE WITH CHANGES, 2 blocking) — `20261212-002542-test-line-shipyard-validation-codex-2.md`
- Regressions from round 1 edits: 1 (R1, fixed before the validators ran: the Goal step 1 still said the card "shows `10`" after the empty-field rule; now the placeholder text).

## Findings

| ID | Validator | Kind | Finding | Verdict | Action |
| --- | --- | --- | --- | --- | --- |
| G1 | Codex | Blocking | `liveOldSlots()` and `coresInUse()` count a slot file that is gone on the read (`lockIsStale` gives false for a missing file) | VALID | Worktree `check-slot.mjs` `lockIsStale` returns false when `readLock` is null. Step 2: both count a slot only after a good `readLock`; dangling-symlink tests added. |
| G2 | Codex | Blocking | No 404 case for the new paths | VALID | `server.mjs` answers 404 when `findRoute()` finds no row. Real-server cases `GET /api/test-budget`, `POST /api/test-line` → 404. |
| G3 | Claude | Should fix | Shipyard hides the ⋯ button; the view needs a menu item | VALID | `keys.js` `useNativeMenu()`; `docs/plans-dashboard.md` "Mac app". Decision changed: hook `toggleTestLine`, Swift View menu item, the two hook list tests, the docs line, `npm run build-app` open item. |
| G4 | Claude | Should fix | Goal example numbers do not add up | VALID | Run 1 now holds 10 cores with 5 parts. |
| G5 | Claude | Should fix | Stale `CPU load 4.1/14` examples | VALID | Step 17 and `page/js/slot-wait.js` doc comment. |
| G6 | Claude | Should fix | No NEEDS test | VALID | Added (as `routes-fast-lane.test.mjs`). |
| G7 | Claude | Should fix | A typo empties the number field and deletes the budget | VALID | `validity.badInput` check, alert, no save. |
| G8 | Claude | Should fix | Shared legacy worktree folder | VALID | Legacy match only when exactly one project has that folder; test. |
| G9 | Claude | Should fix | Step 10 does not give `cores` | VALID | `lineNow` returns `cores`; step 10 names `machineCores()`. |
| G10 | Claude | Should fix | Two reads of the pool | VALID | Contracts note; tests do not assert equality under change. |
| G11 | Claude | Should fix | Conductor test servers read the real load | VALID | `conductor-helpers.mjs` `envFor()` has no `DASH_LOAD_FILE`. Calm load file added (AGENTS rule), run of `watcher-dash-push.test.mjs`. |
| G12 | Claude | Should fix | Steps 2 and 14 are long | PARTIALLY VALID | Each is one file and one cohesive change; kept. |
| G13 | Codex | Should fix | One core-count rule for gate and setting | VALID | `machineNow()` uses `machineCores()`; the load-file hook keeps its cores. |
| G14 | Codex | Should fix | Browser setup method not named | VALID | Plain tools named (`mkdir`, `git init`, Write tool, background server start). |
| G15 | Codex | Should fix | Plan 1 unmerged | RAISED BEFORE (round 1, F20) | No change. |
| E2 | Claude | Edge cases | JSON `null` body; re-join `at` | VALID | Note that no case sends `null` (server answers first); Contracts note on re-join. |

Found by one validator only: G1, G2, G13, G14 (Codex); G3–G12 (Claude).

## Validation response

Both Codex blocking findings are applied. No owner decision needed.

## Final edits check

Read every hunk of `diff -u pre-round-2 plan`. Citations: step numbers 7, 10, 13, 14, 15, 17, 20 still point at the right steps (no step was added or removed). Propagation: the Shipyard menu reaches Goal, Decisions, Affected files, Wiring, step 13, step 17, step 20 and How to verify; `machineCores()` in the gate reaches Contracts and step 7; the conductor load file reaches Affected files, Breaking changes, step 15 and How to verify. Fix made in this check: Goal item 2 names the Shipyard View menu (Goal). Unresolved problems: none.
