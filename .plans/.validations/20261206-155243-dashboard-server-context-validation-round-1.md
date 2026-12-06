# Validation round 1: 20261206-155243-dashboard-server-context.md

- Claude: ON (`-validation-claude-1.md`, APPROVE WITH CHANGES)
- Codex: ON (`-validation-codex-1.md`, NEEDS REWORK)
- Regressions from the previous round: none (first round)

## Findings

| ID | Source | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude + Codex (blocking) | `scoutUnmute()` calls `safeName` (`server.mjs`, `scoutUnmute`), which is not in `SCOUT_NEEDS` or `CTX` | VALID | `safeName` added to `SCOUT_NEEDS`, `CTX` and the step 2 names; unit case with `'../demo'` |
| F2 | Claude + Codex | the two-closures `scoutChild` case cannot fail (only the refusal path) | VALID | case removed |
| F3 | Claude + Codex | plan 1's AGENTS.md rule "A new endpoint is one row of `ROUTES`" uses the `/api/scout` row as example and says nothing of route modules | VALID | step 10 changes the rule text and its example; Affected files updated |
| F4 | Claude only | the `notifyMac(` guard of the test "mute: the picker bell, the alert guard and the server callers" reads only `server.mjs`; the fleet notice moves out | VALID (checked: `dashboard.test.mjs`, `assert.doesNotMatch(server, /notifyMac\((?!proj, \|voice, )/)`) | the guard reads `server.mjs` + `routes/*.mjs`; Tests, step 9 and Affected files updated |
| F5 | Claude only | step 11 keeps "plans 2 to 5 are not written yet" in the roadmap line | VALID (`docs/roadmap.md`, Parent plans) | step 11 makes every plan status match the parent plan |
| F6 | Claude only | step 8 leaves the Scout and fleet section comments; `unarchivePlan` after `scoutRun` must stay | VALID (`server.mjs`, `// --- the 🔭 Scout drawer`, `// ---------- fleet waves`) | step 8 deletes the comments and names `unarchivePlan` |
| F7 | Claude only | no early check for a server name that was not changed to `ctx.` | VALID | a `grep -n -w` check after steps 2 and 4 |
| F8 | Claude only (edge) | the fleet "not a git repo" test must clear `GIT_DIR` and `GIT_WORK_TREE` | VALID | added to the unit case |
| F9 | Claude only (edge) | `contextProblems()` with a duplicate key in `needs` is not defined | VALID | one text per missing key; unit case |
| F10 | Claude only (edge) | step 7 must delete the old rows before it adds the spread, or the startup check finds duplicates | VALID | step 7 says the order |
| F11 | Codex only | plan 1 names cannot be verified in this checkout | PARTIALLY VALID (the plan waits for plan 1) | step 1 starts with a check of the merged plan 1 names |

Codex found F1–F3 and F11. Claude alone found F4–F10.

## Validation response

All 11 findings accepted (F11 partly: a check step, not a plan change of the design). No owner decision needed. Blocking fix applied (F1), so round 2 runs.
