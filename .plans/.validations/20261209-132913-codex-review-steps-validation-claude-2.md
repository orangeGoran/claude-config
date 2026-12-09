**Validation round:** 2

## Plan validation: 20261209-132913-codex-review-steps.md

**Verdict:** APPROVE WITH CHANGES

The round-1 fixes hold up. I checked them against the code: `VERIFY_ENGINE_HINT` and the nested `@@IF@@` blocks, the chain test, the merge in POST, the `nearPct` from the server, and the `finally` cleanup. Two new gaps would make the plan's own checks fail. First, an existing page test asserts the exact `settingsDirty` line, which Step 7 changes. Second, the new Codex skill would fail the required `bare-commands` check of `verify.mjs`. Both have small, clear fixes. I did not flag the two open owner questions (sandbox, where the hook checks run), as the briefing asked.

### Blocking issues

- [Breaking changes] Step 7 appends `|| JSON.stringify(engines) !== enginesSaved` to `settingsDirty`. The existing page test `apps/dashboard/test/dashboard.test.mjs:1021` asserts the exact line `/settingsDirty = \(\) => JSON\.stringify\(rows\) !== savedRows \|\| gateMax !== gateSaved;/`, so the change makes `node --test apps/dashboard/test/dashboard.test.mjs` fail. The plan's **Breaking changes** section does not list this consumer (the code is at `apps/dashboard/page/app.js:4720`). — Fix: list the assertion under Breaking changes, and update it in Step 7 to the new line (also keep the comment at `dashboard.test.mjs:1020`: the engine selects count as an edit too).
- [Template gap / verify check] Step 13 creates `templates/modules/test-review/dot-codex/skills/test-review/SKILL.md`, but its listed text has no line about bare commands. `skills/bootstrap-project/scripts/verify.mjs:206-210` (`bare-commands`, **required**) walks `.codex/skills/**/SKILL.md` and fails each file that does not contain the word "bare". The test-review module is on by default (`render.mjs:411`, `DEFAULT_OFF = ['contracts-jump']`), so `test/bootstrap-project.test.mjs:28-37` ("a fresh render passes every required verify check") fails, and every upgraded repo gets a failing verify check. The sibling Codex skill has the line (`templates/modules/codex/dot-codex/skills/validate-implementation/SKILL.md:33`: "Run shell commands bare: one command per call, no pipes, `&&`, redirection or heredocs."). — Fix: add that line to the Step 13 skill text, and add "bare" to the Step 9/Tests assertions on the rendered Codex skill.

### Non-blocking concerns

- [Browser test] Item 3 says "Change the select and close the pane without saving … the unsaved-edits rule asks first". The ✕ close button calls `closeLog()` directly and asks nothing (`apps/dashboard/page/app.js:4339-4340`). `settingsDirty()` is read only when ⚙ Settings opens again, which keeps the form (`app.js:4704`), by "＋ Add project", which confirms (`app.js:4807`), and by `appStatus()` (`app.js:6547`). As written, the browser test reports a false finding. — Suggestion: "change the select, then click ⚙ Settings again: the form keeps the edit; click ＋ Add project: the confirm 'Leave settings without saving your changes?' shows".
- [Scope / shared files] The Context says plan 9 (ship by script, #113) is "not written yet". It is written: `.plans/20261209-132846-ship-by-script.md`, which names this plan as a shared-file owner (its line 30). The Context also leaves out two other open plans that touch the same code:
  - `.plans/20261207-154301-dashboard-routes-launch.md` moves `runLauncher`, `GATE_FILE`, `loadGate`/`saveGate`, `writeJsonFile` and both `/api/launch-gate` rows into `routes/launch.mjs`. Its test asserts that `server.mjs` has no `const runLauncher` (its line 151). This plan adds code to `runLauncher()` and uses `writeJsonFile` next to `GATE_FILE`.
  - `.plans/20261207-212429-quota-guard.md` edits the same `openSettings()` gate card, the same `settingsDirty` line and the same exact test assertion (its step 18).
  - Suggestion: list these overlaps and say how the second merge resolves them. For example: when 3c lands first, the `AUTO_PIPELINE_ENGINE_*` env goes into `routes/launch.mjs` `runLauncher` through `ctx`, and `saveEngines()` needs its own JSON write helper.
- [Tests / env leak] `engine_args`/`engine_line` "no env" cases: `pipelineBash()` spreads `process.env` (`test/bootstrap-project.test.mjs:122`). A run that the dashboard launches with `AUTO_PIPELINE_ENGINE_TEST_REVIEW=codex` passes that value down to the session's `npm test`, and the "no env → empty" case then fails. The existing pattern sets the value to `''` (`test/bootstrap-project.test.mjs:4646`, `{ AUTO_PIPELINE_FRESH_SESSIONS: '', ...env }`). — Suggestion: set all three `AUTO_PIPELINE_ENGINE_*` to `''` in the base env of those tests.
- [Reference mirror] The Step 7 save shows `alert('⚠️ ' + (e.error || …))` with no guard. The gate save it mirrors guards with `if (!g.output)` (`app.js:4820`), because `post()` already alerts `r.output` (`app.js:4168`). Without the guard, a non-JSON answer shows two alerts. — Suggestion: mirror the guard.
- [Template gating] Step 10 does not say which `@@IF@@` block holds the new Phase 3 sentences. The code-review sentence belongs inside `@@IF CODEX_IN_VERIFY@@` (`skill-auto-pipeline/SKILL.md:197-199`). The test-review sentence belongs inside a nested `@@IF MOD_CODEX@@` in `@@IF MOD_TEST_REVIEW@@` (`:200-203`). Otherwise a repo with Codex off reads Codex rules, which is the same mismatch that round-1 F2 fixed for `skill-4-verify`. The `argument-hint` (`:10`) is not gated. That is acceptable (an unused option runs on Claude), but say so.
- [Contracts] The page hard-codes the labels `verify › code-review` and `verify › test-review` for "the two known steps" (Step 6). That is a second copy of the step list, against the decision "the page has no copy of the list". — Suggestion: `GET /api/engines` also returns `labels`, or the label is derived from the step name.
- [Docs] `docs/plans-dashboard.md:954-955` (**Environment**) lists `DASH_RELATED_REPOS`/`DASH_LOCAL_REPOS` as "not a setting: the dashboard sets it for each pipeline launch". `skills/bootstrap-project/references/contracts.md:20` (**Fixed names**) has the env contract row of `DASH_RELATED_REPOS`. The three `AUTO_PIPELINE_ENGINE_*` values fit both places; Steps 14 and 15 put them only in **Run report** and the new section.
- [Parent consistency] The parent's "Later" section names the Timeline line `engines: …` (`.plans/20261209-132913-codex-per-step-parent.md:32`). The plan writes `engines requested: …`. The parent needs a one-word edit by the conductor or the owner; this plan does not edit the parent.
- [Security of HTML] `engineCardHtml()` imports only `esc` (`page/js/text.js:6`), which does not escape quotes. The step names go into `data-engine="…"` attributes. They come from server constants today, so there is no live risk. Use them only as known values, or add an attribute escape.

### Edge cases the plan should address

- An old Codex reading. `usageWindows()` sets `reset` only when `resetsAt` is set and past (`apps/dashboard/server.mjs:4805-4807`). A session file with `resets_at` 0, or a reading from days ago, keeps a window at 93 % and turns every `codex` step into `claude` with no end. The quota-guard plan uses an age limit on `at`. Consider the same rule for `codexNear()`, with a test.
- An orphaned `codex exec`. The verify session can end (a crash, the session cap) while the background Codex still writes in the worktree. A resume then records a new tree mark while Codex goes on changing files, or runs a second Codex on the same tree. Say what Step 12 does when a `-codex.txt` output file or a live Codex for this worktree exists.
- Two runs at the same time, each with a Codex test-review (two worktrees), share one Codex quota. The second can fall back in the middle of the step. The fallback covers it, but the Timeline should show which run fell back and why.
- A hand launch (no env) and a repo without the Codex module: confirm that the Timeline line still says `requested … codex` only when the env said so, and that verify row 1 names the engine that really ran (this is covered by the "requested" decision; keep a test of it).

### Checklist

- [ ] All referenced files, lines, sections and symbols exist as stated (plan 9 is not "not written yet"; the other references check out: `runLauncher` `server.mjs:1001-1029`, `usageCodex` `:4825`, `GATE_FILE` `:3002`, `loadGate`/`saveGate` `:4339-4343`, the `/api/launch-gate` rows `:7456`/`:7653`, `fresh_flag`/`fresh_args` `auto-pipeline.sh:646-665`, the launch and resume lines `:1076-1079`/`:1269-1272`, `usage()` `sed -n '2,39p'` `:113`, `CODEX_IN_VERIFY` `render.mjs:998`, nested `@@IF@@` supported `render.mjs:1072-1096`)
- [x] Reference implementation mirrored, deviations justified (the one small mirror gap is the alert guard, listed above)
- [ ] Breaking changes for changed symbols listed (consumer search done): `dashboard.test.mjs:1021` is missing
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [ ] Scope stays inside the goal; no open decision is taken silently (scope is fine; the overlaps with sibling plans are not named)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (local server with no sign-in, as `/api/launch-gate`; there is no 401/403 or tenant)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (minor: the page copies the step labels)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`node --test*` `.claude/settings.json:38`, `node .claude/scripts/changelog-validate.mjs*` `:46`, `node .claude/scripts/check-slot.mjs *` `:36`; no deny rule matches)

```
Update the plan at .plans/20261209-132913-codex-review-steps.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. List the exact page assertion `assert.match(page, /settingsDirty = \(\) => JSON\.stringify\(rows\) !== savedRows \|\| gateMax !== gateSaved;/)` under Breaking changes, and in Step 7 update it to the new settingsDirty line (with the engines part). (evidence: apps/dashboard/test/dashboard.test.mjs:1020-1021, apps/dashboard/page/app.js:4720)
2. Add the line "Run shell commands bare: one command per call, no pipes, `&&`, redirection or heredocs." to the Codex test-review skill of Step 13, and assert "bare" in the template test of the rendered `.codex/skills/test-review/SKILL.md`. Without it the required verify check `bare-commands` fails in every rendered repo and in the test "a fresh render passes every required verify check". (evidence: skills/bootstrap-project/scripts/verify.mjs:206-210, test/bootstrap-project.test.mjs:28-37, skills/bootstrap-project/templates/modules/codex/dot-codex/skills/validate-implementation/SKILL.md:33)

SHOULD FIX:
1. Rewrite Browser test item 3: the ✕ close does not ask. Check instead that ⚙ Settings opened again keeps the edited select, and that ＋ Add project shows the "Leave settings without saving your changes?" confirm. (evidence: apps/dashboard/page/app.js:4339-4340, 4704, 4807)
2. In Context, say that plan 9 is written (.plans/20261209-132846-ship-by-script.md), and name the shared code with .plans/20261207-154301-dashboard-routes-launch.md (it moves runLauncher, GATE_FILE, loadGate/saveGate, writeJsonFile and the /api/launch-gate rows into routes/launch.mjs, and asserts server.mjs has no `const runLauncher`) and with .plans/20261207-212429-quota-guard.md (same openSettings gate card, settingsDirty line and test assertion). Say how the second merge resolves each one. (evidence: .plans/20261207-154301-dashboard-routes-launch.md:13-15,151; .plans/20261207-212429-quota-guard.md:144)
3. In the engine_args/engine_line template tests, set AUTO_PIPELINE_ENGINE_CODE_REVIEW, AUTO_PIPELINE_ENGINE_TEST_REVIEW and AUTO_PIPELINE_ENGINE_NOTE to '' in the base env, so a run launched with the engine env does not fail the "no env" cases. (evidence: test/bootstrap-project.test.mjs:122, 4646)
4. In Step 7, alert only when `!e.output`, as the gate save does, because post() already alerts `output`. (evidence: apps/dashboard/page/app.js:4168, 4820)
5. In Step 10, put the code-review sentence of Phase 3 inside `@@IF CODEX_IN_VERIFY@@` and the test-review sentence inside a nested `@@IF MOD_CODEX@@` in `@@IF MOD_TEST_REVIEW@@`; say that the unconditional argument-hint is accepted. (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:10, 197-203)
6. Send the step labels from GET /api/engines (or derive them from the step name), so the page holds no copy of the step list. (evidence: plan Step 6 and the decision "The settings card reads the step list and the limit from the server")
7. Add the three AUTO_PIPELINE_ENGINE_* values to the Environment table of docs/plans-dashboard.md (as DASH_RELATED_REPOS) or to Fixed names of contracts.md. (evidence: docs/plans-dashboard.md:954-955, skills/bootstrap-project/references/contracts.md:20)

ADD THESE EDGE CASES:
- An old or reset-less Codex reading (resets_at 0, or a reading days old) keeps a window "near" with no end; add an age limit to codexNear() with a test (server.mjs:4805-4807).
- An orphaned codex exec from a crashed verify session still writing in the worktree when a resume starts Step 12 again.
- Two runs at the same time with a Codex test-review share one quota; the Timeline names which run fell back and why.

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.

.plans/.validations/20261209-132913-codex-review-steps-validation-claude-2.md
