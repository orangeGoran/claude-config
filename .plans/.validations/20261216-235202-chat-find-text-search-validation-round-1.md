# Validation round 1: 20261216-235202-chat-find-text-search

- Claude (plan-validator): ON — NEEDS REWORK, 5 blocking, 12 non-blocking (`-validation-claude-1.md`)
- Codex: ON — NEEDS REWORK, 8 blocking, 2 should-fix, 6 edge cases (`-validation-codex-1.md`)
- Regressions: none (first round of this run)

## Findings

| ID | Raised by | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| F1 | Claude B1 | Plan 0 (chat-titles.mjs, aiTitle/asked) is not on origin/main; step 1 edits it | VALID | `git status`: chat-titles.mjs untracked; project-chat.mjs, chats-side.js modified | Context: a "Before launch" line; plan 0 has no plan file, so no Waits-for line can name it |
| F2 | Claude B2 | Every word anywhere in 400 KB matches nearly every chat; hitRegex matches inside words | VALID | `plan-rows.js:118-122` (any part of a word, OR of words) | Decisions: all words in one record, at a word start; phrase ranks first; Goal example rewritten |
| F3 | Codex B3 | AND rule claimed equal to the title search; title search is one substring; hitRegex is OR | VALID | `chats-side.js:34`, `plan-rows.js:118` | Context corrected; own word rule with its reason; punctuation-only words dropped |
| F4 | Codex B4 | Words across lines or sessions vs one snippet line | VALID | old plan Decisions and Contracts | Resolved by F2 (one record); snippet rule: the line of the longest word's first hit |
| F5 | Claude B3 | markHits() needs the DOM; snippet would inject HTML | VALID | `plan-rows.js:124-147` uses document.createTreeWalker; `chats-side.js` rowHtml builds a string | Decisions + step 4: pure markSnippet, escape first; unit test for HTML text |
| F6 | Codex B1 | The max-mtime stamp misses changes to older or removed sessions | VALID | `chat-session.mjs:212` appends sessions to own | Decisions: sig of id:size:mtimeMs per session; tests for each change |
| F7 | Codex B2 | 50-hit limit across all projects hides hits of the picked project | VALID | `chats-side.js:64,90` filter by pick on the page | Contract: projects parameter; server filters before the limit |
| F8 | Codex B5 | Verification restarts the real service and uses a real chat | VALID | `AGENTS.md` "Restart after dashboard changes" | How to verify: check-slot rows only; restart and browser test under Open items; made-up example data |
| F9 | Codex B6 | Endpoint e2e cases missing (success, short input, cross-site, 404) | PARTIALLY VALID | `server.mjs:216-226` crossSiteReason is global | E2E cases added; 404 does not apply (no id in the path), said in Tests |
| F10 | Codex B7, Claude B5 | No changelog.d step | VALID | `AGENTS.md` Workflow: every PR adds a changelog.d entry | Step 8 and Affected files |
| F11 | Codex B8, Claude B4 | Template sections missing (Lane, Reference implementation, Affected files, Wiring, Breaking changes, Tests, Browser test, How to verify) | VALID | `.claude/skills/skill-1-plan/SKILL.md:135-241` | All sections added; Lane by lane-check.mjs (`full (R1 size: 11 files, limit 4)`) |
| F12 | Codex S1, Claude N | Cold search can block the server | VALID | sync reads in the plan 0 pattern | Decisions: fs/promises, one shared build |
| F13 | Codex S2, Claude N | projectChatsOf() starts title work as a side effect | VALID | `project-chat.mjs:45` | Decisions: the search lists chat files itself |
| F14 | Claude N | No GET helper in the initChatsSide context | VALID | `main.js:534`; `peek.js:50` uses fetch | Step 4 and Wiring: fetch as peek.js |
| F15 | Claude N | Breaking-change consumers not listed | VALID | `routes-project-chat.test.mjs:16-19,39`; `features/chat/index.mjs:6`; modelNow | Breaking changes section |
| F16 | Claude N | Counts without the command that measured them | VALID | — | Context: the two commands; the text size is marked not measured |
| F17 | Claude N | Old chats with no own; forks repeat their base | VALID | `project-chat.mjs:45` fallback; fork records keep their uuid | Decisions: fallback and uuid skip; tests |
| F18 | Claude N | 3-character rule not defined; text-hit row loses its project; loading and error state | VALID | — | Decisions: trimmed length; third line keeps the project line; title hits only while loading or after an error |
| F19 | Codex edge | Removed chats and unregistered projects keep cache text | VALID | — | Decisions: drop entries a search did not list; test |
| F20 | Claude N | Real chat slug in the Goal example | VALID | AGENTS.md "Test data" | Made-up project acme |

Found only by Codex: F3, F4, F6, F7, F8, F9, F19. Found only by Claude: F1, F2, F5, F14, F15, F16, F17, F18, F20. Both: F10, F11, F12, F13.

## Validation response

All findings are VALID or PARTIALLY VALID (F9: no 404 case for a route with no id). The plan was rewritten to the full template of `/skill-1-plan` with the fixes above. No owner decision was needed: each fix is a technical choice inside the owner's goal (find a chat by its text).

Open for the owner (not a plan change): plan 0 must be committed and pushed to main before this plan is launched.
