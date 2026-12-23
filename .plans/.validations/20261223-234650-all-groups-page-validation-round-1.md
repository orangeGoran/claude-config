**Validation round:** 1 — Claude ON, Codex ON
**Target:** .plans/20261223-234650-all-groups-page.md

| F# | Raised by | Severity | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | both | blocking | VALID (`gh-lists.mjs`: `head: p.headRefOid`) | R2, step 4, 5 and tests use the head branch from the key of `allByBranch` |
| F2 | Claude | blocking | VALID (`planStep()` gives `done` for a merged PR; `planState()` is for plans that are not done) | R5, step 5 and a test leave out `done` |
| F3 | Claude | blocking | VALID (`state-poll.js`: a cold build takes about 9 s) | Step 17: one request at a time, timer after the answer, test |
| F4 | Codex | blocking | VALID (`bootstrapRunChip()` falls back to `run.pr`) | R1 reads `bootstrapRun`, a row with no chat links to GitHub, test |
| F5 | Codex | blocking | VALID (`epicsText()` shows both lines) | Step 13 and 14 show the read error, its age, the missing tickets and `sprintError`; tests |
| F6 | Codex | blocking | INVALID | `apps/dashboard/AGENTS.md`, "A new feature is a folder": the feature folder holds its tests; `features/epics/*.test.mjs` exist there today |
| F7 | Codex | blocking | INVALID | All five icons of the bar are inline `<svg class="actico">` in `page.html`, and `test/dashboard-activity-bar.test.mjs` checks that form; the plan now says so |
| F8 | Claude | concern | VALID (`STATE_CACHE_MS` = 1000, from the start) | The deviation text names the cost; 15 s after the answer |
| F9 | both | concern | VALID (`readMergeOrder()` checks no group and no repeat) | R3: filter, no repeats, fixed order of the rules, no circle; tests |
| F10 | Claude | concern | VALID | R4: `running` = the plans that `used` counts |
| F11 | both | concern | VALID | R1: id = PR URL, refs of each project, the first project owns the row; test |
| F12 | Claude | concern | VALID | Browser test: start command, `mode: 0o755`, stop by PID |
| F13 | Claude | concern | PARTIALLY VALID | Step 13 is now five steps; steps 5, 6 and 9 stay whole, because their parts do not build alone |
| F14 | Claude | concern | VALID | `routes/page.mjs` comment is in Affected files and step 8 |
| F15 | Claude | concern | VALID | Step 19 limits the lines of `main.js` |
| F16 | Codex | concern | VALID | Step 6: a redacted log line for a failed sprint read, one time per text |
| F17 | Codex | concern | PARTIALLY VALID | The names were read in the worktree of the slot shares run; the plan starts on that branch, so no edit |
| F18 | Claude | edge | VALID | Step 9 and 19: no epics feature → Dashboard, no palette row |
| F19 | Claude | edge | VALID | `prErrors` in the answer and at the merge list |

Regressions: 0 (first round). Raised before: 0.

## Validation response — .plans/20261223-234650-all-groups-page.md

Accepted and fixed:
- F1–F5, F8–F12, F14–F16, F18, F19: see the table.

Partially accepted:
- F13: the page module is split; the server steps stay whole.
- F17: checked against the worktree of the run that this plan waits for.

Rejected:
- F6: `apps/dashboard/AGENTS.md` puts the tests of a feature into its folder.
- F7: the icon bar uses inline `actico` icons, and a test checks it.

Status: all blocking items resolved; plan ready for another validation
