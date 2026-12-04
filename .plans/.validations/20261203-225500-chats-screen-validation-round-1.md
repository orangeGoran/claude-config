# Validation round 1 — 20261203-225500-chats-screen.md

- Claude (plan-validator): ON — NEEDS REWORK — `.plans/.validations/20261203-225500-chats-screen-validation-claude-1.md`
- Codex: ON — NEEDS REWORK — `.plans/.validations/20261203-225500-chats-screen-validation-codex-1.md`
- Regressions from the previous round: none (first round).

## Findings

| ID | Validator | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| F1 | Claude (blocking) | `let chatSel` is already declared: a second `let` is a SyntaxError | VALID | `app.js` "let chatSel = null;   // the lines that go with the next message" | renamed to `chatPick` (D6, steps 10–17); a test and a verify line check one `chatSel` |
| F2 | Claude (blocking) | the 5 s refresh and other paths call `renderDetail()` / `renderEmptyDetail()` and overwrite the Chats screen | VALID | `renderDetail(false)` in the state refresh; `renderEmptyDetail()` calls `syncChat(null)` and the checklist; `showDashboard()` calls `renderDetail(true)` | D6 gate; step 11 |
| F3 | Claude (blocking) | `focusChat()` shows the chat of `selected` | VALID | `focusChat()` → `syncChat(find(selected))` | D16; step 17 |
| F4 | Claude (blocking) | `selected` keeps a chat key; `openSession()` returns early on `key === selected` | VALID | `openSession()` first line | D7 reworded; step 17 |
| F5 | Codex (blocking) | the `#newBtn` click binding stays when the button goes | VALID | `byId('newBtn').addEventListener('click', () => openNewSession());` | step 7; Wiring; Breaking changes; a test |
| F6 | Codex (blocking) + Claude (should fix) | `syncUrl()` same check and push rule do not name `screen` / `chat` | VALID | `syncUrl()` `same('sel') && same('tab') …` | D13; step 19; browser test Back / Forward |
| F7 | Codex (blocking) | the open chat head and sprint page do not follow the refresh | VALID | plan step 10 (old) only redrew the list | D14; step 14; browser test |
| F8 | Codex (blocking) | the restart line misses the relay condition | VALID | AGENTS.md "Restart after dashboard changes" | Hard rules line |
| F9 | Claude | full-width `#chat` puts toasts and the merged card off screen; the inline chat width | VALID | `app.css` `#toasts` and `#mergedcard` use `--chatw`; `setChatWidth()` | D5; step 20; browser test |
| F10 | Claude | parent Q1 says ⌘K reads the summary, no step does it | VALID | parent plan Q1 line | ⌘K rows of conductors and lead chats moved to plan 2 in the parent plan; Goal and Context say so |
| F11 | Claude | D4 hid idle lead chats, against the owner's list decision | VALID | parent plan "the list" decision | D4: every lead chat of no sprint is in 💬 Chats; tests |
| F12 | Claude | `world()` registers no project without a group | VALID | `world()` registers only `<g>-api` and `<g>-web` | that check moved to the unit test; Harness constraints |
| F13 | Claude | the `appStatus()` harness needs `state` and `chatGroups` | VALID | the `appStatus()` test passes `plans, pcs, …` | Tests line |
| F14 | Claude | texts name the removed ＋ or the sidebar Chats section | VALID | palette empty text, archive tooltips, new-session alert | step 17 |
| F15 | Claude | `sprintBrief()` `done` collides with `sprintView()` `done` | VALID | `sprintView()` returns `done` for the sprint | `ticketsDone` / `ticketsTotal` |
| F16 | Claude + Codex edge case | the tab filter at start runs before state; preview, MRU and closed lists | VALID | `tabsLoad()` runs at script start | D8 |
| F17 | Claude | no measure of the refresh size | VALID | D2 had no number | step 21 with `state-load.mjs load` |
| F18 | Claude | the roadmap line should say "built" | VALID | the line lands with the merge | step 24 |
| F19 | Claude | steps 8, 10, 11, 12 too long | VALID | — | split into steps 8–17 |
| F20 | Codex (should fix) | `--port` comes before the dash command; `propose-sprint` arguments | VALID | `dash.mjs` usage lines | Browser test data line |
| F21 | Codex (should fix) | the sprint watcher and `state-load.mjs compare` consume `fullState()` | VALID | the watcher's sprint tick calls `fullState()`; `state-load.mjs` `same()` compares JSON text | Contracts; D1 |
| F22 | Codex (edge cases) | gone / archived / hidden item; filters vs counts; conductor counted once | VALID | — | D15, D10, D3; tests and browser test |
| F23 | Codex | the review could not run the scenarios | NOTED | — | none (the run does) |

Only Claude found F1–F4, F9–F19. Only Codex found F5, F7, F8, F20, F21.

## Validation response

All blocking findings of both validators are VALID and are in the plan. No finding needed an owner decision: F10 and F11 follow decisions the owner already took (the list order; the summary feeds ⌘K), so the plan now matches them.
