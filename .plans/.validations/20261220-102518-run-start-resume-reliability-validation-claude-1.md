**Validation round:** 1

## Plan validation: 20261220-102518-run-start-resume-reliability.md

**Verdict:** NEEDS REWORK

Most claims check out against the repo. Confirmed: watcher.mjs steps 4, 5, 6 and 6a (lines 236-260, 263-321, 327-549, 441-505); the literal `{ at: new Date().toISOString(), mode, state: 'pending' }` at watcher.mjs:536; `conductorLaunch()` (routes.mjs:677) with the 409 at :715; `goList()` skip at :625; the go cleanup loop at :742-743; `saveGo()` at :503; `CONDUCTOR_NEEDS` (routes.mjs:15) without `launchNow`/`GATE_FRESH_MS`, and both keys exist in `CTX` (server.mjs:335, :519); `lastGate()` export (features/launch/routes.mjs:720); `RESUME_BUSY.live` (launch/routes.mjs:173); `gateText()` (core/launch-gate.mjs:101); `sameConditions()` takes strings or `{ text }` objects (core/watch.mjs:313-317); `limitStopKey()`/`limitResumeDue()` (limit-resume.mjs); the `pushWait` row field (project-runs.mjs:328); the two `limitLine` compositions (plan-detail.js:126, :142) and their source checks (dashboard-plans.test.mjs:266-269); the `dash launch` print (bin/dash.mjs:233-237); the template `engine_args()`/`engine_line()` (auto-pipeline.sh:969, :980), the resume `engine_line` (:1673), the launch `rm -f handoff` (:1863) and `engine_line` (:1987), and the cleanup handoff line (:1549); `pipelineBash()`/`bootstrapRepo()` (test/bootstrap-project-helpers.mjs:25, :48); `setLoad`, `setCap`, `resetGate`, `holdOf` (watcher-helpers.mjs:211, :212, :221, :587); `RESUME_RUNNING` (watcher-limit-resume.test.mjs:50, local to that file); the old 409 texts at watcher-dash-launch.test.mjs:60 and :224. Line counts: watcher.mjs 765, routes.mjs 801 (`wc -l`). `.plans/auto-runs/` is gitignored (.gitignore:18, templates/core/gitignore.fragment:17).

### Blocking issues

- [Discrepancy / tests] Step 1 adds `import { createHash } from 'node:crypto'` to `core/watch.mjs`, but that file must have no imports — core/watch.mjs:2 ("No imports and no side effects") and the test at apps/dashboard/test/watch.test.mjs:12-16 (`assert.doesNotMatch(src, /^\s*import\s/m)`) — the first unit test of the plan's own verify list fails, and `planHash()`, `startRecord()` and `failedStartRetry()` (which call it) cannot live there as written — put `planHash()` in a new small core module (for example `core/plan-hash.mjs`, imported by watcher.mjs and features/conductor/routes.mjs; routes.mjs already imports `createHash` at line 3), and let `startRecord()`/`failedStartRetry()` take the hash as an argument (`hash`, `hashNow`), so core/watch.mjs keeps no imports.

- [Breaking changes / tests] Step 13 changes the plan-lanes text, but test/bootstrap-project-plan-lanes.test.mjs:159-160 asserts the old text exactly (`'the Waits for lines changed after the watcher started the plan: it does not check or start it again; launch it by hand when the condition is met'`), and its comment at :155 and the template comment at templates/core/dot-claude/scripts/plan-lanes.mjs:299 say "never checks it again" — the full suite (`check-slot.mjs full`, the last verify line) fails — add the test file to Affected files and Step 13: update the expected text (and the comment at :155 and the template comment at :299).

- [Logic / #394] Step 5 changes only the cached-gate `break` (watcher.mjs:467). The first closed gate of a tick is found inside the start lock (watcher.mjs:473 `return { closed: true }`) and then `if (r.closed) break;` (watcher.mjs:494) ends the loop with no held record — in the ticket's own case (one project, `a` resumed, cap 1) every tick finds the gate closed at :473 for `b` and breaks at :494, so `b` never gets its `run-auto-resume-held` event and the plan's test (a) in watcher-limit-resume.test.mjs fails — in Step 5, also replace `if (r.closed) break;` with `held(p, 'gate', gateText(<the gate of that check>)); continue;` (return the gate object from the lock callback, or read it from the cache), so every due plan after it gets the cached-gate record in the same tick (D5).

- [Logic / #395 D2] Step 4 (the go-retry drop of a failed record in step 4) does not say to clear `launch.launches` of the key; the sentence "Also clear `launch.launches` of the key" is under the step-5 (D1) path only — a failed start leaves `{ state: 'failed' }` in `launch.launches` until a relaunch (features/launch/routes.mjs:83-86, cleared only at :668), and that record makes `startBusy()` true (watcher.mjs:390) and `canAutoLaunch()` false (`plan.launch == null`, core/watch.mjs:302; `launch` row field at project-runs.mjs:313-314), so in a server that saw the failure the retried go plan never starts. Test (b) does not catch it because it writes the failed record straight into watch.json (as watcher-dash-launch.test.mjs:50 does), so no launch record exists in memory — make Step 4 say: both drop paths (go retry in step 4, changed lines in step 5) run `launch.launches.delete(proj.name + '/' + slug)`, and make test (b) (or one more case) use a real failed start (a launcher that prints `SKIP: preflight failed …`, as the watcher-waits test does) before the dash launch retry.

- [Commands / headless run] "How to verify" has `bash -n skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh` and `wc -l apps/dashboard/features/watcher/watcher.mjs`; Step 5 says "Check `wc -l …`" and Step 12 says "Run `bash -n` on the file" — no allow rule matches either command: .claude/settings.json:4-58 has no `Bash(bash -n*)` or `Bash(wc*)`, `RUN_EXTRA_ALLOW` (.claude/scripts/auto-pipeline.sh:82) has neither, and the fixed run rules (.claude/scripts/auto-pipeline.sh:567-577) have neither — the run stops as BLOCKED at those steps — drop `bash -n` (the launcher test already runs `bashN()` on the rendered file, test/bootstrap-project-codex-steps.test.mjs:347) and replace `wc -l` with `grep -c "" apps/dashboard/features/watcher/watcher.mjs` (`Bash(grep *)`, settings.json:25), in Steps 5 and 12 and in How to verify.

### Non-blocking concerns

- [Logic / D1] The step-5 drop of a failed start whose lines changed does not check `p.run` or the worktree. The launcher writes a report and keeps the worktree for some failed starts ("SKIP: preflight failed … (worktree kept; fix the cause, then Resume)", templates/…/auto-pipeline.sh:1978; install failure :1969-1972). For such a plan the drop sends `auto-launch-reset … checked again`, but the next line `if (next.launched[p.slug] || p.run) continue;` (watcher.mjs:295) still skips it — the event is wrong and the failed record is lost. Drop only when `!p.run && !p.worktree`.
- [Logic / D1] A go-plan start records `waits: null`. When the lead later adds a `Waits for:` line to that plan, `failedStartRetry().lines` is false (no old lines), and `dash launch` refuses a plan with Waits for lines and a failed record (Step 7). That is a dead end, as in #395. Treat `rec.waits === null` (a new record of a go start) with an array `conds` as changed lines.
- [Logic / D6] `engines_save` runs only at the launch's `engine_line` (auto-pipeline.sh:1987). That is after the install failure and the kept-worktree preflight failure (:1969-1980), which both say "fix the cause and Resume". A hand resume after them finds no engines file. Save next to the `rm -f` at :1863 (or before :1940-ish install step), not at :1987.
- [Logic / D6] Each hand resume restores the note and appends `restored from the last start`, then `engines_save` writes that note back. A second hand resume gives `…; restored from the last start; restored from the last start`. Append only when the note does not end with that text, or save before the append. Add a test case for two restores.
- [Logic / D6] A restore skips the dashboard's Codex usage guard (`codexNear()` in engines.mjs:127-129). A hand resume while Codex is near its limit gets `codex` steps back. Say this in the docs paragraph, or accept it as a decision.
- [Security / D4] The `refused` reason is `r.output` (launcher output, watcher.mjs:503). It goes into watch.json and into an event that the conductor chat reads. Other events pass launcher output through `redact()` (watcher.mjs:229, :252, :255). Redact the reason and cut it to one line and a maximum length.
- [Logic / D4] A held record of a plan that is due but not reached (after the `break` of a resume, watcher.mjs:498, or not due any more because of a quota hold) keeps its old reason. The row can then show `all run slots are in use` while the real hold is the quota hold. Remove the record of a plan that the loop did not reach this tick and that is not due, or say that the old reason stays until the next visit.
- [Logic / D4] `next.resumeHolds = { ...saved.resumeHolds }` spreads a bad value (a string) into character keys. Check the shape (an object, not an array), as Step 9 does for the row. Also clear `resumeHolds` in the `else` branch with no pipeline (watcher.mjs:552), as `pushWaits` is cleared.
- [File size / D7] watcher.mjs is at 765. Steps 3-5 add the start record call, two drop paths with events, the gate object cache, the `held()` helper, five held calls and the pruning loop, plus two imports: about 35-45 lines, so the file can end above 800. Put the pruning in a pure `resumeHoldsPrune()` of limit-resume.mjs, and name the fallback (the split as an open item) when the check fails. features/conductor/conductor.mjs has 797 lines; Step 6 takes it to about 800-801. It is not named in D7.
- [Tests / flake] The existing success answers are compared with `deepEqual` (watcher-dash-launch.test.mjs:12, :218, :220, :229, :397). With `slotWhy`, a closed gate check that is still fresh (for example after the gate-hold test at :246) adds a key, and these asserts fail at random. Say how the tests handle it (`resetGate()` plus one open gate check before them, or compare without `slotWhy`).
- [Tests / flake] Test (c) compares the commit time `%ct` (whole seconds) with the record's `at` (ms). A commit in the same second as `at` reads as earlier. Write the old record with `at: ago(5000)` or more.
- [Scope / #394] The ticket asks that "the plan row shows the held resume". The plan shows it only in the plan view (plan-detail.js). The list row text comes from page/js/slot-wait.js (`pushWait` at :51). Add `resumeHeld` there too, or write the deviation and its reason in the plan.
- [Text] The new 409 text "fix the cause, change the plan, push it and run dash launch again" is also given to a plan with Waits for lines and a failed record (Step 7). For that plan, dash launch refuses again after a change; the way out is to change its Waits for lines (D1). Give that case its own text.
- [Wiring] Step 7 uses `rel` for the `git log` call, but `rel` is set later (routes.mjs:722). Move it up or compute it at the check.
- [Old data] The count "5 launched records" comes from a command on the live state file. Not verified here (no read of live dashboard state).

### Edge cases the plan should address

- A failed start that left a run report or a worktree (auto-pipeline.sh:1969-1980) — D1 must not drop it, or the event lies and the failed mark goes.
- A go-plan start (`waits: null`) whose plan later gets a Waits for line — today a dead end for both the watcher and dash launch.
- The same dash launch retry twice before the watcher tick, and a retry whose start fails again — the second failed record has a new `at`, so the retry go record goes at watcher.mjs:292 and the next dash launch gives 409 (hash unchanged). Add one assert for this.
- Two hand resumes in a row — the note must not grow.
- A due plan that the loop does not reach (after a resume `break`) and a plan that is no longer due — its held record and the row text.
- A `resumeHolds` value with a bad shape in watch.json (string, array, null record).
- The engines file of a run whose sprint has ended since the first start — the restore brings back the old sprint engines. Write the rule in the docs paragraph.

### Checklist
- [ ] All referenced files, lines, sections and symbols exist as stated (all exist; `createHash` in core/watch.mjs breaks its no-import rule)
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done) (test/bootstrap-project-plan-lanes.test.mjs:160 missing)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [ ] Scope stays inside the goal; no open decision is taken silently (the list-row part of #394 is not covered and not named)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (tenant or owner, when the project scopes data) per endpoint (no new endpoint; the changed answers are covered, the 403 cross-origin check exists at watcher-dash-launch.test.mjs:76-78)
- [x] Restart after dashboard changes respected
- [ ] No npm dependencies respected (no package added, but the `node:crypto` import breaks the core/watch.mjs no-import rule and its test)
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (test (b) cannot catch the missing launch-record clear; the plan-lanes test is not updated)
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`bash -n` and `wc -l` have no allow rule)

```
Update the plan at .plans/20261220-102518-run-start-resume-reliability.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Do not import node:crypto in apps/dashboard/core/watch.mjs: that file must have no imports (core/watch.mjs:2 and the test at apps/dashboard/test/watch.test.mjs:12-16). Put planHash() in a new small core module (for example core/plan-hash.mjs) and let startRecord() and failedStartRetry() take the hash as an argument; update Steps 1, 3 and 7, Affected files and the unit tests. (evidence: apps/dashboard/test/watch.test.mjs:14)
2. Add test/bootstrap-project-plan-lanes.test.mjs to Affected files and to Step 13: update the expected note text at line 160 and its comment at line 155; also update the template comment at templates/core/dot-claude/scripts/plan-lanes.mjs:299. (evidence: test/bootstrap-project-plan-lanes.test.mjs:159-160)
3. In Step 5, also replace `if (r.closed) break;` (watcher.mjs:494) with a held record of kind gate (the gate of that check, gateText()) and `continue`, so the first due plan that finds the gate closed inside the start lock gets its event too. (evidence: apps/dashboard/features/watcher/watcher.mjs:473, :494)
4. In Step 4, say that both drop paths (the go retry in step 4 and the changed lines in step 5) delete `launch.launches` of the key; and make the dash launch retry test start from a real failed start (a launcher that prints SKIP: preflight failed), not only from a record written into watch.json. (evidence: apps/dashboard/features/launch/routes.mjs:83-86, :668; apps/dashboard/features/watcher/watcher.mjs:390; apps/dashboard/core/watch.mjs:302)
5. Remove `bash -n …` and `wc -l …` from How to verify, Step 5 and Step 12: they have no allow rule for a headless run. Use `grep -c "" apps/dashboard/features/watcher/watcher.mjs` for the line count; the launcher test already runs bash -n on the rendered file. (evidence: .claude/settings.json:4-58; .claude/scripts/auto-pipeline.sh:82, :567-577)

SHOULD FIX:
1. Drop a failed start by changed lines (D1) only when the plan has no run report and no worktree. (evidence: templates/core/dot-claude/scripts/auto-pipeline.sh:1978; apps/dashboard/features/watcher/watcher.mjs:295)
2. Treat a failed go-plan record (`waits: null`) with a Waits for line now as changed lines in failedStartRetry(). (evidence: apps/dashboard/features/watcher/watcher.mjs:276-277)
3. Save the engines file at the launch next to the rm -f of line 1863, before the install and preflight failures that say "fix the cause and Resume". (evidence: templates/core/dot-claude/scripts/auto-pipeline.sh:1863, :1969-1980, :1987)
4. Do not append "restored from the last start" again when the restored note has it already; add a test of two restores.
5. Pass the refused reason through redact(), one line, with a maximum length, before it goes into watch.json and the event. (evidence: apps/dashboard/features/watcher/watcher.mjs:229, :503)
6. Remove or refresh held records of plans that the resume loop did not reach and that are not due; check the shape of saved.resumeHolds; clear resumeHolds when the project has no auto-pipeline.sh. (evidence: apps/dashboard/features/watcher/watcher.mjs:498, :552)
7. Put the pruning of resumeHolds in a pure helper of limit-resume.mjs, and name what happens when watcher.mjs ends above 800 lines; name conductor.mjs (797 lines) in D7. (evidence: wc -l apps/dashboard/features/watcher/watcher.mjs = 765, apps/dashboard/features/conductor/conductor.mjs = 797)
8. Say how the existing deepEqual checks of dash launch success answers stay stable with slotWhy. (evidence: apps/dashboard/features/watcher/watcher-dash-launch.test.mjs:12, :218, :220, :229, :397)
9. In test (c), write the old failed record with an `at` at least 5 s before the new commit (%ct has whole seconds).
10. Show resumeHeld in the plan list row too (page/js/slot-wait.js), or write the deviation from #394 with its reason. (evidence: apps/dashboard/page/js/slot-wait.js:51)
11. Give the 409 of a plan with Waits for lines and a failed record its own text (change the Waits for lines), not "change the plan, push it and run dash launch again".
12. In Step 7, compute `rel` before the git log call (today it is set at routes.mjs:722).

ADD THESE EDGE CASES:
- A failed start that left a run report or a worktree: no D1 drop.
- A go-plan start that failed, then the plan gets a Waits for line.
- A dash launch retry whose new start fails again: the retry go record goes, and the next dash launch gives 409.
- Two hand resumes in a row: the engines note does not grow.
- A held record of a plan that the loop did not reach, or that is no longer due.
- A bad resumeHolds shape in watch.json.
- An engines file of a sprint that ended after the first start.

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.
