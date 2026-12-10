# Validation round 1: 20261210-151115-dotdot-folder-and-lead-guard-stdin

- Claude (plan-validator): ON — APPROVE WITH CHANGES
- Codex: ON — APPROVE WITH CHANGES
- Regressions: none (first round of the run)

## Findings

| # | Validator | Finding | Verdict | Evidence | Action |
| --- | --- | --- | --- | --- | --- |
| F1 | Claude (blocking) | Changelog `kind: fix` is not an allowed kind | VALID | `.claude/scripts/changelog-validate.mjs` allows `added, changed, fixed, removed, security, performance` | Step 6: `kind: fixed` |
| F2 | Claude | The late-writer hook test passes on the old code too (spawned child pipe is blocking) | VALID | libuv child stdio is blocking; only `process.stdin` makes fd 0 non-blocking | Tests: named a guard test; the `readStdin` test is the revert check |
| F3 | Claude | The child must only touch `process.stdin` (no `.on('data')`/`.resume()`) | VALID | a flowing stream takes the bytes during `await import()` | Tests: `void process.stdin.fd` only |
| F4 | Codex (blocking) + Claude (note) | The `-e` child has no `process.argv[1]`; the main-block check calls `realpathSync('')` | PARTIALLY VALID | `node -e "require('fs').realpathSync('')"` prints the cwd (no throw), so the import works; still fragile | Tests: the child is a temp script file `child.mjs` |
| F5 | Codex (blocking) | No full `npm test` run | VALID | AGENTS.md "Test (full)" row | How to verify: `node .claude/scripts/check-slot.mjs full` |
| F6 | Codex (blocking) + Claude | The two "must print nothing" greps exit 1 on success | VALID | grep exit status | Removed; the tests prove the fixes |
| F7 | Codex (should fix) | The `readStdin()` source is only on the PR #122 branch | VALID | PR #122 is open | Step 3: the body is copied into the plan |
| F8 | Codex (should fix) | Fallback when the non-blocking harness does not fail on the old code | VALID | — | Tests: report "revert check of #125 unverified" under Open items |
| F9 | Codex (edge) | Input incomplete after the 5 s retry must still deny | VALID (no test) | incomplete JSON → `JSON.parse` throws → `leadDecision(null)` → deny; the existing `not json` test covers that path | Step 3: one sentence |
| F10 | Codex (edge) | A real `../` path must keep no push state | INVALID | the new condition keeps `'..' + path.sep` and `..` outside; the old behavior for these is unchanged | none |

Only Claude found F1–F3; only Codex found F5, F7–F10.

## Validation response

Applied F1–F9 to the plan. Rejected F10 (behavior for real outside paths does not change). No owner decision needed.
