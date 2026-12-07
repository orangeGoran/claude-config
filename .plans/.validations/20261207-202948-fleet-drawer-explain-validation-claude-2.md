**Validation round:** 2

## Plan validation: 20261207-202948-fleet-drawer-explain.md

**Verdict:** APPROVE WITH CHANGES

The round 1 fixes are in the plan and they are correct against the code. All 14 `fleetWaveText` rules match `fleetTick()`, `stepWave()`/`judge()`, `memberState()` and `pickCanary()`. There are two kinds of remaining problems. First, the headless Browser test names commands that have no allow rule. Second, three smaller problems: the paused rule hides the owner's real next step, the harness passes 4 exports when the drawer uses 5, and the made-up projects with roots that do not exist are all drawn as `self`.

### Blocking issues

- [Commands / headless browser test] The Browser test needs two command forms that no allow rule in a file I can read matches. (1) `git worktree list` finds the main checkout's templates (plan line 167). `.claude/settings.json:4-50` has no `git worktree` rule. `write_run_settings()` in `.claude/scripts/auto-pipeline.sh:311-323` and `local_git_rules()` (`:245-275`) add only `git -C <path> merge-base|rev-parse|ls-tree|branch|rev-list|log|show|cat-file|status|diff|ls-files`. (2) "Read the current hash from `GET /api/fleet` (`templatesHash`)" (plan line 167) needs the JSON body. The only curl rule is `Bash(curl -s -o /dev/null -w *)` (`auto-pipeline.sh:68`), and it prints only the status code. `node apps/dashboard/dash.mjs` has no fleet command (`apps/dashboard/dash.mjs:9-27`). Why it breaks: the run reaches these commands, gets a denial and stops as BLOCKED. The full hash is required, because case (c) needs `wave.hash === templatesHash`. Fix: (1) find the main checkout with `git rev-parse --path-format=absolute --git-common-dir` (allowed by `Bash(git rev-parse*)`, `.claude/settings.json:18`, and the fixed run rule `auto-pipeline.sh:317`) and take its parent folder. (2) Read `templatesHash` inside the browser test flow script (`node ~/.claude/skills/browser-usability-test/scripts/*` is allowed, `auto-pipeline.sh:68`) or from the `title` of the templates `<code>` that Step 4 adds, and then write the fleet file with the Write tool.

### Non-blocking concerns

- [Edge case / rule 5 precedence] Rule 5 (`f.paused`) comes before rule 6 (blocked) and rule 8 (canary PR). `judge()` still runs while the wave is paused (`apps/dashboard/fleet.mjs:128-139`; only the starts check `paused`, `:147`, `:164`, `:177`). `retry`/`next` do not check pause (`routes/fleet.mjs:234-250`). So a paused and blocked wave says only "Paused … Resume continues". But Resume alone never unblocks it: the owner must also press Retry canary or Next canary. A paused canary-PR wave hides "Merge PR #n". Suggestion: when paused and stage is `blocked`, or stage is `canary` with the canary in `pr`, add the text of rule 6 or rule 8 after the paused text. Also add one unit test case for each.
- [Harness / Step 7] Step 7 says "import the four exports … pass them into the `new Function(...)` harness". But `renderFleet()` uses five: `FLEET_INTRO`, `FLEET_BTN_HELP`, `FLEET_HELP`, `fleetShort`, `fleetWaveText` (Step 4, plan lines 120-124). The harness cuts out only the block from `const FLEET_TITLE = '` to `byId('fleetBtn').addEventListener` (`apps/dashboard/test/dashboard.test.mjs:4559`), so the `import` line is not in it. A missing parameter throws a ReferenceError. Suggestion: pass all five. `fleetTip` is in the drawer block, so the cut-out code holds it.
- [Browser test data] With made-up registry roots that do not exist, `ownRepo()` returns `true`: `realpathSync` throws and the catch returns true (`apps/dashboard/server.mjs:3402-3405`). Then every non-member row is `self`, also in case (a). Also `issuesUrlFor()` gives `''` (`server.mjs:237-246`). Member rows (cases b-d) are not affected, because `fleetRows()` checks membership first (`fleet.mjs:194-198`). Suggestion: create each project folder in the test home with `mkdir` (allowed: `Bash(mkdir*)`, `auto-pipeline.sh:319`). The rows then show `no-github` and not a false `self`. Or say in the plan that case (a) shows every row as `self`.
- [Commands / not verified] "Stop the server by its PID" needs `kill <pid>`. "removed after the test" needs `rm`. Neither has an allow rule in `.claude/settings.json` or `auto-pipeline.sh`, and `Bash(rm -rf*)` is denied (`.claude/settings.json:54`). `kill` can come from the owner's user settings, which I cannot read: not verified. Suggestion: do not remove the test home. Keep it inside the worktree, unstaged; `--cleanup` removes it with the worktree. Say that the stop by PID depends on a `kill` rule in the owner's settings.
- [Rule 8 wording] Rule 8 writes "the other <k> project(s) start". Step 7 asserts "Then the other 1 project start", which is a substring of "1 project starts". The Browser test expects "the other 2 projects start." Suggestion: write both forms out ("1 project starts", "<k> projects start"), so the test and the code use one text.
- [Rule 7 text] "Picks the canary at the next watcher tick" is not always true. With no untried `waiting` member, the next tick blocks the wave ("no project left to try as canary", `fleet.mjs:156-158`). When every member is `same`/`skipped`, the wave goes to `followers`. Pressing Next canary on a blocked wave with no project left gives this state (`routes/fleet.mjs:245-248`). Suggestion: when `pickCanary()` gives null, use "No project is left to try as canary; the next watcher tick blocks the wave." Add a test.
- [CSS copy, Step 6] `.fl-sub` "same values as `.sc-about .sc-sub`". That rule (`apps/dashboard/page/app.css:1272`) sets only color, line-height and margin. The font size comes from `.sc-sub` (`app.css:1255`, `font-size:calc(12px * var(--fs))`). Suggestion: copy both rules' values.
- [Harness, Step 7] "add `cc` … to the harness `state` list (so the picker `''` shows it)". `scopeHas('', …)` returns true and does not read the list (`apps/dashboard/page/app.js:293-294`). The change is harmless, but the reason is wrong.
- [Rule 14 text] A `collect` wave whose `wave.collect` is set has started its collector already, and the next tick ends it (`fleet.mjs:117-123`). "Starts the template updates collector." is then one tick out of date. This is low impact, and the Collector line under it shows the answer.

### Edge cases the plan should address

- Paused + blocked, and paused + canary in `pr`: the next-step line must still name Retry/Next or the merge (see above).
- Stage `canary`, canary null, and no untried `waiting` member (after Next canary on a "no project left" block): the text must not promise a pick.
- Templates not ready + stage `blocked` (rule 3 wins): Retry and Next still work while the templates are not ready (`routes/fleet.mjs:234-250` does not check them). Say so in the text, or accept that "Held" hides it.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (`FLEET_ACTIONS` at `routes/fleet.mjs:29` and `:277`; `held` at `:147`; `fleetAction` at `:211-252`; `templatesState` at `:70-93`; `judge()` at `fleet.mjs:128-138`; `pickCanary` at `:65-69`; `newWave` at `:75-84`; `fleetRows` at `:192-209`; the Scout intro at `app.js:6733-6743`, `:6830-6835`, `:6864`; the drawer at `app.js:6867-6935`; the harness at `dashboard.test.mjs:4554-4605`; `DASH_WAVE_TEMPLATES` at `server.mjs:1240`)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (the only consumers of `FLEET_ACTIONS` are `routes/fleet.mjs:29` and `:277`; `renderFleet` is cut out only by the drawer test)
- [x] Wiring & registration matches the code (`page/js/*.js` served by name; `npm test` glob `apps/*/test/*.test.mjs` picks up the new test file)
- [x] Scope stays inside the goal; no open decision is taken silently (#88 kept out)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoint is added or changed)
- [x] Restart after dashboard changes respected (Open items in the run report)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected (made-up names and hashes; the main checkout path appears only in a run-time command)
- [x] Global rules affect every project respected (not touched)
- [x] Never stop processes by name respected (stop by PID; the `kill` allow rule is not verified)
- [x] Tests for logic changes respected (the new module test fails without the module; the drawer asserts fail without the texts)
- [x] Docs: current state only respected
- [x] Contracts respected (no contract source; the F22 decision of round 1 is kept)
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run. The six "How to verify" lines match `Bash(node --test*)`, `Bash(node .claude/scripts/changelog-validate.mjs*)` and `Bash(grep *)`. The Browser test needs `git worktree list` and a body read of `GET /api/fleet`, and neither has a rule.

```
Update the plan at .plans/20261207-202948-fleet-drawer-explain.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In the Browser test, replace `git worktree list` with `git rev-parse --path-format=absolute --git-common-dir` (allowed by Bash(git rev-parse*)) and take its parent folder as the main checkout. Read the full `templatesHash` in the browser test flow script (node ~/.claude/skills/browser-usability-test/scripts/*), or from the `title` of the templates <code> of the new drawer, not with a curl body read: the only curl rule is `curl -s -o /dev/null -w *`. (evidence: .claude/settings.json:4-50, .claude/scripts/auto-pipeline.sh:68 and :311-323, apps/dashboard/dash.mjs:9-27)

SHOULD FIX:
1. Rule 5 (paused): when the stage is `blocked`, or the stage is `canary` with the canary in `pr`, add the text of rule 6 or rule 8 after "Paused: …", because Resume alone does not unblock a wave and judge() still runs while paused. Add one unit test case for each. (evidence: apps/dashboard/fleet.mjs:128-158, apps/dashboard/routes/fleet.mjs:234-250)
2. Step 7: pass all five exports (FLEET_INTRO, FLEET_BTN_HELP, FLEET_HELP, fleetShort, fleetWaveText) into the harness, not "four". (evidence: apps/dashboard/test/dashboard.test.mjs:4559)
3. Browser test: create each made-up project folder in the test home with mkdir, or state that rows of roots that do not exist are drawn as `self`, because ownRepo() returns true when realpathSync throws. (evidence: apps/dashboard/server.mjs:3402-3405)
4. Browser test: do not plan an `rm` of the test home (rm -rf is denied and no rm rule exists). Keep it unstaged in the worktree, and say that the stop by PID needs a `kill` rule from the owner's settings. (evidence: .claude/settings.json:54)
5. Rule 8: write the singular and plural texts out ("the other 1 project starts", "the other <k> projects start") and assert the full singular text in Step 7. (evidence: plan Step 7 and Browser test case (c))
6. Rule 7: when no untried `waiting` member exists, say that the next tick blocks the wave, not "Picks the canary". (evidence: apps/dashboard/fleet.mjs:147-158, apps/dashboard/routes/fleet.mjs:245-248)
7. Step 6: `.fl-sub` copies both `.sc-sub` (font-size) and `.sc-about .sc-sub`. (evidence: apps/dashboard/page/app.css:1255, :1272)
8. Step 7: drop or correct the reason "so the picker '' shows it": scopeHas('') does not read the list. (evidence: apps/dashboard/page/app.js:293-294)

ADD THESE EDGE CASES:
- Paused + blocked, and paused + canary in `pr` (next-step text and unit test).
- Stage `canary`, canary null, no untried waiting member.
- Templates not ready + stage blocked: Retry/Next still work.

Do not change anything the validation did not flag.
```
