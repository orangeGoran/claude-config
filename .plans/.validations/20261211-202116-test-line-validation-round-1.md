# Validation round 1: 20261211-202116-test-line.md

- Claude (plan-validator): ON — NEEDS REWORK (`-validation-claude-1.md`)
- Codex (validate-plan): ON — NEEDS REWORK (`-validation-codex-1.md`)
- Regressions: none (round 1 of the run, no earlier edits)

## Findings

| ID | Source | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude B1, Codex B1 | A budget that drops (or a per-process `CHECK_SLOT_BUDGET`) can block the line for good or exceed the budget | VALID | One budget for the machine (`budget.json`, the env is a test hook only); a ticket takes `min(need, budget)`; the head also starts when nothing is in use; test for a budget that drops |
| F2 | Claude B2 | The need of a suite part (2 shards → 5, unsharded → the whole budget) goes past the owner's "at most 2" | NEEDS OWNER | Question 1 to the owner; `needOf` part rules wait for the answer |
| F3 | Claude B3, Codex B4 | Step 13's full-suite command leaves out `apps/dashboard/features/*/*.test.mjs` (`package.json:9`) | VALID | Step 14 has all three globs |
| F4 | Claude B4, Codex B6 | `changelog-validate.mjs <file>` ignores the file (`changelog-validate.mjs` `main()` reads only `--base`); the grep for `check-slot.mjs one` can fail on correct code (`render.mjs` `cell()`) | VALID | `--base origin/main`; the grep is gone (the render test proves the row) |
| F5 | Codex B2, Claude SF | File-name order breaks for parts 10–12 and across processes | VALID | Counter `line.seq` under the line lock, 12-digit ticket numbers, one enqueue for all parts of a run; test with 12 parts and two runs at the same moment |
| F6 | Codex B3 | Old wrappers (`slot-*.lock`) and new tickets do not count each other during the upgrade | PARTIALLY VALID | The line counts each live old slot file as `ceil(budget ÷ 2)` cores; old wrappers cannot see tickets: named in Context and the PR body; test with a live `slot-1.lock` |
| F7 | Codex B5 | `one` in `SLOT_KEYS` lets `pipeline.shards.one` pass | VALID | Separate mark keys and shard suites; test for `pipeline.shards.one` |
| F8 | Codex B7 | The line cannot hold a runner with no `<workers>` to its cores; CI, nested and pool error are outside the line | VALID | Goal and release note say what the line limits; stderr suffix for a command with no `<workers>`; test |
| F9 | Claude SF | Foreground consumers of "Test (one file)" not listed; the retry after a timeout loses the place and can run the same files twice | VALID | Breaking changes lists them; exit 75 after a 540 s wait with no test run, then the same command in the background; test |
| F10 | Claude SF, Codex edge | Race: a ticket set to `run` by another process while its owner deletes it | VALID | The give-back runs under the line lock and deletes only its own file; test |
| F11 | Claude SF | A waiting ticket of a dead process blocks the head for 30 s | VALID | `startHead` deletes a waiting ticket whose owner is gone at once; test |
| F12 | Claude SF, Codex SF1 | Old "check slot" text the plan does not change: `contracts.md` `stack.commands` and `pipeline.shards` rows, `checklist.md`, `skill-2-implement`, `unit-suite.md`, `skill-6-finish`, `render.mjs` comments, the `SLOT_WAIT` test | VALID | Steps 6, 9, 10, 11 and Affected files |
| F13 | Claude SF | `unit-suite.md` Scoped gate sentence changes meaning (the row always ends with `<file>`) | VALID | Step 9 rewrites it; Breaking changes |
| F14 | Claude SF | Stricter `checkParams()` for testScoped is not in Breaking changes | VALID | Breaking changes |
| F15 | Claude SF, Codex SF2 | Three different stderr formats | VALID | One message list in Contracts; Goal uses it |
| F16 | Claude SF | `repo()` has no testScoped; "killed wrapper with shards" assumes one groups file | VALID | Step 5 |
| F17 | Codex edge | A partial enqueue must not leave tickets | VALID | `enqueue` deletes what it wrote on an error; test |
| F18 | Claude nit, Codex edge | `one` with no argument; runner options among the arguments; quoted `<file>` | VALID | Exit 2 with no argument; need counts only arguments that name a repo path; quotes are refused by `checkParams()` already (`render.mjs` line 188) |
| F19 | Claude nit | stderr shows `"$@"` | VALID | The shown command has the file list |
| F20 | Claude nit | `.tmp-` files of tickets must match the reclaim clean-up | VALID | Temp name `.tmp-<pid>-t<number>` |

Only Codex found F6, F7, F8 and F17; only Claude found F2, F9, F10, F11, F13, F14 and F16.

## Owner question

1. The need of a suite part (F2). Owner answer: **A** — a part may take more than 2 cores (`min(budget, max(2, ceil(budget ÷ n)))`, no shards → the budget); the limit of 2 holds for `one` and filtered calls. Applied to the plan (Context, Step 2, Tests) and the parent plan (Owner decisions).

## Validation response

```text
Round 1 of .plans/20261211-202116-test-line.md: 19 findings applied to the plan (F1, F3–F20), 1 sent to the owner (F2: the need of a suite part). Main changes: one budget file for the machine, ticket numbers from a counter under the line lock, old slot files counted, exit 75 after a 540 s foreground wait, the full-suite command keeps the features glob, How to verify uses changelog-validate --base origin/main.
```
