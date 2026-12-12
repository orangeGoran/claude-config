# Validation round 1 — 20261212-013038-sprint-branch-merge

- Claude (plan-validator): ON — APPROVE WITH CHANGES, 3 blocking (`-validation-claude-1.md`)
- Codex (validate-plan): ON — NEEDS REWORK, 5 blocking (`-validation-codex-1.md`)
- Regressions: none (first round)

## Findings

| # | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Codex B1, Claude S | `sprintTick()` returns early with no checkpoint change (`features/sprints/routes.mjs`), so a merge step after it never runs | VALID | Step 6: `mergeTick` at the start of `sprintTick()`; e2e case "on a tick with no checkpoint change" |
| F2 | Claude B1 | `FAKE_GH` answers `pr view` with `{}` and exit 0 (`watcher-helpers.mjs`), so `readPr()` sees a PR and `publish()` stops | VALID | Step 11: a `no-pr` flag file in FAKE_GH (the stub of `test/merge-parent-script.test.mjs`); Affected files, Breaking changes, e2e setup |
| F3 | Claude B2, Codex B2 | A merge left open cannot be finished with `/merge-parent` (it stops on `MERGE_HEAD`; `--finish` needs its own state file); a stop in the version step or a timeout also leaves `MERGE_HEAD` and would be called a conflict | VALID | New D4: the server always aborts an open merge after its run, and refuses to run on an open merge, changes or unpushed commits; `conflicts` only for `RESULT: conflicts` with files; the owner runs `/merge-parent <base>` on a clean branch |
| F4 | Claude B3 | The conflict event has no worktree path, so the conductor would invent one | VALID | `worktree` field in both events (Contracts, step 9, tests) |
| F5 | Codex B3 | The event dedupe compares only results: a second, different conflict after a fix gives no event | VALID | D5: a `noted` key per problem (tip sha + sorted files, or the stop reason); tests with two different conflicts |
| F6 | Codex B4 | The background runs write one state file with no serialization | VALID | D8: one promise chain per group, read again before each write; module test with two repos ending together |
| F7 | Codex B5 | A failed fetch or read in the plan file check can clear the hold | VALID | D9: `ls-tree` (empty output = missing, error = operational), an error keeps the hold and starts no merge; tests |
| F8 | Codex S1, Claude S | The conductor push rule and `docs/plans-dashboard.md` say only dash push pushes | VALID | Step 9 and step 13 extend the line |
| F9 | Codex S2 | Recheck 3d-1 and 3d-2 against their merged code | VALID | Context: the run reads the merged code first |
| F10 | Codex edge | An existing folder of another branch or repo | VALID | D3: branch and common-dir checks |
| F11 | Codex edge | A daily run stopped after the day is written skips a repo | VALID | D7: the day is per repo and written when the run ends |
| F12 | Codex edge | A cached wait reason of a changed or deleted plan | VALID | Step 5: the Map is emptied each tick and filled from the current text |
| F13 | Codex edge | Lock loss during a running merge | PARTIALLY VALID | D8: no write without the lock; the two-dashboard run in one worktree is an accepted limit (the second run reports `stopped`; nothing is lost) |
| F14 | Claude S | Read the conflict files with `gitRaw` (no lock) | VALID | Step 3 |
| F15 | Claude S | `worktree prune` first; `-B` must not reset unpushed local work | VALID | D3 and step 2 |
| F16 | Claude edge | A refused push leaves a local merge commit | VALID | D4: unpushed commits → `stopped`, no reset |
| F17 | Claude edge | A busy root lock costs an event and the day | VALID | D7: a busy lock is no result and tries again at the next tick |
| F18 | Claude edge | A plan file edited on the sprint branch only starts a merge every 10 minutes | VALID | D9: the `differs` reason after a clean run, no more starts |
| F19 | Claude edge | A long merge and the conductor's Bash timeout | VALID | D10: `POST /api/sprint/merge` answers at once; problems come as events |
| F20 | Claude edge | The sprint ends during a merge | VALID | D7: none starts for an ended sprint; a running one finishes |
| F21 | Claude edge | Only the lock holder shows the hold | VALID | Accepted limit (another dashboard starts no plans) |
| F22 | Claude edge | A deleted `origin/sprint/<name>` is made again by the script's push | VALID | Accepted limit and step 2: `ls-remote` first → `stopped` |
| F23 | Claude S | `slotReason()` puts the merge reason before `go.held` | VALID | Step 8: after `go.held` |
| F24 | Claude S | `mergeDue` signature does not match its call | VALID | Step 1 and step 5 use `mergeDue(repoState, day)` |
| F25 | Claude S | The paused rule differs between the route and `fileWait` | VALID | Both accept active or paused for the plan check; the daily run only for active (D7 "active long sprint"), stated in step 5 |
| F26 | Claude S | No test with a real changelog check | PARTIALLY VALID | Harness constraints: the `stopped` word is covered with fakes; a real changelog repo is not in the helpers |

Found by one validator only: F2, F4, F14–F26 (Claude); F5–F7, F9–F13 (Codex). Found by both: F1, F3, F8.

## Validation response

The plan was rewritten around D3–D10 (sections Goal, Decisions, Contracts, Reference implementation, Affected files, Wiring, Breaking changes, Steps, Tests). No owner decision is needed: each change follows an existing pattern (the PR update aborts a conflicting merge; `sprintTick()` state writes; `goCheck()`) or a rule of AGENTS.md. Accepted blocking fixes: F1–F7 → round 2 runs.
