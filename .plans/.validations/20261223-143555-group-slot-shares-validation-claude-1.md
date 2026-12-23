**Validation round:** 1

## Plan validation: 20261223-143555-group-slot-shares.md

**Verdict:** APPROVE WITH CHANGES

The design matches the code: the four automatic start paths, the 12 rows of `launchRoutes()` today, the 795 lines of `watcher.mjs`, the CTX keys and the reference files are as stated. The shares follow the parent plan. The rounding examples are correct (6/2/2 at 10, 3/1/1 at 5, 1/0/0 at 1, 2/1/1 at 4 with equal weights). One blocking item: the Browser test expects a text that the plan view does not draw.

### Blocking issues

- [Verify cannot pass] The Browser test table says the plan view shows "the same reason" for a plan with met `Waits for:` lines, and for a go plan. The plan view draws `lineWhy()` only for a plan in line (`apps/dashboard/features/plans/plan-detail.js:210`). A go plan has the reason only as the tooltip of its `queued` chip (`apps/dashboard/page/js/ship/plan-rows.js:80`). A met `Waits for:` plan has no reason at all in that view: its chip shows only while a condition is NOT met (`plan-rows.js:86`), and the "fresh" branch adds only buttons (`plan-detail.js:234-246`). No step changes `plan-detail.js` or `plan-rows.js`, and they are not in Affected files. The browser test of the run then fails, or the run adds work out of scope. Fix: add a step (and the file, and a test) that shows `slotReason()` in the plan view for each `slotWaiting(p)` plan, or correct the table to what the view shows today.

### Non-blocking concerns

- [Step 1, move trap] `lastGate` becomes a function in the destructured result, but step 1 says "Nothing else changes". `queuedLaunch()` reads the variable (`features/launch/routes.mjs:637`: `lastGate && !lastGate.open ? lastGate.reason : null`) and the return object has `lastGate: () => lastGate` (`routes.mjs:799`). Copied as they are, a plan in line loses its short reason, and `launch.lastGate()` returns a function. Say in step 1: `queuedLaunch()` calls `lastGate()`, and the return object passes `lastGate` itself.
- [Wrong key in the step text] Step 8 gives the code `launch.shareWait(gate, proj.group, key)` and then says to name the const `planKey`. In that scope `key` is the stop key (`watcher.mjs:491`), so the snippet as written breaks rule 5 without an error. The auto-start snippet uses `planKey`, but nothing declares it there (that block writes `proj.name + '/' + p.slug`, `watcher.mjs:536`). Write `planKey` in both snippets and declare it in both loops.
- [Extra gate checks] When a stopped run waits for a share, `resumePaused()` returns false after a full `gateNow()`, and `startFromLine()` runs a second full `gateNow()` in the same start lock (`routes.mjs:588`, `:510`, `:620`). The watcher also makes one full check per waiting group and tick. The parent plan says plan 1 "adds no check of its own" and gives a median of 42 s for a slow check. The owner's Start now waits for the same lock (`routes.mjs:666`). Suggestion: give the open gate of `resumePaused()` to `startFromLine()` when nothing started (`loadLast() !== gate.lastStartAt` at `:548` still protects the start), or state the cost in the plan.
- [Flaky server tests] The own test server gets `DASH_WATCH_MS` and `DASH_QUEUE_MS` of 300 ms (`watcher-helpers.mjs:29,79,86`), so `GATE_FRESH_MS` is 600 ms (`server.mjs:338`) and `shareWait` is null after that. In the first case, `beta` starts in the same check that makes the `acme` text. The next tick replaces that gate result, and then the text is gone. On a busy computer the test can miss the text and wait until its timeout. Set a long `DASH_GATE_FRESH_MS` for this server (as `watcher-dash-launch.test.mjs:542` does), and read the row after one tick with no new tick.
- [Test order] A launch starts a queue check at once (`routes.mjs:698`). A test that puts `acme` in line before `beta` must close the gate first (`setLoad(HIGH)`), or `acme` starts before `beta` is in line. The plan does not say this.
- [Test, held event] `run-auto-resume-held` comes one time per stop and kind (`limit-resume.mjs:79-85`). If the gate was closed at an earlier tick of that stop, the share wait has the same kind `gate` and gives no event. The auto-resume case must find the gate open at its first due tick.
- [`dash resume`] Context lists `dash resume` under "the owner's own starts". It is the conductor's action: `conductorResume()` serves `POST /api/conductor/resume` (`features/conductor/ask-po.mjs:363,441,452`), and `apps/dashboard/AGENTS.md:56` names it as the example of a path that "starts or resumes a plan by itself". The rule of step 16 ("every automatic start calls `shareWait()`") then conflicts with it. Name `dash resume` as an exception, with the reason, in the decisions and in the new rule.
- [CSS with no effect] `.pcard .gs-weight { width:5em; }` has a lower specificity than `.pcard input[type=number] { width:6em; … }` (`page/js/drawers/lanes.css:85`), so the width stays 6em. Use `.pcard input[type=number].gs-weight`, or drop the rule and `launch.css` from the plan.
- [Repeated file reads] `shareWait()` reads `start-order.json` through `ctx.loadOrder()` (`server.mjs:330`) for each row of `listPlans()`, which has `order` already (`routes/project-runs.mjs:281`). `groupRank()` in a sort comparator reads the registry and the settings file for each comparison. Take the order as an optional argument, and compute the ranks one time before the sort.
- [Environment help] `server.mjs:112-131` documents the env values in the `--help` text (`DASH_GATE_FRESH_MS`, `DASH_GATE_SLOW_MS`). The plan adds `DASH_SHARE_HOLD_MS` only to the guide. Add it to the help text and add `server.mjs` to Affected files.
- [Verify list] Step 1 runs `launch-gate.test.mjs`, but "How to verify" does not list it. These files also use changed code and are not listed: `test/watch.test.mjs` (`slotReason`), `features/watcher/watcher-hold.test.mjs` (`slotWhy`), `features/watcher/watcher-waits.test.mjs`, `features/conductor/watcher-ask-po.test.mjs`. In a shared test server, a met plan with PO questions of one group now holds the starts of another group for 5 minutes, longer than the 60 s wait of a test. Not verified that an existing test leaves such a plan; a run of these files proves it.
- [Feature import] `features/settings/panel.js` gets a static import of the launch feature, so removing the launch feature breaks Settings. `apps/dashboard/AGENTS.md` says page code reads a feature only through `FEATURE_PAGES` with a fallback, and that the `KNOWN_USES` list only gets shorter. `features/palette/palette.js` is a precedent. Give the reason under Deviations.
- [Link to a file not on main] The plan and its parent plan are not tracked by git yet (`git ls-files` gives nothing). Step 17 links the parent from `docs/roadmap.md`. Push both files to `main` before the launch.
- [Step size] Steps 5, 8, 11 and 13 are longer than 2-5 minutes. Split step 13 (load and show, bind, save) and step 11 (HTML, helpers, CSS) at least.

### Edge cases the plan should address

- **A group with no share can wait without end.** The shares add up to the limit, so an open gate means that at least one group is below its share. A fourth group or "No group" (weight 0) starts only when no group before it in the order has a ready plan. With a limit of 1 (shares 1, 0, 0), also the second and third group wait as long as the first has ready plans. This follows from the rules, but the guide and the card should say it, and "Decisions taken for the owner" should name it.
- **A renamed group.** The Group field is in the same Settings form. After a rename, `groupList()` leaves the old name out and gives the new name the weight 0 at the end of the list, with no message. Say this in the guide, or show it on the card.
- **A group list that changed since the form opened.** Another window or Add project adds a group: the POST gives 400, and Save stops before the registry each time until the form is loaded again. The message should tell the owner to open Settings again.
- **Groups with no pipeline project.** They get start weights by registry order, but `ready` counts only projects with `hasPipeline`. A generic-only group in the first three places takes 6 or 2 slots of the shares. Say if such a group is in the list.
- **The hold time and a slow check.** The time of rule 8 runs only between checks. With checks of minutes, a group can lose its turn after two checks. The plan accepts this; put it in the guide too.
- **A stopped run of Pause all that waits for a share.** Its row has a run and a worktree, so `slotWaiting()` is false (`slot-wait.js:19-26`) and no place shows `shareWait`. The parent plan asks for "the reason on each waiting row". Show it, or name the gap.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified (one import deviation needs its reason)
- [x] Breaking changes for changed symbols listed (consumer search done: `gateNow`, `lastGate`, `launchNow`, `slotReason`, `refreshOrder`)
- [ ] Wiring & registration matches the code (the `lastGate` accessor in step 1; the help text in `server.mjs`)
- [ ] Scope stays inside the goal; no open decision is taken silently (`dash resume` is named as an owner start)
- [x] Tests cover success / validation error / 403 per endpoint (404 and another scope do not apply)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (the commands are allowed by `Bash(node .claude/scripts/check-slot.mjs *)` and no deny rule matches; the plan-view part of the Browser test cannot pass. The test dashboard command must start with `DASH_PORT=` to match the rule of `RUN_EXTRA_ALLOW`)
- [x] Release note step present (or `no-changelog` justified)

```
Update the plan at .plans/20261223-143555-group-slot-shares.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make the Browser test table and the steps agree for the plan view. Today the plan view shows the wait reason only for a plan in line; a go plan has it only in a chip tooltip, and a met `Waits for:` plan has none. Either add a step, the file and a test that show slotReason() for each slotWaiting(p) plan in the plan view, or correct the table. (evidence: apps/dashboard/features/plans/plan-detail.js:210 and :234-246, apps/dashboard/page/js/ship/plan-rows.js:80 and :86)

SHOULD FIX:
1. In step 1, say that queuedLaunch() calls lastGate() and that launchRoutes() returns the lastGate function itself. (evidence: apps/dashboard/features/launch/routes.mjs:637, :799)
2. In step 8, use planKey in both code snippets and declare it in both loops; `key` is the stop key there. (evidence: apps/dashboard/features/watcher/watcher.mjs:491, :536)
3. Avoid the second full gate check when resumePaused() finds an open gate but the share holds the run, or state its cost. (evidence: apps/dashboard/features/launch/routes.mjs:510, :588, :620, :666)
4. In the server tests, set a long DASH_GATE_FRESH_MS, read the share text with no new tick, close the gate while the plans go in line, and let the first due tick of the auto-resume case find the gate open. (evidence: apps/dashboard/server.mjs:338, apps/dashboard/features/watcher/watcher-helpers.mjs:29, apps/dashboard/features/launch/routes.mjs:698, apps/dashboard/features/watcher/limit-resume.mjs:79)
5. Name `dash resume` as a conductor action that skips the share check, with the reason, in the decisions and in the new AGENTS.md rule. (evidence: apps/dashboard/features/conductor/ask-po.mjs:363, apps/dashboard/AGENTS.md:56)
6. Raise the specificity of the .gs-weight rule, or drop it. (evidence: apps/dashboard/page/js/drawers/lanes.css:85)
7. Do not read start-order.json per row or the registry per sort comparison. (evidence: apps/dashboard/routes/project-runs.mjs:281, apps/dashboard/server.mjs:330)
8. Add DASH_SHARE_HOLD_MS to the --help text and server.mjs to Affected files. (evidence: apps/dashboard/server.mjs:112-131)
9. Add launch-gate.test.mjs, test/watch.test.mjs, watcher-hold.test.mjs, watcher-waits.test.mjs and conductor/watcher-ask-po.test.mjs to How to verify. (evidence: apps/dashboard/test/watch.test.mjs:9, apps/dashboard/features/watcher/watcher-hold.test.mjs:183)
10. Give the reason for the static import of the launch feature in settings/panel.js under Deviations. (evidence: apps/dashboard/AGENTS.md:14-15)
11. Say that the plan and its parent plan must be on main before the launch, because docs/roadmap.md links the parent. (evidence: git ls-files does not list them)
12. Split steps 5, 8, 11 and 13 into smaller steps.

ADD THESE EDGE CASES:
- A group with share 0 (weight 0, "No group", or a small limit) waits as long as a group before it in the order has a ready plan.
- A renamed group loses its weight and its place.
- The group list changed since the Settings form opened: the message of the 400 answer.
- A group with no pipeline project in the first three places of the order.
- The hold time with gate checks that take minutes.
- A stopped run of Pause all that waits for a share shows no reason.

Do not change anything the validation did not flag.
```
