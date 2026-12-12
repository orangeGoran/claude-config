**Validation round:** 1

## Plan validation: 20261212-095907-divider-aria-valuenow.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

1. [Discrepancy / test harness] Step 5 puts `window.innerWidth` into the `.tsplit` template of `drawFilesView()`. That breaks three existing Node tests — apps/dashboard/features/pr/monaco.js:279-285 (the template that always runs when a file is shown) and apps/dashboard/test/chat-pr-checklist-modules.test.mjs:119-133 (`drawFakeFiles()` sets `document` only, never `window`), used by the tests at :136, :156 and :178 — Node has no `window` global. The binary fake files reach line 279 (only `df.error` and "no files" return earlier, monaco.js:158-168), so `dividerAttrs(ctx.treeWidth / window.innerWidth)` throws `ReferenceError: window is not defined`. That is "the file list moves the focus…", "a folder in both groups…" and "a click on a file group…". The plan names this test file in step 8 and in How to verify, so the run would go red at that step. Fix: do not read the bare `window` in the template. For example, give `divider-value.js` a helper that reads `globalThis.innerWidth` and returns 0 when it is missing, or set a start value that needs no window, and let the observer fill it in. Also add one assertion to a `drawFakeFiles` test that the `.tsplit` HTML has `aria-valuemin="0" aria-valuemax="100" aria-valuenow=`.

### Non-blocking concerns

2. [Discrepancy / browser test] The Browser test row `.tsplit` → "Window resize: value changes" cannot pass as designed — apps/dashboard/page/js/pr/review.css:15 (`.ptree { width:360px; … max-width:60%; }`), monaco.js:308 (a px width). The list keeps its px width on a window resize, so the `treeObs` ResizeObserver does not fire, and only the three page dividers get a `window` `resize` handler (step 1). The value then stays at the old share. Fix: let the `resize` handler of `watchPageDividers()` also update each `.tsplit` from its `#ptree` sibling. Shell code that reads a class in the DOM imports no feature, so that is allowed. Or change the expected cell to "unchanged until the list width changes". Do not add the handler in `initDividers()`: the dividers test (page-modules-c.test.mjs:57-58) gives no `window` global.
3. [Browser test reachability] `.dsplit` exists only in the plain table fallback. Every text diff uses Monaco unless Monaco failed to load (monaco.js:246; docs/plans-dashboard.md:457, "Without internet the page falls back to a plain diff table with its own … divider"). "Side by side table view" in the Routes therefore needs a blocked `cdn.jsdelivr.net` (or a file whose whole-file read failed). Say so in the Browser test, or the tester sees only Monaco's own sash.
4. [Tests] No unit test covers the new `treeObs` / `#ptree` MutationObserver path in dividers.js (step 4). Only `layoutSplit()` is tested. Suggest this: in the dividers test, let the fake `ResizeObserver` class keep its callback, set `window: { innerWidth: 1000 }` through `globals()`, call the kept tree callback with `{ target: { offsetWidth: 250, parentElement: { querySelector: () => bar } } }`, and assert `aria-valuenow` "25". Without this, a wrong selector or a wrong parent lookup passes every unit test.
5. [Start value accuracy] The template start value uses `ctx.treeWidth`, which is 0 for the default CSS width (dividers.js:10, 42). It ignores the hand-dragged `treeW` that monaco.js:172/308 restores. So the first paint says 0 until the ResizeObserver's first notice (next frame). This is harmless for axe, but the plan can say that the observer is the source of truth and the template value is only a valid placeholder.
6. [MutationObserver approach, confirmed with one note] It works with the redraw. A full `drawFilesView()` replaces `v.innerHTML` (monaco.js:279), so each redraw creates a new `#ptree` with no `data-obs`. The body `childList`/`subtree` observer sees it, and `ResizeObserver.observe()` reports the first size of a new element. A row-only redraw (monaco.js:419) keeps the same element, which is already observed. The `ResizeObserver` keeps no reference to the removed old `#ptree`, the same as the existing `.dwrap` pattern (dividers.js:18-21), so the mirror is fair. Optional: `treeObs.unobserve()` is not needed.
7. [Harness check, no break found] I checked the harnesses that cut code out of source text or join sources together. dashboard-page-layout.test.mjs:284-292 cuts `setLogWidth` out of selected-lines.js by regex and joins main.js only as text. dashboard-page-helpers.mjs:53 and chat-pr-checklist-modules.test.mjs:294-330 parse operations objects (diff.js is not in that list, and the new `diffRatio` key goes into the inline `initDiff({…})` call at main.js:735). The getter check (chat-pr-checklist-modules.test.mjs:419) matches only `return <name>;`, and `return dividers.diffRatio;` has a dot, so it is skipped; the new import line adds `watchPageDividers` to the known names anyway. features.test.mjs:213-237 checks only imports of feature folders from outside, and :286-290 main.js importing `features/`. A feature importing `page/js/…` is allowed (features/chat/log.js:1). The `/^import \{…\}/` scans accept the new import. None of these breaks with the planned changes. Only finding 1 breaks.
8. [ResizeObserver in Node] dividers.js gets a third `new ResizeObserver` at init time. The only Node importer, page-modules-c.test.mjs:56-58, stubs `ResizeObserver` and `MutationObserver` with a class that has `observe()`, so that is fine. monaco.js and diff.js import only `dividerAttrs`. Keep `divider-value.js` free of top-level DOM or `ResizeObserver` access, so diff.js (imported plainly at page-modules-c.test.mjs:6) and monaco.js (loaded with a stub) stay importable. Say "no top-level side effects" in step 1 next to "no imports".
9. [Reference claims checked] These match the repo: main.js has 762 lines (`wc -l`), `const dividers = initDividers(byId);` is at main.js:267, the activity-bar import at :20, the `initDiff` call at :735. The five dividers are the only `role="separator"` in page/ and features/ (grep). There is no `aria-valuenow` today except in sprints.js:374. The page-layout regex at :286 survives the attributes placed after `tabindex="0"`. `#csplit` has `tabindex="0" hidden` (page.html:60), so "after `tabindex="0"`" still works.

### Edge cases the plan should address

- `window.innerWidth` is 0 (a hidden Shipyard window or a minimized one) — the share becomes Infinity or NaN. `dividerPercent` already maps both to 0, and the unit test covers it. Fine.
- `#logpane` is `display:none` when closed (drawers/lanes.css:50-51) and `#chat` / `#csplit` are `hidden` — the offsetWidth is 0, so the value is 0. The ResizeObserver fires on open (0 → width). Confirm the open case in the browser test (a value is set right after the pane opens, with no resize).
- A narrow window (390 px): `#lsplit` is `display:none` at 440 px or less (checklist/cards.css:140). axe skips it, but the browser test row for `#lsplit` at 390 px should expect "hidden", not a value.
- The table diff with Monaco blocked (finding 3).

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (tenant or owner, when the project scopes data) per endpoint — N/A, no endpoint
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (the treeObs path has no unit test, finding 4; existing tests break, finding 1)
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` and `Bash(grep *)` in .claude/settings.json:25,38; no deny rule matches)

```
Update the plan at .plans/20261212-095907-divider-aria-valuenow.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In step 5, do not read the bare global `window` in the .tsplit template of drawFilesView(): drawFakeFiles() in apps/dashboard/test/chat-pr-checklist-modules.test.mjs gives no `window`, so the three tests at lines 136, 156 and 178 would throw "window is not defined". Read the width through a helper in divider-value.js that uses globalThis.innerWidth and gives 0 when it is missing (or use a start value that needs no window and let the observer set the real value), and add one assertion to a drawFakeFiles test that the .tsplit HTML has the three aria-value attributes. (evidence: apps/dashboard/features/pr/monaco.js:279-285, apps/dashboard/test/chat-pr-checklist-modules.test.mjs:119-133)

SHOULD FIX:
1. Fix the .tsplit "Window resize" expectation: .ptree has a fixed px width, so its ResizeObserver does not fire on a window resize. Either let the resize handler of watchPageDividers() also update each .tsplit from its #ptree, or change the Browser test cell to "unchanged until the list width changes". Do not add a window listener in initDividers(): the dividers test gives no window. (evidence: apps/dashboard/page/js/pr/review.css:15, apps/dashboard/test/page-modules-c.test.mjs:57-58)
2. In the Browser test, say how to reach the .dsplit table diff: it shows only when Monaco does not load (block cdn.jsdelivr.net). (evidence: apps/dashboard/features/pr/monaco.js:246, docs/plans-dashboard.md:457)
3. Add a unit test for the treeObs path in dividers.js: a fake ResizeObserver that keeps its callback, window { innerWidth: 1000 } through globals(), a fake #ptree entry with offsetWidth 250 whose parentElement.querySelector('.tsplit') gives a fake bar → aria-valuenow "25". (evidence: apps/dashboard/test/page-modules-c.test.mjs:53-68)
4. In step 1, say that divider-value.js has no top-level side effects (no DOM, window or ResizeObserver access at load), so diff.js and monaco.js stay importable in Node. (evidence: apps/dashboard/test/page-modules-c.test.mjs:6)

ADD THESE EDGE CASES:
- #logpane closed (display:none) and #chat hidden give offsetWidth 0 → value 0; the browser test checks that the value is set right after the pane opens.
- At 390 px, #lsplit is display:none (checklist/cards.css:140): the browser test expects it hidden, not a value.
- The .tsplit start value in the template is a placeholder (0 for the default CSS width); the ResizeObserver sets the real value on the next frame.

Do not change anything the validation did not flag.
```
