**Validation round:** 1

## Plan validation: 20261212-140529-files-changed-narrow-window.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Tests / Breaking changes] Step 5 makes `drawFilesView()` call `ctx.narrowDiff()` and `ctx.watchNarrow(...)`, but the existing fake ctx of `drawFakeFiles()` gives neither name — apps/dashboard/test/chat-pr-checklist-modules.test.mjs:125-129 (ctx has `byId, esc, escA, prDiff, … diffSplit: false, diffFull: false, …` and no `narrowDiff` / `watchNarrow`); the error-path test at :79 passes only `{ byId, prDiff, esc }` — the three tests that use `drawFakeFiles()` (:136, :156, :178) throw `TypeError: ctx.narrowDiff is not a function`, and the :73 test throws too if the watcher registration or the split check is placed before the `df.error` return (monaco.js:197-205). The first "How to verify" command then fails. The plan lists this test file only for new tests and says "Breaking changes: None" — Fix: add `narrowDiff: () => false, watchNarrow: () => () => {}` to the `drawFakeFiles()` ctx (and either to the :79 ctx, or state that the split check and the watcher registration come after the `df.error` return), and name this harness change in Steps and Breaking changes.

- [Docs: current state only] The plan says "no doc describes the Files changed layout" (Hard rules, plan line 40). That is wrong — docs/plans-dashboard.md:457 describes Files changed: "a minimap and change marks on the right, and a divider between the sides that drags … Drag the file list's right edge to resize it". After this plan, at 600 px or less there is no minimap, no side-by-side, no Side by side button and no file-list divider, and the list sits above the diff. The doc then describes a state that is not true on a narrow window. docs/plans-dashboard.md:320 already has the pattern ("On a narrow screen (600 px or less), the side bar starts hidden…") — Fix: add a step that adds one line to docs/plans-dashboard.md after line 457, in ASD-STE100, for example "On a screen of 600 px or less, the file list is above the diff, the diff shows one column with no minimap, and the Side by side button and the file-list divider do not show. A wider window shows your saved pick again.", and list the doc in Affected files.

### Non-blocking concerns

- [How to verify] The existing `diffHtml()` tests live in apps/dashboard/test/page-modules-c.test.mjs:44-48 (they assert `class="dsplit"` with `diffSplit: true`). Step 2 changes `diffHtml()`, but this file is not in "How to verify". Under node there is no `matchMedia`, so it still passes, but add `node .claude/scripts/check-slot.mjs one apps/dashboard/test/page-modules-c.test.mjs` so the change is checked against its own tests. Consider putting the new `diffHtml` narrow test there too, beside the existing ones.
- [How to verify] `apps/dashboard/test/dashboard-activity-bar.test.mjs` reads only base.css and activity-bar.js (:177-185); this plan changes neither, so that command cannot fail because of this work. Keep it as a regression guard if wanted, but say why, or drop it.
- [Reference implementation] apps/dashboard/page/js/shell/activity-bar.js:39 already has `const narrow = () => matchMedia('(max-width:600px)').matches;`, and features/checklist/panel.js:30 guards with `window.matchMedia &&`. Name these as the sibling width checks that `narrowDiff()` mirrors (the deviation claim "a matchMedia change listener has no sibling" is correct: grep finds no `matchMedia(...).addEventListener('change'`).
- [Edge case / UX] Step 5 puts the shown split into the `view` key, so a crossing of 600 px makes `diffShown[p.key] !== view` and `keepTop` becomes null (monaco.js:301): the diff jumps to the first change instead of keeping its place. Say whether that is wanted; if not, keep `topNow` when only the split part of the key changed.
- [CSS] In the stacked layout, `.pdiff` (review.css:39, `flex:1; min-width:0`) has no `min-height:0`. In a column flex parent its min-height is `auto`; with Monaco's `automaticLayout` and a tall table fallback this can push the diff past `.prfiles { overflow:hidden }`. Consider adding `.pdiff { min-height:0; }` to the 600 px block; the browser test step 1 should check that the diff scrolls inside its box.
- [Stale p] The watcher redraws with the module variable `filesP` (the last `p` passed). A plan object from an older state tick can carry an old `pr.head`, which the whole-file fetch uses (monaco.js:282-285). Low risk because every normal draw updates `filesP`; note it or read the current plan through ctx.
- [Specificity note] `.pdhead [data-split] { display:none }` (0,2,0) beats `.pdhead button` (0,1,1) and `.pdpath { flex-basis:100% }` placed later overrides the basis of `.pdpath { flex:1 }` — both fine as planned; panel-frame.css:21-23 (`body.review .rbar`, `body.review #prview.pvfiles .prfiles`) sets only background and border, so it does not compete with the new rules.

### Edge cases the plan should address

- A window resize across 600 px while a Monaco sash drag is in progress: `drawFilesView()` disposes the editor, and the capture `pointerup` listener of mountMonaco (monaco.js:76-82) then reads a disposed editor — say that the guard `box.width && left > 0` covers it, or skip the redraw while `ctx.monoDragging` is true.
- A resize across 600 px while the whole file or Monaco is still loading (the "Loading…" paints): the redraw must not start a second fetch (`cur.loading` guards it today) — state it in the browser test step 4.
- No `matchMedia` (old WebView, node): `narrowDiff()` false and `watchNarrow()` a no-op — covered by the unit tests; keep it.
- The fallback `emptyFeature` for a missing pr feature returns `''`: `ctx.watchNarrow(cb)` then returns `''` and `ctx.narrowDiff()` is falsy — fine, but the step 5 code must not call the returned remover as a function without a check.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (main.js:42 destructuring, monacoOperations at main.js:656-690 with `get diffHtml()` at :684, review.css:75 one-line rule, `#prview.pvfiles .prfiles` at review.css:104, cards.css:140, mountMonaco options at monaco.js:62-67, view/fullView keys at monaco.js:294/:298) — except the doc claim (blocking 2)
- [x] Reference implementation mirrored, deviations justified (add activity-bar.js:39 as sibling, non-blocking)
- [ ] Breaking changes for changed symbols listed (consumer search done) — the `drawFakeFiles()` test harness breaks (blocking 1)
- [x] Wiring & registration matches the code (diff.js is a listed page file of the `pr` entry, features/index.mjs:34; `initMonaco(monacoOperations)` at main.js:736; the "every operations object" test at chat-pr-checklist-modules.test.mjs:311 checks the two getters)
- [x] Scope stays inside the goal; no open decision is taken silently (docs/roadmap.md has no open decision on narrow windows)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint — N/A, no endpoint
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [ ] Docs: current state only respected — docs/plans-dashboard.md:457 needs a narrow-window line (blocking 2)
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` and `Bash(node .claude/scripts/changelog-validate.mjs*)` in .claude/settings.json:38 and :49; no deny rule checked to match) — the activity-bar row cannot fail from this change (non-blocking)

```
Update the plan at .plans/20261212-140529-files-changed-narrow-window.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Add a step that adds `narrowDiff: () => false, watchNarrow: () => () => {}` to the fake ctx of drawFakeFiles() in apps/dashboard/test/chat-pr-checklist-modules.test.mjs (and to the ctx of the "Monaco file view shows an escaped error" test, or state that the split check and the watcher registration in drawFilesView() come after the df.error return). Name this harness change under Breaking changes. Without it, step 5 makes ctx.narrowDiff() throw in the existing tests and the first How to verify command fails. (evidence: apps/dashboard/test/chat-pr-checklist-modules.test.mjs:79, :125-129; apps/dashboard/features/pr/monaco.js:197-205)
2. Replace the Hard rules claim "no doc describes the Files changed layout" and add a step plus an Affected files row: add one ASD-STE100 line to docs/plans-dashboard.md after line 457 that says that on a screen of 600 px or less the file list is above the diff, the diff shows one column with no minimap, and the Side by side button and the file-list divider do not show; a wider window shows the saved pick again. (evidence: docs/plans-dashboard.md:457, :320)

SHOULD FIX:
1. Add `node .claude/scripts/check-slot.mjs one apps/dashboard/test/page-modules-c.test.mjs` to How to verify, because the existing diffHtml() tests live there; consider putting the new narrow diffHtml test beside them. (evidence: apps/dashboard/test/page-modules-c.test.mjs:44-48)
2. Drop the dashboard-activity-bar.test.mjs verify row, or say why it stays: this plan does not touch base.css or activity-bar.js, so it cannot fail because of this work. (evidence: apps/dashboard/test/dashboard-activity-bar.test.mjs:177-185)
3. Name apps/dashboard/page/js/shell/activity-bar.js:39 (`narrow = () => matchMedia('(max-width:600px)').matches`) and the `window.matchMedia &&` guard of features/checklist/panel.js:30 in Reference implementation as the width checks narrowDiff() mirrors.
4. Say whether a crossing of 600 px may lose the diff's scroll place (the new view key makes keepTop null, monaco.js:301); if not, keep topNow when only the split part of the key changes.
5. Add `.pdiff { min-height:0; }` to the 600 px block, and in browser test step 1 check that the diff scrolls inside its box. (evidence: apps/dashboard/page/js/pr/review.css:39)

ADD THESE EDGE CASES:
- A resize across 600 px during a Monaco sash drag (the pointerup handler of mountMonaco reads the editor after the redraw disposed it); skip the redraw while ctx.monoDragging is true, or say why the existing guard is enough.
- A resize across 600 px while the whole file or Monaco still loads: no second fetch (cur.loading), checked in browser test step 4.
- The emptyFeature fallback: ctx.watchNarrow() returns '' when the pr feature is missing; the code must not call its result without a check.

Do not change anything the validation did not flag.
```
