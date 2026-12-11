**Validation round:** 2

## Plan validation: 20261211-175008-checklist-plan-peek-and-search.md

**Verdict:** NEEDS REWORK

The round-1 fixes (F1 to F21) are in the plan, and none of them broke anything that I found. Two new blocking issues remain. (1) Two test harnesses run `renderChecklist()` cut out of `panel.js`, and the plan says they need no change. After steps 12 and 13 they throw a ReferenceError. (2) Each `paintPeek()` rewrites the dialog, so the focused button is removed. After the first `[` / `]` press, the keys no longer reach `#peekdlg`.

### Blocking issues

- [Breaking changes / harness] `dashboard-page-layout.test.mjs` and `dashboard-page-checklist.test.mjs` both cut `renderChecklist` out of `panel.js` (with `ctx.` removed) and run it with `new Function`. Evidence: `apps/dashboard/test/dashboard-page-layout.test.mjs:345-389` (`pick(/^async function renderChecklist\(byUser\) …/)`, then calls such as `t.renderChecklist()` with no `byUser` at :411, :420 and :442) and `apps/dashboard/test/dashboard-page-checklist.test.mjs:38-102` (the same cut, run at :106). Steps 12 and 13 add these names to `renderChecklist()`: `ckSearch.composing`, `ckSearch.q` (in the paint key), `peekState.sprints`, `document.activeElement` (in `paint()`), `openPeek`, `bindCkSearch`, and `ckSearch.q.trim()` in the view-tab handlers. Neither harness declares any of them, so both tests throw a ReferenceError. The Breaking changes section says the reverse: "the last two only import `sprintPage` / `ckSprintParts` and need no change" (plan line 104). The dashboard AGENTS.md rule "A harness that cuts code out of `app.js` declares every global it reads" applies. Fix: list both harnesses under Breaking changes and Affected files. Add a step that declares `ckSearch = { q: '', composing: false, timer: 0 }`, `peekState = { sprints: [] }`, `openPeek`, `bindCkSearch` (no-ops) and a `document` stub with `activeElement: null` in each harness body. Add one assertion that a tick (`renderChecklist()` with no `byUser`) paints nothing while `ckSearch.composing` is true.
- [Dialog keys] `[` / `]` work only once. Step 7 binds the `[` / `]` `keydown` on `#peekdlg`. Step 5 `paintPeek()` replaces all the dialog HTML (`<div class="pk-in">…`), and step 7 `[data-peek-step]` calls `paintPeek()`. `showModal()` focuses the first button (✕). The first `]` clicks ›, `paintPeek()` removes the focused ✕, and the focus goes to `<body>`. The next `]` keydown has `body` as its target and does not bubble through `#peekdlg`, so nothing happens. A mouse click on ‹ › gives the same result: the clicked button is removed. Esc still works, because a modal dialog gets it from the browser. Evidence: plan steps 5 and 7 (lines 121 and 126). Example step 3 ("She presses `]` … She clicks ‹") and the Browser test row "`]` on the last plan … do nothing" need repeated key presses. Fix: either listen for `[` / `]` on `document` (capture) while `byId('peekdlg').open`, or have `paintPeek()` give the focus back after the rewrite (the button with the same `data-peek-step` direction, else ✕, else the dialog with `tabindex="-1"`). Add a Browser test check: press `]` three times in a row, and click › then press `]`.

### Non-blocking concerns

- [Dialog / backdrop] A click on the dialog's own scrollbar has the dialog as its target. Evidence: step 9 `#peekdlg.peek { … overflow:auto }`, step 7 "a `click` whose target is the dialog itself … closes it". With a long plan, a click on the scrollbar track can then close the peek. I could not verify this without a browser; Chrome's behaviour here varies with the scrollbar type. Suggestion: put the scroll on `.pk-in` (`height:100%; overflow:auto`) and give the dialog `overflow:hidden`. Or close only when the click is outside `getBoundingClientRect()`. Add a Browser test row "drag the scrollbar of the peek: it stays open".
- [mdState swap] In step 5, `ctx.inline(p.title)` paints outside the `mdState.issues = planIssues(…)` swap, which covers only `md(text)`. A bare `#41` in the title then links to the repo of whatever the page set last. `renderDetail()` sets `mdState.issues` before it paints the title (`apps/dashboard/page/app.js:496` before `:534`). Suggestion: run the head HTML inside the same swap. Also add `peek.js` `paintPeek(` to the swap check in `apps/dashboard/test/markdown.test.mjs:85-98`, which today reads only `app.js`, `stream.js` and `view.js`.
- [Test precision] Plan line 152: "`peek.js` has … the `[` / `]` keys with no `altKey` check". `peek.js` also holds the `/` listener with `!e.altKey` (step 7), so a whole-file `doesNotMatch(/altKey/)` fails. Suggestion: cut the `#peekdlg` keydown handler first (for example, the text from `"'['"` to the next `});`), and assert there.
- [Harness wording] Step 15 says "it adds `const ckSearch = { q: '' };`". That line must go into `ckSprintParts()`, not `sprintPage()`. The three `checklistHtml` harnesses of `dashboard-page-checklist.test.mjs` (:213, :307, :345) use only `ckSprintParts(pick)`, and `checklistHtml()` now reads `ckSearch.q` and `ckMatchCount`. Suggestion: say "in `ckSprintParts()`".
- [Fetch per keystroke] Each search redraw calls `renderChecklist(true)`, which sends a new `GET /api/ledger` (`panel.js:67`), up to about one request per 150 ms of typing. It works (the `ckGen` counter drops the old answers), but it is more server load than the 5 s tick. Suggestion: keep the last answer text on `body` (for example `body._ckText`) and repaint from it for a query change. Or name the cost in D7.
- [Empty `data-peek-sprint`] `sprintRowHtml()` called with no `sname` (the existing calls at `dashboard-page-sprints-a.test.mjs:263, 290-298`) writes `data-peek-sprint=""`, because `escA(undefined)` is `''` (`page/js/text.js:6`). Step 13 tests `a.dataset.peekSprint` for truth, so an empty value opens the full page. That is correct, but the plan does not say it. Suggestion: write the attribute only when `sname` is set, or state the empty case in step 2 and test it.
- [Parent open decision] The parent says, for the 🗂 question, "Ask when plan 2 is written" (`.plans/20261211-172343-dashboard-navigation-parent.md:61`). The plan builds option A while the question is open. A is also the smallest build, and option B is one additive step, so this is acceptable. The plan correctly lists the question under the run report's Open items.

### Edge cases the plan should address

- Repeated `[` / `]`, and a mouse click on ‹ › followed by a key: the focus must stay in the peek (blocking item 2).
- A refresh tick (`byUser` false) while the IME composes: the harness should prove that the early return paints nothing.
- A sprint whose `name` is empty: `data-peek-sprint=""`, so the full page opens. Say so.
- A long plan text: scroll and drag the scrollbar of the peek, and the peek must stay open.
- A blink row after the query filter hides the plan: D6 says nothing happens. The browser test could check it once: open the peek, type a query that hides the row, then Esc.

### Checklist

- [ ] All referenced files, lines, sections and symbols exist as stated. All of them exist (`find` app.js:306, `planIssues` import app.js:14, `keysOwned` :2675, `paletteOpen` :2513, `checklistOperations` :3837, `initSprints` :3841, `#boarddlg` page.html:84, `cards.css` styles.mjs:22, `/api/plan` server.mjs:606-613, and the ids are free). But the statement "need no change" about the layout and checklist test harnesses is wrong.
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done). The `renderChecklist` harnesses are missing.
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently (the 🗂 question is written down, and A is built as the minimum)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (n/a: no endpoint)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run. `node --test*` and `node .claude/scripts/changelog-validate.mjs*` are in `.claude/settings.json` allow, `node .claude/scripts/check-slot.mjs *` is in allow and `RUN_EXTRA_ALLOW`, and `DASH_PORT=* node apps/dashboard/server.mjs*` is in `RUN_EXTRA_ALLOW`. No deny rule matches. The commands fail today, because `checklist-peek.test.mjs` does not exist and the harness has no `setQuery`.

```
Update the plan at .plans/20261211-175008-checklist-plan-peek-and-search.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In Breaking changes and Affected files, list the two harnesses that cut renderChecklist() out of panel.js and run it: apps/dashboard/test/dashboard-page-layout.test.mjs (the test "renderChecklist paints only the newest answer …", lines 345-389) and apps/dashboard/test/dashboard-page-checklist.test.mjs (the first test, lines 38-102). Remove the claim that they "need no change". Add a step: each harness body declares ckSearch = { q: '', composing: false, timer: 0 }, peekState = { sprints: [] }, openPeek and bindCkSearch as no-ops, and a document stub with activeElement: null. Add one assertion that a tick (renderChecklist() with no byUser) paints nothing while ckSearch.composing is true. (evidence: dashboard-page-layout.test.mjs:383, :411; dashboard-page-checklist.test.mjs:100, :106; plan line 104)
2. Make [ and ] work more than once. paintPeek() rewrites the dialog, which removes the focused button, so the focus goes to <body> and the #peekdlg keydown listener gets no more keys. Either bind the [ / ] keydown on document (capture) and act only while byId('peekdlg').open, or have paintPeek() put the focus back after the rewrite (the button with the same data-peek-step direction, else ✕, else the dialog with tabindex="-1"). Add a Browser test check: press ] three times in a row, and click › then press ]. (evidence: plan steps 5 and 7, lines 121 and 126)

SHOULD FIX:
1. Keep a click on the scrollbar of the peek from closing it: scroll .pk-in (height:100%; overflow:auto) with overflow:hidden on #peekdlg, or close only for a click outside getBoundingClientRect(). Add a Browser test row. (evidence: plan step 9 overflow:auto, step 7 target check)
2. Run the whole head of paintPeek() (the title inline()) inside the mdState.issues swap, and add paintPeek( of peek.js to the swap check in apps/dashboard/test/markdown.test.mjs:85-98. (evidence: app.js:496 sets mdState.issues before the title at :534)
3. Scope the page-text check "[ / ] keys with no altKey check" to the #peekdlg keydown handler: peek.js also has !e.altKey in the / listener. (evidence: plan line 152 and step 7)
4. In step 15, say that const ckSearch = { q: '' }; goes into ckSprintParts(), because the checklistHtml harnesses of dashboard-page-checklist.test.mjs (:213, :307, :345) use only ckSprintParts. (evidence: dashboard-page-helpers.mjs:10-34)
5. Repaint a query change from the last ledger answer, not from a new GET /api/ledger for each 150 ms pause, or name the cost in D7. (evidence: panel.js:67)
6. In step 2, write data-peek-sprint only when sname is set, or state that an empty value opens the full page, and test it. (evidence: dashboard-page-sprints-a.test.mjs:263 calls sprintRowHtml with no sname; text.js:6)

ADD THESE EDGE CASES:
- Repeated [ / ] presses, and a mouse click on ‹ › followed by a key.
- A refresh tick while an input method composes a word paints nothing (harness test).
- A sprint with an empty name: the plan link opens the full page.
- A long plan text: scroll and drag the scrollbar of the peek, and the peek stays open.
- Esc while a query hides the row of the peek's plan: no blink, no error.

Do not change anything the validation did not flag.
```
