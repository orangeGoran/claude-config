# Validation round 4: 20261216-235202-chat-find-text-search

- Claude (plan-validator): ON — APPROVE WITH CHANGES, 0 blocking, 7 non-blocking (`-validation-claude-4.md`)
- Codex: ON — NEEDS REWORK, 4 blocking, 2 should-fix, 3 edge cases (`-validation-codex-4.md`)
- Regressions from round 3 edits: none. Claude checked every round-3 edit against the code and found no old export name left.

## Findings

| ID | Raised by | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| F1 | Codex B1 | uuid skip + rolling cap can lose the newest copy of a record | VALID | Decisions (old rule: skip a seen uuid) | A repeated uuid replaces the earlier copy and goes to the newest place; test |
| F2 | Codex B2, Claude N1 | chatRecordHit(text, words) cannot rank the phrase; patterns rebuilt per message | VALID | Decisions vs step 2 signature | chatWords(q) gives { words, phrase, res, phraseRe }, built once; white space runs made one space; tests |
| F3 | Codex B3 | Browser test: free port and own-project check | VALID | `apps/dashboard/AGENTS.md` "A test dashboard proves it is its own before it writes" | Browser test Account and data |
| F4 | Codex B4 | changelog-validate must print PASS | VALID | `changelog.d/AGENTS.md:8`; allow rule `.claude/settings.json:49` | Step 9 and How to verify |
| F5 | Codex S1 | No seam for the route error test | VALID | route builds its own search | Test: allProjects override throws an error with a made-up path |
| F6 | Codex S2 | Plan 0 on origin/main before launch | RAISED BEFORE (round 1, F1) | no new evidence | none |
| F7 | Codex edge, Claude N4 | Snippet with no space in the window | VALID | Contract says at most 160 | Hard cut when no space; test with a 300-character URL |
| F8 | Codex edge | Late answer after clear or empty pick | VALID | — | Test added (identity rule already drops it) |
| F9 | Codex edge | Overlapping searches with a changed session list | VALID | — | Shared build only for the same sig; entry kept only under its own sig; test |
| F10 | Claude N2 | A missing session is never cached | VALID | read-failure rule of round 3 | `<id>:missing` in the sig; only other errors are not kept; test |
| F11 | Claude N3 | Default reader errors untested | VALID | — | error listener; tests over a missing file and a folder |
| F12 | Claude N5 | acme vs demo | VALID | `dashboard-project-chat.test.mjs:192` | Hard rules line |
| F13 | Claude N6 | Old chats: base then id | VALID | `chat-session.mjs:201-209` | Context: both, base first |
| F14 | Claude N7 | 400 KB vs characters; memory 105 MB | VALID | — | 400 000 characters everywhere; memory statement |

Found only by Codex: F1, F3, F4, F5, F6, F8, F9. Found only by Claude: F10–F14. Both: F2, F7.

## Validation response

All findings VALID except F6 (RAISED BEFORE). No owner decision was needed. Lane: full (R1 size: 14 files, limit 4), unchanged.

## Final edits check

Diff of `-pre-round-4.md` against the plan, with the three checks (citations, cross-references, propagation):

- Fix made (Decisions, Steps 3, Tests): "400 KB" was still in four places after the change to 400 000 characters; all now say characters.
- Fix made (Tests): "a chat with no own reads current.base" did not match the new Context rule; now base and then id.
- Fix made (Context): "Each transcript record has a uuid" contradicted the no-uuid rule; now "usually has".
- Fix made (Tests): "two searches at the same time share one build" did not match the new same-sig rule; now says the same sig.
- Citations re-opened: `chats-side.js:237-242`, `server.mjs:704-705`, `project-chat.mjs:45`, `changelog.d/AGENTS.md:8`. Step numbers 1–9: the only step reference ("step 1" in Context) is right.
- Unresolved: none.
