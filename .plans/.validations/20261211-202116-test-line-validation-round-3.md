# Validation round 3: 20261211-202116-test-line.md

- Claude (plan-validator): ON — APPROVE WITH CHANGES (`-validation-claude-3.md`)
- Codex (validate-plan): ON — NEEDS REWORK (`-validation-codex-3.md`)

## Regressions (step a: the round 2 edits)

- R1: the round 2 background rule reached only the `AGENTS.md` paragraph; the skills that run "Test (one file)" say nothing, so a foreground call can stop at the Bash limit (Claude B1). Fixed this round (F1).
- R2: round 2 put `reclaim()` inside the new lock without a new signature; unchanged, it would free nothing (Claude SF1). Fixed this round (F2).

## Findings

| ID | Source | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude B1 | The skills that run "Test (one file)" have no background sentence (`skill-2-implement`, `skill-3-test`, `skill-4-verify`, `unit-suite.md`, `skill-6-finish`, `test-review`, `test-reviewer.md`) | VALID | Step 9 adds the sentence at each place; Affected files adds `skill-4-verify`, `test-reviewer.md`, `test-review/SKILL.md`; Step 11 counts it |
| F2 | Claude SF1 | `reclaim()` takes the lock itself | VALID | `withLineLock` + `reclaimLocked`; the exported `reclaim()` keeps `waitMs: 0` and its meaning, so the reclaim cases stay |
| F3 | Claude SF2 | A pool error after the tickets are in the line | VALID | Context rule: no part runs outside the line; retry; after `CHECK_SLOT_POOL_ERROR_MS` (60 s) exit 2; test |
| F4 | Claude SF3 | `one` with more than 20 paths and no line | VALID | The parts run one after the other with the workers of today |
| F5 | Claude SF4 | The fake suite cannot tell wrappers apart | VALID | `FAKE_ID` and the shard in the `FAKE_LOG` lines (Step 5) |
| F6 | Claude SF5 | Kept cases use `CHECK_SLOTS: '1'`; heartbeat, release, pool-folder cases not named | VALID | `holdTicket()` and `CHECK_SLOT_BUDGET` replace them; the cases are named in Step 5 |
| F7 | Claude SF6 | The budget-drop test proves nothing as written | VALID | Concrete setup with `budget.json` only and a suite with no parts |
| F8 | Claude SF7 | Step 11 misses the "may not use" assertion (`test/bootstrap-project-check-slots.test.mjs:72`) and the Scoped gate string (`:227`) | VALID | Step 11 changes the message assertion; Step 9 keeps the Scoped gate words |
| F9 | Claude nit 1 | With 20 paths or fewer, keep the arguments as given | VALID | Context `one` arguments; test |
| F10 | Claude nit 2 | The "(no <workers> mark…)" place | VALID | At the end of the `<suite>: …` line |
| F11 | Claude nit 3 | `commandProblem` needs a default suite | VALID | `suite = 'full'` |
| F12 | Claude nit 4 | The parent plan and the roadmap change must be on `main` before the launch | VALID | In the final report: the staging command includes them |
| F13 | Codex B1 | `npm test` does not run the template self-test | INVALID | `test/bootstrap-project-check-slots.test.mjs` lines 18–28 render the template and run the rendered `check-slot.selftest.mjs` (`spawnSync … --test …`), and `package.json:9` runs `test/*.test.mjs`. How to verify now says so |
| F14 | Codex SF | An option value that names a file; a missing test file | PARTIALLY VALID | A path does not start with `-`; options with values use `--name=value` when there are more than 20 paths (contracts.md says so); a missing file is an option, so `one missing.test.mjs` is exit 2; tests |
| F15 | Codex SF | The full-suite verify uses the old repo copy | VALID | How to verify explains what each command checks |
| F16 | Codex edge | A waiting ticket with a reused PID | VALID | Dead owner = PID not alive or `sameProcess()` false; test |

Only Codex found F14–F16 (F13 rejected); only Claude found F1–F12.

## Owner questions

None.

## Validation response

```text
Round 3 of .plans/20261211-202116-test-line.md: 15 findings applied, 1 rejected (Codex B1: npm test runs the rendered self-test through test/bootstrap-project-check-slots.test.mjs lines 18-28), 2 regressions of round 2 fixed. Main changes: the background sentence at every "Test (one file)" run in the skills, reclaimLocked inside the line lock, the pool-error rule after the tickets, concrete fixtures (FAKE_ID, holdTicket) and tests for the line order, the budget drop and a reused PID.
```
