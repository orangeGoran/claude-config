# Validation round 1 — 20261211-175211-dashboard-chats-side-view

- Claude: ON (`-validation-claude-1.md`, APPROVE WITH CHANGES)
- Codex: ON (`-validation-codex-1.md`, NEEDS REWORK)
- Regressions: none (first round of the run)
- Raised before: 0

## Findings

| # | Raised by | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude (blocking) | `test/dashboard-page-layout.test.mjs` cuts `appStatus()` out with `new Function(...)` and declares no `state` or `chatGroups`: D8 breaks it | VALID (checked: the harness lists `plans, pcs, boardCol, starting, byId, document, settingsDirty, chatDraft, chatImgs, PAGE_BOOT`) | Step 22 updates the harness and adds a case; Affected files, Tests, How to verify |
| F2 | Claude + Codex (blocking) | `applySide()` inside `initActivityBar()` calls `renderChatSide()` before `initChatsSide()` ran | VALID | D12; step 20 calls `initChatsSide()` before `initActivityBar()`; step 11 returns while the operations are not set; a page text check |
| F3 | Claude + Codex (blocking) | step 21 `node -e` has no allow rule | VALID | step 28 uses `state-load.mjs load` only; the `chatsInfo` size is printed by the e2e test |
| F4 | Claude (blocking) | the browser test needs a real `claude` and the keychain `ln -s`, which has no allow rule | VALID | project chats are written as state files with the Write tool (`PROJECT_CHAT` names); real-chat rows and the sheet go to an owner check in Open items |
| F5 | Codex (blocking) | the sprint row runs `ckShowSprint()` after `showChecklist()`: two paints, and `#detail` is the wrong body at 600 px | PARTIALLY VALID: `renderChecklist()` picks its own body and `ckGen` lets only the newest paint land; the order was still wrong | D2 and step 10: `ckShowSprint()` first (state only), then `showChecklist()`, which clears the `_ck` of the right body; browser edge case of two quick sprint rows at both widths |
| F6 | Claude + Codex | step 15 import leaves out `chatGroups` | VALID | step 20 imports it; wiring table |
| F7 | Claude | plan 1's `MutationObserver` paint does not know the view, so 🗂 can show pressed in the Chats view | VALID | step 15: one pressed paint reads `sideState.view` for both buttons; page check |
| F8 | Claude + Codex | `sprintsState()` builds ended-sprint reports on every state build | VALID | new `live` option (step 5, D11); routes-sprints test; Affected files (`routes/sprints.mjs`, `server.mjs` CTX entry) |
| F9 | Claude | `groupChats()` has no `try` | VALID | step 6 wraps it; `conductor: null, leads: []`; unit case |
| F10 | Claude | a failing sprint file logs on every build | VALID | `logOnce()` in step 6, D11 |
| F11 | Claude | step 19 names the wrong doc lines for `appStatus()`; the "conductor chat is not in them" line becomes wrong | VALID (checked lines 311, 383, 398 of `docs/plans-dashboard.md`) | step 26 names the three lines |
| F12 | Claude | D1 moves part of 2A to plan 5: tell the owner; commit the parent change | VALID (report item) | named in the final report; the conductor pushes the parent plan |
| F13 | Claude | stop the test dashboard with TaskStop | VALID | Hard rules and Browser test say TaskStop |
| F14 | Claude | steps 7, 8, 11, 15 too long | VALID | split into steps 8–11, 14–16, 20–22 |
| F15 | Claude | edge cases: narrow conductor/lead row, plan 2 search query, Esc in the chat box, a conductor never set up, a sprint with no deadline and 0 tickets, no match | VALID | Browser test "More edge cases", D2 narrow note, unit cases, the ‹ Back tooltip, "No chat matches." |
| F16 | Codex | the activity-bar names come from an unmerged plan | VALID as a concern; already in Context (the run uses the merged names and reports each change) | no change |

## Validation response

All blocking findings of both validators were accepted (F5 partly: the race was already guarded by `ckGen`, the order is fixed anyway). No owner decision was needed. The plan changed in D2, D11, D12 (new), Hard rules, Affected files, Wiring, Steps (renumbered 1–29), Tests, Browser test and How to verify.
