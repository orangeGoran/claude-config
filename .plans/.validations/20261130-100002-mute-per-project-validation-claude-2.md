**Validation round:** 2

## Plan validation: 20261130-100002-mute-per-project.md

**Verdict:** APPROVE WITH CHANGES

The round-1 rework holds up against the source. The new `POST /api/mute`, the rule that `POST /api/registry` keeps the stored `mute`, the `notifyMac(proj, …)` guard, the triage reader rule and the page guard all match real symbols and signatures. No blocking issue. The remaining points are a keyboard focus loss, a narrow state race, and small text and test-helper details.

### Blocking issues

None.

### Non-blocking concerns

- [Edge case / a11y] Step 8 disables every `[data-mute]` button while the save runs. When the owner presses Enter on a focused bell, that bell becomes disabled, and a disabled button loses focus (it goes to `document.body`). The redraw in step 9 restores focus only when `list.contains(document.activeElement)` (`apps/dashboard/page/app.js:5962`, the `had` line of `drawScopeMenu()`), and that is false now. So focus leaves the picker after the first Enter. The browser-test step "Enter on a focused bell toggles it" passes once, but a second Enter does nothing. Fix: in `muteSave()`, save `document.activeElement?.dataset.mute` before you disable the bells, and focus the bell with that value again in `finally`, after the bells are enabled. Or mark the bells `aria-disabled` and skip the click while `muteBusy`, and do not set `disabled`.
- [Race] `refresh()` returns at once while `ticking` is true (`app.js:4739-4743`). Example: a poll `GET /api/state` starts, the bell `POST /api/mute` lands, and then the poll answers with a body that the server built before the POST. `refreshOnce()` sets `state = next` (`app.js:4778`), so the local `mute` of step 8 is lost: the bell shows 🔔 again, and `checkAlerts()` (`app.js:4811`) runs with the old state, so an alert can ring for the project that the owner just muted. The `refresh()` in `finally` is skipped because `ticking` is true, so the fix comes only at the next poll. The window is small. Fix: in `finally`, when `ticking` is true, run one more `refreshOnce()` after the current tick, or keep a short page-side map of names to mute values that `refreshOnce()` applies until the server state agrees. At a minimum, write this case down under Decisions.
- [Discrepancy] Breaking changes says "the page test of step 13 fails on any caller that passes no project". Step 13 is the CSS step; the page test is step 15 (plan lines 106, 127, 129). Fix the step number.
- [Test text] Two parts of the page test are strict about the text, and the plan should name the rules for the implementer:
  - The caller check `/notifyMac\((?!proj\b|projects\.find)/` also matches a comment that names `notifyMac()`, and a later caller that passes a project in another variable (for example `p` or `rp`). Step 6 adds a doc-comment line and a triage comment. Say in step 6 that no comment may contain the text `notifyMac(`, and that every caller names its project `proj`.
  - The `alertUser` guard regex requires the exact one-line text of step 12. That is fine, but step 12 should say "on one line, as written".
- [Test harness] The watcher harness `post()` gives only `r.json()` (`apps/dashboard/test/watcher.test.mjs:180-182`), so it cannot check the 400 status of the bad bodies, and a 403 answer is plain text (`server.mjs:4135`, `'refused: …'`), which `r.json()` cannot read. The plan says `fetch` for the 403 case only. Name a status helper for the 400 cases too: a local `postMute(data, headers)` that gives `{ status, body }`, like `openLedger` (`watcher.test.mjs:894-901`).
- [Docs wording] The docs paragraph of step 16 says "A triage notification stops only when every project on that GitHub repo is muted". The rule of step 6 and `triageReader()` (`server.mjs:1946-1951`) counts only grouped entries (`p.group`). Write "every project in a group on that GitHub repo" so that the docs match the code.
- [Docs] `docs/plans-dashboard.md:170` says "Arrow Up and Arrow Down move between the rows, Enter picks". With the bells, Tab also reaches a bell, and Enter on a bell mutes it. Add one sentence about this to the step 16 paragraph, so that the keyboard text is complete.

### Edge cases the plan should address

- Keyboard: a second Enter on the same bell after the first save (focus loss, see above).
- A poll `GET /api/state` that was in flight during the mute save, and that brings back the old state (see above).
- A rename in ⚙ Settings: step 4 looks up `e._orig || e.name`. The Settings rows carry `_orig` (`app.js:3829`), and `saveGroups()` posts rows without `_orig`, so it falls back to `name` (`app.js:6300-6303`). That is correct. Add one rename case to the first watcher test: a muted entry posted with a new `name` and the old `_orig` keeps `mute`.

### Checked and correct (no action)

- `resolveProject()` (`server.mjs:198-226`), `fullState()` with `group: proj.group` (`server.mjs:653`), `saveLaunchers()` (`server.mjs:946-956`), `cleanEntry()` reads no `mute` (`server.mjs:959-989`), `loadRegistry()` / `saveRegistry()` are synchronous (`server.mjs:177-182`), `body(req)` and `safeName` (`server.mjs:4122-4128`), the POST block with `/api/registry` and `/api/launchers` (`server.mjs:4295-4330`), and `crossSiteReason()` runs before every route (`server.mjs:4134-4135`).
- `notifyMac` has exactly 3 callers and a `const notifyMac = (` definition (`server.mjs:2343, 2598, 2698, 2712`). No other file calls it. PR #21 adds no `notifyMac`, `alertUser`, `/api/registry`, `cleanEntry` or `resolveProject` change (`git diff -G` gives no hunk), and `conductor.mjs` / `dash.mjs` on that branch have no "notif" text. The sibling plan 20261130-100001 now exists and adds no `notifyMac` caller.
- The triage step 1b uses `projects` from `allProjects()` (resolved entries, `server.mjs:2730, 2745`), so `p.mute` is available in the `projects.find(…)` of step 6. The title keeps the name of the reader, so `triNotes('mt-dup-a', 6)` in the third test is correct.
- `alertUser(title, body, key, …)` takes `key` as its third parameter (`app.js:4695`), and `find(key)` gives items that have `project` (`app.js:200`, `4786-4804`). The guard sits before `ringsHere`, and `wasBusy` is still updated after the call (`app.js:4720`).
- `drawScopeMenu()`, the `#scopemenu` click and keydown listeners, `card()` with `[data-vscode]`, `saveGroups()`, `answer()`, `selectionLive()` and the `.scopemenu` CSS rules all exist as described. No test or other file queries `.scoperow` or the row structure, so the `.scopeline` wrapper breaks nothing.
- The watcher harness helpers (`register`, `unregister`, `registry`, `regFile`, `makeRepo`, `report`, `events`, `ofType`, `ticks`, `setIssues`, `issue`, `triNotes`, `git`, `watchJson`, `notes`) and the fake notifier (`DASH_NOTIFIER`, `NOTIFY_LOG`) exist. `pageBlock` and `SCRIPT` exist in `dashboard.test.mjs` (lines 17, 345).
- Shipyard sends server notifications through the notifier of `notifyMac()` (`apps/plans-mac/src/main.swift:107`), so the guard covers Shipyard too. No other program writes the registry (scout, insights and plan-lanes only read it).
- `.claude/scripts/changelog-validate.mjs` exists; `changelog.d/` uses `<date>-<slug>.yaml`.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated (one wrong step number: "step 13")
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no sign-in; 403 cross-site; an unknown name is 400)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail

```
Update the plan at .plans/20261130-100002-mute-per-project.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
(none)

SHOULD FIX:
1. In step 8, keep keyboard focus on the bell. Before you disable the bells, save document.activeElement?.dataset.mute. In finally, after you enable the bells again, focus the bell with that value. Or use aria-disabled and skip the click while muteBusy, and do not set disabled. (evidence: apps/dashboard/page/app.js:5962 restores focus only when the focused element is inside the list)
2. In step 8, handle a poll that was in flight during the save. refresh() returns at once while ticking (app.js:4739-4743), and refreshOnce() can apply a state that the server built before the POST (app.js:4778, 4811). Run one more refreshOnce() after the current tick, or keep the local mute values until the server state agrees. Else write the case down under Decisions. (evidence: app.js:4739-4743, 4778, 4811)
3. In Breaking changes, change "the page test of step 13" to "the page test of step 15". (evidence: plan lines 106, 127, 129)
4. In step 6, say that no comment may contain the text "notifyMac(", and that every caller passes its project as proj (or as projects.find(...)). The page-test regex /notifyMac\((?!proj\b|projects\.find)/ fails otherwise. In step 12, say that the guard is one line, as written. (evidence: plan lines 118, 126, 148, 150)
5. In Tests, name a status helper for POST /api/mute that gives { status, body }, like openLedger, for the 400 and 403 cases. The harness post() reads only r.json(), and the 403 body is plain text. (evidence: apps/dashboard/test/watcher.test.mjs:180-182, 894-901; apps/dashboard/server.mjs:4135)
6. In step 16, change "every project on that GitHub repo" to "every project in a group on that GitHub repo", and add one sentence about the keyboard: Tab reaches a bell, and Enter on a bell mutes or unmutes. (evidence: apps/dashboard/server.mjs:1946-1951; docs/plans-dashboard.md:170)

ADD THESE EDGE CASES:
- A second Enter on the same bell after the first save keeps working (focus stays on the bell).
- A poll /api/state that was in flight during a mute save does not bring back 🔔, and does not ring for the muted project.
- A ⚙ Settings rename of a muted entry (a new name, the old _orig) keeps mute: add it to the first watcher test.

Do not change anything the validation did not flag.
```
