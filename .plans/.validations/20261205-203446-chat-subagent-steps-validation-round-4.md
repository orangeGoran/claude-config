# Validation round 4: 20261205-203446-chat-subagent-steps.md

- Claude (plan-validator): ON, APPROVE WITH CHANGES (0 blocking, 3 should-fix; SF1 marked must-fix) — `-validation-claude-4.md`
- Codex: ON, NEEDS REWORK (2 blocking, 2 should-fix) — `-validation-codex-4.md`

## Regressions (step a: round 3 edits)

| # | Problem | Fix |
| --- | --- | --- |
| R1 | Contracts said `tid` is on every `Agent` item; round 3 added `Task` to Steps 2, 3, 6 but not to Contracts (propagation). | Contracts: "every `Agent` or `Task` item". Fixed before the round-4 validators ran; snapshot `-pre-round-4.md` taken again after it. |
| R2 | Tests section had two intro paragraphs for the page harness tests after the round-3 insert. | Merged into one. Fixed before the validators ran. |

## Findings

| # | Raised by | Finding | Verdict | Evidence / action |
| --- | --- | --- | --- | --- |
| F1 | Claude SF1 | "No live chat → not running" is wrong for the sessions the panel shows without a dashboard chat (pipeline run, VS Code or terminal copy). | VALID | `chatTranscript()` falls back to `a.current` and `defaultSession(ps)`; the History doc says "the run first, then the chat". Step 6: not running only when no live chat **and** the file has not changed for `SUB_STALE_MS` (10 min). Two tests (old file, recent file) with `utimesSync` (already imported by the test file). Browser test: the pipeline run chat. |
| F2 | Claude SF2 | The Refresh button closes every row (`chatBind()` makes a new state), so the browser test step for Refresh cannot pass. | VALID | Step 12 reason is now the session reload ('init' keeps `c.open`); the browser test step is replaced. |
| F3 | Claude SF3 | The tests do not say how they set live / not live, and both calls change the session. | VALID | Tests section: `/api/chat/new` and `/api/chat/send`, read `session` after. |
| F4 | Codex B1 | A background Agent row is `done` before its notification, so the history loader does not fetch its new `subEnd`/`agent`. | PARTIALLY VALID | The page does not read those history fields for the header, the count or the timer; the route computes `running` and `end` on each call. Step 11 now says so in words. No loader change. |
| F5 | Codex B2 | `readTranscript()` catches only `statSync`; `openSync`/`readSync` can throw for the chosen file. | VALID | `readTranscript()` body. Step 6: the read is in a `try` → the empty answer. Test with a folder named like a subagent file. |
| F6 | Codex SF1 | Record the browser test result for the format. | VALID | Already in the Browser test (the `toolUseId` check goes in the run report). No change. |
| F7 | Codex SF2 | `git ls-files` failed in the Codex sandbox. | INVALID for the plan | An environment limit of the validator, not a plan defect. Claude read the root, dashboard and changelog `AGENTS.md` files in every round. |
| F8 | Claude (idle close) | Answer to the briefing question: the idle close keeps a chat while `ch.bg.size` or a shell holds it; the fake claude stays alive. | INFO | No change. |

Only Codex found F4–F7. Only Claude found F1–F3.

## Validation response

Accepted 5 findings with plan changes (F1, F2, F3, F5, and F4 as a clarification), 1 with no change (F6), 1 rejected (F7). Two regressions of round 3 fixed. No owner decision.

## Final edits check

`diff -u -pre-round-4.md <plan>` read hunk by hunk: Affected files (`SUB_STALE_MS`), Step 6 (live rule, `try` around the read), Step 11 (route-only state), Step 12 (reason for the load after 'init'), Tests (3 new cases, live-state note), Browser test (pipeline run chat in place of Refresh). Checks:
- Citations: the plan cites symbols, not lines; `chatBind()`, `chatTranscript()`, `readTranscript()` and `utimesSync` were opened or grepped this round.
- Cross-references: no step was added or renumbered.
- Propagation: every mention of the live rule (Step 6, Tests) and of Refresh (Step 12) agrees; Contracts needs no change (`running` keeps its type).

Problems found: none. Unresolved: none.
