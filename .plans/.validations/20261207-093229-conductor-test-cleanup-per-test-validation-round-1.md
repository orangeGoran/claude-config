# Validation round 1: 20261207-093229-conductor-test-cleanup-per-test

- Claude (plan-validator): ON — APPROVE WITH CHANGES (`-validation-claude-1.md`)
- Codex: ON — NEEDS REWORK (`-validation-codex-1.md`)
- Regressions: none (round 1, no diff)

## Findings

| # | Raised by | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude (blocking), Codex (non-blocking) | `ps` count in steps 2 and 8 has no allow rule | VALID | `ps` count removed; live relays are checked by socket files (hook + last test) |
| F2 | Codex (blocking), Claude | `ps` line `chat-relay.mjs` + `conductor-test-` cannot find the relays (hashed socket path, `chatRelayStart()`) | VALID | Context line added; decision updated |
| F3 | Claude (blocking) | Parent plan has no item 5; roadmap says "Four plans" | PARTIALLY VALID | Item 5 put back in the parent plan (a `main` pull had dropped it). The roadmap line is not a plan file: step 10 of the run rewrites it with the plan count from the parent (lead chats edit only `.plans/`) |
| F4 | Codex (blocking), Claude | `killRelay()` resolves before the relay ends; order kill → unregister lets a timer start the chat again | VALID | Order now unregister → kill → wait (≤ 10 s) for the socket files, the hook fails and names the owners |
| F5 | Codex (blocking) | A failed baseline makes "before count + 1" invalid | VALID | Step 2: baseline counts only on exit 0 / empty `why` / `fail` 0; else the test count comes from `grep -c "^test("` and times are "not comparable" |
| F6 | Claude | `apps/dashboard/AGENTS.md` rule allows only `unregister()` in `finally` or write-back | VALID | Step 10 adds the `afterEach()` way; Affected files, Hard rules updated |
| F7 | Claude | "6 other tests" is 6 `register()` calls in 5 tests | VALID | Context fixed |
| F8 | Claude | changelog kind not named | VALID | Step 11: `kind: performance` (`changelog.d/README.md`) |
| F9 | Claude | `cleanupTest()` must skip a `chats` entry that is a file | VALID | Step 5: only folders (`statSync().isDirectory()`) |
| F10 | Codex | Plan 3's last test is only planned | PARTIALLY VALID | Plan 3 is now merged: `watcher.test.mjs` has the test (`grep -n "holds no project" apps/dashboard/test/watcher.test.mjs`); reference updated to `.plans/done/` |
| F11 | Codex | Last guard checks only the main HOME | VALID | Last test now checks every HOME in `homes` |
| F12 | Codex (edge case) | Missing registry must not hide a leak | VALID | Step 5: skip only the write; the last test reads every registry with no fallback |
| F13 | Codex (edge case) | Relay that ignores termination | VALID | Hook times out and names it; step 9 sorts that failure |

Only Claude: F3, F6, F7, F8, F9. Only Codex: F5, F10, F11, F12.

## Validation response

All blocking findings of both reports are fixed in the plan. No owner decision is needed.
