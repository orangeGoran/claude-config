# Validation round 2: 20261212-140529-files-changed-narrow-window

- Claude (plan-validator): ON, APPROVE WITH CHANGES — `20261212-140529-files-changed-narrow-window-validation-claude-2.md`
- Codex (validate-plan): ON, NEEDS REWORK — `20261212-140529-files-changed-narrow-window-validation-codex-2.md`
- Regressions from round 1 (diff pre-round-1 → pre-round-2): none. Citations, step numbers (5, 7, 8, 10, 11) and propagation of the round-1 fixes checked.

## Findings

| ID | Validator | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| F1 | Claude (blocking) | The plan chat keeps `min-width:320px` beside Files changed at 390 px; with #225 the chat stacks and `max-height:30vh` leaves the diff little room | VALID | `features/chat/panel.css` → `#chat`; `.plans/20261212-140244-narrow-plan-chat-stack.md` (chat `flex:0 0 55%`) | Context names the interaction (no Waits for: not a code dependency); `.ptree` uses `max-height:35%` of its box; decision "no change to the chat panel here"; browser step 1b |
| F2 | Codex (blocking) + Claude (should fix) | A long project chip cannot shrink or end in … | VALID | `review.css` `.rbar .ppill { flex-shrink:0 }`; `plan-tree.css` `.ppill` has no ellipsis | Step 6: `.rbar .ppill` ellipsis rule, grid `minmax(0,auto)`; CSS test checks it |
| F3 | Codex (blocking) + Claude (should fix) | The same pixel scroll top is a different line after the column switch | VALID | `monaco.js` → `keepTop` and `revealLineNearTop` in `mountMonaco()` | Steps 4 and 5: Monaco keeps the top line (`getVisibleRanges()` → `revealLineNearTop()`), the table keeps the scroll share; decision bullet; browser step 4 with long wrapped lines and the table fallback |
| F4 | Codex (blocking) | The width redraw can break an input-method word in the search box | VALID | `apps/dashboard/AGENTS.md`, "A text box in a view that the state tick paints again keeps the owner's input" | Step 5: `compositionstart` / `compositionend` on `#pfq`, the redraw waits; unit test and browser check |
| F5 | Codex (blocking) | The browser test lacks the "test dashboard proves it is its own" check | VALID | `apps/dashboard/AGENTS.md`, "A test dashboard proves it is its own before it writes" | Account and data: check every project root of `/api/state`, stop when one is outside |
| F6 | Claude (should fix) | Steps 6 and 7 disagree on where the block goes; at the old place the base `.rbar .rright` and `.rbar .btns` rules win | VALID | `review.css`: the 600 px `.rbar` rule is before `.rbar .rright` and `.rbar .btns` | Step 6 deletes the old rule and puts one new block after `#prview.pvfiles .prfiles`; CSS test checks the order |
| F7 | Codex (should fix) | The old width listener is never removed when the ctx changes | VALID | `initMonaco()` replaces the module ctx | Step 5 calls the old remover (only when it is a function); unit test |
| F8 | Claude (should fix) | The width-redraw test text does not match the `drawFakeFiles()` harness | VALID | `drawFakeFiles()` makes a new ctx per call, `byId` makes any element, `viewFiles` returns a fixed array | Test rewritten: one ctx, own `byId` map, mutable `files` |
| F9 | Claude (should fix) | Name plan 140244 as a layout interaction, not a Waits for | VALID | — | In Context |

Found by only one validator: F1, F6, F8, F9 (Claude); F4, F5, F7 (Codex). Found by both: F2, F3.

## Validation response

Accepted and applied: F1–F9. Rejected: none. Raised before: 0. Owner questions: none.

## Final edits check

`diff -u` of `-pre-round-2.md` against the plan, read hunk by hunk, then the three checks:

- Citations: `panel.css` `#chat` rule, `plan-tree.css` `.ppill`, `review.css` `.rbar .rright` / `.rbar .btns` / `#prview.pvfiles .prfiles` order, and the sibling plan's `flex:0 0 55%` opened again in this session.
- Cross-references: step numbers unchanged (5, 7, 8, 10, 11 still point at the right steps).
- Propagation: fixed two places the round-2 fixes had not reached — Affected files lines of `monaco.js` (now names widthRedraw, the kept line, the composition wait and the listener removal) and of `review.css` (the old rule goes, one new block). Also added a guard to step 5: the scroll share is 0 when `.pdbody` is missing or has no positive scroll height (the test fakes have none).
- Unresolved problems: none.
