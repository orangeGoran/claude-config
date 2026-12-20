# Validation round 1: 20261220-022334-telegram-two-way-bot

- Claude: ON (`20261220-022334-telegram-two-way-bot-validation-claude-1.md`, APPROVE WITH CHANGES)
- Codex: ON (`20261220-022334-telegram-two-way-bot-validation-codex-1.md`, NEEDS REWORK)
- Regressions from the previous round: none (first round of the run)

## Findings

| ID | Validator | Section | Finding | Verdict | Action |
| --- | --- | --- | --- | --- | --- |
| F1 | Claude (B1), Codex (B1) | Steps 10, 11, 14 | Resume button: a stale button can resume a finished run and end a working plan chat; no ⏸ Hold, usage hold or `before()` | PARTIALLY VALID | Added the checks of `conductorResume()` (`features/conductor/ask-po.mjs`): plan file, run info null, outcome `needs-you`, chat working, ⏸ Hold, `quotaHoldNow()`, `before()` with chat and hold; new needs `pipelineRunInfo`, `chats`, `parkedWorking`, `loadMeta`; test case d. Codex's PO-question and sprint-hold checks rejected: `apps/dashboard/AGENTS.md` names them for a start of a ready plan; a resume continues a started run, and `POST /api/resume` does not check them. Written under Deviations and Decisions. |
| F2 | Claude (B2) | Steps 10, 14 | Usage hold not checked (`apps/dashboard/AGENTS.md`, "A start path outside the launch gate checks the usage hold") | VALID | Merged into F1. |
| F3 | Codex (B2) | Steps 10, 11, 14 | No fence after awaits; an old lock holder can act during a batch or after `setButtons()` | VALID | Fence rule in step 10 (check `holdsLock()` before each save and action after an await); `sendCard()` records only on the lock holder; test case k extended (batch, `setButtons()` wait). |
| F4 | Codex (B3) | Step 12, 14 | Quota and idle strings reach `sendCard()` unchanged | VALID | Step 12 keeps plan 1's string-to-card change; test case q. |
| F5 | Codex (B4) | Steps 3, 10 | `botCall()` calls miss `cfg` and `fetchFn`; `c` not bound in `pollOnce()` | VALID | Full call signatures in step 3; `const c = config()` in step 10; test of the injected fetch in step 4. |
| F6 | Codex (B5) | Step 10, 14 | Status and note texts are not redacted | VALID | `redactFull()` on every sent bot text; fixed log texts; test case o. |
| F7 | Codex (B6) | Steps 10, 11, 14 | The unawaited loop and card sends can give an unhandled rejection; a store write can throw | VALID | `.catch()` on the loop, try per pass with 5 s wait, try around the card record; test case p. |
| F8 | Codex (B7) | Step 15 | `killRelay()` takes one socket, `relaySocks()` gives a list | VALID | Step 15 iterates as the ask e2e test does. |
| F9 | Claude (NB) | Step 1 | `botCall` `ok` would fail the existing test fake with no JSON | VALID | Step 1: no JSON keeps `r.ok`; test in step 4. |
| F10 | Claude (NB) | Step 11 | Shared `telegram-bot.json` between dashboards | PARTIALLY VALID | Only the lock holder writes it (records in `sendCard()` and every poll write check `holdsLock()`); a second dashboard sends only through `sendTelegram()` (`send` action, setup), which records nothing. |
| F11 | Claude (NB) | Step 10 | Offset check on the fresh load | VALID | Step 10. |
| F12 | Claude (NB) | Step 14 | Case n starts the loop through `onTick()` | VALID | `holdsLock` false while `onTick()` runs in case n. |
| F13 | Claude (NB) | Step 15 | Plan-1 e2e fake must count only `/sendMessage` | VALID | Step 15. |
| F14 | Claude (NB) | Steps 10, 12 | `endThread` must remove only the thread used for the send | VALID | `endThread(group, msg)`. |
| F15 | Claude (NB) | Step 16 | Roadmap line says "written" after the merge | VALID | Roadmap line describes the state after the merge. |
| F16 | Claude (NB) | Step 10 | Long wait for 401/403/404 | VALID | 300000 ms; test case r; decision. |
| F17 | Claude (NB) | Step 10 | Old updates after a downtime | VALID | Decision and a line in step 10. |
| F18 | Claude (NB) | Step 5 | A reply that starts with `/` | VALID | A command wins; test in step 6; decision. |
| F19 | Claude (NB) | Step 10 | `ledgerText` gets a JSON copy | VALID | Step 10. |
| F20 | Claude (NB) | Step 9 | Expose `ledgerText` through the conductor feature | INVALID | `server.mjs` already imports the conductor feature (`KNOWN_USES` pair `server.mjs` → `conductor`); `features/conductor/routes.mjs` has 797 lines (`wc -l`), near the 800 limit. No change. |
| F21 | Claude (NB) | Step 10 | Name the `envMs` and `redactFull` imports | VALID | Step 10. |
| F22 | Claude (NB) | Header | Lane says 16 files, Affected files has 17 | INVALID | The line is the output of `lane-check.mjs`; it counts by its own rule. Re-run after the edits. |
| F23 | Codex (edge) | Steps 10, 16 | At-most-once loss after a crash must be visible to the owner | VALID | Step 10 and the guide line in step 16. |
| F24 | Codex (SHOULD) | Context | Recheck after plan 1 merges | VALID, no edit | The `Waits for` line holds the plan until plan 1 merges; Context names the plan-1 symbols. |

Only Codex found F3–F8 and F23; only Claude found F2 and F9–F22. Both found F1.

## Validation response

Accepted and applied: F1 (partly), F2–F9, F10 (partly), F11–F19, F21, F23. Rejected with evidence: F20, F22, and the PO-question and sprint-hold part of F1. F24 needs no edit.
