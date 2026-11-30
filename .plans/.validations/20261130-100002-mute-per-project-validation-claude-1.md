**Validation round:** 1

## Plan validation: 20261130-100002-mute-per-project.md

**Verdict:** APPROVE WITH CHANGES

TLDR: The plan fits the parent plan (step 2, decision 3A), and nearly every symbol it names exists as it says. One planned test cannot pass: it expects a `notifyMac(` match on the definition line, and the definition has none. The plan also names a `[data-pull]` (📥) header button that commit a4248cb removed from `main`. The other findings are small edge cases and doc lines to keep in step.

### Blocking issues

1. [Tests / Discrepancy] The "server callers" page test counts wrong, so it fails on a correct build. The plan says "count of `notifyMac(` minus 1 equals count of `notifyMac(proj,`" (plan line 137). The definition is `const notifyMac = ({ title, subtitle, message }, query) => {` (apps/dashboard/server.mjs:2343). It has `notifyMac = (`, not `notifyMac(`, so it does not count. `grep -n "notifyMac(" apps/dashboard/server.mjs` gives exactly 3 lines today, all of them callers (server.mjs:2598, 2698, 2712), and so does PR #21's branch (`git grep -c` gives 3). After step 4 the count is 3 `notifyMac(` and 3 `notifyMac(proj,`, and 3 − 1 ≠ 3, so the assertion fails. Fix: assert that the count of `notifyMac(` equals the count of `notifyMac(proj,` and is at least 3. Or match `/notifyMac\((?!proj,)/g` and expect no match. Also check that the definition reads `const notifyMac = (proj, {`.

### Non-blocking concerns (should fix)

2. [Discrepancy] `[data-pull]` and the 📥 button are not on `main`. Commit a4248cb ("keep the chat on its session until a copy is continued") removed them (`git log -S "data-pull"`). `grep -n "data-pull" apps/dashboard/page/app.js` finds nothing, and the header now has only ⚡ `[data-suggest]` (app.js:677), VS Code `[data-vscode]` (app.js:679, listener at app.js:738-742) and the bootstrap buttons. The plan names `[data-pull]` at plan lines 68, 92 and 114, and lists 📥 as a sibling in the Browser test (line 156). Fix: anchor step 9, the Wiring row and the mirror on the `[data-vscode]` listener (it also calls `e.stopPropagation()`), and drop 📥 from the Browser test siblings.
3. [Wiring] The `#scopemenu` click listener is a plain function today: `byId('scopemenu').addEventListener('click', (e) => {` (app.js:6593). Step 8 uses `await saveMute(...)` and `await refresh()` inside it. Say in step 8 that the listener becomes `async`. Also say that the bell branch returns before the `[data-scope]` branch. The bell is a sibling of the row button, so `closest('[data-scope]')` gives null for it, and the listener must not call `hidePopover()` for a bell.
4. [Edge / claim] "it shows 🔕 at once after the save" (plan line 166) does not always hold. `refresh()` returns at once while a tick runs (`if (ticking) return;`, app.js:4685-4689). `refreshOnce()` also skips the repaint, including the `drawScopeMenu()` call at app.js:4756, while the user has a text selection (`selectionLive()`, app.js:157 and app.js:4713). The bell then stays disabled until the next tick. Say this in step 8 and in the Browser test ("at once, or at the next tick"), or redraw the menu from the saved answer.
5. [Edge / race] `saveMute()` copies `saveGroups()`: it reads the whole registry, changes it and posts it back (app.js:6245-6250). Two bell clicks in a row (two rows, or a browser and Shipyard at the same time) can each read the registry before the other saves, and then the second save brings back the old value of the first. Step 8 disables only the clicked bell. Fix: disable every bell (or the whole `.scoperows`) while a save is on its way, and list the cross-window case as a known edge next to the Settings edge (plan line 31).
6. [Edge] A failed `fetch` (the server is down during `npm run restart`) rejects in `saveMute()`. Step 8 handles only `!r.ok`, so the bell stays disabled and the error is not handled. Wrap the call in `try/catch` and show the same `alert('⚠️ …')`, as the conductor switch on PR #21 does.
7. [Edge / decision coverage] The triage notification goes out once per repo, through its first grouped project (`triageReader(p, projects)`, server.mjs:2737, and `notifyMac` at server.mjs:2598). With the guard in `notifyMac`, a muted reader project also silences the triage notices of the other, unmuted repos of its group for that GitHub repo. Add a sentence to "Decisions taken for the owner" (accept it, or pass the group's first unmuted project), and add one assertion or a doc line.
8. [Docs / rules] These lines will be partly wrong after the change, and the plan does not update them:
   - docs/plans-dashboard.md:171: "The tab icon and the alerts still count every project, so you miss nothing."
   - apps/dashboard/AGENTS.md: "Alerts, the tab icon (`setMood`) and the ⌘K palette read every project on purpose."
   Each needs a short "(a muted project gives no alert)". The plan relies on the AGENTS.md rule (plan line 30), so state there how mute fits it.
9. [Parent / roadmap sync] Item 2 of the parent plan still says "**Mute per project** — not written yet" (.plans/20261129-154259-project-picker-parent.md:22). docs/roadmap.md:41 says "1 the picker … is planned, 2 the mute per project is not written yet". Phase 1 is in `.plans/done/`. Add a step that writes this plan's path into both, and marks phase 1 as done.
10. [Tests] The first watcher test (plan line 128) posts `mu-a`, `mu-b` and `mu-c` but does not say how their roots are made. The mirror makes them with `makeRepo(...)` (watcher.test.mjs:1112-1114). Name `makeRepo('mu-a')` and the others, so the roots exist and the test does not depend on the "root does not exist" warning path. Also name the restore: `const oldText = readFileSync(regFile(), 'utf8')` and `finally { writeFileSync(regFile(), oldText) }`, as at watcher.test.mjs:1111 and 1142.
11. [Tests] The second watcher test leaves out the `RUNNING` report that its mirror writes before `register` (watcher.test.mjs:571-574). Without it, the first tick sees no run, and the needs-you event comes from the "new slug" path (`previous: null`, watch.test.mjs:136). That still notifies on `main`, but it is a silent change from the mirror. Write `report(root, 'a', 'RUNNING')` first, and wait with `until(() => watchJson('mu-web')?.outcomes, …)`, as the mirror does. For the unmute, change the entry in one `writeFileSync` (as watcher.test.mjs:1656 does), not in `unregister` + `register`. Two writes leave a short window in which a tick sees no `mu-web` at all.

### Nits

12. Step 7: from a focused bell, Arrow Down goes to the first row, because `rows.indexOf(bell)` is −1 (app.js:6601-6606). Say so in the Browser test, or make the arrow keys start from the bell's row.
13. Plan line 61 lists the "Merged, but not pulled" call (app.js:2166). The `alertUser()` guard also covers it, because it goes through `alertUser`. Say that this alert is muted too, so the docs line "the page gives no alert for it" is complete.
14. `Waits for`: `claude-config plan 20261130-100001-watcher-lane-followups merged`. That plan is not in `.plans/` yet (expected, see the briefing). Until it exists, the watcher reports this line as an error that the owner must fix (watcher.test.mjs:389 "plan … merged with a slug that has no plan file and no PR"), and sends one notification. Push both plans together.

### Verified (no finding)

- `resolveProject()` (server.mjs:198-226) has `group:` at line 208. `cleanEntry()` (server.mjs:959-990) has the `group` lines at 973-975. `fullState()` pushes `group: proj.group` at server.mjs:653.
- `notifyMac` is used only in apps/dashboard/server.mjs (searched `apps/`, `scripts/`, `test/` and `docs/`). PR #21 adds no caller. The `note` closure at server.mjs:2698 has `proj` in scope, and so do the calls at 2598 and 2712.
- The watcher reads `allProjects()` on every tick (server.mjs:2730), so a registry change reaches `proj.mute` at the next tick.
- ⚙ Settings keeps unknown fields: `rows = reg.map((e) => ({ ...e, _orig: e.name }))` (app.js:3775). So a Settings save keeps `mute` once `cleanEntry` keeps it. `addProject()` (server.mjs:1385) builds a new entry with no `mute`, which is correct for a new project.
- `POST /api/registry` (server.mjs:4309-4323) runs every entry through `cleanEntry`, as the plan says.
- `find(key)` (app.js:200) covers plans, worktrees and upgrade chats, and each item has `project` (app.js:4732-4750). `checkAlerts()` updates `wasBusy` after each `alertUser` call (app.js:4666), which supports the claim in step 10.
- `pageBlock` (dashboard.test.mjs:345), the project-scope test (dashboard.test.mjs:409-414), `readFileSync(SCRIPT, 'utf8')` (dashboard.test.mjs:2632), and the watcher helpers `notes`, `register`, `unregister`, `post`, `makeRepo`, `report`, `ticks` and `regFile` (watcher.test.mjs:131-183) all exist as named.
- The `.scopemenu` CSS rules (app.css:69-83) and `.phead .pbtn` (app.css:142) exist. `--sel` is defined (app.css:7, 14).
- The docs sections **The registry** (docs/plans-dashboard.md:81), **Project picker** (:167) and **Alerts** (:284) exist.
- `node .claude/scripts/changelog-validate.mjs --base origin/main` is a real command (changelog.d/AGENTS.md:8, `.claude/settings.json` allow list).

### Edge cases the plan should address

- Two bell clicks in a row, or a bell click in the browser and one in Shipyard at the same time: the second save can bring back the old value of the first (finding 5).
- The server is down during a bell click: the fetch rejects (finding 6).
- A muted triage-reader project silences the triage notices of its group's other repos (finding 7).
- A `refresh()` that does nothing because a tick runs, or because the user has a text selection: the bell shows the old state for one tick (finding 4).
- A registry entry of a project that is gone, or a group with one repo: `muteNames` gives `[]` or a list of one. The planned unit tests cover the `[]` and group cases. Add a group with one repo.

### Checklist

- [ ] All referenced files, lines, sections and symbols exist as stated (`[data-pull]` and 📥 are gone; the notifyMac count is wrong)
- [x] Reference implementation mirrored, deviations justified (the notifyMac signature deviation is stated)
- [x] Breaking changes for changed symbols listed (consumer search done: 3 callers, all in server.mjs)
- [ ] Wiring & registration matches the code (the `[data-pull]` anchor; the click listener must become async)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (no new endpoint; the access checks are unchanged and already tested)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (the planned caller-count test fails on a correct build)
- [ ] Docs: current state only respected (docs/plans-dashboard.md:171 and apps/dashboard/AGENTS.md need a mute note)
- [x] Contracts respected (no shared contract source)
- [x] "How to verify" commands are real and can fail

```
Update the plan at .plans/20261130-100002-mute-per-project.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Fix the "server callers" test in Tests → Unit tests. The definition `const notifyMac = ({ … }, query) => {` has no "notifyMac(" text. Today grep finds exactly 3 "notifyMac(" lines, all of them callers. Assert that the count of "notifyMac(" equals the count of "notifyMac(proj," and is at least 3, or that /notifyMac\((?!proj,)/ has no match. Also check that the definition reads "const notifyMac = (proj, {". (evidence: apps/dashboard/server.mjs:2343, 2598, 2698, 2712)

SHOULD FIX:
1. Replace every "[data-pull]" anchor (Reference implementation mirror, Wiring row, step 9) with the "[data-vscode]" listener, and drop 📥 from the Browser test siblings. Commit a4248cb removed the pull button from main. (evidence: apps/dashboard/page/app.js:677-680, 738-742)
2. In step 8, say that the #scopemenu click listener becomes async, and that the bell branch returns before the [data-scope] branch, with no hidePopover(). (evidence: apps/dashboard/page/app.js:6593-6598)
3. In step 8 and the Browser test, say that the bell can show its new state only at the next tick. refresh() returns while a tick runs, and refreshOnce() skips the repaint while the user has a text selection. (evidence: apps/dashboard/page/app.js:4685-4689, 4713, 4756)
4. While a mute save is on its way, disable every bell (or the whole .scoperows). List the case of two windows (a browser and Shipyard) as a known edge next to the Settings edge. (evidence: apps/dashboard/page/app.js:6245-6250)
5. Wrap the saveMute() call of the bell and of the sidebar 🔕 in try/catch, and show the same ⚠️ alert when the fetch fails.
6. Add a decision for triage notifications. They go out once per repo, through the first grouped project. A muted reader project also silences the triage notices of its unmuted group siblings. Accept this and document it, or pick the first unmuted project. (evidence: apps/dashboard/server.mjs:2598, 2737)
7. Add steps that update docs/plans-dashboard.md:171 ("the alerts still count every project") and the apps/dashboard/AGENTS.md rule "Alerts … read every project on purpose", so that both say that a muted project gives no alert.
8. Add a step that writes this plan's path into item 2 of .plans/20261129-154259-project-picker-parent.md (line 22, "not written yet") and into docs/roadmap.md:41, and marks phase 1 as done there.
9. In the first watcher test, create the roots with makeRepo('mu-a'), makeRepo('mu-b') and makeRepo('mu-c'), and name the oldText/finally restore of regFile(). (evidence: apps/dashboard/test/watcher.test.mjs:1111-1114, 1142)
10. In the second watcher test, write report(root, 'a', 'RUNNING') before register, as the mirror does, and wait on watchJson('mu-web')?.outcomes. Do the unmute in one writeFileSync of the registry, not in unregister + register. (evidence: apps/dashboard/test/watcher.test.mjs:571-574, 1656)

ADD THESE EDGE CASES:
- Two bell clicks in a row, or a bell click in the browser and one in Shipyard at the same time: the second save can bring back the old value of the first.
- The server is down during a bell click: the fetch rejects.
- A muted triage-reader project silences the triage notices of the other repos of its group.
- A group with one repo: the group bell and the project bell show the same state.
- Arrow Down from a focused bell goes to the first row.

Do not change anything the validation did not flag.
```
