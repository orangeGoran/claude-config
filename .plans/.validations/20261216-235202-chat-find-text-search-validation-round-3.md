# Validation round 3: 20261216-235202-chat-find-text-search

- Claude (plan-validator): ON — APPROVE WITH CHANGES, 0 blocking, 8 non-blocking (`-validation-claude-3.md`)
- Codex: ON — NEEDS REWORK, 3 blocking, 2 should-fix, 3 edge cases (`-validation-codex-3.md`)
- Regressions from round 2 edits: none. Claude checked each round-2 edit against the code (session fallback, allProjects, pick repaint, markSnippet escape, cross-site check, lane line, allow rule) and found them landed.

## Findings

| ID | Raised by | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| F1 | Codex B1 | The outer catch sends `String(e)` (can hold a path) | VALID | `server.mjs:704-705` | Step 4: catch in the handler, fixed 500 text, redact() log; unit test with a made-up path |
| F2 | Codex B2 | Paints during input-method composition | PARTIALLY VALID | `#chatq` and `#chatlist` are siblings (`chats-side.test.mjs` page markup test), so a list paint never touches the box | Decisions say so; only the request waits for compositionend (already in round 2) |
| F3 | Codex B3 | An unreadable transcript is cached when the sig did not change | VALID | round-2 Decisions | Not kept after a read failure; test: same sig, readable later, found |
| F4 | Codex S1 | Session fallback described as projectChatsOf()'s own rule | VALID | `project-chat.mjs:45` picks the first-title transcript | Context: a decision of this plan, same order |
| F5 | Codex S2 | Memory of one long line and the uuid Set not bounded | VALID | — | Decisions: memory statement; line over 1 MB skipped; Set dropped after the build; test |
| F6 | Claude N1 | Identity check must come before the early return | VALID | `chats-side.js:237-242` | Decisions + test |
| F7 | Claude N2 | modelNow must pass the text hits for ⇧⌘E | VALID | `chats-side.js:151`, `:262-267` | Step 5 + test |
| F8 | Claude N3 | A search over all cached text can block | VALID | not measured | Decisions: pattern built once, setImmediate after each chat; worst case stated |
| F9 | Claude N4 | Overlapping marks; a cut inside a word | VALID | — | Merge overlaps; cut at a space; tests |
| F10 | Claude N5 | Export names must be unique in FEATURE_PAGES.chat | VALID | `routes/page.mjs:151-152` | Exports renamed: chatWords, chatRecordHit, chatSnippet, markChatSnippet |
| F11 | Claude N6 | features.test.mjs not in How to verify | VALID | step 2 changes the feature page list | How to verify line added |
| F12 | Claude N7 | textSearch state between tests | VALID | `apps/dashboard/AGENTS.md` shared page state rule | Step 5: reset in each test |
| F13 | Claude N8 | E2E fixture not removed in a finally | VALID | `dashboard-project-chat.test.mjs:266-276` | Step 7 |
| F14 | Claude note | "No message" vs "No chat matches." | VALID | `chats-side.js:226` | Decisions: the existing message stays |

Found only by Codex: F1, F2, F3, F4, F5. Found only by Claude: F6–F14.

## Validation response

F1, F3–F14 VALID and applied; F2 PARTIALLY VALID (the box is outside the painted list). No owner decision was needed. Lane: full (R1 size: 14 files, limit 4), unchanged.
