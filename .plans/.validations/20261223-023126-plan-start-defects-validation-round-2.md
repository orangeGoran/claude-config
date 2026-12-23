# Validation round 2 — 20261223-023126-plan-start-defects

Claude: ON (APPROVE WITH CHANGES). Codex: ON (NEEDS REWORK). Regressions from the round 1 edits: 0. Raised before: 0.

| F# | Raised by | Severity | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Codex | Blocking | VALID | `auto-pipeline.sh` fetches by itself, so a start after a missing ref or a failed fetch could bring unseen text. A repo with a remote `origin` now needs a good fetch, else the plan is held (D8, Steps 1, 5, 8, tests, docs). `ct-web` and `ct-lone` of `watcher-tickets.test.mjs` get an origin that can be fetched |
| F2 | Codex | Blocking | VALID | `sprintsOnce()` and `fileWait()` keep sprint data in the Map they get. `mergeCheck()` gets a new Map per plan, and changed sprint reasons hold the plan for one check (D11, Steps 8, 9, 13, tests) |
| F3 | Codex | Concern | VALID | `DASH_ORIGIN_FETCH_MS`, default 15 s, 60 s in the test harness (Step 1, docs table) |
| F4 | Claude | Concern | VALID | A throw in `gone()`, `reasonNow()` and `atLaunch()` never stops the line (Steps 7, 9) |
| F5 | Claude | Concern | VALID | The fetch of the watcher start has the same 15 s limit (Step 5, Context) |
| F6 | Claude | Concern | VALID | D9 names `watcher.mjs` too |
| F7 | Claude | Concern | VALID | The changelog check also runs against the sprint branch |
| F8 | Claude | Concern | VALID | The Browser test section says how a headless run makes the fixture and starts the server |
| F9 | Claude | Concern | VALID | The `pushWait` comments are updated; `routes/project-runs.mjs` is in Affected files |
| F10 | Claude | Concern | VALID | Own text for a question that is only in the origin copy (Step 9) |
| F11 | Claude | Edge case | VALID | Accepted in Context: the result is a safe hold |
| F12 | Claude | Edge case | VALID | Closed by F1: a git call with no exit code holds the plan |

Found by one validator only: F1 to F3 (Codex); F4 to F12 (Claude).

## Validation response — 20261223-023126-plan-start-defects

```
Accepted and fixed:
- F1: a start needs a good fetch in a repo with a remote named origin (D8, Steps 1, 5, 8)
- F2: fresh sprint data per plan, and a changed sprint state holds for one check (D11, Steps 8, 9, 13)
- F3 and F5: one fetch limit, DASH_ORIGIN_FETCH_MS, for the line and the watcher start
- F4, F6 to F10: throws, file size, changelog check, browser fixture, comments, row text
- F11: accepted in Context. F12: closed by F1

Rejected: none

Status: all blocking items resolved; round 2 was the last round, its edits are self-checked
```

## Final edits check

- Fixed: the lane line was stale after the new files (header: now 8 files).
- Fixed: a test worker can take the fixture script of the Browser test, so the folder can be on another computer (Browser test section: run it again).
- Citations, step numbers (still 1 to 20) and the spread of D8 and D11 through Context, Steps, Tests, Breaking changes and docs steps: no other problem found.
- Unresolved: none.
- Not run: no tests ran; this is a plan.
