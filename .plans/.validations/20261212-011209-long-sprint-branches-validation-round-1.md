# Validation round 1 — 20261212-011209-long-sprint-branches

- Claude (plan-validator): ON — APPROVE WITH CHANGES (`-validation-claude-1.md`)
- Codex (validate-plan): ON — NEEDS REWORK (`-validation-codex-1.md`)
- Regressions from the previous round: none (first round)

## Findings

| # | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | both (Claude B1, Codex B1) | Step 3 tells `ls-remote` exit 0 from exit 2, but `ctx.gitIn` gives no exit code (`routes/worktrees.mjs` `gitIn()`); `gitRaw` (`server.mjs`) gives `code` | VALID | Step 3 uses `ctx.gitRaw` for `ls-remote`; `gitRaw` added to `SPRINTS_NEEDS` (step 4, Wiring, Breaking changes) |
| F2 | Claude B2 | `refused()` of `bin/dash.mjs` exits on `ok === false` before the repo lines print | VALID | New D7; step 8 calls `refused()` only for an answer with no `repos`; the CLI test checks both repo lines |
| F3 | Codex B2, Claude suggestion | Check then push is a race: a branch made in between can be fast-forwarded | VALID | D2 and step 3: create-only push `--force-with-lease=refs/heads/<branch>:`, a failed push reads origin again (`exists`); unit test of the race |
| F4 | Codex B3 | The Sprints doc line "Sprints run on the base branch only." stays and contradicts long sprints | VALID | Step 12 replaces that line (today's or 3d-1's text) |
| F5 | Codex non-blocking | 3d-1 is not merged; recheck against its merged code | VALID | Context: the run reads the merged 3d-1 code before step 1 |
| F6 | Claude suggestion | Breaking changes: 3d-1 try-out plans with `Base: sprint/<x>` and no long sprint get refused/held | VALID | Breaking changes names it; docs line in step 12 |
| F7 | Claude suggestion | The watcher's Waits-for start calls only `sprintPaused()` (`features/watcher/watcher.mjs`), so it skips D4 | VALID | D4, step 6, Wiring, Affected files (`watcher.mjs`), a server test |
| F8 | Claude suggestion | `watcher-helpers.mjs` is 795 lines | VALID | Step 10: no new line there; setup lives in the test file |
| F9 | Claude suggestion | The NEEDS scan reads only `ctx.<key>` | VALID | Step 3: no destructuring; the scan reads both files |
| F10 | Claude suggestion | Lower-case group, status text, lock pattern of `conductorPush()` | VALID | Step 3 |
| F11 | Claude suggestion | `long · sprint/<name>` vs `long: sprint/<name>` | VALID | One form `long · sprint/<name>` in D6, step 9, tests, Browser test |
| F12 | Claude suggestion | Route comment count | VALID | Step 4 names nine today, ten after |
| F13 | Claude suggestion | D4 for a parent plan is not defined | VALID | D4: parent plans exempt (`hasMasterMarker()`); test |
| F14 | Claude edge cases | No pipeline repo; paused sprint retry; long→short edit; bad/missing bootstrap.json, empty staging; base missing on origin | VALID | 409 for no pipeline repo; active or paused accepted; D4 states the long→short effect; step 3 and tests cover bootstrap.json and the missing base |

Found by one validator only: F2, F6–F14 (Claude); F4, F5 (Codex).

## Validation response

All 14 findings VALID and applied to the plan. No owner decision needed: each fix follows an existing pattern of the repo or a rule of the parent plan. Accepted blocking fixes: F1, F2, F3, F4 → round 2 runs.
