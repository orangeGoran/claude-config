**Validation round:** 4

## Plan validation: 20261129-154300-project-picker.md

**Verdict:** APPROVE WITH CHANGES

Scope of this round: the round 3 edits (steps 3, 4, 6a, 10, 11, 13, 14, 16, Wiring, Breaking changes, the popstate test pattern, the docs lines), checked against `apps/dashboard/page/app.js`, `page.html`, `app.css` and `apps/dashboard/test/dashboard.test.mjs`. Rejected findings F20 and F38 and the fixed findings F1–F56 are not raised again.

What holds (checked, no finding): no recursion (`showChecklist` calls `scopeSet`, never `setProjScope`; `scopeSet` → `renderList` / `drawSessionTabs` / `renderBoard` never calls `renderDetail` or `showChecklist`; `renderBoard` returns early when `!boardOn`, app.js:5025). One history entry per pick: `setProjScope` → `showChecklist` → one `syncUrl()` (wide: inside `renderEmptyDetail`, app.js:3920; narrow: the new call in step 6a); a non-group pick → one `syncUrl()` in `renderDetail` (a second call in the `!p` path is a no-op because the URL is already the same, app.js:726). The popstate test regex (dashboard.test.mjs:2588) stays green with step 4's line rule. `boardWithTag` (app.js:5145) → `scopeSet('')` then `openBoard()` (app.js:4991, sets `boardOn = true` before `renderEmptyDetail()`), so the one push names `view=board` and `proj=*`. `#scopeClr[hidden]` hides: `.hdbtn` (app.css:181) and `button` (app.css:205) set no `display`. `lanesAllBusy` next to `lanesRuns` (app.js:3670) is declared before every top-level call (`readUrl()` app.js:5972, `refresh()` app.js:5975). `{{ICON}}` in the new home link is filled by `fill()` (split/join, server.mjs:4053, 4061).

### Blocking issues

- **R4-B1 [Discrepancy / wrong data] The narrow-screen checklist drawer can show a different group than the picker.** Evidence: `showChecklist` (app.js:5523) sets `checkGroup` only when the caller passes `group`; the narrow branch (app.js:5526–5532) calls `renderChecklist(true)`, which takes the group from `ckPick(groups)` (app.js:5549), and `ckPick` reads `checkGroup` (app.js:5334). Step 6a picks `g` from "the group of the picked project or group" or `ckPick(...)`, and calls `scopeSet('group:' + g)`, but it never sets `checkGroup = g`. Step 8 sets `checkGroup` only inside `renderEmptyDetail()`, which the narrow branch never reaches. Example: at 390 px, `checkGroup` is `other` (stored), pick `acme-web` (group `acme-product`), ⋯ → Checklist (`#checkBtn`, no `group` argument): the picker and the sidebar switch to `group:acme-product`, the drawer shows the checklist of `other`. The same happens with pick `group:acme-product` and a stale `checkGroup`. Fix: in step 6a, once `g` is chosen and exists, set `checkGroup = g` and save `dash-check-group` (try/catch) before the narrow branch, in both branches; add the 390 px browser flow "stored checklist group `other`, pick `acme-web`, ⋯ → Checklist: the drawer shows `acme-product`".

- **R4-B2 [Step conflicts with the Browser test] `/?view=board&checklist=acme-product` makes a history entry, but the Browser test says "Back leaves the page (no extra entry)".** Evidence: at the first paint `readUrl(true)` sets `boardOn = true` and the first `syncUrl()` replaces the URL (`view=board`). Step 13 keeps the one `showChecklist(ckq)` call (app.js:5991); `showChecklist` sets `boardOn = false` (app.js:5524), and `renderEmptyDetail()` → `syncUrl()` pushes because `view` changed (`const push = !same('sel') || !same('tab') || !same('view')`, app.js:727). Step 4 keeps that push rule. So Back goes to the Board entry, not out of the page. The flow cannot pass as written. Fix: either change the flow to "Back shows the Board (the entry of the first paint)", which is today's behavior and needs no code, or add to step 13 that the `?checklist=` start call ends with `history.replaceState` (for example a `scopeReplace` flag that `syncUrl()` reads once) and keep the flow. Recommended: change the flow text.

### Non-blocking issues

- **R4-N1 [Step conflict, wording] Step 8 says a single-project pick shows "the plain text 'Select a plan on the left.'", but the flow "With the pick `demo` (no group) and no group in the registry, use ⋯ → Checklist" expects that text "with the group tip".** Evidence: today's text adds the tip when `groupOffer` is true (app.js:3938–3941). Fix: in step 8, say that the single-project text keeps today's "＋ Group these repos" tip when `canGroup` is true (or drop "with the group tip" from the flow).

- **R4-N2 [Step conflict, wording] Step 13 says "a group that is gone keeps today's fallback (the first group)", but step 6a tries the group of the current pick before `ckPick(...)`.** Evidence: step 6a order "`group` when it exists, else the group of the picked project or group, else `ckPick(ckGroups(state))`"; today a gone `ckq` sets `checkGroup = ckq` (app.js:5523), so `ckPick` gives `groups[0]` (app.js:5334). With a stored pick `acme-web`, `?checklist=gone` gives `acme-product`, which can differ from the first group. Fix: in step 13 write "a group that is gone falls back as step 6a says (the pick's group, else the first group)".

- **R4-N3 [Dead parameter] `setProjScope(v, how)` keeps the mode `'auto'`, but no step calls it with `'auto'` after F47 moved `boardWithTag` to `scopeSet('')`.** Evidence: step 3 lists only picker, ✕ and `+N other` as callers, all `'pick'`; step 10 uses `scopeSet('')`. Fix: drop `how` (`setProjScope(v)` always sets `scopePush`), or name the `'auto'` caller.

- **R4-N4 [Docs] `docs/plans-dashboard.md:382` says "With no plan open, the right area shows the checklist of the group you picked last."** Under a single-project pick the area shows no checklist, and under a group pick it shows the picked group. Affected files lists other changes in **Groups and the checklist** but not this sentence. Fix: add it to the docs line of Affected files (and step 18).

- **R4-N5 [Edge case] With a project pick, ⚡ calls `openLanes(name)`, which has no busy guard: two fast clicks send two `/api/lanes?project=` requests.** Evidence: app.js:3822 and 3826 guard only `scope === '*'`; the browser flow tests only ⚡ All. This is the same as today's per-project ⚡ (`openSuggest`, app.js:3846), so it is not a regression. Suggestion: either extend the busy flag to the picked project or state in step 11 that a project request has no guard, as today.

### Edge cases the plan should address

- A stale `checkGroup` in `localStorage` that differs from the picked group, on a narrow screen (R4-B1).
- `?checklist=` combined with `view=board`: what Back does after the start (R4-B2).

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (`showChecklist`, `ckPick`, `ckGroups`, `renderEmptyDetail`, `applyView`, `openBoard`, `leaveBoard`, `boardWithTag`, `openLanes`, `lanesRuns`, `openSuggestAll`, `tabsShown`, `shownTabs`, `drawSessionTabs`, `drawHdTabs`, `visibleWts`, `revealInSide`, `refreshOnce`/`state = next;`, the popstate listener, the `?checklist=` start code, the test at dashboard.test.mjs:311 and :2578)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: `visibleWts` app.js:562, 4349; `readUrl` only in the popstate test; `bfProj` app.js:5049, 5076, 5080; `boardF.project` app.js:5146)
- [x] Wiring & registration matches the code
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope — no endpoint; not applicable
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [ ] Docs: current state only respected (R4-N4: one stale sentence not listed)
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail (`.claude/scripts/changelog-validate.mjs` exists)

```
Update the plan at .plans/20261129-154300-project-picker.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In step 6a, after the group g is chosen and exists, set checkGroup = g and save dash-check-group (try/catch) before the narrow-screen branch, so the drawer (renderChecklist -> ckPick reads checkGroup) shows the same group as the picker. Add a 390 px browser flow: stored checklist group "other", pick acme-web, use the Checklist menu item: the drawer shows acme-product. (evidence: apps/dashboard/page/app.js:5523, 5526-5532, 5334, 5549)
2. Fix the browser flow "Open /?view=board&checklist=acme-product ... Back leaves the page (no extra entry)": syncUrl() pushes when view changes, and showChecklist sets boardOn = false, so Back shows the Board entry. Change the flow to "Back shows the Board", or add to step 13 a one-time replace of that history entry. (evidence: apps/dashboard/page/app.js:727, 5524, 5991)

SHOULD FIX:
1. In step 8, say that the single-project text keeps today's "Group these repos" tip when canGroup is true, so it matches the browser flow that expects the tip. (evidence: apps/dashboard/page/app.js:3938-3941)
2. In step 13, replace "keeps today's fallback (the first group)" with "falls back as step 6a says (the pick's group, else the first group)". (evidence: apps/dashboard/page/app.js:5334, 5523)
3. In step 3, drop the unused 'auto' mode of setProjScope, or name its caller. (evidence: step 10 now uses scopeSet(''))
4. Add docs/plans-dashboard.md:382 "With no plan open, the right area shows the checklist of the group you picked last." to the docs line of Affected files and to step 18. (evidence: docs/plans-dashboard.md:382)
5. In step 11, say whether a project lanes request (openLanes(name)) gets a busy guard; today only '*' has one. (evidence: apps/dashboard/page/app.js:3822, 3826, 3846)

ADD THESE EDGE CASES:
- A stale checkGroup in localStorage that differs from the picked group, on a narrow screen.
- ?checklist= combined with view=board: what Back does after the start.

Do not change anything the validation did not flag.
```
