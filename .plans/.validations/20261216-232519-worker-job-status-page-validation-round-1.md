# Validation round 1 — 20261216-232519-worker-job-status-page

- Claude: ON (APPROVE WITH CHANGES, 1 blocking) — `-validation-claude-1.md`
- Codex: ON (NEEDS REWORK, 5 blocking) — `-validation-codex-1.md`
- Regressions: 0 (first round of the run)

## Findings

| # | Raised by | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude + Codex (blocking) | The Browser test starts a worker with no allow rule | VALID | The Browser test is the owner's step after the merge (a new allow rule that starts a worker is the owner's permission call); the run lists it under Open items. |
| F2 | Codex (blocking) + Claude | Log lines can show the home path (setup log), status files outside the folder | VALID | The page replaces the home path with `<home>`; plan 2 now gives only file names for outside files; a command test checks no home path. |
| F3 | Codex (blocking) + Claude | The tick and the page each sample; `st.ticking` shared unclearly; an unhandled rejection | VALID | One sample() per job: one in flight at a time, the 5 s age rule for both, never rejects, the guard before the store; tests for overlap, failure and a phase change. |
| F4 | Codex (blocking) | start.mjs does not pass the page options | VALID | Decided: npm run worker uses the defaults; the docs give the direct start for a Tailscale bind. |
| F5 | Codex (blocking) + Claude | A listen error logs two lines | VALID | Only main() logs; a test checks exactly one line. |
| F6 | Claude | `st.sampledAt` does not exist | VALID | Step 5 adds `sampledAt: 0` and `sampling: null`. |
| F7 | Claude + Codex | Port 0: the Host check must use the real port | VALID | requestOk() gets `server.address().port`. |
| F8 | Claude | A bad --page-bind is checked after the lock and the cleanup | VALID | parseOptions() checks it, before takeLock(); a test checks no lock and no logs folder. |
| F9 | Claude | The parent named allowedAddress(); the plan copies bindOk() | VALID | The reason is in the Decisions. |
| F10 | Claude | The copied memory rule in the page script has no test | VALID | No copy any more: the worker sends the ready text (statusTextOf()); a test compares it with statusText(). |
| F11 | Claude | apps/dashboard/AGENTS.md and a MagicDNS note | VALID | Step 11 and Step 12. |
| F12 | Codex | Origin and Sec-Fetch-Site checks of the reference | VALID | requestOk() has them (403); tests. |
| F13 | Codex | statusOf() and status() exist only after plan 2 | VALID | Context: check the merged names before Step 5. |

Only Codex: F4, F12, F13. Only Claude: F6, F8, F9, F10, F11.

## Validation response

All valid findings applied. No owner decision needed (the Browser test by hand and npm run worker with the defaults are safe engineering choices, recorded under Decisions taken for the owner).
