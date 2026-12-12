# Validation round 2 — 20261212-013038-sprint-branch-merge

- Claude (plan-validator): ON — NEEDS REWORK, 2 blocking (`-validation-claude-2.md`)
- Codex (validate-plan): ON — NEEDS REWORK, 6 blocking (`-validation-codex-2.md`)
- Regressions from round 1 edits: two, both found by the validators and fixed this round: R1 = F1 (step 3 turned the success words into `stopped`); R2 = F5 (the reason Map was emptied after the project checks had filled it). Claude confirmed that the other round 1 fixes landed (D3–D10, the FAKE_GH flag, the `worktree` field, the `noted` key, the state chain, the `ls-tree` check).

## Findings

| # | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Codex B1 | Step 3 makes `pushed` and `up-to-date` into `stopped` (REGRESSION of round 1) | VALID | Step 3 keeps both words; module tests for both |
| F2 | Codex B2 | Two dashboards can work in one worktree after a watcher lock swap; one can abort the other's merge | VALID | D8: a worktree lock file `<worktree>.merge-lock` (`wx`, `{ pid, at }`, a dead PID is taken over) around the whole run; Contracts; module tests |
| F3 | Codex B3 | The timeout kills only the node child; git children of the script can go on | VALID | D8: the script runs in its own process group, the timeout kills the group by PID, and the cleanup waits for `close`; a real-child test with a `sleep` grandchild |
| F4 | Claude B2, Codex B4 | The `differs` rule compares a per-repo `at` with `planTry`: the Goal's own example (a daily push at 09:00, a plan at 10:15) gets `differs` and never merges | VALID | D9 and step 5: `baseTip` per run; `differs` only when the last result is clean and `baseTip` equals the current base tip; a test of the Goal example |
| F5 | Claude B1, Codex B5 | `mergeTick` runs after all project checks (`features/watcher/watcher.mjs`, `watchProject()` loop, then `sprints.tick()`), so it emptied the Map and wiped other groups' reasons (REGRESSION of round 1) | VALID | D9 and step 5: entries hold `{ reason, group, tick }`; `mergeTick(group)` deletes only that group's entries that this tick did not write; a two-group test |
| F6 | Codex B6 | The status check must not take an optional lock (apps/dashboard/AGENTS.md) | VALID | Step 3: every worktree read uses `ctx.gitRaw`, which sets `GIT_OPTIONAL_LOCKS=0` (`server.mjs` `gitRaw`) |
| F7 | Claude S | The fake runner exists only in Tests | VALID | Step 2: `sprintMerge(ctx, { load, run = runChild })`, its signature and the return object; the tests import the module directly |
| F8 | Claude S | No step reads the sprint tip for the D5 key | VALID | D5: `git rev-parse refs/remotes/origin/sprint/<name>` after the run |
| F9 | Claude S | `day` only for daily runs makes a command run be followed by a daily run (flaky e2e); a run over midnight | VALID | D7 and step 4: every run writes `day` when it starts |
| F10 | Claude S | Entry writes must keep the other keys | VALID | D8 and step 4 |
| F11 | Claude S | The Wiring table still listed `redact` as a ctx key | VALID | Table fixed; `pidAlive` added |
| F12 | Claude S | `routes.mjs` read the state file, while only the module should | VALID | `merge.lastOf()` (Contracts, step 6) |
| F13 | Claude S | Use `process.execPath`; read `RESULT` also when the child exits non-zero | VALID | D8 and step 3 |
| F14 | Claude S | e2e setup: a calm launch gate; the no-lock server on the main HOME; a helper for commits on `origin/sprint/demo` | VALID | e2e setup and the no-lock case |
| F15 | Claude S | `addEvents()` sets `project` to the group chat project, so the event field must not be `project` | VALID | The events use `repo` (Contracts, steps 1 and 9) |
| F16 | Claude S | The unpushed-commits stop must name the next step | VALID | Step 3: all three pre-check texts end with the next step |
| F17 | Claude S | A plan on `origin/sprint/<x>` but not on `origin/<base>` gets a wrong reason | VALID | D9 and step 5: no reason (null) |
| F18 | Codex edge | An abort that fails | VALID | Step 3: `stopped` with the not-clean text; the next pre-check refuses the worktree |
| F19 | Codex S | Recheck 3d-1 and 3d-2 against their merged code | RAISED BEFORE (round 1, F9) | The Context line is already there |

Found by one validator only: F1–F3, F6, F18 (Codex); F7–F17 (Claude). Found by both: F4, F5.

## Validation response

All findings except F19 were applied. No owner decision is needed: each fix follows an existing pattern of the repo (the root lock and the busy sets, `gitRaw`, `sprintTick()` state writes) or a rule of apps/dashboard/AGENTS.md. Accepted blocking fixes: F1–F6. This is round 2 of `--max-rounds 2`, so no round 3 runs; step e ran on this round's edits.

## Final edits check

- Read the diff of `-pre-round-2.md` against the plan, hunk by hunk, and ran the three checks of step a (citations, step references, propagation through Decisions, Contracts, Wiring, Steps, Tests and Hard rules).
- Problem found and fixed: Hard rules said `execFile` for the script after D8 moved to `spawn` in a process group. Fix: the "No npm dependencies" line now says `spawn` (section `## Hard rules`).
- Checked: the D4, D9 and D10 references in the Steps point at the right decisions; the `repo` event field is the same in Contracts, step 1, step 9 and the tests; `pidAlive` is in `server.mjs` `CTX`; `gitRaw` sets `GIT_OPTIONAL_LOCKS=0`.
- Unresolved problems: none.
- Lane check after the last edit: `full (off: pipeline.fastLane is not set)`, unchanged.
