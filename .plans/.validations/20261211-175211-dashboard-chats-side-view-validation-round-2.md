# Validation round 2 — 20261211-175211-dashboard-chats-side-view

- Claude: ON (`-validation-claude-2.md`, APPROVE WITH CHANGES, no blocking issue; it checked that the round 1 fixes landed)
- Codex: ON (`-validation-codex-2.md`, NEEDS REWORK, 5 blocking)
- Regressions from round 1 edits: 1 (F1 below: the new option name `live` clashed with the existing `const live` of `sprintsState()`; found by Codex)
- Raised before: 0

## Findings

| # | Raised by | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Codex (blocking) | the option `live` clashes with `const live` in `sprintsState()` (`routes/sprints.mjs`) | VALID, REGRESSION of round 1 | renamed to `liveOnly` in D11, steps 5–7, wiring, Tests |
| F2 | Codex (blocking) | `sprintTimes()` runs before the map, so filtering in the map does not skip it | VALID | step 5 filters `files` right after `loadSprints()`; the routes-sprints test checks the time list is not read |
| F3 | Codex (blocking) | a conductor with `asks: true` and `ask: null` reads `ask.text` | VALID | step 8 sub "asks you: a permission"; unit case; browser edge case |
| F4 | Codex (blocking) | `loadSprints()` reads every file and recovers `.note-old` files: the "reads only live files" claim is wrong | PARTIALLY VALID: the claim was wrong; the side effect already exists on GET `/api/ledger` (`ledgerState()` → `sprintsState()`) | D11 and step 5 corrected; no new read-only path |
| F5 | Codex (blocking) | the example chat slug is not a `PROJECT_CHAT` name | VALID | Goal step 6 uses `chat-20261211-101500` |
| F6 | Codex | wiring table call lacks the options | VALID | table updated |
| F7 | Claude | sprint row with plan 2's search query: no step does it | VALID | edge case removed; Context says it is plan 2's design |
| F8 | Claude | `test/dashboard-page-layout.test.mjs` is shared with plan 2 | VALID | Context list |
| F9 | Claude | Esc does nothing while the focus is in `#chat` | VALID | D5, Goal step 7, ‹ Back tooltip, edge case |
| F10 | Claude | the highlighted row does not follow a tab, ⌘K or alert open | VALID | step 20: `renderChatSide()` at the end of `applyView()`; page check |
| F11 | Claude | headless browser test: HOME below `/tmp/claude-<uid>`, `DASH_PORT=` first, how the registry is made | VALID | Browser test account and data (registry `pipeline-projects.json` = `REG_FILE`, checked) |
| F12 | Claude | wiring imports `LIVE_STATUSES` that step 6 does not | VALID | wiring row fixed |
| F13 | Claude | step 26: the `appStatus()` hook line is in "Tabs and keyboard shortcuts" | VALID | step 26 wording |
| F14 | Claude | e2e test should use `afterEach(cleanupTest)` | VALID | Tests |
| F15 | Claude | `/api/ledger` builds `chatsInfo` too; `logOnce()` has no test | NOT APPLIED: the `liveOnly` path keeps the extra work small, and `logOnce()` is a 1-line guard of a log line; the run may add a test | none |
| F16 | Codex | plan 1 names are not in the repo yet | RAISED BEFORE (round 1, F16) | none |

## Validation response

All blocking findings were accepted (F4 partly). No owner decision was needed.

## Final edits check

Read `diff -u` of the pre-round-2 snapshot against the plan. Fixed in this check: a doubled phrase "with a group of two made-up repos" in the Browser test account line; the registry path (`REG_FILE` is `.claude/pipeline-projects.json`, checked in `server.mjs`). Step numbers and `step 28` references still match. Unresolved problems: none.
