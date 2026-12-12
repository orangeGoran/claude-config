# Validation round 2 — 20261212-015359-test-teardown-waits-for-chats.md

- Claude (plan-validator): ON — APPROVE WITH CHANGES, no blocking issue (`-validation-claude-2.md`)
- Codex (validate-plan): ON — NEEDS REWORK (`-validation-codex-2.md`)
- Regressions from round 1 edits: none (diff pre-round-1 → pre-round-2 read; the rewrite matches the round 1 findings).

## Findings

| ID | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| X1 | Codex (blocking) | ENOENT/ECONNREFUSED can be a relay that is still starting (chat file written, relay spawned before it listens) | VALID | D3: retries for `startMs` (1500 ms) before "gone"; test "a relay that is still starting"; callers pass only live or young (< 3 s) sockets so old chats cost no wait. |
| X2 | Codex (blocking) + C1 Claude | `!child` guard dropped | VALID | D2 keeps it; guard test. |
| X3 | Codex (blocking) | `pgid !== pid` does not prove same group | VALID | D2: pure `sameGroupChildren()` compares with the server's own pgid; pure test with a non-leader child of another group. |
| X4 | Codex (blocking) + C2 Claude | SIGSTOP not confirmed; ESRCH; exit race | VALID | D2: exit promise first, ESRCH skip, `ps -o stat=` until `T` (max 1 s); test of a child that exits by itself. |
| X5 | Codex (should) | Keep "writer not proven" in the report | VALID | Context line. |
| X6 | Codex (should) + C3 Claude | Zombie: immediate `kill(pid, 0)` check | VALID | Polled 1 s; `tick.log` stays the main proof. |
| C4 | Claude | Fake gh path is `<ghDir>/calls.log` | VALID | Goal. |
| C5 | Claude | Two more sibling teardowns (insights, ledger) | VALID | New step 5, Affected files, Wiring, Context. |
| C6 | Claude | Breaking notes: late log lines of killed children | VALID | Breaking changes. |
| C7 | Claude edge | Socket path length; SIGTERM once in the reconnect test; grandchildren | VALID | Tests preamble, the reconnect case, D2. |

Found by one validator only: X1, X3, X5 (Codex); C4–C7 (Claude).

## Validation response

Accepted: all. Rejected: none. Raised before: none.

## Final edits check

- Read `diff -u pre-round-2 plan`; each hunk does what its finding asked.
- Fix made: the D3 title still said "removed socket file" after the start-wait change → retitled.
- Fix made: the start wait would add 1.5 s to every teardown with old chat files → steps 2, 3 and 4 pass only sockets that exist or whose chat file is younger than 3 s (the `ownerMetas()` rule).
- Cross-references: steps renumbered (5 new, 6 tests, 7 changelog); "step 2" references in steps 3 and 4 point at the right step. Lane unchanged (`full`).
- Unresolved problems: none.
