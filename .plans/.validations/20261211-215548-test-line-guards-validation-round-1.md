# Validation round 1: 20261211-215548-test-line-guards

- Claude (plan-validator): ON — APPROVE WITH CHANGES (`-validation-claude-1.md`)
- Codex (validate-plan): ON — NEEDS REWORK (`-validation-codex-1.md`)
- Regressions: none (first round of the run)

## Findings

| ID | Validator | Severity | Finding | Verdict | Action |
| --- | --- | --- | --- | --- | --- |
| F1 | Codex | Blocking | Any word `check-slot.mjs` exempts the segment (`npm test check-slot.mjs` passes) | VALID | Decisions "What passes": only a real `node … check-slot.mjs` call; Step 2; test case |
| F2 | Codex + Claude | Blocking | File arguments include the runner subcommand (`run`), option values, test names; plan 1 `one` treats a non-path as an option | VALID | Decisions "The files in the text" (safe list or `<file>` placeholder); project prefixes matched before the wrapper skip; Step 2; test cases |
| F3 | Codex + Claude (non-blocking) | Blocking | Rows named that do not exist (testScoped only → `full`; e2e runner with testE2e empty) | VALID | Decisions "Which rows exist"; Contracts block text; Step 3; row availability tests |
| F4 | Codex + Claude (non-blocking) | Blocking | Quote sentinels hide command words and paths; the block text shows sentinels | VALID | Decisions "Shell words keep their values"; Step 1 tokenizer; tests for `"npm" test`, quoted path |
| F5 | Codex | Should fix | Owner check that the project hook runs with the run overlay | VALID | Step 13 |
| F6 | Codex | Should fix | Recheck plan 1 `one` after its merge | VALID (no edit) | The `Waits for` line holds the run until plan 1 merges; the implementation reads the merged code |
| F7 | Claude | Non-blocking | A runner no row runs (pytest in a vitest repo) is blocked | PARTIALLY VALID | Kept blocked by decision (the session must use the project's rows); written in Decisions |
| F8 | Claude | Non-blocking | After `cd sub`, relative files are wrong for `one` | VALID | No files copied after `cd`/`pushd`; test case |
| F9 | Claude | Non-blocking | checklist `.claude/settings.json` row says hooks come from modules | VALID | Step 9 |
| F10 | Claude | Non-blocking | roadmap still says plan 2 not written yet | VALID (no plan edit) | Step 12 updates the roadmap line; the planner may edit only `.plans/` |
| F11 | Claude | Non-blocking | Read `CLAUDE_PROJECT_DIR` before spawning git | VALID | Decisions "The repo root"; Step 3; test case |
| F12 | Claude | Non-blocking | Root test must delete `NODE_TEST_CONTEXT` | VALID | Tests |
| F13 | Claude | Non-blocking | Raw test allow rules stay while the hook blocks them | VALID | Decisions: on purpose |
| F14 | Claude | Non-blocking | Step 8 plan-8b skills untested | VALID | Root test loops over every rendered Codex skill that names "Test (one file)" |
| F15 | Claude | Non-blocking | Missing wrappers (`timeout`, `npx -y`, path command word, `npm --prefix`, `pnpm --filter`) | VALID | Decisions wrapper list; tests |
| F16 | Claude | Non-blocking | `"$(npm test)"` passes | VALID | `$(…)` and backticks inside double quotes are segments; test |
| F17 | Claude | Non-blocking | Unverified that settings `env` reaches the hook | VALID | Step 13 owner check |

Only Codex: F1, F5, F6. Only Claude: F7–F17. Both: F2, F3, F4.

## Validation response

Accepted and applied: F1, F2, F3, F4, F5, F8, F9, F11, F12, F13, F14, F15, F16, F17. Partially: F7 (kept blocked, reason written). No edit: F6 (Waits for), F10 (Step 12). Rejected: none. Raised before: 0.
