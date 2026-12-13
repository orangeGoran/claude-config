# Validation round 2: 20261212-210942-sprint-tracking-issue

- Claude: ON (`-validation-claude-2.md`, APPROVE WITH CHANGES)
- Codex: ON (`-validation-codex-2.md`, NEEDS REWORK)
- Regressions from round 1 edits: 1 (F2 below: the round 1 D3 fix took the start time from the pending record written in the same tick, so the confirm-time bound never ran). Fixed in this round.
- Raised before: 0

## Findings

| ID | Raised by | Finding | Verdict | Evidence | Action |
| --- | --- | --- | --- | --- | --- |
| F1 | Codex + Claude | D10 checks every `ticketsToRead()` ticket, but the watcher reads only the first `QUESTION_TICKETS_MAX` and prunes the rest → a big group never syncs | VALID (blocking) | watcher.mjs reads `slice(0, QUESTION_TICKETS_MAX)`; gh-lists.mjs `questionsState()` the same; `QUESTION_TICKETS_MAX` is a CTX key | D10 and step 5 use the same cut; the body names the cut when `full`; key added to SPRINTS_NEEDS, fakeCtx, Wiring; unit test |
| F2 | Codex + Claude | `searchStart()` read the pending record of the same tick, so a lost record whose issue was not updated in 10 minutes gives a duplicate; the watcher test could not fail | VALID (blocking, REGRESSION of round 1) | step 5 old order: save pending, then `searchStart(record, …)` | start time taken from the record read at the start of the sync, confirm time first; fake gh matches `issues?state=all` and filters `updated_at`; lost-record test uses `updated_at` 20 minutes ago; unit test "start time before the pending save" |
| F3 | Codex + Claude | The checkpoint state of an ended sprint is deleted even when the last body is deferred or its PATCH fails | VALID (blocking) | routes.mjs `sprintTick()` drops the state of an ended sprint | `keepState()`; `checkpointStep()` keeps the state while the record is open; watcher test "a retry of the last body keeps the checkpoint times"; unit test |
| F4 | Claude | The search skips the D2 repo when it is outside the group | VALID (blocking) | `parseRef()` accepts any `owner/repo#n`; `loadSprints()` checks only `@project` words | `searchRepos()` puts the D2 repo first; unit test |
| F5 | Claude | Gone check depends on the error text | VALID | real gh says `(HTTP 404)`, the fake `HTTP 404: Not Found` | `isGone()` with `/\bHTTP (404\|410)\b/`; unit test |
| F6 | Claude | `searchDone(pages, start)`: `start` does nothing | VALID | step 3 text | `searchDone(pages)` |
| F7 | Claude | The edit path names no gh folder | VALID | the fake keeps data per cwd folder | step 5 names the folder of each call |
| F8 | Claude | `issue-sync.mjs` imports not named (`redact`) | VALID | `redact` is in core/watch.mjs | step 5 lists the imports |
| F9 | Claude | An incomplete search runs every tick | VALID | step 5 | `searchAfter` = 10 minutes; unit test |
| F10 | Claude | Parent plan 3h-1 line out of date | VALID | conductor parent item 3h | line updated (active or paused, D1 to D11) |
| F11 | Claude | D10 block gives no sign on the card | PARTIALLY VALID (non-blocking) | the gate waits for normal reads, usually one or two ticks after a restart | not changed: a persistent read failure already shows on the checklist (PR and question errors); noted here |
| F12 | Claude | `issueOf()` reads the record once per sprint per state build | VALID (non-blocking) | small JSON file | not changed: one small read; the implementer may read it once per `sprintsState()` call |
| F13 | Codex | The fake does not check real GitHub shapes | RAISED BEFORE (round 1, F8) | — | already in Harness constraints |

## Validation response

Ten findings were fixed in the plan (F1 to F10), two non-blocking points were kept as they are with a reason (F11, F12), and one was raised before (F13). No owner decision was needed.

## Final edits check

- Read the round 2 hunks (`diff -u …-pre-round-2.md` against the plan). Each hunk does what its finding asked.
- Cross-references: the step numbers did not change in this round; "step 3", "step 5", "step 7" in the Tests section still point at the pure helpers, the server part and the watcher condition.
- Propagation: `QUESTION_TICKETS_MAX` is in D10, step 5, step 6 (SPRINTS_NEEDS, fakeCtx: "nine keys"), Wiring ("all nine"), Affected files. `searchRepos()` replaces `groupRepos()` in the create path; `groupRepos()` stays as its input. `searchAfter` is in D3, Contracts, step 5 and the tests. `keepState()` is in D6, step 5, step 6, Affected files and the tests.
- Fix made in this check: none needed.
- Unresolved problems: none.
