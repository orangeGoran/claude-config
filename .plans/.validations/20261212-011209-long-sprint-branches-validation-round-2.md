# Validation round 2 — 20261212-011209-long-sprint-branches

- Claude (plan-validator): ON — APPROVE WITH CHANGES, no blocking item (`-validation-claude-2.md`)
- Codex (validate-plan): ON — NEEDS REWORK, 2 blocking (`-validation-codex-2.md`)
- Regressions from round 1 edits: none. Claude confirmed that F1–F4 of round 1 landed and are correct; the step a check found no stale step reference (steps 2, 3, 6, 12 still point at the right content).

## Findings

| # | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Codex B1, Claude S5 | `sprintBaseProblem()` reused the whole-file `planBase()` regex; the 3d-1 launcher and `parseSprintLine()` read only the header | VALID | D4 and step 2: header-only walk outside fences, every header line; two values or empty → `the plan's Base header line is not one good value`; unit tests for a body line, a fenced line, two lines, an empty line |
| F2 | Codex B2, Claude S6 | `ctx.loadJson()` gives the fallback for a bad `bootstrap.json`, so an unknown deploy setting looks safe; `"git": null` crashes | VALID | D3 and step 3: the module reads the file itself; missing file / null git / empty value → no deploy branch; unreadable, not JSON, non-object git → `failed: cannot read …` with no push; compare in lower case without `refs/heads/`; e2e cases |
| F3 | Codex S1 | The launch queue does not check D4 | PARTIALLY VALID | No queue change: the queue and ▶ Launch check no sprint rule today (paused, D12), and `docs/plans-dashboard.md` says the owner can launch any plan by hand. D4 now states this |
| F4 | Codex S2 | Revalidate after 3d-1 merges | RAISED BEFORE (round 1, F5) | Context already tells the run to read the merged 3d-1 code first |
| F5 | Claude S1 | The conductor rule "The only push is dash push of plan files." contradicts sprint-branch; the test pins `only push is dash push` | VALID | Step 7 extends the line and keeps the phrase |
| F6 | Claude S2 | `docs/plans-dashboard.md` "The watcher still starts `Waits for:` plans" becomes false | VALID | Step 12 extends that line |
| F7 | Claude S3 | A Waits-for plan held by D4 shows no reason on the page | VALID | Step 6: row field `sprintBaseHold` in `routes/project-runs.mjs`, `slotReason()` in `page/js/slot-wait.js`; Affected files, Wiring, tests, How to verify |
| F8 | Claude S4 | The intro budget test (`big.length < 10500`) | VALID | Step 7 raises it by at most 900 with a comment line, as earlier plans did |
| F9 | Claude S7 | Breaking changes said "the dashboard's start paths" | VALID | Names the four paths; ▶ Launch stays free |
| F10 | Claude S8 | Step 7 said "active long sprint" | VALID | "active or paused" |
| F11 | Claude S9 | A real-git race test | VALID | e2e case with a `pre-push` hook (`pushRepo().hook`) |

Found by one validator only: F3, F4 (Codex); F5–F11 (Claude). Found by both: F1, F2.

## Validation response

Accepted blocking fixes: F1, F2. This is round 2 of `--max-rounds 2`, so no round 3 runs; step e ran on this round's edits.

## Final edits check

- Diff of `-pre-round-2.md` against the plan read hunk by hunk; the three checks of step a ran (citations, step references, propagation).
- Problem found and fixed: D4 said two Base header lines give the error for every plan, while step 2 limits it to a plan that names a long sprint or has a `sprint/…` value. Fix: D4 (section `## Decisions taken for the owner`) now carries the same condition and says that any other plan keeps today's behavior.
- Checked: `pushRepo().hook` exists (`features/watcher/watcher-helpers.mjs`), `slot-wait.test.mjs` is in `features/launch/`, `routes-project-runs.test.mjs` is in `apps/dashboard/test/`, `conductorNow` is in `PROJECT_RUNS_NEEDS`, `slotReason()` has the `p.sprintPaused` line that the new line goes before.
- Unresolved problems: none.
- Lane check after the last edit: `full (off: pipeline.fastLane is not set)`, unchanged.
