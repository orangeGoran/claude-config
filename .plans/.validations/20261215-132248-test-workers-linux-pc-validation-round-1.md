# Validation round 1: 20261215-132248-test-workers-linux-pc

- Claude (plan-validator): ON — APPROVE WITH CHANGES (`-validation-claude-1.md`)
- Codex (validate-plan): ON — NEEDS REWORK (`-validation-codex-1.md`)
- Regressions: none (first round of the run)

## Findings

| ID | Source | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude (blocking) | Worker tests make jobs with no `os` and pass no `platform`; on the Linux PC they would get `needs macos` | VALID (`apps/test-worker/test/worker.test.mjs` `job()` / `worker()` helpers) | Step 5, Tests, Breaking changes: the `worker()` helper passes `platform: 'darwin'` |
| F2 | Claude + Codex (blocking) | `git grep` has no allow rule for a headless run, and the check cannot prove "exactly 4 files" | VALID (`.claude/settings.json` allows `git status/diff/log/show/ls-files/…` and `grep *`, not `git grep`) | Step 6 and How to verify: replaced by a unit test that `markedFiles(<repo root>)` gives exactly the 4 paths |
| F3 | Claude (blocking) | Tests that skip without `jq` look green on the PC | PARTIALLY VALID (`NO_JQ` skips in `test/bootstrap-project-helpers.mjs`); a mark is the wrong fix | Guide step 1 installs `jq`; step 8 docs: a missing tool needs the tool, not the mark |
| F4 | Codex (blocking) | The guide's `printf` overwrites `workers.json` and drops the token | VALID (`routes.mjs` adds a new token when it is missing) | Guide step 3: first setup only; edit keys in an editor later |
| F5 | Codex (blocking) | OS is checked only at the reservation; a waiting job can go to the same name with another OS | VALID (`hand()` in `book.mjs` does not check) | Step 4: `osFits()` in `hand()`, the job ends `lost`; Contracts, Breaking changes, Tests |
| F6 | Claude + Codex | The two-terminal check is not deterministic (short test, worker pick) | VALID (`spillStep()` offers after the gap; `offer()` picks the most free cores) | Guide step 10: terminal 1 holds the line with `full`, other workers stopped for the check |
| F7 | Codex (blocking) | "A test that fails only on Linux gets the mark" is wrong | VALID | Step 8: the mark is for tests that need macOS |
| F8 | Codex | The check should use the injected `platform` | VALID | Step 5 code uses `platform` |
| F9 | Claude | Origin case: copy owner/repo exactly | VALID (`normalizeOrigin()` lowercases only the host) | Guide step 7 |
| F10 | Claude | `--name pc` needed for the shown log line | VALID (`parseOptions()` default host name) | Guide steps 7 and 9 |
| F11 | Claude | systemd: `/usr/bin/env node` misses an nvm Node | VALID | Guide step 9: absolute path from `command -v node` |
| F12 | Claude | Docs write the mark only inline | VALID | Steps 6 and 8 |
| F13 | Claude | `git grep` needs `-z`, `--no-color`, `maxBuffer` | VALID | Step 1, Tests |
| F14 | Claude | Context: the grep finds 12 files, why only 4 | VALID | Context |
| F15 | Claude | Roadmap line still says "Four plans" | VALID (`docs/roadmap.md` Test workers line) | Step 11 rewrites the line |

Only Claude found F1, F3, F9–F15. Only Codex found F4, F5, F7, F8.

## Validation response

All 15 findings accepted (F3 partially). No owner decision needed. Round 2 runs (accepted blocking fixes).
