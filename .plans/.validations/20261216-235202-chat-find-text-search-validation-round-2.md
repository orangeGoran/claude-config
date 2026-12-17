# Validation round 2: 20261216-235202-chat-find-text-search

- Claude (plan-validator): ON — APPROVE WITH CHANGES, 2 blocking, 13 non-blocking (`-validation-claude-2.md`)
- Codex: ON — NEEDS REWORK, 3 blocking, 4 should-fix, 5 edge cases (`-validation-codex-2.md`)
- Regressions from round 1 edits: none found. The round 1 rewrite was checked by both validators; Claude confirmed every round-1 fix landed and every cited file, symbol and line exists, except the key-sheet caller (F7 below, a round-1 edit error, fixed).

## Findings

| ID | Raised by | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| F1 | Codex B3, Claude B1 | Mark after escape lands inside `&amp;` | VALID | old plan Decisions "escapes the snippet and then adds mark" | markSnippet finds hits in raw text, escapes each part; tests for `&amp;` and HTML |
| F2 | Claude B2, Codex edge | Search words not escaped as regex literals; `\b` is ASCII only | VALID | old plan step 2 | Decisions: literals, `(?<![\p{L}\p{N}])`, flags `iu`; tests `fix(chat)`, `über`; e2e no 500 |
| F3 | Codex edge, Claude N | Server match and page marks must agree | VALID | two separate rules in the old plan | New shared pure module `chat-words.js`, in the chat entry page list (`features/index.mjs:48`) |
| F4 | Codex B1, Claude N1 | A pick change sends no new search; old-pick answer accepted | VALID | `scope-menu.js:70` calls only `renderChatSide()`; `chats-side.js:311` input listener | Identity = text + picked names; renderChatSide starts the search on a changed identity; tests |
| F5 | Codex B2, Claude N9 | Whole transcript read and parsed at once | VALID | `chat-titles.mjs:23` splits whole text | Decisions + step 3: readline over createReadStream, rolling 400 KB; 5 MB test |
| F6 | Codex S1, Claude N2 | Eviction of other projects' entries | VALID | old plan Decisions | Evict only listed projects' missing chats and unregistered projects; test |
| F7 | Codex S2, Claude N6 | chatsModel caller is keys.js, not key-sheet.js | VALID | `keys.js:25` | Breaking changes corrected |
| F8 | Codex S3, Claude N5 | No test seam for reads, fetch and timer | VALID | `makeChatSearch` signature; `chats-side.test.mjs:213-217` types in the box | readLines option; exported searchDeps; existing typing tests set fakes |
| F9 | Codex S4 | Browser comparison relies on live data | VALID | old Browser test | Same made-up fixture for old and new behavior on the test dashboard |
| F10 | Claude N3, Codex edge | `projects=unknown` and empty list unclear | VALID | old Contracts | Contract: missing → all; empty or only unknown → no hits; e2e cases |
| F11 | Claude N4, Codex edge | Timer and hits on clear or under 3 characters | VALID | — | Decisions: stop timer and clear at once; test |
| F12 | Claude N7 | Keep the ask/plan chat type filter | VALID | `project-chat.mjs:37` | Decisions bullet on listing |
| F13 | Claude N8 | Compaction summary records match too easily | VALID | `grep -rl isCompactSummary` finds many transcripts in the repo's transcript folder | Skip `isCompactSummary` records; test |
| F14 | Codex edge | Records with no uuid must not be merged | VALID | — | recordText: no uuid is never skipped; test |
| F15 | Codex edge | A sig change during the build keeps stale text | VALID | — | sig before and after; not kept when different; test |
| F16 | Claude N10 | "Newest chat first" names no field; page re-sorts | VALID | `chats-side.js` byCreated sort | Decisions: lastActive for the server rank; the page keeps its order |
| F17 | Claude N11 | Plan 0 not on origin/main | RAISED BEFORE (round 1, F1) | no new evidence | none (Context already says it) |
| F18 | Claude N12 | Fork uuid claim not verified | VALID | not checked on a real fork (the only chat file with the word "copies" has one session) | Decisions say "Not verified" and what happens if false |
| F19 | Claude N13 | No request while an input method builds a word | VALID | `apps/dashboard/AGENTS.md` text box rule | compositionstart/end listeners; test |
| F20 | Codex edge | A group with no projects must not search all | VALID | — | A pick with no project sends no request; test |

Found only by Codex: F9, F14, F15, F20. Found only by Claude: F12, F13, F16, F17, F18, F19. Both: F1–F8, F10, F11.

## Validation response

All new findings are VALID. F17 is RAISED BEFORE (round 1 F1), with no plan change. No owner decision was needed. Lane: full (R1 size: 14 files, limit 4) — still full.
