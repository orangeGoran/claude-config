# Validation round 3: 20261220-103525-every-sprint-on-its-branch

- Claude: ON (`-validation-claude-3.md`, APPROVE WITH CHANGES)
- Codex: ON (`-validation-codex-3.md`, NEEDS REWORK)
- Regressions of round 2 edits: two. The parent child ID 3d-4 was taken (C1/X7), and the time-check test of round 2 edited the file and could only get "sprint changed" (C2/X4). Both fixed this round.

## Findings

| ID | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| X1 | Codex | The ancestor check accepts an old branch that is behind the base | INVALID | A branch with no own commit holds no work; the first watcher tick merges the base into it (`mergeDue()` is true for a repo with no merge entry), and sprint plans wait for that merge (`mergeWait()`). Step 4 now says so. |
| X2 | Codex | A sprint-confirmed event queued by the old code (kind long, no branch) still needs sprint-branch | VALID | Step 11: its event line says run sprint-branch first. Test added. |
| X3 | Codex | The dialog treats `{ ok: false, output }` of the shared post() as success | VALID | Step 15: only `ok === true` closes. Test added. |
| X4 | Codex + Claude | The time test edits the file, so it gets "sprint changed" | VALID (REGRESSION) | Test uses a replaced Date.now; a separate test for the file edit. |
| X5 | Codex | Tests must be in apps/dashboard/test/ | RAISED BEFORE (round 2, X5) | No change. |
| X6 | Codex | The dialog title needs id boarddlgt | VALID | Step 15, test. |
| X7 | Codex + Claude | 3d-4 is taken in the parent plan | VALID (REGRESSION) | Step 19 uses 3d-5 after the 3d-4 item. |
| X8 | Codex | Live inventory not verified | RAISED BEFORE (round 1, X9) | The Context names the command; no change. |
| C3 | Claude | setSprintEngines test and withEngines() in sprints.test.mjs break | VALID | Tests. |
| C4 | Claude | Page test asserts: button title, info line, "no Confirm" checks and the count use the old attribute | VALID | Tests. |
| C5 | Claude | Step 19 quotes the parent bullet in a short form | VALID | Step 19 names the whole bullet. |
| C6 | Claude | sprintPlan() always writes Base main | VALID | Step 17: optional base argument. |
| C7 | Claude | conductor-sprints-b: NOT_OWNER Confirm must come first | VALID | e2e test line. |
| C8 | Claude | conductor.mjs sentence "for the branches of a long sprint"; unused setSprintStatus import after the move | VALID | Steps 11 and 6. |
| C9 | Claude | Edge: an answer after the dialog closed; EventTarget-based fake dialog; e2e same-name Confirm asserts exists | VALID | Step 15 and Tests. |

Only Codex found X1, X2, X3, X6. Only Claude found C3 to C9.

## Validation response

Valid findings applied. Rejected: X1 (old branch behind the base is merged at the next tick), X5 and X8 raised before. No owner decision. Lane: `full (R1 size: 24 files, limit 4)`.
