**Validation round:** 1

## Plan validation: 20261212-142534-merged-card-narrow-window.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

None.

### Non-blocking concerns

- [Discrepancy / overlap] The Context says this plan "shares with it only `chat-pr-checklist-modules.test.mjs` … and `docs/plans-dashboard.md`" with #226. That is not true: this plan also changes `apps/dashboard/test/dashboard-page-layout.test.mjs` (step 6), and #226 changes the same file (`.plans/20261212-140529-files-changed-narrow-window.md:66`, step 9 at line 95). The two edits are in different tests (#226 adds a new review.css text test; this plan edits the merged card test at `dashboard-page-layout.test.mjs:133-157`). This is a merge overlap only, so it is not a code dependency, but the Context must name the file. — Context line 17 — Add `dashboard-page-layout.test.mjs` to the list of shared files: a different test, the existing merged card test.
- [Test strength] The source assert "`matchMedia(MERGED_NARROW)` with `addEventListener('change'` in `initMergedCard`" does not say how the test isolates `initMergedCard`. The step 1 helper `mergedNarrow` also holds `matchMedia(MERGED_NARROW)`, so a check on the whole `moduleSrc` passes for that part without step 4. The `addEventListener('change'` part fails without step 4 today, because the module has no such text (merged-card.js:1-118). — plan line 85; merged-card.js:2-25 — Cut the function with `/^function initMergedCard\(operations\) \{[\s\S]*?\n\}$/m` (after `export ` is removed, the body ends with `}` in column 0 at line 25), then assert the two strings in that cut. The check then fails when step 4 puts the listener in another place.
- [Context plan interaction] #225's browser test expects "a toast and the merged card at 390 px (inside the window, at the right edge)" (`.plans/20261212-140244-narrow-plan-chat-stack.md:117`). When this plan lands first, the card is hidden at 390 px until the owner clicks Merged card. That does not change this plan. — Optional: add a note in Context that after this plan, the merged card check at 390 px needs a click on Merged card.
- [Behaviour detail] Step 3 adds the key to `mergedOpened` on every Merged card click, also on a wide window (merged-card.js:4-10 does not check the width). Then, if the window gets narrow later, the card of that plan stays open. This is consistent with decision 2 ("until the page reloads"), but the plan does not say it. — Add one line to Decisions or Edge cases: a Merged card click on a wide window also counts for a narrow window later in the same page load.
- [Docs] The paragraph at `docs/plans-dashboard.md:328` names the button "🧹 Clean up worktree and branch", but the card button says "🧹 Clean up" (merged-card.js:76). This defect is already in the docs and is out of scope. Optional: report it, or correct it in the same sentence edit.

### Edge cases the plan should address

- `ctx.selected` is set, but the plan view does not show (for example, a page that does not set `selected = null`). Checked: the Insights (router.js:28), the Board (board.js:67) and the checklist (panel.js:25) set `selected = null`, so the listener in step 4 paints `null` and hides the card there. The plan can say this in step 4 so that the implementer does not add another guard.
- A width change while a cleanup runs (`mergedBusy`): `paintMergedCard` keeps `mergedBusy` in `sig`, so the card paints again correctly. No change is needed.
- A Merged card click on a wide window, then the window gets narrow: the card stays open (see the concern above).
- A window that is exactly 600 px: `(max-width:600px)` is true, so the card is hidden. This is the same as `narrow()` in activity-bar.js:39.
- `matchMedia` is missing (Node, a very old WebView): `mergedNarrow()` returns false and step 4 adds no listener. The card works as on a wide window. This is covered by the step 1 and step 4 guards.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (merged-card.js: `mergedSmall` line 43, `small = mergedSmall.has(p.key)` line 57, `if (small) { M.hidden = true; return; }` line 62, `#mcMin` click line 80, `data-mcopen` handler lines 4-10, `window.addEventListener('resize', placeMergedCard)` line 24, `// --- merged card ---` line 27; merged.css:2 rule as quoted; activity-bar.js:39 `narrow()`; checklist/panel.js:30,109; base.css:92; review.css:75; `prOperations` main.js:692-730 has `find`, `selected`, `byId`; `initMergedCard(prOperations)` main.js:734; both named tests exist at chat-pr-checklist-modules.test.mjs:232 and dashboard-page-layout.test.mjs:133; the docs paragraph exists at plans-dashboard.md:328; `paintMergedCard(null)` callers plan-detail.js:17, checklist/panel.js:37). One exception: the overlap list in Context (see above).
- [x] Reference implementation mirrored, deviations justified (`mergedCardShows` pure helper, `mergedSmall` set, resize listener)
- [x] Breaking changes for changed symbols listed (consumer search done: `paintMergedCard`, `mergedLine`, `initMergedCard` are used in main.js:42/734, plan-detail.js, checklist/panel.js and the two tests; no signature changes; the ctx-names test at chat-pr-checklist-modules.test.mjs:328 still passes, because step 4 reads only `ctx.selected`, `ctx.find` and `ctx.byId`)
- [x] Wiring & registration matches the code (merged-card.js is in the `pr` entry of features/index.mjs:34; no new wiring)
- [x] Scope stays inside the goal; no open decision is taken silently (docs/roadmap.md has no open decision on narrow windows)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (N/A: no endpoint)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected (the unit test fails without step 1 because `merged.mergedCardHidden` is undefined; the source asserts fail without steps 2-4, but see the concern about how the test isolates `initMergedCard`)
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` at .claude/settings.json:38; no deny rule matches)

Commands that touched a service or the database: none.

```
Update the plan at .plans/20261212-142534-merged-card-narrow-window.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
(none)

SHOULD FIX:
1. In Context (overlap with #226), add apps/dashboard/test/dashboard-page-layout.test.mjs to the shared files: #226 adds a review.css text test there, and this plan edits the existing merged card test. It is still a merge overlap only (evidence: .plans/20261212-140529-files-changed-narrow-window.md:66 and :95; this plan step 6).
2. In ## Tests > Source asserts, say how the test isolates initMergedCard: cut it from moduleSrc with /^function initMergedCard\(operations\) \{[\s\S]*?\n\}$/m, then assert matchMedia(MERGED_NARROW) and addEventListener('change' in that cut. The mergedNarrow helper of step 1 also holds matchMedia(MERGED_NARROW), so a check on the whole file does not prove step 4 (evidence: apps/dashboard/features/pr/merged-card.js:2-25).
3. In Decisions or Edge cases, say that a Merged card click on a wide window also adds the key to mergedOpened, so the card of that plan stays open when the window gets narrow later in the same page load (evidence: merged-card.js:4-10, step 3).

ADD THESE EDGE CASES:
- ctx.selected is null on Insights, the Board and the checklist (router.js:28, board.js:67, checklist/panel.js:25), so the width listener paints null and the card stays hidden there.
- A window exactly 600 px wide counts as narrow (same as narrow() in activity-bar.js:39).
- matchMedia is missing: mergedNarrow() is false and no listener is added; the card works as on a wide window.
- Optional: after this plan, the merged card check at 390 px in #225's browser test needs a click on Merged card (.plans/20261212-140244-narrow-plan-chat-stack.md:117).

Do not change anything the validation did not flag.
```
