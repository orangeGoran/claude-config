# Validation round 1 — 20261212-015359-test-teardown-waits-for-chats.md

- Claude (plan-validator): ON — APPROVE WITH CHANGES (`-validation-claude-1.md`)
- Codex (validate-plan): ON — NEEDS REWORK (`-validation-codex-1.md`)
- Regressions: none (first round)

## Findings

| ID | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| C1 | Claude (blocking) | Root cause does not fit the ticket's file: `dashboard-sessions-page.test.mjs` opens no chat; the server's own children (fake gh writes `calls.log` in `tmp`) outlive SIGKILL | VALID | Root cause rewritten (3 causes). New D2: `stopServer()` freezes the server, kills its same-group children by PID (`ps` ppid/pgid filter), then the server; detached children (relays, builds, runs, scout, upgrade) are kept, checked against `dashboard-app-build.test.mjs` restart-during-build. Example and e2e list changed; `dashboard-router.test.mjs` (opens chats) added to e2e and How to verify. |
| C2 | Claude | D3 reason (FAKE_OWNER_PID) wrong | VALID | D4 justified by the bootstrap tests. |
| C3 | Claude | watcher-helpers "795 or fewer" | VALID | Uses the "under about 800 lines" rule. |
| C4 | Claude | Line buffer across data events | VALID | D3 names `relayChild()` as the pattern. |
| C5 | Claude + X4 Codex | Tests must wait for readiness; kill by PID in `finally` | VALID | Tests preamble. |
| X1 | Codex (blocking) | Restart rule names `apps/dashboard/features/` | VALID | Hard rules: restart listed under Open items. |
| X2 | Codex (blocking) | A socket close is not proof of the end (a newer connection replaces the client) | VALID | D3: close → check the socket file / connect again; test "a replaced connection". |
| X3 | Codex (blocking) + Claude edge | Sequential 3 s waits inside `cleanupTest()`'s 10 s `until()` | VALID | `endRelays()` runs them at the same time; test with three relays; Breaking changes. |
| X5 | Codex | 5 s vs 3 s text inconsistency | VALID | Breaking changes says 3000 ms for `killRelay()`. |

Found by one validator only: C1–C4 (Claude); X1, X2 (Codex).

## Validation response

Accepted: all (C1–C5, X1–X3, X5). Rejected: none. The plan was rewritten around C1 (title, Goal, D1–D4, Reference, Affected files, Steps, Tests, How to verify).
