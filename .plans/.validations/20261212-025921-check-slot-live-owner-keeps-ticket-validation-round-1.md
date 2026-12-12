# Validation round 1: 20261212-025921-check-slot-live-owner-keeps-ticket

- Claude: ON (APPROVE WITH CHANGES) — `20261212-025921-check-slot-live-owner-keeps-ticket-validation-claude-1.md`
- Codex: ON (NEEDS REWORK) — `20261212-025921-check-slot-live-owner-keeps-ticket-validation-codex-1.md`
- Regressions: none (first round of the run)

## Findings

| # | Finding | Raised by | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Step 1 live-owner check uses `ageMs <= staleMs` with no 2-hour cap, so with CHECK_SLOT_STALE_MS over 2 hours a pid-only file or a reused PID keeps a 3-hour-old ticket | Codex (blocking), Claude (suggestion 1) | VALID | Step 1 now uses `fresh = !old && ageMs <= staleMs`; two unit cases with staleMs 4 hours added |
| F2 | The grep in How to verify cannot fail (the line exists today) | Codex (blocking), Claude (suggestion 5) | VALID | grep removed; the note names the selftest cases that prove the order |
| F3 | "Proven" overstates the ps fallback of sameProcess() | Codex (non-blocking) | VALID | Decisions and step 2 name it the existing fallback; "not proven" defined |
| F4 | Edge case: ps gives nothing for a file with a start value | Codex | PARTIALLY VALID | Documented as the unchanged sameProcess() fallback; covered by isStale case 1 and the existing sameProcess test; no new test |
| F5 | Say that the plan picks Option A of #212 | Claude | VALID (already there) | The Decisions section names it; the PR decision sheet shows it |
| F6 | Name the cost of Option A (a paused or hung wrapper keeps its cores) | Claude | VALID | Added under Decisions taken for the owner |
| F7 | Define "not proven" in the header (step 3) and contracts.md (step 6) | Claude | VALID | Step 3 text defines it; step 6 copies the rule of step 3 |

Only Codex marked F1 and F2 blocking; Claude found the same two as suggestions. F6 and F7 came only from Claude, F3 and F4 only from Codex.

## Validation response

Accepted: F1, F2, F3, F6, F7 (fixes in Steps 1–3, Tests, How to verify, Decisions). Partially accepted: F4 (documentation, no test). Already covered: F5. Rejected: none. Owner questions: none.
