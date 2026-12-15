# Validation round 1 — 20261215-133937-test-workers-install-and-submodules

- Claude: ON (`-validation-claude-1.md`, APPROVE WITH CHANGES, 4 blocking)
- Codex: ON (`-validation-codex-1.md`, NEEDS REWORK, 4 blocking)
- Regressions: none (first round)

## Findings

| # | Raised by | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude B2, Codex B1 | Restart: free list and counter only in memory; `git worktree add` on an existing folder fails | VALID | `warmFolders()` at start, `.busy` mark, restart test (Decisions, step 8, step 11, Tests) |
| F2 | Claude B3, Codex B3 | Output file `jobs/<basename>.out` shared by folder `1` of two repos (worker.mjs:339) | VALID | Output named by job id (step 8, Breaking changes), test with two repos |
| F3 | Claude B1, Codex B4 | Verify grep cannot pass (docs line 243 has "install command"; grep exits 1 on success) | VALID | grep removed; refusal-text test added |
| F4 | Claude B4 | Submodule sync/update write the shared clone config; two folders race | VALID | Submodule step inside `serial(key)`; test with two submodule jobs |
| F5 | Codex B2 | Install key omits the command; a skipped install keeps the old key | VALID | Key = command + file hashes + submodule status; key file deleted when no install step; tests |
| F6 | Claude SF | Stale `j.child` after a step | VALID | `runStep()` clears `j.child`; test run too |
| F7 | Claude SF | Tests read the owner's `~/.gitconfig` | VALID | `GIT_CONFIG_GLOBAL` empty file in `GIT_ENV` |
| F8 | Claude SF | Fake gh not found: execFile without env | VALID | gh path from `env.PATH`, execFile with `{ env }` |
| F9 | Claude SF | `GIT_TERMINAL_PROMPT=0` for steps | VALID | in `runStep()` |
| F10 | Claude SF | Folder lost after a refusal with no child step | VALID | given back (Decisions, step 8, test) |
| F11 | Claude SF | `watcher-branch-suite.test.mjs` is not an importer of installKey | VALID | Breaking changes fixed |
| F12 | Claude SF | No assert for gh config not in test run, HUSKY=0 | VALID | tests added |
| F13 | Claude git note | Credential reset not proven by `config --get-all` | VALID | `git credential fill` test with a global helper |
| F14 | Claude edge | `-x` clean removes install output outside node_modules while key stays | VALID | clean without `-x` (mirror branch suite); decision added |
| F15 | Claude edge | Submodule package.json not in the key | VALID | submodule status in the key |
| F16 | Codex SF | `ghLogin` vs `ghPath` | VALID | `ghPath` everywhere for makeWorker |
| F17 | Codex edge | Stop while waiting in install chain | VALID | `j.stopped` check inside chain; test |
| F18 | Codex edge | Removed submodule leaves files | VALID | `git clean -ffd` removes nested repos; test |
| F19 | Codex edge | Descendants after SIGTERM write into a reused folder | VALID (already covered) | stopped job drops folder; `.busy` covers a crash |
| F20 | Claude note | git 2.31 needed | VALID | `--gh-login` checks git version |
| F21 | Codex NB | Real gh/pnpm not verifiable in tests | VALID (no change) | owner check in How to verify stays |

Found by one validator only: F4, F5, F6–F15, F20 (Claude or Codex alone); F1–F3 by both.

## Validation response

All blocking findings of both reports were valid and applied to the plan. No owner decision needed.
