**Validation round:** 3

## Plan validation: 20261211-172344-dashboard-icon-bar.md

**Verdict:** APPROVE WITH CHANGES

All round 2 fixes are in the plan, they agree with each other across its sections, and they match the source. There are no blocking findings. Four small non-blocking points follow.

### Round 2 fixes: re-check

- **D1 re-check after `showDashboard()` (F2):** D1 (line 33), step 2 (line 119) and the browser rows (lines 175-176) agree. Source: `router.js:33-38` `showDashboard()` pushes `/dashboard` + `routerState.dashSearch` and calls `ctx.readUrl(true)`, which sets `boardOn = q.get('view') === 'board'` and `prTab[selected] = q.get('tab')` (`app.js:443-445`), then `ctx.applyView()` and `ctx.renderDetail(true)`. `renderDetail()` (`app.js:470-505`) reaches `renderPrTab()` / `renderLocalTab()` with no `await` before them. Both set `body.review` and bind `#rback` before their first `await` (`selected-lines.js:123,133` and `167,180`). So a `blockedNow()` check right after `showDashboard()` sees the Board or Files changed at once. Correct.
- **Narrow `closest()` rule (F7):** step 2 (line 121) and the unit page check (line 147) agree. Source: the row handler `plans.js:457-468` calls `renderList()`, which replaces `#side` innerHTML (`plans.js:304`). The `#side` element itself stays (`page.html:43`), so a bubbling listener on it still runs. The event path is fixed when the event starts, and `closest()` on the detached target still finds its `.item` ancestor. Correct.
- **`.actbtn #chatsN` (F3):** step 3 (line 123). `palette.css:28` has `#chatsN { margin-left:4px; padding:0 5px; … }`, and `styles.mjs` loads it at line 25, after `base.css` (line 5). The selector `.actbtn #chatsN` (one id and one class) wins over `#chatsN`. `drawChatsBtn()` (`top-menu.js:9-11`) sets `className = 'chip …'` and does not touch the id. Correct.
- **`base.css` comment (F4):** step 5 (line 125) matches the text "one header row of Shipyard: Ship | Stats, the ⋯ menu, …" at `base.css:47`. The removed rules are at `base.css:31-46`. Correct.
- **`openNewSession` removed from `initTopMenu` (F5):** step 6 (line 126). Today `top-menu.js:74` destructures it, and line 83 is its only use there. In `app.js` it stays in use at lines 2491 (palette action), 2653 (the New chat row), 2693 (⌃N), 2718 (`newHook`) and 3053 (the sheet choices). It is a function declaration (`app.js:3015`). No test reads the `initTopMenu(` call (grep in `apps/dashboard/test`, `apps/plans-mac/test` and `test/`). Nothing breaks.
- **`showSideBar()` after the `setPage` line (F1):** step 8 (line 128). `tour.js:30` is `setPage('dashboard'); syncUrl();   // …`. The test regex `^function startTour\(\) \{\n  setPage\('dashboard'\); syncUrl\(\);` (`dashboard-insights.test.mjs:347`) matches only the start of the line. A call on the next line keeps it green. Correct.
- **Changelog `both` (F10):** step 16 (line 136) agrees with `changelog.d/README.md:44` (`both` for "a new or changed screen") and `:34` (a `customer` `en` text is required with `both`), and with `changelog.d/AGENTS.md:6,8`. `.claude/scripts/changelog-validate.mjs` exists. Its allow rule is `.claude/settings.json:47`. Correct.
- **How to verify additions (F6):** `dashboard-state.test.mjs` and `dashboard-header.test.mjs` both exist. `Bash(node --test*)` is at `.claude/settings.json:39`, and `Bash(node .claude/scripts/check-slot.mjs *)` is at `:36`. No deny rule matches (`settings.json:53-67`).
- **Test dashboard ownership (F11):** Browser test line 183 follows `apps/dashboard/AGENTS.md` "A test dashboard proves it is its own before it writes". The start command has its rule in `RUN_EXTRA_ALLOW` (`auto-pipeline.sh:76`, `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)`).
- **Decision order (F8):** D1 to D8 are in order (lines 33-40).

### Other checks done

- `dashboard-insights.test.mjs:284-286, 313-314, 369-373` (the `home` block, the `.pagetab` CSS, the `home` handler, `plainClick` in `top-menu.js`) are all covered by step 12. `dashboard-state.test.mjs:124` is covered by step 12. `dashboard-sessions-page.test.mjs:151,213` are covered by step 13. No test reads the "No chats yet. Press ＋" text (step 7).
- `build.test.mjs:124-129` (the hook list, "seventeen") and `:151` (`b: 'toggleBoard()'`) are covered by step 10. `main.swift:622,686` match step 9.
- `dashboard-header.test.mjs:124-126` reads `.hdl` only for Code and the picker, so it stays green. The header stays above `.wrap`, so `alignHeaderSwitch()` (`top-menu.js:27-37`) still measures against `aside`'s right edge.
- No page code binds `KeyB` (grep in `apps/dashboard/page`). The global handler runs in the capture phase (`app.js:2677-2678`), so ⌘B also works in text boxes, as ⌘K does.
- `nativeMenu` (`app.js:2722`) and `openSettings` (imported at `app.js:25`) exist. `leaveBoard` is a function declaration (`app.js:2809`).

### Blocking issues

None.

### Non-blocking concerns

- [Edge case / layout] At 600 px or less, `base.css:113` limits the list with `aside { max-width:calc(100vw - 80px); }`. The 48 px icon bar is not in that limit. At 390 px with the list shown, the result is a 310 px list plus a 48 px bar, so the plan area is 32 px wide (today it is 80 px). The list starts hidden and hides when you tap a plan, so this is only cosmetic. Suggestion: in `activity-bar.css`, add a narrow rule `aside { max-width:calc(100vw - 80px - 48px * var(--fs)); }`, or name the 390 px "list shown" state in the browser test.
- [Tests] The round 2 fix F2 (check the view again after `showDashboard()`) has no node check. The unit page checks (line 147) do not assert that `toggleSideBar()` calls `blockedNow()` again after `showDashboard()`. If an implementer leaves out that call, the node tests stay green, and only the browser test rows at lines 175-176 catch it. Suggestion: add a text check on `toggleSideBar` in `activity-bar.js`: `showDashboard()` comes before a second `blockedNow()` call.
- [Workflow] The parent plan `.plans/20261211-172343-dashboard-navigation-parent.md` is untracked, and the `docs/roadmap.md:48` line is not committed in the main checkout (git status: `??` and ` M`). The run worktree starts from `origin/main`. So the plan's `- **Parent**:` link and step 15 (which marks plan 1 as built on that roadmap line) need both files on `main` together with the plan. Push them in the same `dash push`.
- [Layout] `panel-frame.css:5` gives `.wrap` the padding `0 6px 6px`. The icon bar, as the first child of `.wrap`, therefore sits 6 px in from the window edge, not on it as in VS Code. The browser test will show it. Either accept it or set a negative left margin on `.actbar`.

### Edge cases the plan should address

- A window that grows past 600 px (or a tablet that turns) while the narrow start hid the list: the list stays hidden until 🗂 or ⌘B. The next toggle then saves the wide choice, which is acceptable, but the plan should say so in D2.
- A double-click on a row to keep its tab at 390 px: the first tap hides the list, so the double-click cannot happen on a phone. This is acceptable, but the docs line on narrow windows could say it.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoint; N/A)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run

```
Update the plan at .plans/20261211-172344-dashboard-icon-bar.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. Add a unit page check in Tests: in activity-bar.js, toggleSideBar calls showDashboard() and then blockedNow() a second time, so a missing re-check fails a node test, not only the browser test (evidence: plan line 147; router.js:33-38; app.js:443-445).
2. Step 3: add a narrow rule to activity-bar.css that takes the icon bar width off the phone limit of the list, for example @media (max-width:600px) { aside { max-width:calc(100vw - 80px - 48px * var(--fs)); } }. Without it, the plan area is 32 px wide at 390 px while the list shows (evidence: base.css:113).
3. Push the parent plan and the docs/roadmap.md line together with this plan: both are not on main yet, and the run starts from origin/main (evidence: git status; docs/roadmap.md:48).

ADD THESE EDGE CASES:
- D2: a window that grows past 600 px while the narrow start hid the list keeps the list hidden until 🗂 or ⌘B; the next toggle saves the wide choice.
- At 390 px the first tap on a row hides the list, so a double-click to keep a tab cannot happen there.

Do not change anything the validation did not flag.
```
