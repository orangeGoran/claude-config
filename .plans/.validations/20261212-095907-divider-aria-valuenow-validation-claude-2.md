**Validation round:** 2

## Plan validation: 20261212-095907-divider-aria-valuenow.md

**Verdict:** APPROVE WITH CHANGES

The round-1 edits work against the real code. `widthShare()` makes the `.tsplit` template safe in the `drawFakeFiles()` harness. The tree observer in dividers.js and its fake-observer test can be built with the `globals()` harness of page-modules-c. Nothing blocks. Two test specs need more detail, or the implementer will write a test that fails for a harness reason and not a code reason.

### Blocking issues

None.

### Non-blocking concerns

1. [Tests / discrepancy] The `watchPageDividers` unit test spec (plan line 109) says "`window.innerWidth` 1000" and "after `innerWidth` becomes 2000". But step 1 (plan line 87) makes `widthShare()` read `globalThis.innerWidth`. In Node, a fake global `window = { innerWidth: 1000, addEventListener }` does not set `globalThis.innerWidth`. So `widthShare()` gives 0 and the expected values 30 / 40 / 50 / 25 fail. In the browser `window === globalThis`, so the code is correct; only the test spec is wrong. Fix: in the spec, set `innerWidth` as its own global through `globals({ innerWidth: 1000, window: { addEventListener… }, document, ResizeObserver })`, change `globalThis.innerWidth` to resize, and give `window` only `addEventListener`.
2. [Tests] Tree-observer test (plan line 113) against dividers.js. `initDividers()` makes three `ResizeObserver`s (splitObs, sprintObs, treeObs) and three `MutationObserver`s (the `.dwrap`, `.ck-tt-wrap` and `#ptree` ones), all from the same fake classes (apps/dashboard/features/pr/dividers.js:18-21, 29-32). The spec should say:
   - the fake tree needs `dataset: {}`, because step 4 sets `dataset.obs = '1'` and a fake with no `dataset` throws a TypeError;
   - the fake `document.querySelectorAll(sel)` gives the trees only for `'#ptree:not([data-obs])'`, leaves out a tree that has `dataset.obs` set (as the real selector does), and gives `[]` for every other selector;
   - the test runs every kept MutationObserver callback, and takes the ResizeObserver instance that recorded the tree in `observe` (not "the" observer);
   - the fake `ResizeObserver` needs an `unobserve` method. The existing `class Observer { observe() {} }` (apps/dashboard/test/page-modules-c.test.mjs:56) has none. The existing test is still safe: its MutationObserver callbacks never run, so `unobserve` is never called there.
   With these points the test fits the existing `globals()` helper (page-modules-c.test.mjs:17-27). `globalThis.innerWidth` 1000 through `globals()` is enough for `widthShare()`.
3. [Edge] `shownTree` stays observed after the user leaves Files changed. The tree is then detached, and only a new `#ptree` unobserves it. It holds one element and the callback writes only to the detached `.tsplit`, so it does no harm. Optional: say in step 4 that this is accepted.
4. [Discrepancy, minor] Step 2 (plan line 91) says to add the attributes "after `tabindex="0"`". On `#csplit`, `tabindex="0"` is followed by `hidden` (apps/dashboard/page/page.html:60). Either place is valid HTML, and no test matches that line (grep of the apps/dashboard tests for `id="csplit"` finds nothing). Optional: say "after `tabindex="0"` (before `hidden` on `#csplit`)".
5. [Accuracy] The `.tsplit` start value uses `ctx.treeWidth` (monaco.js ctx, main.js:681). But drawFilesView keeps `treeW`, the dragged `style.width` of the old tree (apps/dashboard/features/pr/monaco.js:172, 308), and that value wins. Before a save the two can differ. Step 5 already calls it a start value that the tree observer replaces before the next paint, so this is fine. When `treeWidth` is 0 the start value is `widthShare(0)` = 0. When ctx has no `treeWidth`, `undefined / innerWidth` is NaN, and `dividerPercent` turns NaN into 0. Both are covered.

### Edge cases the plan should address

- The fake `window` versus `globalThis.innerWidth` split in Node tests (finding 1). The code is right; the test can fail for a harness reason only.
- A second MutationObserver callback with no new tree (for example a `.dwrap` mutation) must not unobserve the current tree. Step 4 unobserves only "before it observes a new one", which is right. The tree test can assert it: a second callback with no new tree leaves the unobserve list empty.

### Verified in this round (the round-1 edits)

- `widthShare()` / drawFakeFiles. The harness (apps/dashboard/test/chat-pr-checklist-modules.test.mjs:119-133) sets only `globalThis.document`, and its ctx has no `treeWidth`. Node has no `globalThis.innerWidth`, and `node --test` runs each file in its own process. So `widthShare()` gives 0 and the `.tsplit` HTML gets `aria-valuenow="0"`. The planned assertion holds and can fail: without the change the template has no `aria-value*` (monaco.js:284).
- The `.tsplit` element is a sibling of `#ptree` inside `.prfiles` (monaco.js:279-284). So `e.target.parentElement.querySelector('.tsplit')` in treeObs finds it.
- `.ptree` has `width:360px; max-width:60%` (apps/dashboard/page/js/pr/review.css:15). The `resize` handler update of `.tsplit` in `watchPageDividers()` is needed and right. On a narrow window the 60% cap makes the tree's own ResizeObserver fire as well; the two writes agree.
- The `resize` handler works with main.js `byId` (main.js:107 `document.getElementById`). When Files changed is not open, `#ptree` and `.tsplit` are missing and are skipped as step 1 says.
- The existing dividers test stays green. The listener list `['pointerdown','dblclick','keydown']` is unchanged because step 4 adds no listener. `layoutSplit({ querySelector: () => null })` returns before `setDividerValue` (dividers.js:13). `setDiffRatio` calls `querySelectorAll('.dwrap')`, which gives `[]` in the test.
- The numbers: `0.9*100` → 90, `0.3*100` → 30 after `Math.round`; 360/1440 = 25 and 360/720 = 50.
- main.js. The activity-bar import is at line 20, `const dividers = initDividers(byId);` at line 267, `initDiff({...})` at line 735, and `wc -l` gives 762. With no pr feature, `initDividers` and `initDiff` are `emptyFeature` (main.js:29, 42), so the `diffRatio` getter is never called. No test matches the text of the `initDiff(` line in main.js (grep: only page-modules-c:44/47 and chat-pr-checklist:368 call `diff.initDiff` directly). features.test.mjs:286-290 forbids only `features/` imports in main.js, and `./shell/divider-value.js` is not one.
- A feature file may import a `page/js` module. features/chat/log.js and 16 other feature files do it. The `KNOWN_USES` rule covers only the opposite direction.
- page.html. `#asplit` is at :53, `#csplit` at :60 and `#lsplit` at :67, each with no value attributes. There is one `<aside>`. The page-layout regex at dashboard-page-layout.test.mjs:286 still matches after step 2.
- The diff.js template (diff.js:90) and `initDiff(operations)` (diff.js:2) match step 6 and the `ctx.diffRatio ?? 0.5` fallback.
- Browser test. Blocking the CDN for `.dsplit` matches `MONACO` (monaco.js:7). The live app 4899 is read only, and the drags run on a free-port test dashboard after the project-root check. `#lsplit` is hidden at 390 px. The rules for the test dashboard and the browser-usability-test scripts are in `RUN_EXTRA_ALLOW` (.claude/scripts/auto-pipeline.sh:81).
- How to verify. All six commands match `Bash(node .claude/scripts/check-slot.mjs *)` (.claude/settings.json:38, auto-pipeline.sh:81). No deny rule matches (settings.json:55-70). Each command can fail: the new test file and the new assertions fail on today's code.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (one small placement note on `#csplit`, finding 4)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: initDividers, initDiff, diffHtml, drawFilesView)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope: n/a (no endpoint)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected (two test specs need more detail, findings 1-2)
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run

```
Update the plan at .plans/20261212-095907-divider-aria-valuenow.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In the watchPageDividers unit test spec (Tests, test/divider-value.test.mjs), set the width as the global `innerWidth` (globals({ innerWidth: 1000, ... })) and change `globalThis.innerWidth` to resize. Give the fake `window` only `addEventListener`. widthShare() reads globalThis.innerWidth, so a fake `window.innerWidth` alone gives 0 in Node and the expected values fail. (evidence: plan line 87 vs plan line 109)
2. In the tree-observer test spec of page-modules-c.test.mjs, say: the fake tree has `dataset: {}`; the fake querySelectorAll gives the trees only for '#ptree:not([data-obs])' and leaves out trees with dataset.obs set, else []; the test runs every kept MutationObserver callback and takes the ResizeObserver instance that observed the tree (initDividers makes three of each); the fake ResizeObserver has `unobserve`. (evidence: apps/dashboard/features/pr/dividers.js:18-21, 29-32; apps/dashboard/test/page-modules-c.test.mjs:56)
3. Optional: in step 2, say "after tabindex="0" (before `hidden` on #csplit)". (evidence: apps/dashboard/page/page.html:60)

ADD THESE EDGE CASES:
- A MutationObserver callback with no new #ptree does not unobserve the current tree (assert it in the tree test).
- After the user leaves Files changed, the detached tree stays observed until the next #ptree appears; accepted, harmless.

Do not change anything the validation did not flag.
```
