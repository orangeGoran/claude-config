# Validation round 2 — 20261203-225500-chats-screen.md

- Claude (plan-validator): ON — NEEDS REWORK — `.plans/.validations/20261203-225500-chats-screen-validation-claude-2.md`
- Codex: ON — NEEDS REWORK — `.plans/.validations/20261203-225500-chats-screen-validation-codex-2.md`
- Regressions from round 1 (diff `pre-round-1` → `pre-round-2` read): none. The step references (step 6, step 21) point at the right steps; the round-1 fixes reached Goal, D-list, Steps, Tests, Browser test and How to verify.

## Findings

| ID | Validator | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| F1 | Claude + Codex (blocking) | the project picker on the Chats screen goes to Plans (group pick → `showChecklist()`, project pick → `renderDetail(true)`), and the list does not follow the pick | VALID | `setProjScope()` ends with `showChecklist(v.slice(6))` for a group; `scopeSet()` redraws `renderList()` only | D6 rule (a); step 11; tests; browser test |
| F2 | Claude + Codex (blocking) | the gate catches `renderEmptyDetail()` on Insights, so the stream and lock stay open | VALID | `showInsights()` calls `renderEmptyDetail()` "it clears the plan tabs and the chat stream" | gate needs `pageNow === 'dashboard'` (D6, step 11, test, browser test) |
| F3 | Codex (blocking) + Claude (tab click) | `openSession()` returns on `key === selected`: a sprint link or tab of the open plan leaves the Chats screen on | PARTIALLY VALID | `openSession()` first line; `showScreen('plans')` would draw it for the sprint link, but a tab click would not | D6 rule (b); step 11; test; browser test |
| F4 | Codex (blocking) | `width:auto` does not win over the inline width | PARTIALLY VALID | `setChatWidth()` sets `C.style.width`; `!important` in a stylesheet wins over an inline width, so no JS change is needed | D5 and step 20 use `!important`; browser test with a 600 px chat |
| F5 | Codex (blocking) | `grep -c "let chatSel"` cannot fail on a count of 2 | VALID | `grep -c` exits 0 on any count above 0 | the grep line goes; the page test covers it |
| F6 | Codex | the sprint page needs the whole height | VALID | D5 limited `#detail` to 35% | `sprintview` rule |
| F7 | Claude | `state-load.mjs load` prints no body size | VALID | its load output has times only | step 21 adds a `curl` size line |
| F8 | Claude | three existing page tests break (`chatsBtn`, `newBtn`, `openSession(key)` in the sheet start) | VALID | `dashboard.test.mjs` checks of these | step 22 names them with a grep |
| F9 | Claude | "Chat: type a message" `when` reads `selected` | VALID | `PALETTE_ACTIONS` entry `when: hasChat(find(selected))` | D16; step 17 |
| F10 | Claude | `chatBind()` redraws only `renderList()` when it clears "answered" | VALID | `chatBind()` `markAnswered(p.key, false); renderList();` | D14; step 17 |
| F11 | Claude | `openFromAlert()` calls `focusChat()` before the screen switch | VALID | `openFromAlert()` | D16; step 17 |

Only Claude found F7–F11. Only Codex found F4–F6. Both found F1–F3.

## Validation response

All findings are in the plan. None needed an owner decision.
