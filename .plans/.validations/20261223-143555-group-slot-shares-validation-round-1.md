**Validation round:** 1
**Target:** .plans/20261223-143555-group-slot-shares.md
**Validators:** Claude ON, Codex ON

Regressions from the previous round: none (first round of this run).

| F# | Raised by | Severity | Verdict | Action taken |
| --- | --- | --- | --- | --- |
| F1 | Codex | Blocking | VALID | A due usage-limit resume was ready only after a saved gate hold. Step 5 and 9: the watcher tells the gate which resumes are due (`noteDue()`); the row field `resumeGate` is gone. A run counts from the first watcher check that finds it due: no other code knows the due time. |
| F2 | Codex | Blocking | VALID | `resumePaused()` resumes a run whose plan is in `done/`; `rowReady()` now takes such a row before the archived check, and the hold comes from the plan meta. Test added. |
| F3 | Codex | Blocking | PARTIALLY VALID | With the launch line off there is no gate at all (`resumeAll()` in `features/pause-all/routes.mjs`), so there is nothing to share. Rule 6 says so, and a test keeps the behavior. No new gate for that path. |
| F4 | Codex | Blocking | PARTIALLY VALID | The claim "a stopped run still goes before a new plan" was not true between the line and the watcher today. Rule 7 now says what the code does; no new order inside a group (out of scope). |
| F5 | Codex, Claude | Blocking (Codex), concern (Claude) | VALID | Step 1 changes `queuedLaunch()` and the return object for the `lastGate` accessor. Test added. |
| F6 | Codex | Blocking | INVALID | The route names no item, and an unknown path already gets the 404 of the shared router (`server.mjs`, `findRoute()`). The Tests section says that 401 and 404 do not apply. The Claude checklist says the same. |
| F7 | Codex | Concern | PARTIALLY VALID | After a start, the 30 s gap closes the gate, so a new check in the same tick starts nothing. Step 10 states the delay. |
| F8 | Codex | Concern | VALID | Step 18 sets the saved state after a good post. Test added. |
| F9 | Codex | Edge case | VALID | Step 2: compare the turn with `=== null`, because the group with no name is an empty string. |
| F10 | Claude | Blocking | VALID | The Browser test table now says what the plan view shows today. The run strip row carries the reason. |
| F11 | Claude | Concern | VALID | Steps 9 and 10 use and declare `planKey`. |
| F12 | Claude | Concern | VALID | Step 7: `startFromLine()` uses the gate result of `resumePaused()`. Test counts the reads. |
| F13 | Claude | Concern | VALID | Server tests: long `DASH_GATE_FRESH_MS`, the gate closed while plans go in line, the gate open at the first due tick. |
| F14 | Claude | Concern | VALID | `dash resume` is a conductor action that skips the shares: Context, rule 6, step 21, decisions. |
| F15 | Claude | Concern | VALID | The CSS rule and `launch.css` are out of the plan. |
| F16 | Claude | Concern | VALID | Steps 6, 11 and 12: the order is an argument, the ranks are made one time per tick. |
| F17 | Claude | Concern | VALID | `DASH_SHARE_HOLD_MS` in the help text of `server.mjs`; Affected files. |
| F18 | Claude | Concern | VALID | Five test files added to How to verify. |
| F19 | Claude | Concern | VALID | The static import has its reason under Deviations. |
| F20 | Claude | Concern | VALID | New section "Before the launch". |
| F21 | Claude | Concern | VALID | Steps 5, 8, 11 and 13 are split. |
| F22 | Claude | Edge cases | VALID | Rules 8, 10, 11 and 12, the card text, the 400 text, and the reason of a stopped run of Pause all (step 12). |

Raised by one validator only: F1 to F4 and F6 to F9 (Codex), F10 to F22 (Claude).

## Validation response

```
## Validation response — .plans/20261223-143555-group-slot-shares.md

Accepted and fixed:
- F1, F2, F5, F8, F9 (Codex) and F5, F10 to F22 (Claude): see the steps named in the plan.

Partially accepted:
- F3: with the launch line off there is no gate, so no shares. Stated and tested, no new gate.
- F4: the wrong claim is out. The order inside one group stays as it is today.
- F7: the delay is stated. The 30 s gap closes the gate after a start anyway.

Rejected:
- F6: the route names no item; the shared router answers 404 for an unknown path (server.mjs, findRoute()).

Status: all blocking items resolved; plan ready for another validation
```
