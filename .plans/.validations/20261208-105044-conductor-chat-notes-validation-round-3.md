# Validation round 3 — 20261208-105044-conductor-chat-notes

- Claude: ON (`-validation-claude-3.md`, APPROVE WITH CHANGES)
- Codex: ON (`-validation-codex-3.md`, NEEDS REWORK)
- Context: the plan was rewritten before this round for the owner's new decision (B with AI drafts, 8 Dec 2026). The rounds 1–2 findings were about the old `dash tell` design; none is raised again.

## Regressions

None checked (first round of this run, `k` = 1).

## Findings

| ID | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude | ⌘N project chats, the upgrade chat and plan-less worktrees pass the plan chat test; hint and box show there, Send gives 404 | VALID (app.js:5686-5693 `kind: 'upgrade'`/`'chat'`) | D13, step 7 (plan file check for the hint), step 8 (`c.p.kind` check), e2e and browser siblings |
| F2 | Claude | Sent state can be wrong after reload: state arrives after history, nothing repaints, `ch.st.notesSent[k]` can throw, no state emit after Send, Log tab uses `lg` | VALID (app.js:1803, 1985-2011; server.mjs:5275) | step 8: `paintDrafts(c, root)` in `chatLoadEnd()` and `chatState()`, `(c.st.notesSent || {})`, step 6: `chatEmitState()`; e2e for the emit |
| F3 | Claude + Codex | Draft keys collide: several text blocks of one message share `mid` | VALID (server.mjs:5160-5163) | key `<mid>.<bi>#<n>`, `assistantItems()` adds `bi`; D12, Contracts, step 6, step 8, tests |
| F4 | Codex | `at` of the response is not reachable: `addEvents()` makes it inside | VALID (server.mjs:3091) | `out.at` in step 4, Contracts, step 6 |
| F5 | Codex | Queue append and `notesSent` save are two writes; 50-key cap breaks "sent once" | PARTIALLY VALID | cap removed (every key kept); the crash gap is accepted as the at-least-once rule of the queue (D7, parent 3a) and written in D12 |
| F6 | Codex | Owner attribution is not enforced: no caller identity, a repo rule could let the AI call the route | PARTIALLY VALID | The owner chose this model; routes have no caller identity by parent decision 4A. Security now states the trust boundary; docs step 10 says it. No owner question: no new access is added |
| F7 | Claude | Brief rule differs from the notification rule (PR OPEN transition) | VALID (server.mjs:4044-4048) | D8 and step 5: one helper `stopsRun()`; unit test |
| F8 | Claude | e2e expects "the exact log line of step 6", step 6 does not name it | VALID | step 6 names both log lines; e2e quotes it |
| F9 | Claude | dashboard.test list of filled marks needs the 2 new ones | VALID | Tests |
| F10 | Claude | `post()` alerts on `output` | VALID (app.js:4102) | step 8 uses `fetch()` + `answer()` |
| F11 | Claude | page and server count line ends differently | VALID | D4 and step 8: same count rule |
| F12 | Claude | D15 reason wrong (state events do not repaint the log) | VALID | D15 reason rewritten |
| F13 | Claude | streaming answer shows a raw block until it lands | VALID (accepted behaviour) | step 8 states it |
| F14 | Claude | After merge: live conductor gets the new intro only at its next session | INVALID: server.mjs:5692-5695 sends `INTRO_CHANGED` + the new intro once when the intro hash changes | After merge states the real behaviour |
| F15 | Claude | Move draft box logic into the module for unit tests | INVALID (scope): the DOM part needs the page; the pure part (`splitDrafts`) is a module; the browser test covers the rest | none |
| F16 | Codex | the `grep` checks of How to verify can pass on one occurrence | INVALID: they are smoke checks; the unit and e2e tests prove the behaviour | none |
| F17 | Codex | `batchText()` can cut the first long event | PARTIALLY VALID (conductor.mjs:224) | D4: the full event stays in `events.jsonl` and `dash events` |

Only Claude found F1, F2, F7–F15. Only Codex found F4, F5, F6, F16, F17. Both found F3.

## Validation response

Applied: F1–F5, F7–F13, F17 (fixes in the plan), F6 (trust boundary written), F14 (After merge corrected to the real behaviour). Rejected: F15, F16 with the reasons above. No owner question.

## Final edits check

Not run this round: round 3 had accepted fixes and `k` (1) < max (2), so round 4 validates them.
