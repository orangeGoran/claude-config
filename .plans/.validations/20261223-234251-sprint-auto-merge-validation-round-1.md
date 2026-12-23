# Validation round 1: 20261223-234251-sprint-auto-merge.md

- **Claude**: ON (NEEDS REWORK)
- **Codex**: ON (NEEDS REWORK)
- **Regressions**: none (first round of the run)
- **Raised before**: 0

## Findings

| # | Raised by | Blocking | Finding | Verdict | Change in the plan |
| --- | --- | --- | --- | --- | --- |
| F1 | Codex (blocking), Claude (concern) | yes | `gh pr merge` does not bind the base; `stackHold()` runs before it | VALID (`features/pr/routes.mjs` `runPrAction()`, `stackHold()`) | The merge uses `POST /repos/<repo>/merges` with the base `sprint/<name>` and the checked commit; steps 15 and 16, Context, tests |
| F2 | both | yes | The REST fallback of `prDetail()` turns failed reads into empty lists | VALID (`prViewRest()` `rows()`) | Own strict `gh pr view` with no fallback; steps 4 and 13. `prDetail()` does not change |
| F3 | Claude | yes | Skipped and neutral checks count as passed | VALID (`prDetail()`) | At least one `SUCCESS`; step 4, tests, decision |
| F4 | Codex | yes | Plain-text questions under "Needs you" pass | VALID (`skill-5-ship/SKILL.md`, "No sheet was made") | `needsYouHold()`, step 5, tests |
| F5 | Codex (blocking), Claude (concern) | yes | A 404 of the sub-issue list counts as a good empty read | VALID (`readTicket()` `noSubs`, `held`) | `questionHold()` holds on `noSubs`, `held` and a question URL with no item; step 3, tests |
| F6 | both | yes | The setting, status and Pause all are checked before an awaited read | VALID | The last checks run with no `await` before the call; step 15. The files are read fresh, so a change in another dashboard counts. A sent call cannot be stopped: stated as a decision |
| F7 | Codex | yes | Setting cleanup is not serialized with changes | PARTIALLY VALID: one file per sprint, create and unlink only, so no writer can save an old value of another sprint; the watcher removes only a sprint that is over, and the route refuses to switch on such a sprint | Contracts and the deviation name each writer |
| F8 | Codex | yes | Write failures of the route give `String(e)` | VALID (`server.mjs`, central catch) | Fixed 500 text, step 9, test |
| F9 | Claude | yes | `addEvents()` and `notifyMac()` throw with no watcher lock | VALID (`watcher-notify.mjs` `fence()`) | The watcher reports the change (`reported`), step 11, tests |
| F10 | Claude | yes | The `KNOWN_USES` pair of the watcher test is missing | VALID | Wiring row, step 25 |
| F11 | Codex | yes | The changelog audience must be `both` | VALID (`changelog.d/README.md`, "Choose an audience") | Step 28 |
| F12 | Codex | no | The side effects of `prAction()` are not described | VALID, now without object | `prAction()` is not used; the branch stays, the watcher handles the merged PR |
| F13 | Claude | no | "A PR that is behind waits" is not true | VALID | The sentence is corrected |
| F14 | Claude | no | Holds that never clear need a clear text | VALID | Decision, steps 2 and 5 |
| F15 | Claude | no | "Written only by the route" is wrong | VALID | Contracts, deviation |
| F16 | Claude | no | `deleteBranch` is not listed as a decision | VALID | The branch stays; listed |
| F17 | Claude | no | `prUpdateBusy()` is async with four arguments; use `safeSprintName()` | VALID | Steps 8 and 13 |
| F18 | Claude | no | Intro size, file of the "no dash command" test, browser start command, environment value, row counts | VALID | Steps 19, 21, 26, Tests, Browser test |
| F19 | both | no | Lost answers, file errors card text, other edge cases | VALID | Steps 16 and 22, tests |

Only Codex found: F4, F7, F8, F11, F12. Only Claude found: F3, F9, F10, F13 to F18.

## Validation response

All blocking findings are accepted, F7 in part. The two biggest changes: the merge call names the sprint branch itself, and the step has its own strict PR read. No finding needs an owner decision: the owner's rules (c) and (h) do not change, and the new call makes "never into the base branch" stronger.
