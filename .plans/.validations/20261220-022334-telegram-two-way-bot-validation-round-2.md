# Validation round 2: 20261220-022334-telegram-two-way-bot

- Claude: ON (`20261220-022334-telegram-two-way-bot-validation-claude-2.md`, APPROVE WITH CHANGES)
- Codex: ON (`20261220-022334-telegram-two-way-bot-validation-codex-2.md`, NEEDS REWORK)
- Step a (round-1 edits): checked the citations, the case letters (a to r) and the propagation of the Resume checks, the fence, the redaction and the error handling. Regressions: 0.

## Findings

| ID | Validator | Section | Finding | Verdict | Action |
| --- | --- | --- | --- | --- | --- |
| F1 | Claude (B1), Codex (edge) | Steps 5, 6, 10, 14 | The saved offset never resets: after a week with no updates or with a new bot token, Telegram ids can be lower, and the bot stops hearing messages | VALID | `botIdOf()`, `startOffset()`, `withOffset()` (bot id and 24-hour `offsetAt`); a changed `telegram.json` during a read drops the answer; tests in step 6 and case s; decision. |
| F2 | Codex (B1) | Step 10, 14 | `before()` does not recheck the lock and the usage hold after the `await` of `resumeRun()` | VALID | `before()` checks lock, chat, ⏸ Hold and usage hold; case u. |
| F3 | Codex (B1, part) | Step 10 | Fence inside `chatMessage()` after its internal await | INVALID | `chatMessage()` (`features/chat/chat-actions.mjs`) is the same function as `POST /api/chat/send`; its wait is for a closing chat (up to 5 s); a message delivered there is still the owner's message. Written in step 10 and under Decisions. |
| F4 | Codex (B2) | Step 10, 14 | Every `needs-you` run is refused, but the page resumes a `NEEDS DECISION` run (`waitsForAnswer()` in `page/js/main.js`, `OWNER_STATUS_RE` in `core/blocked.mjs`) | VALID | Refuse only a `needs-you` run whose status does not start with `NEEDS DECISION`; case u; decision. |
| F5 | Codex (B3) | Steps 10, 11, 14 | A tap that comes before the send's answer finds no card | PARTIALLY VALID | A card with buttons is recorded before the send (`msg: null`), `setButtons()` uses the tap's message id; case t. A reply in that time gets the help text (no fix: a reply needs the message id). |
| F6 | Codex (B4) | Tests | Logic tests must be in `apps/<app>/test/` or root `test/` | INVALID | `apps/dashboard/AGENTS.md`: "The folder `features/<name>/` holds its server module, its pure helpers, its page files, its CSS and its tests"; `package.json` `test` runs `apps/dashboard/features/*/*.test.mjs`; the Telegram tests live in `features/telegram/` today. |
| F7 | Claude (SF) | Steps 14, 15 | Case i and the e2e check expect `group shop:` unbolded; plan 1's `cardHtml()` bolds the label | VALID | Case i expects `<b>group shop:</b> shop-api`; the e2e checks `cd-tg-api, cd-tg-web`. |
| F8 | Claude (SF) | Steps 12, 14 | Case p needs `pollTick()`, which is not exposed | VALID | `pollTick` in the returned object; case p calls it. |
| F9 | Claude (SF) | Step 16 | The guide's `telegram: send failed …` line changes | VALID | Step 16 changes that sentence. |
| F10 | Claude (SF) | Step 10 | `endThread()` has no lock check | VALID | Step 10. |
| F11 | Claude (SF) | Step 14 | Case o does not check the toast | VALID | Case o checks the `answerCallbackQuery` text. |
| F12 | Claude (SF) | Step 10 | Missing `node:path` and `existsSync` imports | VALID | Step 10. |
| F13 | Claude (SF) | Steps 8, 15 | Fixtures: the e2e update needs a private chat and `from.id`; step 8 needs a plan row with no `run` | VALID | Steps 8 and 15. |
| F14 | Claude (SF) | Step 16, Context | Wording: a tap can be lost when the lock moves; a 409 can still come | VALID | Step 16 and Context. |
| F15 | Claude (edge) | Step 10 | Answer the tap first, then the result | INVALID | `resumeRun()` gives its answer in seconds (no launcher wait; `runLauncher()` starts the child and returns), within Telegram's time for a callback answer, and the note carries the result as well. No change. |
| F16 | Codex (SHOULD) | Context | Recheck against the merged plan 1 | VALID, no edit | The `Waits for` line holds the plan; same as round 1 F24 (RAISED BEFORE, round 1, F24). |

Only Codex found F2–F6; only Claude found F7–F15; both found F1.

## Validation response

Accepted and applied: F1, F2, F4, F5 (partly), F7–F14. Rejected with evidence: F3, F6, F15. F16 needs no edit (raised before).

## Final edits check

- Read the diff of `-pre-round-2.md` against the plan: each hunk does what its finding asked.
- Citations: no `:line` citation was added; the symbols named (`waitsForAnswer()` in `page/js/main.js`, `OWNER_STATUS_RE` in `core/blocked.mjs`, `chatMessage()`) were opened in this session.
- Cross-references: test cases a to u in step 14 match the Tests section; step numbers 1 to 17 did not change.
- Propagation: the new store fields reached Context (No old data), Contracts, step 5, step 6, step 10 and case s; the pending record reached step 11, step 10 (`setButtons()` with `p.msg`), case t and Decisions; the Resume changes reached step 10, case u and Decisions; the log line reached step 16.
- Fixes made in this check: none needed. Unresolved problems: none.
- Lane: unchanged, `full (R1 size: 16 files, limit 4)`.
