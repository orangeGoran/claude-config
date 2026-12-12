# Validation round 2: 20261212-014309-launch-gap-test-load-safe

- Claude (plan-validator): ON — APPROVE WITH CHANGES (no blocking issues)
- Codex (validate-plan): ON — NEEDS REWORK
- Regressions from round 1 (diff pre-round-1 → pre-round-2, checked for citations, cross-references and propagation): none. The 1500 → 3000 change reached Decisions, Steps and Tests; `startOf()` reached Mirror, Steps and Harness constraints.

## Findings

| ID | Validator | Finding | Verdict | Evidence / action |
| --- | --- | --- | --- | --- |
| F1 | Codex only | Restart rule names `apps/dashboard/features/` with no test-file exception | VALID (blocking) | Root `AGENTS.md`, Hard rules. Hard rules line rewritten; new step 7 lists `npm run restart` under Open items after the merge. |
| F2 | Codex only | A delayed launcher reads a later start's time; capture per start, test a delayed launcher | RAISED BEFORE (round 1, F3) | No new evidence (same `routes.mjs` lines). No plan change. |
| F3 | Codex + Claude (edge case) | Timer test: an a2 launch after the gap ended is started by the ▶ Launch check, so a broken gap timer still passes | VALID (blocking) | `startFromLine()` arms `setTimeout(queueTick, rest + 100)` only when a check finds the gap closed. Gap raised to 10 s; new assert `asked - a1.at < 5000`; revert check 2 removes the timer; Harness constraints names the remaining limit. |
| F4 | Codex only | Ordered `argsOf()` deep-equal asserts can flake when launchers append in reverse order | VALID | Steps 2 and 4 compare sorted lists; the server times prove the order. |
| F5 | Codex only | Ticket counts not verified | RAISED BEFORE (round 1, F13) | No change. |
| F6 | Claude only | Wrong reason for the 3 s gap in the timer test | VALID | Superseded by F3: Decision 2 and step 4 give the 10 s reason. |
| F7 | Claude only | `startsOf()` parse wording (no whole-file trim, try/catch, NaN for a non-object) | VALID | Step 1 rewritten. |
| F8 | Claude only | Local `seen` hides the imported `seen` | VALID | Renamed `seenG2`. |
| F9 | Claude only | Step 2 should keep the port of the first wait | VALID | Step 2 keeps label, time and port. |

Found by one validator only: F1, F2, F4, F5 (Codex); F6–F9 (Claude). F3 by both.

## Validation response

Accepted: F1, F3, F4, F6–F9 applied. Raised before: F2, F5. No owner questions.

## Final edits check

Diff pre-round-2 → plan read hunk by hunk; citations (`startFromLine()`, `setTimeout(queueTick, rest + 100).unref();`, the first-start `settle(…, 'the first start', WAIT_MS, p2)`, `const t1` right before the a2 launch) opened again in the source; step 7 is referenced from Hard rules; no other step numbers moved.

- Fix made (Harness constraints): the first bullet said "one gap (3 s)"; the timer test now has a 10 s gap, so it says "3 s; 10 s in the timer test".
- Unresolved problems: none.
