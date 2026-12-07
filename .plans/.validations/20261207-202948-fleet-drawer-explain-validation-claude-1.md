**Validation round:** 1

## Plan validation: 20261207-202948-fleet-drawer-explain.md

**Verdict:** APPROVE WITH CHANGES

The plan is well grounded: every named symbol, file and harness exists as described. Most texts match the code. Three of the `fleetWaveText()` rules give a false or broken "next step" in real states, and browser cases (b) and (c) cannot run as written in a worktree. All four fixes are small.

### Blocking issues

- [Edge cases / wrong data] The rules miss the case "the wave's hash is the current templates hash, but the templates are not ready". — `apps/dashboard/routes/fleet.mjs:147` (`const held = !t.ready || t.hash !== wave.hash;`) and `:148` (`paused: !!f.paused || held`). — Plan rule 4 (plan line 100) only covers "not current and not ready". So a current wave with dirty, unpushed or off-branch templates (for example, the owner switches the checkout to a feature branch) falls through to rules 7–11 and says "Picks the canary at the next watcher tick" or "Runs the upgrade of api". Nothing starts while `held` is true. This is the same false "next step" that the goal (plan line 8) is meant to remove. — Fix: make rule 4 apply on `!f.ready` for any hash, and put it before rule 3, so the order is: done, superseded, not ready (Held until ready: `<why>`, who `you`), not current (Held, a new wave comes), paused, and so on. Add a unit case: same hash, `ready: false`, stage `canary`, canary in state `pr`. It must say "Held" and not "Merge PR".

- [Edge cases / broken drawer] `label` crashes when `templatesHash` is null. — `apps/dashboard/routes/fleet.mjs:72` (the hash fails, so `hash` stays null) and `:269` (`templatesHash: t.hash`). The page already guards this case at `apps/dashboard/page/app.js:6899` (`esc(f.templatesHash || '?')`). — Plan line 95 builds `"for older templates (current: <first 8 of templatesHash>)"`. A plain `.slice(0, 8)` on null throws a TypeError in `renderFleet()` on every 5 s reload, so the drawer shows nothing in exactly the state where the owner needs the reason. Plan line 113 (the templates line) has the same risk. — Fix: name the null case. `current` is false and the label is `"for older templates (current: ?)"`, or no hash. Shorten with a guard (`(h || '?').slice(0, 8)`). Add a unit case with `templatesHash: null, ready: false, why: 'cannot hash the templates: …'`.

- [Discrepancy / wrong data] Rule 8 counts "the other k projects" as members − 1. The server counts only the waiting members. — `apps/dashboard/fleet.mjs:131` (`others = names.filter((n) => n !== wave.canary && wave.members[n].state === 'waiting').length`), `:137` (the canary-pr notice uses `others`) and `:165-168` (followers start only `waiting` members). — After a Next canary, the rejected canary (`closed`/`failed`, `tried`) and the `same`/`skipped` members never start. So "Then the other 2 projects start" would be wrong, and it would not match the notification the owner gets. — Fix: compute k exactly as `stepWave()` does (the waiting members other than the canary), and take the `k = 0` wording from the same count. Add a unit case with one rejected canary and one `same` member.

- [Browser test feasibility / headless run] Cases (b) and (c) cannot show what plan line 154 expects, and the start command as described may not match the allow rule. — Ready templates need the checkout on its base branch, clean and on `origin/<base>` (`apps/dashboard/routes/fleet.mjs:83-87`). The pipeline worktree is on `auto/<slug>`, so a test dashboard that uses its own templates gets `ready: false`. Then the Start wave button is hidden (`apps/dashboard/page/app.js:6908` needs `f.ready`), and rule 3 ("Next: Held… Start wave asks for it now") cannot show. Case (c) asks for "a made-up committed templates folder", but a headless run has no allow rule for `git init`, `git -C <dir> commit` or `git update-ref` (`.claude/settings.json:4-50`; the fixed rules at `.claude/scripts/auto-pipeline.sh:313-321` allow only `git commit*` in the cwd). The only allow rule for a test server is `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` (`.claude/scripts/auto-pipeline.sh:68`). The command must therefore start with `DASH_PORT=`. With `HOME=… DASH_PORT=…` first, it does not match. — Fix: (1) write the start command in full, with `DASH_PORT=` first: `DASH_PORT=<free> DASH_NO_OPEN=1 DASH_WATCH_MS=0 HOME=<throwaway> DASH_WAVE_TEMPLATES=<folder> node apps/dashboard/server.mjs`. (2) For the cases that need `ready: true`, point `DASH_WAVE_TEMPLATES` at a templates folder that is already committed and pushed (for example, the main checkout's `skills/bootstrap-project/templates`, read only). Read its hash from `GET /api/fleet` `templatesHash`, then write the made-up waves with that hash (current) or another hash (older). Say what to do when that folder is not ready (record it on the Open line). (3) Create the throwaway HOME and its JSON files inside the worktree (a gitignored folder), so the Write and `mkdir*` rules cover them.

### Non-blocking concerns

- [Text truth] The `not-in-wave` help text is false in two real states. — `apps/dashboard/fleet.mjs:207` (also when the status is `null` or `outdated` and there is no wave); `apps/dashboard/test/fleet.test.mjs:334` asserts `not-in-wave` with no wave and a null status. — Plan line 92 says "It was not outdated when the wave started, or you registered it later." With no wave yet (case (a)), or with a status that is not checked yet, this is wrong. Suggest: "Not a member of the shown wave: no wave yet, its status is not known yet, it was not outdated when the wave started, or you registered it later. Its 'bootstrap update' chip still works."
- [Text truth] Rule 6 says "Next canary tries another one" also when `wave.why` is "no project left to try as canary". — `apps/dashboard/fleet.mjs:158`. — Next canary then blocks again (`pickCanary()` gives null). Also, `wave.canary` can be null in that block, so `w.members[w.canary]` must be guarded. Suggest a separate text for that why, and a null guard.
- [Text truth] The `start` help says "at the next watcher tick (at most 1 minute)". — `apps/dashboard/routes/fleet.mjs:121-123` (the new wave waits until every candidate's status was checked again) and `:212` (only the dashboard that runs the watcher acts). — Suggest: "…starts after the next watcher tick, once each project's status was checked again."
- [Text truth] Rules 3 and 7–11 say "at the next watcher tick", but `GET /api/fleet` does not say whether this dashboard runs the watcher (`fleetView()`, `apps/dashboard/routes/fleet.mjs:269-271`). In a dashboard with `DASH_WATCH_MS=0`, or where another dashboard holds the lock, nothing happens. This is out of scope (#88), but say it in the fold (one line: "Only the dashboard that runs the watcher moves the wave").
- [Text truth] Rule 8 with a canary in state `pr` but no `pr.number` falls to rule 9 ("Runs the upgrade… Then you merge its PR"), which is wrong. The server notice prints `#?` (`apps/dashboard/fleet.mjs:137`). Suggest: "Merge the canary PR of <canary>." when the number is missing.
- [Silent deviation] The new wave line (plan line 114) drops the `· canary <b>name</b>` part of today's line (`apps/dashboard/page/app.js:6902`). In the stages `followers`, `blocked` and `done`, the head then no longer names the canary, and the docs paragraph (`docs/plans-dashboard.md:461`, "hash, stage, canary") lists it. Keep it, or state the drop and update the docs to match.
- [Escapes] Plan line 114 puts `FLEET_HELP['stage:' + w.stage]` into a `title` with no `escA`, and plan line 112 builds the fold `<li>` lines from the maps with no `esc`. The texts are constants, but "keep every escape" should cover them. An unknown stage or state (an older file) gives `title="undefined"`, so use `escA(FLEET_HELP[k] || '')`.
- [Reference implementation] The reason given for the `.fl-*` deviation is not accurate. The `sc-` rules are not nested under `.setup.sc`: they are flat rules (`apps/dashboard/page/app.css:1272-1274`). The deviation itself (own `fl-` names) is fine; fix the reason.
- [Fold state, not verified] A `<details open>` inserted by `innerHTML` can fire a `toggle` event in Chromium. The listener (bound right after `innerHTML`) would then store `fleetAboutOpen = true`, so the fold never folds by itself when the first wave appears. The Scout drawer has the same pattern (`apps/dashboard/page/app.js:6737`, `:6835`). Not verified: only a browser can prove it. Add a browser-test check: open the drawer with no wave, add a wave to the file, wait 5 s, and confirm the fold folds. If it does not, store the state only when `e.target.open !== the default`, and report the Scout sibling.
- [Scroll] `renderFleet()` does not keep `body.scrollTop`, but `renderScout()` does (`apps/dashboard/page/app.js:6830-6832`). With a long fold, a reload every 5 s can move the reader at 390 px. Mirror the Scout save and restore.
- [Contracts / retyped values] Step 3 moves `FLEET_ACTIONS` so that the test does not retype it, but the test still retypes the member states and the stages. `apps/dashboard/fleet.mjs` exports neither. For the same reason, consider exporting `MEMBER_STATES` and `WAVE_STAGES` from `fleet.mjs`. No shared contract source exists, so this is advice only.
- [Plan header] The plan names its parent only in Goal. Root `AGENTS.md` ("Plans") asks a child plan to name its parent in its header (`- **Parent**:`), and the parent plan (`.plans/20261124-123512-bootstrap-fleet-upgrade-parent.md:35`, phase 3 "done") does not list this follow-up. Add the header line and one line in the parent's phase 3 item.
- [How to verify] Add `node --test apps/dashboard/test/routes-fleet.test.mjs` and `node --test apps/dashboard/test/fleet.test.mjs`. Step 2 moves `FLEET_ACTIONS`, and only Step 2 runs the routes test. The `grep -n "fleet-text.js"` line cannot fail once Step 4 is done, so it adds nothing beyond the test files.
- [Browser test baseline] "The old app on http://127.0.0.1:4899" is the real dashboard, with the owner's real projects and fleet file, so it does not show the made-up cases (a)–(e). Suggest a second test dashboard from the old code (for example, `git show origin/main:` copies are not runnable headless; a second worktree is not either). Or compare against shots of the current code taken before Step 4 with the same throwaway HOME.
- [Step size] Step 4 holds about 7 changes (import, state, intro, two lines, buttons, cells, hidden line). Split it into 2–3 steps.

### Edge cases the plan should address

- `templatesHash` null (the hash fails) — the label and the templates line must not throw (blocking item 2).
- Current hash and `ready: false` — the wave is held, so it must not say that the canary or the followers start (blocking item 1).
- A wave with one rejected canary and a `same` member — "the other k projects" must count only the waiting members (blocking item 3).
- Stage `blocked` with `canary: null` ("no project left to try as canary") — no crash in the Retry check, no promise that Next canary finds another project.
- `paused` and `blocked` at the same time — rule 5 hides the block reason. Consider showing both, because Retry and Next work while paused.
- The newest wave is `done` with an older hash and the templates are ready — a new wave is about to start, but the text says only "Done.".
- An unknown stage or state value (an older file) — `FLEET_HELP[key]` is undefined, so do not show `title="undefined"`.
- A dashboard that does not run the watcher — "at the next watcher tick" never happens there.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (`renderFleet()` app.js:6886, Scout intro app.js:6733-6743 and 6835/6864, `fleetRows()` fleet.mjs:192, `FLEET_ACTIONS` routes/fleet.mjs:29, `fleetTick()` :101, `fleetAction()` :211, the drawer test dashboard.test.mjs:4554, `page/js/start-order.js` + test, `changelog-validate.mjs`)
- [ ] Reference implementation mirrored, deviations justified (the CSS deviation reason is not accurate; the canary name is dropped with no reason given)
- [x] Breaking changes for changed symbols listed (consumer search done: `FLEET_ACTIONS` only in routes/fleet.mjs; "hidden by the picker" only in app.js and the drawer test)
- [x] Wiring & registration matches the code (the page/js loader serves new files; the import goes into the app.js head; the harness gets the exports as parameters)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (N/A: no endpoint changes)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected (missing cases listed above)
- [x] Docs: current state only respected
- [x] Contracts respected (no contract source; advice on retyped states)
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (the four commands have rules: `node --test*`, `node .claude/scripts/changelog-validate.mjs*`, `grep *`; the browser-test start command must start with `DASH_PORT=`, and the "ready" setup has no allowed way as written)

```
Update the plan at .plans/20261207-202948-fleet-drawer-explain.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make the "Held until the templates are ready: <why>" rule apply on !f.ready for any hash (also when wave.hash === templatesHash) and put it before the "not current" rule, because fleetTick() holds the wave on !t.ready alone. Add a unit case: same hash, ready false, stage canary, canary state pr: says "Held", not "Merge PR". (evidence: apps/dashboard/routes/fleet.mjs:147-148)
2. Handle templatesHash === null: current is false, the label and the templates line use a guarded short hash ("?"), and nothing throws in renderFleet(). Add a unit case with templatesHash null, ready false. (evidence: apps/dashboard/routes/fleet.mjs:72, :269; apps/dashboard/page/app.js:6899)
3. In rule 8, compute k as stepWave() does: the members other than the canary whose state is 'waiting', not members − 1. Take the k = 0 wording from that count. Add a unit case with a rejected canary and a 'same' member. (evidence: apps/dashboard/fleet.mjs:131, :137, :165-168)
4. Make the browser test runnable headless. Write the full start command with DASH_PORT= first (DASH_PORT=<free> DASH_NO_OPEN=1 DASH_WATCH_MS=0 HOME=<throwaway> DASH_WAVE_TEMPLATES=<folder> node apps/dashboard/server.mjs). For the cases that need ready templates (b, c, d), point DASH_WAVE_TEMPLATES at an already committed and pushed templates folder (for example, the main checkout's skills/bootstrap-project/templates, read only), read its hash from GET /api/fleet, and write the made-up waves with that hash or another one. Say what to do when it is not ready. Create the throwaway HOME inside the worktree (gitignored). (evidence: apps/dashboard/routes/fleet.mjs:83-87; apps/dashboard/page/app.js:6908; .claude/scripts/auto-pipeline.sh:68, :313-321)

SHOULD FIX:
1. Rewrite the not-in-wave help: it also shows with no wave and with a status that is not known yet. (evidence: apps/dashboard/fleet.mjs:207; apps/dashboard/test/fleet.test.mjs:334)
2. In rule 6, give a separate text when wave.why is "no project left to try as canary" (Next canary blocks again), and guard wave.canary === null. (evidence: apps/dashboard/fleet.mjs:158)
3. Correct the Start wave help: the wave starts after the next tick once each project's status was checked again, and only in the dashboard that runs the watcher. Add one fold line: "Only the dashboard that runs the watcher moves the wave". (evidence: apps/dashboard/routes/fleet.mjs:121-123, :212)
4. Rule 8: a canary in state pr with no pr.number says "Merge the canary PR of <canary>.", not the rule 9 text. (evidence: apps/dashboard/fleet.mjs:137)
5. Keep the canary name in the wave line, or state why it is dropped and update the docs paragraph to match. (evidence: apps/dashboard/page/app.js:6902; docs/plans-dashboard.md:461)
6. Escape the help texts in the title attributes and the fold (escA/esc), and default an unknown key to ''. (evidence: plan Step 4)
7. Fix the reason given for the .fl-* CSS deviation: the sc- rules are flat, not nested under .setup.sc. (evidence: apps/dashboard/page/app.css:1272-1274)
8. Add a browser-test check that the fold folds by itself when the first wave appears (a <details open> set by innerHTML can fire 'toggle'). If it does not fold, store the state only on a user change, and report the same pattern in the Scout drawer. (evidence: apps/dashboard/page/app.js:6737, :6835)
9. Keep body.scrollTop across the 5 s reload, as renderScout() does. (evidence: apps/dashboard/page/app.js:6830-6832)
10. Add "- **Parent**: .plans/20261124-123512-bootstrap-fleet-upgrade-parent.md" to the header, and list this plan in the parent's phase 3 item. (evidence: AGENTS.md "Plans"; .plans/20261124-123512-bootstrap-fleet-upgrade-parent.md:35)
11. Add node --test apps/dashboard/test/routes-fleet.test.mjs and node --test apps/dashboard/test/fleet.test.mjs to How to verify. (evidence: plan Step 2)
12. Compare against the old code on the same throwaway HOME (shots taken before Step 4), not against the real dashboard on 4899, which has none of the made-up cases.
13. Split Step 4 into 2-3 smaller steps.
14. Consider exporting MEMBER_STATES and WAVE_STAGES from apps/dashboard/fleet.mjs, so the test does not retype them. (evidence: apps/dashboard/fleet.mjs exports)

ADD THESE EDGE CASES:
- templatesHash null (the hash fails)
- current hash with ready false
- a wave with a rejected canary and a 'same' member (the k count)
- stage blocked with canary null ("no project left to try as canary")
- paused and blocked at the same time (the block reason stays visible)
- the newest wave done with an older hash and ready templates (a new wave is coming)
- an unknown stage or state key (no title="undefined")
- a dashboard that does not run the watcher

Do not change anything the validation did not flag.
```
