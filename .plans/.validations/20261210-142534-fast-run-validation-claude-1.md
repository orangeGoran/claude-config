**Validation round:** 1

## Plan validation: 20261210-142534-fast-run.md

**Verdict:** APPROVE WITH CHANGES

The plan is mostly correct. I checked its anchors, symbols and measurements against the repo, and they hold:
- The core is 15,966 bytes in the `all` and `noBrowser` fixtures. I measured this with the budget test.
- The "The phase files:" line is at SKILL.md:146 and is 239 bytes.
- The usage line range is `2,41p` (auto-pipeline.sh:115), and the header grows by one line.
- The `start_session` lines are at :1126 and :1318. The chain lines are at :1124-1125 and :1316-1317.
- `git worktree add` is at :1225, and the report heredoc with `- **Mode**:` is at :1261.
- `runExtra.push(CHECK_SLOT_RULE)` is at render.mjs:706.
- The AGENTS.md.tmpl sentence is at :99.
- In contracts.md, the layout row is at :12 and the D<n> ticket states are at :58.
- skill-5-ship has Step 4 "Use the pairs…" at :195, Step 5.5 row b at :354, and Step 5 Findings at :278 (open D<n> lines without a ticket are already listed).
- The decision-sheet Step 5 shape is at :135-201.
- In the tests, `PIPELINE_FILES` is at :1615, the Where you are rows at :5221-5229, and the launch/resume test at :4733-4751.

Two problems block approval:
- One How to verify command has no headless allow rule.
- A resume after `NEEDS DECISION` can skip owner-answered Implement steps.

There are also several should-fix gaps.

### Blocking issues

- [Commands / headless allow] `bash -n skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh` (How to verify, line 185, and step 6 "Run `bash -n` on the rendered file") matches no allow rule. It is not in `.claude/settings.json` allow (:4-50, the only `Bash(bash…` rule is `Bash(bash .claude/scripts/workflow-complete-step.sh*)` at :45), not in `RUN_EXTRA_ALLOW` of `.claude/scripts/auto-pipeline.sh:71`, and not in the fixed rules of `write_run_settings()` (:326-334). Why it breaks: the headless run stops as BLOCKED when it reaches this command. Fix: drop the `bash -n` line from How to verify and from step 6. The unit test "the launch and resume lines … and the script parses" already runs `bash -n` inside `node --test`, and the plan's launcher-text test says "`bash -n` passes". If a bare command is still wanted, add an allow rule in the same change.
- [Edge case / resume after NEEDS DECISION] The plan's **Where you are** row is "`--fast` … → `phase-fast.md` (before every other row)" (step 2). This row overrides the existing row "A resume after `NEEDS DECISION` → `needs-decision.md`, then the file of the first unfinished phase" (SKILL.md:142). The phase-fast **Resume** rule (step 1) starts at "the first of items 1–4 with no `fast: <item> done` line". Item 1 writes `fast: implement done` with status `IMPLEMENTED`. `needs-decision.md:16` says that when `/skill-2-implement` reports open questions, the run finishes the phases that do not depend on them, then sets `NEEDS DECISION`. So a fast run whose Implement left an owner question writes `fast: implement done`, runs items 2–4 and stops. After the owner answers, the resume skips item 1 and goes on to the commit and the PR. The steps that `/skill-2-implement` skipped for the question are never done. Why it breaks: the run ships incomplete work. Fix: write `fast: implement done` only when no question is left after `needs-decision.md` item 1 (the policy). Add a **Resume** case to phase-fast.md: "a resume after `NEEDS DECISION`: read `needs-decision.md` first, do the skipped Implement steps (item 1 again), then items 2–4". Add a text test for it.

### Non-blocking concerns

- [Resume text] The phase-fast **Resume** says "start at the first of items 1–4 with no `fast: <item> done` Timeline line; when all four are there, go to item 5". Only three such lines exist (`implement`, `checks`, `review`; see Decisions, "The fast items write Timeline lines", and Contracts). Item 2 (the guard) has no done line, so "all four" can never be true, and a literal reading always restarts at item 2. Suggestion: say "items 1, 3 and 4 (the three `fast: … done` lines)". Item 2 runs again whenever item 3 is not done (it is cheap and safe). When all three lines exist, go to item 5.
- [Tests that pass without the feature: run overlay] The planned test "check_run_permissions passes with it" passes without the feature. `run_commands()` (templates/.../auto-pipeline.sh:431-450) does not list any lane-check command, so the preflight never checks the rule. The existing pattern for check-slot echoes the command in `run_commands()` (:437) and has a negative test: without the rule, the output is `FATAL: preflight … check-slot.mjs full` (test/bootstrap-project.test.mjs:2203-2211). Suggestion: add `echo "node .claude/scripts/lane-check.mjs diff --base origin/x"` to `run_commands()`, and mirror the check-slot test with a "without `LANE_CHECK_RULE` → exit 1, FATAL names lane-check" case. This also protects a kept CONFIG block that has an old `RUN_EXTRA_ALLOW`.
- [noSheet render text] Step 1 item 5 says "Do not run cut (d), item 7.5 or item 7.6". Cut (d) and item 7.6 exist only with `MOD_DECISION_SHEET` (phase-ship-finish.md:16-22, :58-60). A noSheet render would name items that do not exist. Suggestion: put "cut (d)" and "item 7.6" inside `@@IF MOD_DECISION_SHEET@@`, and keep "Do not run item 7.5" in both renders. Extend the noSheet test.
- [`--no-codex` without the codex module] `--no-codex` is an option of decision-sheet only when `MOD_CODEX` is on (decision-sheet SKILL.md:6, :9 vs :14, :28-29). Suggestion: put the `--no-codex` text of item 5 inside `@@IF MOD_CODEX@@`. Without Codex, item 5.3 already has no `--fix` and no `--codex-report`. Make the `all`-render test assert it only in a codex-on render.
- [Fall back keeps "no ticket"] Item 4 writes an `other repo` finding as a `D<n>` line with `ticket: none (fast run)`. **Fall back** does not reset this. After a fall back in pr mode, item 7.5 runs, and its "Which lines" (phase-ship-finish.md:29) takes only `open`, `would open in` and `failed` lines. So the now-full run opens no ticket for that defect, although defects.md:17 says "it becomes a ticket". Suggestion: in **Fall back**, set each `ticket: none (fast run)` to `ticket: open`.
- [Fall back, later resume] After a fall back at item 4, the Timeline has `fast: implement done` and `fast: checks done`, and the status may be `TESTED`. On a later `--resume` (the launcher passes no `--fast`), the core row "Test done → `phase-verify.md`" (SKILL.md:132) can read `fast: checks done` or `TESTED` as "Test done". That skips `/skill-3-test`, which the fall back requires. Suggestion: the **Fall back** text writes a Timeline line that the full rows read (for example `lane: fast → full (…); Test starts`). Say in **Where you are** or in phase-fast that `fast: … done` lines do not count as finished full-pipeline phases.
- [Insights line format] `qualityFields()` (apps/dashboard/insights.mjs:85-87, :96-128) reads `- Round <n>` and `F<n>.` lines with a ` — fixed|deferred|decided` state part, under `## Verification` and `## Code review`. apps/dashboard/AGENTS.md says these lines are a contract. The fast run's planned `## Verification` row "Code review `medium, 1 round, …`" gives no `Round` match. Its `open (pre-existing)` state counts as "other". Suggestion: write a `- Round 1` line and the `F<n>. <file:line> — <gist> — fixed|deferred …` form, as `/skill-4-verify` does, so Insights counts fast runs.
- [Parent: "short green decision sheet"] With `⏭ Test review`, `⏭ Finish` and `⏭ Codex` lines, decision-sheet Step 4 (:117-118) gives 🟡 ("a check was OFF or skipped"), not 🟢. skill-5-ship Step 5 (:294) counts each ⏭ as skipped in the `Checks:` line. The CI check still passes (it reads the boxes). Suggestion: state the intended result. Either accept 🟡 "(test review and finish not run: fast run)", or treat the fast-run ⏭ lines as planned skips, the same way `⏭ Browser test: none` is not counted (skill-5-ship:294).
- [Short browser check: compare.mjs warnings] With After shots only, `compare.mjs` writes one warning per change: `no "old" shot named … (run with QA_VERSION=old)` (skills/browser-usability-test/scripts/compare.mjs:219). `changeShot` uses `QA_VERSION=old|new`, not "before/after" (lib.mjs:398-402). Suggestion: say in item 3 that these warnings are expected in a fast run, and use the real names (`changeShot` with `QA_VERSION=new` only).
- [`/code-review medium`] The `medium` effort word is not in the repo. Only `high --fix` is used (skill-4-verify:57, :92), and the code-review skill is not in this repo. Not verified. The parent says "one `/code-review medium`", so this is consistent with the parent. The first real fast run (step 13) should confirm that the skill accepts `medium`.
- [Defects doc wording] defects.md:17 ("The owner decided already: it becomes a ticket") stays unchanged, but the fast run writes `ticket: none (fast run)`. Suggestion: add one line to defects.md (inside the split files, not the core) that names the fast-run exception and points to phase-fast.md. Then the two texts do not contradict each other.

### Edge cases the plan should address

- Resume after `NEEDS DECISION` in a fast run. It must do the skipped Implement steps (see the blocking issue).
- A fall back after item 4, then a resume. The full rows must not take `fast: checks done` as "Test done".
- A fall back with `D<n>` lines of the fast part. They must get tickets in the full pr run.
- `--fast` with several plans in one launch: each plan reads its own lane line. Add one launcher-text or `launch_lane` case with two plans (one fast, one full), or state that the per-plan loop covers it.
- A guard exit 2 caused by a missing `lane-check.mjs`. This happens in a project whose bootstrap upgrade took plan 3 but not plan 2. The `Waits for` lines order it in this repo, but a project upgrade takes all templates at once, so it is low risk. Say that exit 2 falls back (the plan already does) and that the Timeline line names the stderr.
- Compaction inside a fast session. The SessionStart hook text (compact-hooks.mjs:55, :317) sends the model to the core and its **Where you are** table. The fast row then holds only while the Lane line is `fast`. This works as written. Name it in the Harness constraints as a case for the first real run.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (the plan 1 and plan 2 symbols are on their branches, which is expected)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: no consumer of the "The phase files:" line, verify.mjs has no file list, the dashboard reads report lines by key at server.mjs:484-492)
- [x] Wiring & registration matches the code (render copies the folder, `PIPELINE_FILES`, contracts row, `runExtra`)
- [x] Scope stays inside the goal; no open decision is taken silently (the parent has "Open decisions: None")
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoint)
- [x] Restart after dashboard changes respected (no dashboard file)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected (templates only; projects without `pipeline.fastLane` are unchanged)
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (the run-overlay test passes without the feature; `run_commands()` is not covered)
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`bash -n` has none)

```
Update the plan at .plans/20261210-142534-fast-run.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Remove `bash -n skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh` from How to verify and the "Run `bash -n` on the rendered file" sentence from step 6 (the unit test already runs bash -n), or add an allow rule for it in the same change; today no rule in .claude/settings.json allow, RUN_EXTRA_ALLOW or write_run_settings() matches it (evidence: .claude/settings.json:4-50, .claude/scripts/auto-pipeline.sh:71, :326-334).
2. Make a fast resume after NEEDS DECISION do the skipped Implement steps: write `fast: implement done` only when no question is left after needs-decision.md item 1, and add a Resume case "after NEEDS DECISION: read needs-decision.md, then item 1 again for the skipped steps, then items 2–4"; add a text test for it (evidence: skill-auto-pipeline/SKILL.md:142, needs-decision.md:16, plan step 1 Resume and step 2 "before every other row").

SHOULD FIX:
1. Fix the Resume text: only items 1, 3 and 4 have `fast: … done` lines; say "the first of the three done lines that is missing (item 2 runs again before item 3)" and "when all three are there, go to item 5" (evidence: plan Decisions "The fast items write Timeline lines" vs step 1 Resume "when all four are there").
2. Add `echo "node .claude/scripts/lane-check.mjs diff --base origin/x"` to run_commands() of the template auto-pipeline.sh and a negative test mirroring the check-slot test (without LANE_CHECK_RULE → exit 1, FATAL names lane-check); list the file part in Affected files (evidence: templates/core/dot-claude/scripts/auto-pipeline.sh:431-450, test/bootstrap-project.test.mjs:2203-2211).
3. Put "cut (d)" and "item 7.6" of item 5 inside @@IF MOD_DECISION_SHEET@@ (noSheet: "Do not run item 7.5"), and extend the noSheet test (evidence: phase-ship-finish.md:16-22, :58-60).
4. Put the `--no-codex` text of item 5 inside @@IF MOD_CODEX@@ and test it on a codex-on render (evidence: decision-sheet/SKILL.md:6, :9, :14, :28-29).
5. In Fall back, set each `ticket: none (fast run)` back to `ticket: open`, so the full pr run opens its ticket in item 7.5 (evidence: phase-ship-finish.md:29, defects.md:17).
6. In Fall back, write a Timeline line that the full rows of Where you are read, and say that `fast: … done` lines are not finished full-pipeline phases, so a later resume runs /skill-3-test (evidence: skill-auto-pipeline/SKILL.md:126-132).
7. Make the fast `## Verification` / `## Code review` lines use the `- Round 1` and `F<n>. <file:line> — <gist> — fixed|deferred` forms that qualityFields() reads (evidence: apps/dashboard/insights.mjs:85-87, apps/dashboard/AGENTS.md "Run-report lines that Insights reads are a contract").
8. State the expected sheet status of a fast run (🟡 with the fast-run ⏭ lines, or treat them as planned skips like `⏭ Browser test: none`) against the parent's "short green decision sheet" (evidence: decision-sheet/SKILL.md:117-118, skill-5-ship/SKILL.md:294, parent plan :34).
9. In item 3, say that changeShot runs with QA_VERSION=new only and that compare.mjs warns `no "old" shot` per change (expected in a fast run) (evidence: skills/browser-usability-test/scripts/lib.mjs:398-402, compare.mjs:219).
10. Add one line to defects.md that names the fast-run exception (`ticket: none (fast run)`, see phase-fast.md) (evidence: defects.md:17).

ADD THESE EDGE CASES:
- Resume after NEEDS DECISION in a fast run (skipped Implement steps).
- Fall back after item 4, then a resume: the full rows must not read `fast: checks done` as Test done.
- Fall back with D<n> lines of the fast part: they get tickets in the full pr run.
- `--fast` with two plans in one launch (one fast, one full): each reads its own lane line.
- Guard exit 2 when lane-check.mjs is missing in a project: falls back, Timeline names the stderr line.

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.
