**Validation round:** 1

## Plan validation: 20261212-140253-side-pane-left-of-chat.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

None. Every cited file, rule, symbol and test exists as the plan says. The CSS cascade and the `--chatw` claims hold, and the drag math is correct. Each How to verify command has an allow rule and can fail.

### Non-blocking concerns

- [Tests / harness] Unit test 4 says to cut the `lsplit` listener "from `byId('lsplit').addEventListener('pointerdown'` to its `});`". The first `});` after that start is the inner `}, { once: true });` (`apps/dashboard/features/pr/selected-lines.js:48`), not the end of the listener (`:49`). A cut at the first `});` drops the closing `});`, so `new Function` throws a SyntaxError on main and after the fix too. The test then fails for the wrong reason, or the implementer has to guess. — Suggestion: name the end anchor `\n  });` (the line with a two-space indent), for example `/byId\('lsplit'\)\.addEventListener\('pointerdown', \(e\) => \{[\s\S]*?\n  \}\);/`. Also list every stand-in the cut code reads: `byId('lsplit').addEventListener` (to capture the handler), `byId('logpane').getBoundingClientRect`, `e.preventDefault`, `e.currentTarget.classList`, `document.body.classList`, `document.addEventListener` (to capture the `pointermove` handler), `setLogWidth`, and `window = { innerWidth: 1440 }`. Without the `window` stub, the old code fails with a ReferenceError instead of the stated 960.
- [Sibling / consistency sweep] Sticky-note districts: `noteDistrictBoxes()` cuts every district at the pane's left edge, with `{ ...d, r: Math.min(d.r, pane.l) }` and then a filter on `r - l >= 40` (`apps/dashboard/page/js/shell/sticky-note.js:205`). With the pane left of the chat, the chat box (for example l=980, r=1440, pane.l=456) gets r=456 and is dropped. The chat can now be seen, but it is still not a district: the note never moves there, and a click in the chat is treated as a click outside every district. The comment at `sticky-note.js:191` ("lies over the right part of the page") also becomes wrong. This is not a regression (the chat was covered before), but the plan names this sibling and changes nothing there. — Suggestion: cut only the districts that start left of the pane (`d.l < pane.l`), fix the comment, and add a case to the noteDistrictBoxes block of `apps/dashboard/test/dashboard-page-layout.test.mjs` (about line 219) with a pane that ends at the chat. As an alternative, name this as an open item.
- [Overlap] In the `body.chatmid` layout of `.plans/20261211-175211-dashboard-chats-side-view.md` (step 19, line 174), `--chatw` is the full window width. With this plan merged, `#logpane` gets `right:100vw` and `max-width:0` there, so the pane does not show. The plan notes this in Context, but the note does not reach the author of #191. — Suggestion: list this under the run report's Open items (or the PR's After merge section) as one task: "add `body.chatmid #logpane { right:0; max-width:none; }` to step 19 of 20261211-175211". As an alternative, add one line to that plan file in the same commit (a `.plans/` edit).
- [Sibling] `#peekdlg.peek` (`apps/dashboard/features/checklist/peek.css:2`) is a second right-edge panel that covers the chat (`inset:0 0 0 auto; width:min(760px, 100vw)`). It is a modal `<dialog>`, so covering the chat is intended. — Suggestion: write one line in Context saying that the peek dialog stays over the chat on purpose (it is modal), so the reviewer does not raise it.
- [Not verified] "The open PR #224 changes none of the files of this plan" and ticket #227: not checked (that needs `gh pr view 224 --json files`).
- [Edge] `100vw` includes a classic (non-overlay) scrollbar. When the page shows one, the cap is a few px too wide. This is minor. `--chatw` already measures the real chat width.

### Edge cases the plan should address

- The chat opens or closes while the pane is open (for example, open a plan with no chat while Settings shows). The pane jumps between `right:0` and `right:--chatw`. Add it to Browser test step 6 as a live switch, not only as a fresh load.
- A saved `dash-log-w` (for example 900 px) is wider than the room left of the chat. `max-width` caps it on screen. Confirm that the first `pointerup` saves the capped `offsetWidth` (`selected-lines.js:47`), and that a load alone saves nothing.
- Before the first ResizeObserver callback, `--chatw` is not set. The fallback `0px` puts the pane at the window edge for one frame. This is acceptable, but say so.
- Phone width (440 px and less) with a chat: the pane covers the chat and `#csplit` again, by design (full-width pane). The Browser test step 7 covers it.

### Checked and confirmed

- `#logpane` rule: `apps/dashboard/page/js/drawers/lanes.css:47-50` (`right:0`, `width:36%`, `min-width:400px`, `z-index:10`). `#logpane > #lsplit` is at line 52. No other CSS sets `right` on `#logpane`.
- `features/checklist/cards.css:140`: `@media (max-width: 440px) { #logpane { min-width:0 !important; width:100% !important; } #lsplit { display:none; } }`. `lanes.css` is in `CSS_FILES` (`page/styles.mjs:11`), and `cards.css` comes later through the `checklist` entry (`features/index.mjs:27`). The `!important` declarations beat the new `min-width:min(…)` and the inline `style.width` of `setLogWidth()`. The new media rule in `lanes.css` has the same specificity as the base rule, comes later in the same file, and does not compete with `cards.css` (it sets other properties). The cascade claim holds.
- `--chatw`: `features/chat/panel.js:6-9` observes only `#chat` and sets `chat.offsetWidth + csplit.offsetWidth`. `syncChat()` hides both (`panel.js:47`), and `features/chat/panel.css:4` has `#chat[hidden], .csplit[hidden] { display:none; }`. The ResizeObserver fires when the element gets 0×0, so `--chatw` becomes `0px`. The claim holds.
- `#chat` default width `calc(460px * var(--fs))`, `min-width:320px`, `max-width:70vw` (`panel.css:2`). This matches the plan's 70vw reasoning for the cap.
- Drag math: the current code is `const move = (ev) => setLogWidth(window.innerWidth - ev.clientX);` (`selected-lines.js:41`). The pane's right edge does not move during a drag, so `rect.right - clientX` is the correct width. It is the same as the old math when `--chatw` is 0. The `asplit` mirror is at `selected-lines.js:61`. `setLogWidth()` (`:101-106`) stays unchanged. The comment quoted in step 3 is at `:99`.
- Tests: "the page: the side pane (logs, reports) is resizable like the chat, and remembers its width" is at `apps/dashboard/test/dashboard-page-layout.test.mjs:283`, with `selectedSrc` at `:287`. The engine-card test "the card selects get the field style…" is at `apps/dashboard/test/engine-card.test.mjs:60` and reads `lanes.css` with `readFileSync(new URL(…))` (`:61`). No test asserts the old `#logpane` rule text or the old `lsplit` expression (grep done), so nothing else breaks.
- Siblings: `#toasts` (`page/js/alerts/toasts.css:3`) and `#mergedcard` (`page/js/pr/merged.css:2`) use `right:calc(var(--chatw, 0px) + 16px)`. No other fixed right-edge panel exists except `#peekdlg` (see above).
- npm test glob `apps/*/test/*.test.mjs` (`package.json:9`) finds the new test file.
- How to verify allow rules (`.claude/settings.json`): `Bash(node .claude/scripts/check-slot.mjs *)` (line 38, also in `RUN_EXTRA_ALLOW`), `Bash(node .claude/scripts/changelog-validate.mjs*)` (line 49), `Bash(grep *)` (line 25). No deny rule matches. The script `.claude/scripts/changelog-validate.mjs` exists. Both greps exit 1 on main (no match), so they can fail.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (n/a: no endpoint)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (the drag test's cut anchor is ambiguous, see above)
- [x] Docs: current state only respected (except the stale sticky-note comment, see above)
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run

```
Update the plan at .plans/20261212-140253-side-pane-left-of-chat.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In Tests, unit test 4: name the end of the cut as the line "\n  });" (two-space indent), for example the regex /byId\('lsplit'\)\.addEventListener\('pointerdown', \(e\) => \{[\s\S]*?\n  \}\);/. The first "});" after the start is the inner "}, { once: true });". List every stand-in the cut code reads: byId('lsplit').addEventListener, byId('logpane').getBoundingClientRect, e.preventDefault, e.currentTarget.classList, document.body.classList, document.addEventListener (to capture the pointermove handler), setLogWidth, window = { innerWidth: 1440 }. (evidence: apps/dashboard/features/pr/selected-lines.js:38-49)
2. Sticky-note districts: noteDistrictBoxes() cuts every district at pane.l, so the chat (now visible right of the pane) is dropped as a district. Add a step that cuts only districts with d.l < pane.l, update the comment "lies over the right part of the page", and add a case to the noteDistrictBoxes block of the existing sticky-note test with a pane that ends at the chat. As an alternative, list it as an open item. (evidence: apps/dashboard/page/js/shell/sticky-note.js:191, :205; apps/dashboard/test/dashboard-page-layout.test.mjs:219-222)
3. Overlap with #191: add an Open item (run report / PR After merge) or a one-line edit to .plans/20261211-175211-dashboard-chats-side-view.md step 19, so that body.chatmid also resets #logpane to right:0; max-width:none. Under chatmid, --chatw is the full width and this plan's rule hides the pane there. (evidence: .plans/20261211-175211-dashboard-chats-side-view.md:174)
4. In Context, add one line: #peekdlg (a modal dialog at the right edge) covers the chat on purpose and stays as it is. (evidence: apps/dashboard/features/checklist/peek.css:2)

ADD THESE EDGE CASES:
- The chat opens or closes while the pane is open: the pane moves between right:0 and right:--chatw (Browser test, a live switch).
- A saved dash-log-w wider than the room left of the chat: max-width caps it; only a drag or arrow key saves the capped width.
- Before the first ResizeObserver callback, --chatw is not set: the pane sits at the window edge for one frame (acceptable).

Do not change anything the validation did not flag.
```
