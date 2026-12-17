# Validation round 1: 20261217-150020-ab-phase-2-two-client-repos

- Claude (plan-validator): ON — `20261217-150020-ab-phase-2-two-client-repos-validation-claude-1.md`, NEEDS REWORK (4 blocking, 16 non-blocking)
- Codex: ON — `20261217-150020-ab-phase-2-two-client-repos-validation-codex-1.md`, NEEDS REWORK (4 blocking, 2 non-blocking, 3 edge cases)
- Regressions: none (first round)

## Findings

| # | Source | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude B1, Codex B1 | `ab.mjs targets --check 1` and `ab.mjs status` in How to verify have no allow rule, and read the real harness root | VALID (`grep ab-test .claude/settings.json .claude/scripts/auto-pipeline.sh` finds no rule) | Removed both lines; the command tests cover them with `--dir` |
| F2 | Claude B2 | 3 web candidates move the `contracts` pointer in the PR; the sandbox took only the base's submodule tree and A's diff gets a `Subproject commit` hunk | VALID (checked: `git diff --name-status <merge>^1 <merge> -- contracts` gives `M contracts` for #1226) | Decision: the merge's submodule commit when the PR moves the pointer (an input the run fetched), submodule paths out of both blind diffs and counts; steps 6, 15; tests |
| F3 | Claude B3 | setup time lands in `wallMin` (`startedAt` before `addRun()`, `side-b.mjs`), the 1 s test cannot see it | VALID | `startedAt` after setup, `setup.endedAt`, timestamp test |
| F4 | Claude B4 | harness faults count as B load failures (missing output, Vitest `outputFile` object, helper files not hidden) | VALID (checked: the web `vitest.config.ts` sets `outputFile` as an object) | `unjudged` for no output, non-JSON, zero results; `--outputFile.json`; api pattern `(^|/)test/|\.spec\.ts$`; support files; control run on the merge commit for B failures |
| F5 | Codex B2 | target `env`/`envKeys` can override `HOME`, `AB_RUN`, `CHECK_SLOT_*` | VALID | `RESERVED_NAMES`, harness values set last, tests |
| F6 | Codex B3 | setup and judge run with the real HOME (registry tokens, private files) | VALID | Isolated setup home, `npm_config_store_dir` from a new `store` field; test of the recorded HOME |
| F7 | Codex B4 | judge output path by base name collides | VALID | `b-<n>-<index>.json`, removed before the run, missing → `unjudged`; test with two same base names |
| F8 | Claude 5 | `judgeRule()` order test cannot fail | VALID | Test rules changed so the order matters |
| F9 | Claude 6 | `~` paths in docs example and deny give rules that match nothing | VALID | All paths absolute, checked; example `/Users/ana/...` |
| F10 | Claude 7 | wiring table incomplete; import cycle `targets.mjs` ↔ `side-b.mjs` | VALID | Wiring rows added; `checkTargets()` gets `envFor` as a parameter |
| F11 | Claude 8 | step 2 pointed at "step 6" for the env | VALID | Steps renumbered; reference fixed |
| F12 | Claude 9, Codex N1 | Goal example `targets --check` without a value | VALID | `--check 1` |
| F13 | Claude 10 | helpers miss fake gh modes, fake check-slot, fractional `setupMinutes` | VALID | Step 21; timeout test uses 0.02 |
| F14 | Claude 11, Codex edge | `spawnSync` timeout leaves children | VALID | `runSetup()` detached with group stop; test |
| F15 | Claude 12 | `failed: setup` clashes with the existing harness error prefix | VALID | `failed: target setup` |
| F16 | Claude 13 | stop rule "4 of 6" for 5 tickets | VALID | `Math.ceil(2 * t / 3)` per target; test |
| F17 | Claude 14 | `roundRows()` change and `statusLines()` throw not in Breaking changes | VALID | `ticketRow()` split; `statusLines()` never throws; listed |
| F18 | Claude 15 | key `report` collides with `<root>/report/` | VALID | Keys `report` and `judge` refused |
| F19 | Claude 16 | parent plan and roadmap do not name phase 2 | PARTIALLY VALID | Roadmap step 25 added; the parent plan is edited by lead 1 (the conductor adds the item) |
| F20 | Claude 17 | judge runs B's own check-slot and bootstrap.json | VALID | Restored from the strip commit in the judge copy; test |
| F21 | Claude 18 | submodule edge cases (not a checkout, mkdir, `.gitmodules`) | VALID | Step 6 |
| F22 | Claude 19 | steps 3, 9, 11 too long | VALID | Split into steps 4–7, 13–15, 18–20 |
| F23 | Claude 20 | AGENTS.md row needs the hand-run note | VALID | Step 24 |
| F24 | Codex N2 | private repo facts not verifiable from this repo | PARTIALLY VALID | The facts were checked read-only in this session (Context); Harness constraints says the first real run checks them again |
| F25 | Codex edge | a missing targets file makes the check pass | VALID | `targets --check 1` exits 2 on no file or no targets |
| F26 | Codex edge | a reserve must replace the failed ticket in the list | VALID | Runbook step 4 |

Only Claude found F2, F3, F4 (data correctness against the client repos). Only Codex found F5, F6, F7 (isolation and the output path).

## Validation response

All blocking findings of both validators were VALID and are fixed in the plan. No finding needed an owner decision: F2 (submodule at the merge commit) is taken as a safe engineering choice and recorded under Decisions taken for the owner with the option not taken.
