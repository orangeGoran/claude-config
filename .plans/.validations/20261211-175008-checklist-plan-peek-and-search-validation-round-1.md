# Validation round 1 — 20261211-175008-checklist-plan-peek-and-search.md

- Claude: ON (APPROVE WITH CHANGES) — `-validation-claude-1.md`
- Codex: ON (NEEDS REWORK) — `-validation-codex-1.md`
- Regressions from the previous round: none (first round)

## Findings

| ID | Raised by | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude (blocking) | The search box drops a typed space (trimmed `value=`) | VALID — `panel.js` `paint()` replaces the whole body | Step 11 writes the raw query; D7; harness test `value="picker "` |
| F2 | Claude (blocking) | A click on the empty part of the full-height sheet closes it | VALID — `#grpdlg`/`#boarddlg` are only form-high (`sidebar.css`) | D2, step 5 `.pk-in`, step 9 CSS, Browser test row |
| F3 | Codex (blocking), Claude (should) | Search sets `ckView = 'sprint'`; clear does not restore; contradicts the test | VALID | D7: `ckView` never changes; step 8 no write; test with `setView('now')` |
| F4 | Codex (blocking), Claude (should) | Reduced motion: `animationend` never fires, outline stays | VALID | D6, step 6: 1.2 s timer; Browser test |
| F5 | Codex (blocking), Claude (should) | `peekPlanText` caches errors and never refreshes; `/api/plan` gives 400 JSON and `(plan not found)` with 200 | VALID — `server.mjs` `/api/plan` row | D5, steps 4–6 (`peekTextOk`, per-peek cache), unit test |
| F6 | Claude | Place of `data-peek-sprint` breaks exact link assertions | VALID — `dashboard-page-sprints-a.test.mjs` link asserts | Breaking changes + step 2: right after `href="#"`; test |
| F7 | Claude | Two more harness importers not listed | VALID | Breaking changes, step 16, How to verify |
| F8 | Claude | Forced-open folds saved in `ckFolds` | VALID — `panel.js` toggle handler | D7, step 3 (no `data-ckfold` with a query), tests |
| F9 | Claude, Codex (edge) | Blink can pick a hidden duplicate link; a plan in two rows | VALID — `sprints.js` warning fold and history fold | D6, step 6 (first with `offsetParent`) |
| F10 | Claude | Match count counts tickets the view hides | VALID | `ckMatchCount()` (step 1), unit test |
| F11 | Claude | Repaint during an IME word | VALID | D7, steps 8 and 12 (`composing`) |
| F12 | Claude | `[` needs ⌥ on some layouts | VALID | D8, step 7 |
| F13 | Claude | "1 ticket match" wording | VALID | step 11, tests |
| F14 | Claude | Wiring row of `sprintTicketHit` disagrees with steps | VALID | Wiring table |
| F15 | Claude | Steps 2, 3, 7 too big | VALID | Steps split (now 19 steps) |
| F16 | Claude | List the 🗂 question under the run report Open items | VALID | Context line |
| F17 | Codex (should) | Parent says "filters plans"; plan returns ticket rows | PARTIALLY VALID — a safe engineering choice, not an owner fact | D9 records the choice and reason |
| F18 | Codex (should) | `[contenteditable="true"]` misses inherited regions | VALID | D8, step 7 `isContentEditable` |
| F19 | Codex (edge) | An old plan-text read can paint a later peek | VALID | D5, step 7 (`close` raises `gen`), step 5 checks open dialog |
| F20 | Codex (edge) | A waiting search repaint after Esc | VALID | step 8 `clearTimeout` |
| F21 | Claude (edge) | Pill / Now tab click while a query is set | VALID | D7, step 13: the click clears the query |

Findings only Claude raised: F1, F2, F6–F8, F10–F16, F21. Findings only Codex raised: F17, F18, F19, F20. Both: F3, F4, F5, F9.

## Validation response

All blocking findings (F1–F5) are VALID and fixed in the plan. All should-fix findings and edge cases are applied; F17 is recorded as decision D9. No owner decision was needed. Accepted fixes this round: yes → round 2.
