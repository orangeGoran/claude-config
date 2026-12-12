**Validation round:** 2

## Plan validation: 20261212-140529-files-changed-narrow-window.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Edge cases / Context] The plan leaves out the plan chat. At 390 px, Files changed shares the row with the chat panel, and the chat is wider than the room the plan counts on. With the chat stacked under the plan (plan 140244), `max-height:30vh` on the file list leaves almost no room for the diff. — Evidence: `apps/dashboard/features/chat/panel.css:2` `#chat { flex:0 0 auto; width:calc(460px * var(--fs)); min-width:320px; max-width:70vw; … }` (min-width wins over max-width, so the chat is at least 320 px wide at 390 px). No CSS hides `#chat` in review mode (grep for `review.*#chat` finds nothing). `docs/plans-dashboard.md:531` says "A plan with a Claude session always has a chat panel on the right of Files changed". `.plans/20261212-140244-narrow-plan-chat-stack.md:76-77` gives `#detail` `flex:1 1 0` and `#chat` `flex:0 0 55%` at 600 px or less. Plan step 7: `.ptree { … max-height:30vh; … }`. Plan Context line 15 says "the diff gets about 190 px". — Why it breaks: (1) Today, any plan with a session (every pipeline plan) leaves about 70 px for Files changed at 390 px, so this plan alone does not meet its Goal for the common case, and the browser test can pass only on a plan with no chat. (2) After 140244 lands, Files changed gets about 45 % of 844 px (about 380 px). The two-row `.rbar`, the two-row `.pdhead` and a 30vh (about 253 px) file list then leave the diff close to 0 px. — Fix: in Context, state the chat interaction and plan 140244 (#225): the Goal holds without a chat now, and with a chat once 140244 lands. Size the list as a part of its own box, not of the window: for example `max-height:35%` (`.prfiles` has a definite height in review mode through `#prview.pvfiles .prfiles { flex:1; … min-height:0 }`, review.css:104), or `max-height:min(30vh, 35%)`. Add browser checks at 390 × 844 with the chat open: today's main (chat beside the view: record the result) and, when 140244 is on main, the diff keeps at least about 150 px of height.

### Non-blocking concerns

- [Steps / cascade] Steps 6 and 7 disagree on where the block goes. Step 6 says to replace the one-line rule at review.css:75 "with a block". Step 7 says to put the block after `#prview.pvfiles .prfiles` (review.css:104). If the block stays at line 75, the later base rules `.rbar .rright { … justify-content:flex-end }` (review.css:78) and `.rbar .btns { … flex-wrap:nowrap }` (review.css:88) have the same specificity and win. — Evidence: review.css:75, 78, 88, 104. — Suggestion: step 6 should say "delete line 75; the new block goes after review.css:104 (step 7)", and give the reason (the `.rbar` rules at 77–96 come later). The CSS test's order assertion catches it, but the step should not need the test to find it.
- [Edge cases / browser step 4b] Step 4b expects a long project chip to "end in … or wrap", but no step makes that happen. The chip is `.rbar .ppill { flex-shrink:0 }` (review.css:81), and the base `.ppill` is `display:inline-block; … white-space:nowrap` with no ellipsis (features/plans/plan-tree.css:97-101). In the new `auto minmax(0,1fr)` grid, a long chip widens the `auto` column, squeezes `.rname` to 0, and then runs past the bar's edge. — Suggestion: add `.rbar .ppill { flex-shrink:1; min-width:0; overflow:hidden; text-overflow:ellipsis; }` to the 600 px block (and add it to the CSS text test), or change the expectation in step 4b.
- [Decisions / keep the place] "A width-only redraw keeps the reading place" passes a pixel scroll top (`keepTop`, monaco.js:273, 98, 313). The line heights change a lot between two wrapped columns and one wrapped column, and the table changes from paired rows to separate removed and added rows. So the same pixel top shows a different line. — Evidence: `mountMonaco()` `m.setScrollTop(keepTop)` monaco.js:98; table `body.scrollTop = keepTop` monaco.js:313. — Suggestion: accept it as "near" and say why, or keep the top visible line (`getVisibleRanges()[0].startLineNumber` → `revealLineNearTop`) for a width-only redraw.
- [Tests / harness] The width-redraw test text does not match the harness. `drawFakeFiles()` gives `viewFiles: () => files` (chat-pr-checklist-modules.test.mjs:126), so a changed name in `prDiff` does not show. Its `byId` makes every missing element (`els[id] ||= fakeEl()`, line 125), so "remove `ptree` from the fake `byId`" needs a byId override. Also, `drawFakeFiles()` makes a new ctx on each call, so "draw twice → watchNarrow called once" needs two `drawFilesView(p)` calls on one ctx. — Suggestion: write the test against those facts (change the `files` array; override `byId('ptree')` to return null; call `drawFilesView` twice after one `initMonaco`).
- [Merge overlap] Plan 140244 (#225) also adds a 600 px block and widths for Files changed (its Browser test, line 119). Name it in Context next to PR #224, as a layout interaction and not a code dependency.

### Edge cases the plan should address

- Files changed at 390 px with the plan chat open, before and after plan 140244. The chat's 320 px min-width, or its stacked 55 % height, decides whether the diff has any room.
- A short window (390 × 600) with the chat stacked: the file list, the two-row header and the two-row bar must leave the diff a usable height.
- A long project chip in the review bar (step 4b): today no rule cuts it.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (review.css:15, :39-44, :75, :104; monaco.js `mountMonaco()` :58-69, `drawFilesView()` :153, view keys :265/:269, `keepTop` :273, `data-split` :290/:444; diff.js `diffHtml()` :59-60; main.js `emptyFeature` :29, FEATURE_PAGES.pr :42, `monacoOperations` :656, `get diffHtml()` :684; activity-bar.js:39 `narrow()`; selected-lines.js:129-132/:170-173 `.rbar` markup; docs/plans-dashboard.md:457 the Files changed item)
- [x] Reference implementation mirrored, deviations justified (the `matchMedia` listener deviation has a reason)
- [x] Breaking changes for changed symbols listed (consumer search done: `diffHtml` only in diff.js, main.js and page-modules-c.test.mjs; `drawFilesView` ctx users are `monacoOperations` and the `drawFakeFiles()` / error-path fakes; no name clash for `narrowDiff` / `watchNarrow`)
- [x] Wiring & registration matches the code (routes/page.mjs:89/:94 spreads `import * as` of each listed page file, so the new diff.js exports reach FEATURE_PAGES.pr; `diff.js` is in the `pr` entry of features/index.mjs:34; the "every operations object" test (chat-pr-checklist-modules.test.mjs:311-347) checks the two getters)
- [ ] Scope stays inside the goal; no open decision is taken silently (scope is fine, but the Goal claim needs the chat caveat: see the blocking item)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (n/a: no endpoint)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` in .claude/settings.json:38; no deny rule matches)

```
Update the plan at .plans/20261212-140529-files-changed-narrow-window.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Account for the plan chat. In Context, say that at 390 px the chat panel (#chat, min-width 320px, features/chat/panel.css:2; no CSS hides it in review mode) sits beside Files changed for every plan with a session, so this plan meets its Goal without a chat now and with a chat only once .plans/20261212-140244-narrow-plan-chat-stack.md (#225) lands. In step 7, size the file list as a part of its own box, not of the window (for example `.ptree { max-height:35% }` or `max-height:min(30vh, 35%)`), so that with the chat stacked under the view (140244: #chat flex 0 0 55%) the diff keeps a usable height. Add browser checks at 390 x 844 with the chat open (record today's result; with 140244 on main the diff keeps at least about 150 px of height), and update the CSS text test to match the new max-height. (evidence: features/chat/panel.css:2, docs/plans-dashboard.md:531, .plans/20261212-140244-narrow-plan-chat-stack.md:76-77, plan step 7)

SHOULD FIX:
1. In step 6, say that the line-75 rule is deleted and the new block goes after review.css:104 (step 7), because the base `.rbar .rright` (review.css:78) and `.rbar .btns` (review.css:88) rules come later and would win at line 75. (evidence: apps/dashboard/page/js/pr/review.css:75,78,88,104)
2. Make browser step 4b achievable: add `.rbar .ppill { flex-shrink:1; min-width:0; overflow:hidden; text-overflow:ellipsis; }` to the 600 px block and to the CSS text test, or change the 4b expectation. (evidence: review.css:81, features/plans/plan-tree.css:97-101)
3. For the width-only redraw, either say that a pixel keepTop gives "near" and not the same line (the line heights change between two columns and one), or keep the top visible line number and reveal it again. (evidence: features/pr/monaco.js:98, :273, :313)
4. Rewrite the width-redraw unit test to match the harness: change the `files` array (viewFiles returns it), override byId('ptree') to return null for the "no Files changed" case, and call drawFilesView twice on one ctx. (evidence: apps/dashboard/test/chat-pr-checklist-modules.test.mjs:119-133)
5. Name plan 20261212-140244-narrow-plan-chat-stack in Context next to PR #224, as a layout interaction (not a Waits for).

ADD THESE EDGE CASES:
- Files changed at 390 px with the plan chat open, before and after plan 140244.
- 390 x 600 with the chat stacked: list, two-row header and two-row bar still leave the diff a usable height.
- A long project chip in the review bar.

Do not change anything the validation did not flag.
```
