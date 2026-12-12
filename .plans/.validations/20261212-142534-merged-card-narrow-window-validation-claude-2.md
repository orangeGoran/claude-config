**Validation round:** 2

## Plan validation: 20261212-142534-merged-card-narrow-window.md

**Verdict:** APPROVE WITH CHANGES

The code steps (1–5), the unit test, the behaviour test and the source asserts are correct against the repo. One round-1 fix (F4, the old app) landed in a form that cannot work and points the run at the real dashboard's port. That is the only blocking item.

### Blocking issues

- [Never stop processes by name / Browser test] The fix for round-1 F4 says the old app on http://127.0.0.1:4899 is "a second test dashboard of the old code, started on that port and stopped by its PID", with "the same throwaway HOME and made-up project". But 4899 is the port of the real dashboard service. — `scripts/launchd/com.plans-dashboard.plist.template:36` (`<string>4899</string>`), `apps/dashboard/server.mjs:70` (`const PORT = +(process.env.DASH_PORT || 4899);`), `.claude/skills/skill-3-test/SKILL.md:107` (4899 is "the app", the running old code; the new code starts next to it). — Why it breaks: a second server cannot bind 4899 while the service runs (`server.mjs:708` exits with "server has it"). A run that then looks up "its PID" by that port finds the real dashboard and stops it. That is the exact incident the hard rule warns about, and it ends the owner's live chats too. If the run skips the start and uses the real 4899, the plan's check "every project root is inside the test's own folder" fails on the real projects, the made-up plan key does not exist there, and the old-vs-new compare cannot run. — Fix: run the old code as a second test dashboard on its own free port (not 4899), started from a checkout of the old code (for example the main checkout, which still has the old code during a worktree run), under the same throwaway HOME, checked the same way, and stopped by the PID that the start gave. Say plainly that the real service on 4899 is never started, stopped or written to. Also say how the start command matches an allow rule (`Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` in `RUN_EXTRA_ALLOW` of `.claude/scripts/auto-pipeline.sh:81` covers only a relative path that starts with `DASH_PORT=`). If the start goes through the browser-usability-test profile `notes.md` instead, say so. That file is outside the repo, so this review could not check it.

### Non-blocking concerns

- [Tests: harness] The behaviour test saves and restores `window` and `matchMedia`. In Node 24 (`node --version` → v24.21.0) neither global exists. Assigning `undefined` back leaves an own property on `globalThis`. — Suggestion: in `finally`, `delete globalThis.matchMedia` / `delete globalThis.window` when the saved value was `undefined`, and assign otherwise. This file has no `typeof window` check today (grep), so it is hygiene, not a defect.
- [Browser test: allow rule] The test dashboard runs "under a throwaway HOME". When the command starts with `HOME=… DASH_PORT=…`, the rule `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` (`auto-pipeline.sh:81`) does not match, so a headless run asks for permission. — Suggestion: write `DASH_PORT=<port> HOME=<dir> DASH_NO_OPEN=1 DASH_WATCH_MS=0 node apps/dashboard/server.mjs` (DASH_PORT first), or name the profile script that starts it.
- [Source assert robustness] The cut regex `/^function initMergedCard\(operations\) \{[\s\S]*?\n\}$/m` stops at the first line that is only `}`. The body of `initMergedCard` today is not indented (`merged-card.js:4-24`). If step 4 is written as an unindented `if (globalThis.matchMedia) {` block whose `}` is alone at column 0, the cut ends there. It still holds both needles when `matchMedia(MERGED_NARROW)` and `addEventListener('change'` sit on the line before that `}`. — Suggestion: in step 4, ask for the listener as one statement that ends in `});` (the style of lines 4–10), so the cut always reaches the real end of the function.
- [Edge: old browsers] `MediaQueryList.addEventListener` is missing in Safari before 14 (it has only `addListener`). The guard `globalThis.matchMedia` does not catch that, and the throw would stop `initMergedCard` after the resize listener. Shipyard's WKWebView is modern, so the risk is low. — Suggestion: guard with `mq.addEventListener` as well, or accept it and say so.

### Checks done (no finding)

- Step 5 CSS: `#mergedcard { … right:calc(var(--chatw, 0px) + 16px) … }` is at `merged.css:2` and `#mergedcard .mcmin:hover { color:var(--fg); }` is at `merged.css:15`. A media rule adds no specificity, so `@media (max-width:600px) { #mergedcard { right:16px; } }` after line 15 (same specificity 1,0,0, later in the file) wins. No other file sets `right` on `#mergedcard` (grep over the page CSS: only `cards.css:17` touches `#mergedcard pre.bad`, colour only). `placeMergedCard()` (`merged-card.js:93`) sets inline `left`, `top` and `right:auto`, and an inline style beats any rule in a stylesheet that is not `!important`. `merged.css` has no `!important`. So a dragged card keeps its clamped place. At 390 px the width `min(340px, calc(100vw - 32px))` = 340 px with `right:16px` fits inside the window.
- Behaviour test, run in my head against `merged-card.js`:
  - At import the top level reads `localStorage` inside `try` (`:40`, `:87`). In Node 24 that throws (no `--experimental-webstorage`), the catch takes it, and `mergedPos` stays `null`. The module is already imported as `merged` (`chat-pr-checklist-modules.test.mjs:12`). `esc` is imported at `:4`.
  - `initMergedCard(ctx)` calls `document.addEventListener('click', …)` (stubbed, recorded), `ctx.byId('mergedcard')?.addEventListener('pointerdown', …)` (the fake M has it) and `window.addEventListener('resize', …)` (stubbed). The new step-4 listener calls the `matchMedia` stub, which records the change fn.
  - Step 1: `mergedCardShows` is true (merged one hour ago). `canClean` is falsy (`hasPipeline` is unset). `small` is true, a new sig is stored, then `M.hidden = true`. Without step 2, `small` is false and the card paints `M.hidden = false`, so the step fails. `placeMergedCard` returns at once (`mergedPos` is null), and `byId('mcMin')` gives null, so `?.` is safe.
  - Step 2: the change fn → `find('acme/narrow-a')` → paint with small = false. The sig differs, so `innerHTML` gets `✓ PR #7 is merged` and `hidden` becomes false. Without step 4 no change fn is recorded, so calling it throws and the test fails.
  - Step 3: small = true, the sig differs, the card hides.
  - Step 4: the click → `closest()` gives the fake button → `mergedSmall.delete`, `mergedOpened.add`, `find`, paint → small = false → shown. Without step 3, small stays true. The guard `sig === sig && !M.hidden` does not return (M is hidden), so the card stays hidden and the step fails.
  - Step 5: `selected = null` → `paintMergedCard(null)` → `mergedCardShows(null)` is false → hidden.
  - The fake ctx gives everything the paint path reads (`byId`, `esc`, `projLook`, `tabTitle`; `escA` is only used when `canClean` is true). No later test in the file reads the module-level `ctx` of `merged-card.js` (grep: only `mergedCardShows` tests). The key `acme/narrow-a` is used nowhere else.
- Source asserts: `moduleSrc` is the module with `ctx.` and `export ` removed (`dashboard-page-layout.test.mjs:135`). The asserted strings have no `ctx.`, and the cut regex matches `function initMergedCard(operations) {` after `export ` is removed. Today it ends at `merged-card.js:25` (lines 10 and 23 are `});`, not a bare `}`). Each assert fails without its step. The existing assert `if (small) { M.hidden = true; return; }` (`:150`) stays true.
- Wiring: `prOperations` (`main.js:692-729`) has `byId`, `find`, `selected` (getter), `esc`, `escA`, `projLook` and `tabTitle`. `initMergedCard(prOperations)` is at `main.js:734`. `merged-card.js` is a page file of the `pr` entry (`features/index.mjs:34`). No new wiring is needed.
- Callers of `paintMergedCard(null)`: `plan-detail.js:17` and `checklist/panel.js:37` (which sets `selected = null` at `:25`), as the plan states. The change listener then paints nothing when no plan is open.
- Docs: the paragraph at `docs/plans-dashboard.md:328` has "**🧹 Clean up worktree and branch**". The card label is `🧹 Clean up` (`merged-card.js:76`). Step 8 is correct.
- 600 px references: `activity-bar.js:39`, `base.css:92`, `review.css:75`, `chat/panel.css:2` (`min-width:320px`) and `chat/panel.js:7` (`--chatw`) are all as stated.
- How to verify: both commands are the AGENTS.md "Test (one file)" row and are allowed by `Bash(node .claude/scripts/check-slot.mjs *)` (`.claude/settings.json:38`, and `auto-pipeline.sh:81`). No deny rule matches them. Both fail when the steps are missing (see above).
- Round-1 fixes F1–F3 and F5–F10: they landed and are correct. F4 did not (see Blocking).

### Edge cases the plan should address

- The old-app dashboard must never use the real service port 4899. When a free port is chosen, the new and old test dashboards must not get the same port. — Without this, the run either compares against the real dashboard or stops it.
- A Safari or WebKit build without `MediaQueryList.addEventListener`. — If it is missing, `initMergedCard` throws after the resize listener (low risk in Shipyard).

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoint: N/A)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [ ] Never stop processes by name respected (the browser test starts and stops "by its PID" a dashboard on the real service port 4899)
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run

```
Update the plan at .plans/20261212-142534-merged-card-narrow-window.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In ## Browser test, "Old app" and "What to compare": stop using http://127.0.0.1:4899 for the old code. 4899 is the real dashboard service. Run the old code as a second test dashboard on its own free port (not 4899, not the new code's port), started from a checkout of the old code (for example the main checkout during a worktree run), under the same throwaway HOME, checked with the same project-root check, and stopped by the PID that its start gave. Add one sentence: the real service on 4899 is never started, stopped or written to. Say how that start command matches an allow rule (Bash(DASH_PORT=* node apps/dashboard/server.mjs*) in RUN_EXTRA_ALLOW), or name the browser-usability-test profile step that starts it. (evidence: scripts/launchd/com.plans-dashboard.plist.template:36, apps/dashboard/server.mjs:70 and :708, .claude/skills/skill-3-test/SKILL.md:107, .claude/scripts/auto-pipeline.sh:81)

SHOULD FIX:
1. In the behaviour test, restore a global that did not exist before with delete globalThis.<name>, not by assigning undefined back (window and matchMedia do not exist in Node). (evidence: node --version v24.21.0; chat-pr-checklist-modules.test.mjs:137-153 pattern)
2. In ## Browser test, "Account and data", write the test dashboard command with DASH_PORT first (DASH_PORT=<port> HOME=<dir> DASH_NO_OPEN=1 DASH_WATCH_MS=0 node apps/dashboard/server.mjs), so that it matches the run's allow rule. (evidence: .claude/scripts/auto-pipeline.sh:81)
3. In step 4, ask for the change listener as one statement that ends in "});" (as merged-card.js:4-10 does), so the source-assert cut /^function initMergedCard\(operations\) \{[\s\S]*?\n\}$/m always reaches the real end of the function. (evidence: merged-card.js:2-25, the body is not indented)

ADD THESE EDGE CASES:
- The old and new test dashboards each get their own free port, and neither uses 4899.
- A WebKit build without MediaQueryList.addEventListener: guard it, or say that the risk is accepted.

Do not change anything the validation did not flag.
```
