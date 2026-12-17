# Validation round 1: 20261217-125906-this-mac-in-worker-order

- Claude: ON (`-validation-claude-1.md`, APPROVE WITH CHANGES)
- Codex: ON (`-validation-codex-1.md`, NEEDS REWORK)
- Regressions: 0 (first round of the run)
- Raised before: 0

## Findings

| # | Source | Finding | Verdict | Evidence / action |
| --- | --- | --- | --- | --- |
| F1 | Claude (blocking), Codex B2 | A pool error at the line join runs every part here, also a part already sent to a worker | VALID | check-slot.mjs `main()`: the join `catch` sets `reason`, the no-line path runs all parts. Step 11(b) cancels the sent jobs and runs all parts here once; wrapper test added. |
| F2 | Claude (blocking), Codex edge case | A signal in the join loop returns before `cancelRemote()` exists; a sent job stays on the worker | VALID | `if (ctl.signal) return signalCode(ctl.signal)` in the join loop. Step 11(a); SIGTERM test added. |
| F3 | Codex B1 | No tree check after the ahead reservation | VALID | `takeReserved()` checks `spillNow()` against `spill` after each reservation. Step 8 checks again; commit-during-offer test added. |
| F4 | Codex B3, Claude S2 | An `error` (no answer) ahead offer can leave a reservation | VALID | `spillStep()` keeps `p.unsure` and cancels it. Step 7 cancels the id; lost-answer test added. |
| F5 | Claude S2 | `dropped` confirm and the pause between confirm tries not named | VALID | `confirmPart()` gives `dropped` on 410/409. Step 8: confirm every `POLL_MS`; `dropped` cancels; test added. |
| F6 | Claude S1 | The constants and variables of the test-worker setup are declared after the join; moving only the remote block gives a ReferenceError | VALID | `gapMs` … `nextOffer` are declared after `joined`. New step 9 moves them all. |
| F7 | Claude S3 | `workersInnerHtml()` My order keeps only names in `byName`; This Mac would be dropped | VALID | workers-card.js `names = mine ? [...ord.order.filter((n) => byName.has(n)), …]`. Step 13 adds This Mac to `byName` and the speed list. |
| F8 | Claude S4 | "Only when the worker port listens" has no variable | VALID | routes.mjs has `port` (set before listen) and `started`, no listen flag. Step 5 adds `listening`. |
| F9 | Claude S5 | The walk does not set `osRead`/`p.os` | VALID | Steps 7 and 10 set `p.os` and `osRead`. |
| F10 | Claude S6 | Steps 7 and 8 too large | VALID | Split into steps 7–11. |
| F11 | Claude S7, Codex B5 | The browser test `curl` poll has no allow rule | VALID | auto-pipeline.sh `RUN_EXTRA_ALLOW` allows only `curl -s -o /dev/null -w *`. Browser test now seeds `test-workers-off.json` (book `workers()` lists an off name with no poll); the test dashboard row has its allow rule. |
| F12 | Claude S8 | `docs/roadmap.md` says two plans for Test worker speed | VALID | roadmap.md "Test worker speed" line. Step 16 and Affected files add the roadmap edit. |
| F13 | Codex B4 | The ahead path takes a worker from an older queued job | INVALID | `offer()` calls `expire()` first, and `expire()` ends with `match()` (book.mjs, the `// after the drops` line), so older queued jobs reserve first. A unit test that proves it was added anyway. |
| F14 | Codex S1 | Open pipeline issue claim not verified | INVALID | The planner ran `gh issue list --label from-pipeline --state open` in this session; Codex had no network. |
| F15 | Codex S2 | Repeat and expired ahead ids give 200/410 | VALID | `had` path of `offer()`. Contracts, step 5 doc comment and tests name it. |

Only Claude found: F5–F10, F12. Only Codex found: F3, F13, F14, F15.

## Validation response

Applied: F1–F12, F15 (plan Steps 5–17 rewritten and renumbered, Contracts, Affected files, Hard rules, Unit and End-to-end tests, Browser test). Rejected: F13, F14 with the evidence above. No owner decision needed.
