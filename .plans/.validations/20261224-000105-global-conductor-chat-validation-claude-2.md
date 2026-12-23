**Validation round:** 2

## Plan validation: 20261224-000105-global-conductor-chat.md

**Verdict:** NEEDS REWORK

The rework is small: one fail-open case in the security hook, and one test that the plan does not list. The structure of the plan is sound.

### Blocking issues

- [Security, fail-open hook] The guard's script part does nothing when the repo path has a space or another character that a URL encodes — `apps/dashboard/lead-guard.mjs:58`: `if (import.meta.url === 'file://' + realpathSync(process.argv[1] || ''))`; step 2 (plan line 154) copies this script part — `import.meta.url` is percent-encoded (`file:///Users/ana/My%20Code/...`) and the right side is not. So for such a path the check is false, the script prints nothing and exits 0. `|| exit 2` does not catch exit 0, and the hook allows every command. An allow rule of the user settings, or Auto mode, can then run `dash launch`. This breaks plan line 42 ("A hook that cannot start or fails refuses too"). The hook-command test at plan line 230 runs from the plain repo path and does not find it. (Read from the code and from known Node behaviour; not executed. The test below would prove it.) — Compare with `pathToFileURL(realpathSync(process.argv[1])).href`, and add a test that runs the hook command from a folder with a space in its path and expects a refusal of `launch`. `lead-guard.mjs` has the same defect: fix it in the same step, or report it as an open item.
- [Breaking changes] Step 10 changes lines that a test pins as source text, and the plan does not list that test — `apps/dashboard/test/dashboard-notifications.test.mjs:29` pins the `const extra = full && ASK_BUTTONS.has(tool) && !proj.isGroup && !proj.isLead ? ['-askProject'` line, and `:31` pins the `const query = proj.isGroup || proj.isLead ? ...` line of `noteAsk()` (`apps/dashboard/features/watcher/watcher-notify.mjs:204` and `:207`) — the direct edit for `isAll` (no buttons, empty query) makes both regular expressions fail, so the full suite fails, and none of the scoped commands (plan lines 282-298) shows it — Add the test file to Affected files, to step 10 and to Tests, name it under Breaking changes, and add its command to How to verify.

### Non-blocking concerns

- [Discrepancy] Step 18 (plan line 191) says that `all: false` in `modelNow()` also covers Control+Shift+A — `apps/dashboard/page/js/shell/keys.js:25` calls `chatsModel()` directly, so it keeps the default `all: true`. At 600 px or less, the key can pick the All groups row, and the dock is hidden there — Pass the option in `keys.js` too, and add `keys.js` and `test/dashboard-keys.test.mjs` to the plan.
- [Discrepancy] Step 17 (plan line 189) says that each way to open a conductor or a lead chat leaves All groups — "Ask the conductor to plan" in `apps/dashboard/features/sprints/sprint-share.js:363-371` sets `ctx.ckChat = null` and calls `renderChecklist(true)`, without `pickGroup()` or `pickLead`. The message goes to the conductor, but the dock stays on All groups — Set `dock.all` to false there, and add the file and a test.
- [Discrepancy] The browser table (plan line 273) says that the checklist tab shows the conductor of its group — a click on a checklist tab that is already open sets `ctx.checkGroup` directly (`apps/dashboard/features/plans/plan-detail.js:28`, `apps/dashboard/page/js/shell/panes.js:193`) and does not call `pickGroup()`, so `dock.all` stays true — Reset it on the owner's click only. The same draw code also runs on state ticks, and a reset there would close All groups by itself.
- [Hardening, optional] A user setting `disableAllHooks: true` could turn the guard off, because the user settings load too (plan line 31) — not verified: how Claude Code merges this key with `--settings` — Check it in the run's live test, or set `disableAllHooks: false` in the `--settings` JSON.
- [Docs, optional] The Stats text of `docs/plans-dashboard.md` (lines 666-667) lists the chat kinds — Add the new kind there.

### Edge cases the plan should address

- The repo path has a space or a non-ASCII character, tested through the hook script and not only through `dashPrefix()` — the guard is off there without a message.
- Control+Shift+A at 600 px or less while the All groups chat waits for the owner — the key seems to do nothing.
- A click on an already open checklist tab while the dock shows All groups — the owner sees the wrong chat for that group.
- "Ask the conductor to plan" while the dock shows All groups — the owner does not see the conductor's reply.
- A state tick redraws the checklist while All groups is open — All groups must stay open.

### Checklist

- [ ] All referenced files, lines, sections and symbols exist as stated (they exist; three behaviour claims are wrong, see the non-blocking concerns)
- [ ] Reference implementation mirrored, deviations justified (mirrored, but with the defect of `lead-guard.mjs:58`)
- [ ] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (the dashboard has no accounts; 403 and another owner are covered)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (no test of the hook script on a path with a space)
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (one command is missing, see blocking issue 2)
- [x] Release note step present (or `no-changelog` justified)

```
Update the plan at .plans/20261224-000105-global-conductor-chat.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In step 2, do not copy the main check of lead-guard.mjs. Compare import.meta.url with pathToFileURL(realpathSync(process.argv[1])).href, so the guard also runs from a path with a space. Add a test that runs the hook command from a folder with a space in its path and expects a refusal of `launch`. Fix the same check in lead-guard.mjs, or list it as an open item. (evidence: apps/dashboard/lead-guard.mjs:58)
2. Add apps/dashboard/test/dashboard-notifications.test.mjs to Affected files, step 10, Tests (the isAll case) and Breaking changes, and add `node .claude/scripts/check-slot.mjs one apps/dashboard/test/dashboard-notifications.test.mjs` to How to verify. (evidence: apps/dashboard/test/dashboard-notifications.test.mjs:29 and :31)

SHOULD FIX:
1. In step 18, pass `all: false` at 600 px or less in keys.js too, and list keys.js and test/dashboard-keys.test.mjs. (evidence: apps/dashboard/page/js/shell/keys.js:25)
2. In step 17, set dock.all to false in "Ask the conductor to plan", and list the file and a test. (evidence: apps/dashboard/features/sprints/sprint-share.js:363-371)
3. In step 17, set dock.all to false when the owner clicks an already open checklist tab, but not on a state-tick redraw. (evidence: apps/dashboard/features/plans/plan-detail.js:28, apps/dashboard/page/js/shell/panes.js:193)
4. Optional: check in the live test whether a user setting disableAllHooks turns the guard off. (evidence: plan line 31)
5. Optional: add the new chat kind to the Stats text. (evidence: docs/plans-dashboard.md:666-667)

ADD THESE EDGE CASES:
- The hook script runs from a repo path with a space or a non-ASCII character.
- Control+Shift+A at 600 px or less while the All groups chat waits for the owner.
- A click on an already open checklist tab while the dock shows All groups.
- "Ask the conductor to plan" while the dock shows All groups.
- A state tick redraws the checklist while All groups is open: All groups stays open.

Do not change anything the validation did not flag.
```
