**Validation round:** 1

## Plan validation: 20261209-132913-codex-review-steps.md

**Verdict:** APPROVE WITH CHANGES

The plan names the right files, symbols and patterns. The server, page, launcher and render references match the code. Four issues need a change before the run. Two make tests that the plan specifies impossible to write as stated. One gives wrong revert-check data under the Codex sandbox. One contradicts an owner decision in the parent plans.

### Blocking issues

- [Tests / harness] The planned chain test cannot test the launcher as described. `chainSetup().run()` does not run the launch or resume block of `auto-pipeline.sh`. It calls `start_session` directly, with the prompt and chain that the test gives through `CHAIN_PROMPT` and `CHAIN_CHAIN` (test/bootstrap-project.test.mjs:4435-4444). So setting `AUTO_PIPELINE_ENGINE_TEST_REVIEW=codex` changes no prompt. Also, a chain prompt does not "end its options with ` --test-review-engine=codex`": `start_session` appends `--start-at=<phase> --handoff=<file>` (and `--suite-result=`) after the chain text (templates/core/dot-claude/scripts/auto-pipeline.sh:866, :869). As written, the test fails, or it gets rewritten into a test that proves nothing. — Fix: test `engine_args` and `engine_line` alone (already planned). Check the launch and resume wiring as text, as the existing launch-line test does (test/bootstrap-project.test.mjs:4697-4716). For a behavior test of the chain, pass `prompt`/`chain` = `base + ' --test-review-engine=codex'` and assert that each chain prompt *contains* the option before `--start-at=`. Do not claim that the env flows through `chainSetup()`.

- [Tests / render] Step 12 and the Tests section contradict each other. Step 12 puts the Codex part of Step 2.5 inside `@@IF MOD_TEST_REVIEW@@` with a nested `@@IF MOD_CODEX@@`. Step 11 puts the `--test-review-engine` `argument-hint` inside `@@IF CODEX_IN_VERIFY@@`. The Tests section says: "with `pipeline.codexInVerify: false` none of the engine texts". With `codexInVerify: false`, `MOD_CODEX` stays true (render.mjs:996-998). The rendered Step 2.5 would then still have `--test-review-engine=codex` and `codex exec --sandbox workspace-write`, and that test fails. The `argument-hint` would also not list an option that the body accepts. — Fix: pick one switch for the test-review engine text, and use it in the body, the description and the `argument-hint`. Either nest Step 2.5's Codex part under `CODEX_IN_VERIFY` (the 8a scope is "verify"), or keep `MOD_CODEX` and change the test so that `codexInVerify: false` removes only the code-review engine texts.

- [Edge case / wrong data] The Codex sandbox can turn a test failure into a false KILLED or a false `POSSIBLE PRODUCTION BUG`. test-review classifies KILLED as "at least one test failed on an assertion" and runs no baseline of the command on the unchanged code (templates/modules/test-review/dot-claude/skills/test-review/SKILL.md:51-56). Step 4 item 2 records any new test that fails against the real code as `POSSIBLE PRODUCTION BUG` (:63). Under `workspace-write` with no network, these things fail inside a test, not only "at start": a test that listens on localhost (most `apps/dashboard/test/*` server tests), and the "Test (full)" row. That row runs `check-slot.mjs`, which writes its slot pool in `~/.cache/claude-check-slots` (.claude/scripts/check-slot.mjs:525), outside the worktree. The replacement in Step 13 covers only "a test that fails to start" (`EPERM`/`EACCES` on `listen`/`connect`). So the `Revert checks:` line that `qualityFields()` reads can count sandbox refusals as kills, and a sandbox refusal can fail the Tests row as a production bug. — Fix: add a replacement to the Codex skill. Before each revert check, run its command once on the unchanged code. A failure there → `INVALID (sandbox: <reason>)`, not KILLED. For a new test that fails on the real code with a sandbox error (`EPERM`, `EACCES`, `Operation not permitted`, any path outside the worktree or the temp folder) → `INVALID (sandbox: …)`, not `POSSIBLE PRODUCTION BUG`. Any `INVALID (sandbox: …)` (not only `network`) triggers the Claude fallback in Step 12 item 4.

- [Parent plan / owner decision] The plan moves the hook checks out of `auto-pipeline.sh` and runs `codex exec` from inside the Claude verify session. The owner decision of 2026-12-09 says "the hook checks run in `auto-pipeline.sh` after a Codex step" (.plans/20261209-132913-codex-per-step-parent.md:23). Item 8 of the grandparent says "`auto-pipeline.sh` runs `claude -p` or `codex exec` … The checks of the Claude hooks run in `auto-pipeline.sh` after a Codex step" (.plans/20261208-161147-pipeline-diet-3-parent.md:126). The plan lists this under "Decisions taken for the owner" (plan line 44) with a reason, but that section is for open points, not for changing a decision the owner already took. — Fix: move it to `## Questions for the owner` as Question 2 (Option A: checks in the verify session, as written; Option B: as the parent says), or say explicitly that it is a deviation from the owner decision and why. Keep the steps that do not depend on it.

### Non-blocking concerns

- [Codex skill text] Step 13 replaces the Agent dispatch with "do the reviewer's work yourself first". But test-review Step 1 also says "Never write a substitute review yourself" (templates/modules/test-review/dot-claude/skills/test-review/SKILL.md:28). Codex can read that line as a stop. — Add an explicit replacement for that sentence and for the "A second failure → `Test review: OFF`" rule.
- [Render scope] `.codex/skills/test-review/SKILL.md` goes in the codex module. It points to `.claude/skills/test-review/SKILL.md` and `.claude/agents/test-reviewer.md`, which exist only with the test-review module (templates/modules/test-review/dot-claude/…). With codex on and test-review off, the repo gets a skill that points nowhere. — Say so in the plan and accept it (Step 2.5 is then not rendered), or add a render test for that combination.
- [Allow rule] Step 8 says "Run `bash -n` on the file". No rule in `.claude/settings.json` `permissions.allow` (lines 4-51), in `RUN_EXTRA_ALLOW` (.claude/scripts/auto-pipeline.sh:71) or in `write_run_settings()` (:326-334) matches `bash -n …`, so a headless run stops there or wastes a turn. The `bash -n` test in `test/bootstrap-project.test.mjs` already covers it. — Drop the bare `bash -n` command from Step 8 and rely on the test.
- [Partial POST] `POST /api/engines` with `{ engines: { 'test-review': 'codex' } }` saves `cleanEngines(e)`, which resets every step that is not in the body to `claude`. An old tab, a script, or a page of 8a after 8b adds steps would then reset the other steps. — Merge with `loadEngines()` before the save (`{ ...loadEngines(), ...b.engines }`), and test it: a POST of one step keeps the other.
- [Test isolation] The watcher test writes `engines.json` and `<home>/.codex/sessions/…` into the shared test HOME (apps/dashboard/test/watcher.test.mjs:116-130 shares `home`). The plan removes only its projects. — Also remove both files in the `finally`, as dashboard.test.mjs does for `.codex` (apps/dashboard/test/dashboard.test.mjs:1863). The same applies to `engines.json` in dashboard.test.mjs.
- [Hard-coded value] The card foot says "a window is at 90 % or more" as fixed text, while `CODEX_NEAR_PCT` lives in `engines.mjs`. — Return `nearPct: CODEX_NEAR_PCT` from `GET /api/engines` and use it in the text (root AGENTS.md, Code rules: "Never hardcode a value that … a config … gives").
- [Consistency] Step 7 imports only `engineCardHtml`. The Wiring table imports `{ engineCardHtml, codexUsageText }`. — Make them the same.
- [Ambiguity] "`--no-codex` wins over it" (Step 11). Say what a round then does (Claude items 1–3 only). Also say whether a "Codex OFF for the run" from Step 1 (missing CLI, quota) sends Step 2.5 straight to the Claude fallback, with no second `login status` or `codex exec`.
- [Misleading Timeline] In a repo with `codexInVerify: false`, or with no codex module, the launcher still writes `engines: code-review codex` and passes the option, but `/skill-4-verify` ignores it. The run report then names an engine that did not run. Row 1 and the Tests row give the real engine, so this is minor. — Add one sentence that the Timeline line is the request, and the verify rows are the result.
- [Parallel plans] `.plans/20261209-132846-ship-by-script.md` also edits the template `auto-pipeline.sh` (`write_run_settings()`) and the template `skill-auto-pipeline/SKILL.md` (items 5–6) (ship-by-script.md:101-102, :136). The plan's Context lists shared files only with #111. — Name this plan too (different parts of the same files: a merge, not a conflict of meaning).
- [Example] The Goal example shows the Timeline line as `- 09:00:05 — engines: …`. `now()` prints `%Y-%m-%d %H:%M:%S` (templates/core/dot-claude/scripts/auto-pipeline.sh:115). Cosmetic.

### Edge cases the plan should address

- A Codex test-review that times out at 60 minutes while a revert edit is applied. Item 5 does the crash recovery only when the report has a `## Revert check in progress` section, so say that the timeout path always runs item 5 before the fallback. The plan says "Before the fallback, apply item 5", which is good. Also say that the background Bash is killed first, so Codex cannot edit during the recovery.
- A step value of `codex` with Codex OFF for the whole run in Step 1 (quota). Step 2.5 should not try Codex again.
- `engines.json` holds valid JSON that is not an object (`[]`, `"codex"`). `cleanEngines()` covers it; keep the test.
- Two tabs save the card at the same time. The last write wins (same as `launch-gate.json`). This is acceptable, but with the partial-POST merge above, each tab keeps the other's step.
- A resume of a run that started before the owner changed the setting. The resume reads the setting of now, not the setting at launch. Say that this is intended, because the Timeline gets a new `engines:` line on each resume.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (server.mjs `runLauncher()` :1001, `GATE_FILE` :3000, `writeJsonFile` :4274, `loadGate()` :4337, `usageCodex()` :4819, `/api/launch-gate` rows :7451/:7648; app.js `openSettings()` :4703; template auto-pipeline.sh `fresh_flag()` :646, `fresh_args()` :658, `usage()` `2,39p` :113, resume :1076-1079, launch :1176/:1269-1271; skill-4-verify `@@IF` blocks; render.mjs nested `@@IF` support :1072-1096)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: no server or Insights reader parses `--stop-after=` or `--fresh-sessions` from the prompt; the `pgrep` match is unchanged)
- [x] Wiring & registration matches the code (declared, exported, imported, registered), apart from the import mismatch in Step 7
- [ ] Scope stays inside the goal; no open decision is taken silently (hook checks location vs owner decision)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no sign-in and no scopes on the local dashboard, as `/api/launch-gate`)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (two planned tests cannot work as written)
- [x] Docs: current state only respected
- [x] Contracts respected (no shared contract source)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node --test*)`, `Bash(node .claude/scripts/changelog-validate.mjs*)`, `Bash(node .claude/scripts/check-slot.mjs *)`; no deny rule matches). Step 8's `bash -n` has no rule (non-blocking above).

```
Update the plan at .plans/20261209-132913-codex-review-steps.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Rewrite the chain test in Tests (block "engine per step"). chainSetup().run() calls start_session with the prompt and chain the test passes (CHAIN_PROMPT/CHAIN_CHAIN), so the AUTO_PIPELINE_ENGINE_* env does not reach any prompt. Chain prompts also end with --start-at=… --handoff=…, not with the engine option. Check the launch and resume wiring as text (as the launch-line test does), and for the chain pass prompt/chain with the option and assert that each chain prompt contains it before --start-at=. (evidence: test/bootstrap-project.test.mjs:4435-4444, templates/core/dot-claude/scripts/auto-pipeline.sh:866,869)
2. Make Step 11, Step 12 and the render tests use one switch for the test-review engine text. Today Step 12 nests it under MOD_TEST_REVIEW + MOD_CODEX, the argument-hint under CODEX_IN_VERIFY, and the test expects "codexInVerify: false → none of the engine texts", which fails because MOD_CODEX stays true. (evidence: skills/bootstrap-project/scripts/render.mjs:996-998)
3. Add sandbox rules to the Codex test-review skill (Step 13) and the fallback (Step 12 item 4). Before each revert check, run its command on the unchanged code; a failure → INVALID (sandbox: <reason>), not KILLED. A new test that fails on the real code with a sandbox error (EPERM, EACCES, Operation not permitted, a write outside the worktree or the temp folder, for example check-slot's ~/.cache pool) → INVALID (sandbox: …), not POSSIBLE PRODUCTION BUG. Any INVALID (sandbox: …) starts the Claude fallback. (evidence: templates/modules/test-review/dot-claude/skills/test-review/SKILL.md:51-56,63; .claude/scripts/check-slot.mjs:525)
4. Move "The hook checks after a Codex test-review run in the Claude verify session, not in the launcher" from Decisions taken for the owner to Questions for the owner (Question 2, Option A as written, Option B as the parent says), or mark it as an explicit deviation from the owner decision with the reason. (evidence: .plans/20261209-132913-codex-per-step-parent.md:23; .plans/20261208-161147-pipeline-diet-3-parent.md:126)

SHOULD FIX:
1. In Step 13, add a replacement for "Never write a substitute review yourself" and for the "second failure → Test review: OFF" rule. (evidence: templates/modules/test-review/dot-claude/skills/test-review/SKILL.md:28)
2. State what happens with the codex module on and the test-review module off: the new Codex skill points to files that do not exist. Accept it in writing, or add a render test. (evidence: templates/modules/test-review/dot-claude/)
3. Remove the bare `bash -n` command from Step 8. It has no allow rule, and the bootstrap test already runs bash -n. (evidence: .claude/settings.json:4-51, .claude/scripts/auto-pipeline.sh:71,326-334)
4. Make POST /api/engines merge the body with loadEngines() before the save, and add a test: a POST of one step keeps the other step.
5. In the watcher and dashboard tests, remove engines.json and <home>/.codex in the finally. (evidence: apps/dashboard/test/dashboard.test.mjs:1863)
6. Return CODEX_NEAR_PCT from GET /api/engines and use it in the card text, instead of a fixed "90 %".
7. Make the Step 7 import match the Wiring table ({ engineCardHtml, codexUsageText } or only engineCardHtml).
8. Say what a round does with --no-codex plus --code-review-engine=codex, and that "Codex OFF for the run" from Step 1 sends Step 2.5 straight to the Claude fallback.
9. Name .plans/20261209-132846-ship-by-script.md in Context as a plan that edits other parts of the template auto-pipeline.sh and skill-auto-pipeline/SKILL.md. (evidence: .plans/20261209-132846-ship-by-script.md:101-102,136)
10. Say that the Timeline engines line is the requested engine, and that the verify rows name the engine that ran (a repo with codexInVerify false or no codex module ignores the option).

ADD THESE EDGE CASES:
- A 60-minute timeout during a revert check: kill the background Codex first, then the item 5 recovery, then the fallback.
- A resume after the owner changed the setting uses the setting of now (a new engines line per resume).
- engines.json with valid JSON that is not an object ([], "codex") gives all claude.
- Two tabs save at the same time: the last write wins, and with the merge each keeps the other's step.

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.
