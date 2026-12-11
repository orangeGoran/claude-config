# Validation round 2: 20261211-202116-test-line.md

- Claude (plan-validator): ON — NEEDS REWORK (`-validation-claude-2.md`)
- Codex (validate-plan): ON — NEEDS REWORK (`-validation-codex-2.md`)

## Regressions (step a: the round 1 edits)

- R1: the exit 75 wait limit that round 1 added (F9) has no safe retry: the script cannot tell a foreground call from a background one, so the background retry can end with exit 75 again; with parts, some parts can run before the limit (Claude B1, Codex B1, B2). Fixed this round: no wait limit; all three test rows start in the background (Context "Every test row runs in the background", Step 7).
- R2: the round 1 counter (F5) and lock use left a busy lock and a crash between the counter and the tickets open (Claude B2, Codex B4). Fixed this round: `withLineLock` with a 10 s retry, counter = 1 + the highest of `line.seq` and the ticket numbers, `EEXIST` → new numbers, tests with the `afterSeq` hook.

## Findings

| ID | Source | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude B1, Codex B1, B2 | Exit 75 retry can fail again; a timeout after a part started repeats tests and frees running cores | VALID | Wait limit removed; every test row runs in the background; Breaking changes and Step 7 |
| F2 | Claude B2 | A busy `reclaim.lock` becomes a pool error (`check-slot.mjs` `reclaim()` gives up at once); a broken lock can give two runs the same number | VALID | `withLineLock` retries for 10 s, a busy lock is "try again", the token check before each write; `EEXIST` → new numbers; tests |
| F3 | Codex B4 | A crash between the tickets and `line.seq` reuses numbers | VALID | `line.seq` first, number = 1 + the highest of `line.seq` and the ticket files; test with `afterSeq` |
| F4 | Codex B3, Claude SF | Cutting `one` arguments into 20 can split an option from its value | VALID | `splitArgs`: paths are cut, every part gets all options; test |
| F5 | Codex B5 | A budget that drops cannot take cores from running tickets | VALID | Goal and Context: running tickets keep their cores, only new starts use the new budget; test |
| F6 | Claude SF | Affected files misses `skill-5-ship` Step 3, `phase-verify.md`, `auto-pipeline.sh` comment, `skill-2-implement` Step 4 item 4 | VALID | Affected files, Step 9 |
| F7 | Claude SF | Three `render.mjs` comments, not two | VALID | Step 6 |
| F8 | Claude SF | The temp clean-up regex does not match the ticket temp names; the `run` rewrite temp has no name | VALID | Regex `/^\.tmp-(\d+)-/`, names `.tmp-<pid>-t<n>` and `.tmp-<pid>-r<n>` |
| F9 | Claude SF | The reclaim must keep both `slot-*.lock` and `ticket-*.lock` | VALID | Step 3 |
| F10 | Claude SF | A waiting ticket whose file is gone makes its owner wait for ever | VALID | It joins the line again with a line; test |
| F11 | Claude SF | The 600 s Bash limit and a test runner's own exit 75 | VALID | Moot: no wait limit, no exit 75 |
| F12 | Claude SF | Filtered `full`/`e2e` calls: one part? | VALID | Context: they stay one part |
| F13 | Claude SF | The Scoped gate's file count check misfires with parts | VALID | Step 9: add the counts of each part; `one` with parts prints the shard lines |
| F14 | Claude SF | The race tests need named hooks | VALID | `afterSeq`, `beforeGiveBack` (mirror of `beforeSlot`) |
| F15 | Claude SF | The case "shards: output in shard order with each share" changes too | VALID | Step 5 |
| F16 | Claude SF | "w workers each" can differ per part | VALID | `need <k> each`, plus `part <i>/<n> started, <w> workers` |
| F17 | Codex SF | How to verify has no full test run | VALID | `node .claude/scripts/check-slot.mjs full` added |
| F18 | Codex SF | This repo's own runs are not under the line before the upgrade | VALID | Step 14 says so in the PR body |
| F19 | Claude nit | What "tickets ahead" counts | VALID | Contracts |
| F20 | Claude nit | Relative paths resolve from the repo root | VALID | Context `one` arguments |
| F21 | Claude nit | Old wrappers compete for the same lock | VALID | Covered by the retry of F2 |
| F22 | Codex edge | A signal while one part runs and one waits | VALID | Context "A signal", Step 4, test |

Only Codex found F3, F5, F17, F18 and F22; only Claude found F2, F6–F16 and F19–F21.

## Owner questions

None. F1 changes how "Test (one file)" starts (in the background); it removes a class of defects and takes no owner decision (the owner decisions 1C, 2A and 1A stay as they are).

## Validation response

```text
Round 2 of .plans/20261211-202116-test-line.md: 22 findings applied, 2 regressions of round 1 fixed. Main changes: no foreground wait limit (all three test rows start in the background), a line lock with a 10 s retry, a crash-safe counter, options go to every part of a cut `one` run, running tickets keep their cores when the budget drops, the missing template files are in Affected files, How to verify runs the full suite.
```
