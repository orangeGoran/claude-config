**Validation round:** 2

## Plan validation: 20261210-102315-smaller-session-start.md

**Verdict:** NEEDS REWORK

Most round-1 fixes are right. The consumer list in step 11 is close to complete. The measurement steps now use only allowed commands. The 16,000-byte budget can be met. The skillOverrides name-collision rule is correct. Two blocking problems are left. (1) The unattended upgrade cannot write `docs/code-conventions.md`. (2) The test plan says the existing pipeline tests "pass unchanged in their asserts", and that cannot be true after the cuts and the consumer text move.

### Blocking issues

- [Wiring / unattended upgrade] Step 15 adds a rule to `unattended.md`: move a code-only `AGENTS.md` section "word for word into `docs/code-conventions.md`". The unattended upgrade cannot write that file. — `skills/bootstrap-project/references/unattended.md:7-9` ("write only there", "Write only the `merged/<n>` files and `decisions.json`", "Never try to edit … a repo file"); `skills/bootstrap-project/scripts/upgrade-run.mjs:323` (a decision for a path that is not a changed file is an error), `:345` (an extra file in `merged/` is an error), `:883` ("the Claude session changed the worktree" is an error). `docs/code-conventions.md` is not a template file, so it is never in `changed`. — The session then has three choices, and each one is bad. It obeys the rule: the merged `AGENTS.md` loses the section and no file gets it, so the project conventions are lost. It writes the file: the run fails at `upgrade-run.mjs:883`/`:345`. It keeps the section: the rule is dead text. The After-merge check "the upgrade moved the frontend conventions" (plan line 217) then fails for a dashboard (unattended) upgrade. — Fix: in `unattended.md`, keep the section in the merged `AGENTS.md`, and add one `impact.changes` line: "The section '<name>' can move to `docs/code-conventions.md`; tell this session to move it". The continued session can write repo files (`unattended.md:53`). Keep the move only in `checklist.md` (interactive). Or, as a separate change, extend `upgrade-run.mjs` with a "new project file" output. That is more scope, so name it in Affected files and Tests if you choose it. Also change the Decision bullet (plan line 51) and the After-merge line (plan line 217) to match.

- [Tests / Breaking changes] Tests, "Existing pipeline tests": "reads `pipelineOf()` and passes unchanged in its asserts" (plan line 176). This contradicts steps 3–8 and 11. The existing asserts check that text sits between core headings, and check the old consumer strings:
  - `test/bootstrap-project.test.mjs:4787-4791` and `:4800-4807`: `between(sap, '## Fresh sessions', '## Report protocol')` must hold the cut texts (a), (b), (c), (e) (`Verify starts in a new session`, `to item 6 (Commit)`, `to item 5.2 (Which case)`, …). Steps 3–7 move those cuts to phase files, so both headings stay in the core next to each other and the asserts fail.
  - `:2440` asserts that skill-6-finish Part 1 holds "run the Scoped gate of `.claude/skills/skill-auto-pipeline/SKILL.md`, section `## Unit-suite runs`". Step 11 removes that text, and the new "Consumers read the new files" test forbids it. Breaking changes (plan line 130) says that `:2440` "moves to `pipelineOf()`". That is wrong: it reads `fin` (skill-6-finish), not the pipeline text.
  - `:2464`, `:2471`, `:2481`: the exact skill-3-test and skill-5-ship consumer sentences that step 11 rewrites.
  - `:2043-2048`: a second inline helper (`rule = … indexOf('**Follow-ups on an open PR')`) that reads only `AGENTS.md`. It expects the `Decided by the owner.` step, which moves to `follow-ups.md`. It also expects the line to start with two spaces (`'  - An answer that picks'`). The plan names only `followUpRule()`.
  - `:3803`: asserts the old `compact_instructions()` sentence `… ends with the steps of AGENTS.md, Git, "Follow-ups on an open PR".`. Step 11 changes it.
  - `test/compact-hooks.test.mjs:324` (`assert.deepEqual(on.env, { CLAUDE_CODE_AUTO_COMPACT_WINDOW: '200000' })`) and `:339` (`!('env' in s)` for the window-off and no-slug settings). With the lean start on by default, `env` has the two new keys, so both fail.
  — These asserts must change, and the plan forbids the change, so the implementer has to break a plan rule or stop. — Fix: replace "passes unchanged in its asserts" with an explicit list. Each assert above changes as follows. The Fresh-sessions asserts read the cut texts from the phase files. The consumer asserts expect the new file names. `:2043` uses the combined helper. `:3803` expects `follow-ups.md`. `compact-hooks.test.mjs:324/339` set `AUTO_PIPELINE_LEAN_START: '0'`, or expect the lean keys. Every other assert stays unchanged.

### Non-blocking concerns (Should fix)

- [Tests] `pipelineOf()` order is not defined ("in the order of the table", plan line 129; the table in step 8 has no single file order). Some existing asserts depend on the order: `:2373-2374` and `:2377` (`## Unit-suite runs` before `## Phases`), `:2395` (`## If --stop-after=verify` before `## If --stop-after=commit`), `:2396` (`6. **Commit**` before `**commit mode:**`). — Fix: fix the order to the old section order: `SKILL.md`, `unit-suite.md`, `phase-implement-test.md`, `phase-verify.md`, `needs-decision.md`, `defects.md`, `phase-document-commit.md`, `phase-ship-finish.md`.
- [Tests] "No text lost" also says "each `## ` heading of the old render is a heading in exactly one of the new files". Items 1–2 (phase-implement-test.md) and item 3 (phase-verify.md) both come from `## Phases`. Items 4–6 and items 7–8 both come from `## If --stop-after=commit or pr — document` (template `SKILL.md:181`, `:279`, `:372`). — Fix: say which file keeps each such heading (for example `## Phases` in phase-implement-test.md, `## If --stop-after=commit or pr — document` in phase-document-commit.md). Also say that phase-verify.md and phase-ship-finish.md get a new heading of their own, which does not count as an old heading.
- [Tests] The anchor count conflicts with steps 5–6: "(the regression gate names `unit-suite.md`)" and "The Final-run sentences name `unit-suite.md`". If the text "`## Unit-suite runs`" is replaced, the count of that anchor drops below the old count, and `:2324`, `:2376`, `:2395`, `:2397`, `:1664` fail. — Fix: add the file and keep the section name, for example "the Scoped gate of `## Unit-suite runs` (`unit-suite.md`)".
- [Tests] "No text lost" takes the old render from `git show origin/main:<template path>` (plan line 173). After this plan merges, `origin/main` holds the new core. The test then compares the new files with themselves, passes every time, and can no longer fail. In a clone with no `origin` it errors. — Fix: use the other option the plan names (a copy of the old template saved as a test fixture), or pin a commit (`git show a0d2026:<path>`).
- [Tests] Step 14 adds `lean_start` only to the function lists that hold `write_run_settings`. Step 13 also calls `lean_start` from `start_session()`. `CHAIN_FNS` (`test/bootstrap-project.test.mjs:4329-4331`) holds `start_session` but not `write_run_settings`. Under `set -euo pipefail` each chain test then fails with "lean_start: command not found". — Fix: add `lean_start` to `CHAIN_FNS` too. Check the chain tests that count Timeline lines for the new `lean start:` line.
- [Breaking changes] Parent items 13 and 15 are called "not written yet" (plan line 136). Both plans exist now: `.plans/20261210-102246-big-file-read-rule.md` (it changes `write_run_settings()`, `start_session()`, `AGENTS.md.tmpl`, `compact-hooks`, `test/compact-hooks.test.mjs`, `test/bootstrap-project.test.mjs`) and `.plans/20261210-102505-compaction-defects.md` (it changes `skill-auto-pipeline/SKILL.md` item 5 and **Report protocol**, `compact-hooks.mjs`, `write_run_settings()`, `start_session()`, the same tests; its line 65 names this plan). — Fix: list both by file, as is done for #103/#111/#112/#113. Item 5 goes to `phase-document-commit.md`, and **Report protocol** stays in the core.
- [Consumers] `decision-sheet/SKILL.md:78` ("write it under `## Defects in other repos` of the report … as `skill-auto-pipeline` says") is a consumer of the moved Defects section, and step 11 does not list it. Also `skill-6-finish/SKILL.md:12` "(item 7.6)", which is harmless. — Fix: add `decision-sheet/SKILL.md:78` → `defects.md`.
- [Follow-up rule] Step 10 keeps the first paragraph of the `AGENTS.md.tmpl` bullet. That paragraph says "in the order of the steps below" (`AGENTS.md.tmpl:88`), and after the move the steps are no longer below. The moved step "Run the scoped tests … (above)" (`:90`) then points into another file. The relative-reference rewrite of step 8 covers only the pipeline skill. — Fix: in step 10, rewrite those two references (for example "in the order of the steps in `follow-ups.md`", "(the bullet of `AGENTS.md`, Git)"). Then update the assert `:3790` that expects "(above)", or keep the word.
- [Compaction text] Step 9 and the "Compaction text" test say that both texts keep "the skill of that phase". The post fallback says "the skill of the current phase" (`compact-hooks.mjs:315`), and only `CONTINUE_RULE` (`:54`) says "that phase". — Fix: assert each text's own words, or name both phrases.
- [Where you are] The table (step 8) keys on Status. On a resume the preflight sets `RUNNING`, and the finished phases come from the Timeline (template `SKILL.md:72`, `:97`). The table also has no row for a resume at `DOCUMENTED`, at `COMMITTED — READY TO PUSH` (a commit-mode run resumed in "to PR" mode, item 5.2/5.6), or at `NEEDS DECISION`. — Fix: key the table on "the first phase that is not done, from the Timeline". Add rows for the commit-done resume (phase-document-commit.md item 5.2, then phase-ship-finish.md) and for a `NEEDS DECISION` resume (needs-decision.md + the phase file).
- [Duplicate text] Step 5 puts "the failure budget sentence" into phase-verify.md, and step 8 and the decision (plan line 47) keep the **Failure budget** line in the core. — Fix: keep it in one place (the core).
- [Estimate] "16,000 bytes … is still about −33,000 bytes per session start" (plan line 52). Each session also reads its phase files at the start (a verify session reads core + phase-verify + unit-suite + defects + needs-decision, about 30 KB in total by the `awk` section sizes). The real saving per session is smaller. — Fix: call −33,000 the size of the core alone, and let the After-merge `--start` measurement give the real number.
- [run-usage] `main()` returns 1 with "no result line: incomplete log" before any option runs (`run-usage.mjs:562`). The test "a log with no assistant line prints `no assistant turn`" must have a result line, or `--start` must run before that check. — Fix: say which one.
- [Runs in flight] "A resumed run after the upgrade reads the new core" (plan line 138) is not correct. A run reads the skills of its worktree, which was branched from the old `origin/<base>`. It sees the new files only after `/skill-5-ship` Step 2 merges the base. — Fix: state that. Also see the edge case below.

### Edge cases the plan should address

- A "to PR" run that is in flight when the upgrade lands on the base: `/skill-5-ship` Step 2 merges the base into the worktree, and Step 3 follows the old skill-5-ship text that is already in context. That text says "read `.claude/skills/skill-auto-pipeline/SKILL.md`, section `## Unit-suite runs`", and the merged core no longer has that section. Say what the session does (for example, the core keeps one line "`## Unit-suite runs`: see `unit-suite.md`". That changes the "exactly one heading" test).
- The launch preflight checks only that `SKILL.md` is on the base (`auto-pipeline.sh:1137`). A base that has the core but not the phase files (a partial push) starts a run that cannot read its phases. Consider checking one phase file too, or say why it is not needed.
- `~/.claude/skills/` can hold folders that are not skills (this machine has `synced/`, with claude.ai-synced skills in subfolders), and a skill's frontmatter `name` can differ from its folder name. Skip folders without a `SKILL.md`, and say that an override by folder name misses a skill whose `name` differs (it stays on, which is harmless).
- `run-usage.mjs --start`: a log can hold `init` lines of a resumed session and of the `compact_session()` call (`/compact` with `--resume`). Their first turn is a resume, not a session start, so they distort the average. Say whether they are excluded (for example, only sessions whose prompt starts with `/skill-auto-pipeline`).
- The existing tests call `write_run_settings` with the real `HOME`, so the lean block lists the owner's real `~/.claude/skills/` into temp files. This is harmless. A fake `HOME` (or `AUTO_PIPELINE_LEAN_START=0`) in those tests keeps them independent of the machine.

### Checklist

- [ ] All referenced files, lines, sections and symbols exist as stated (the stale "not written yet" for items 13/15; `:2440` is described wrongly; the "that phase" wording in the post fallback)
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done): `decision-sheet/SKILL.md:78` is missing, and the test asserts listed above are missing
- [ ] Wiring & registration matches the code: the unattended upgrade cannot write `docs/code-conventions.md` (`upgrade-run.mjs:345`, `:883`)
- [x] Scope stays inside the goal; no open decision is taken silently (the parent plan has "Open decisions: None yet")
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no HTTP endpoint)
- [x] Restart after dashboard changes respected (no `apps/dashboard/` change)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected (only `skills/bootstrap-project/`, reaching other repos through `--upgrade`)
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected: tests exist, but the "unchanged asserts" rule and the gaps in the function lists will fail
- [x] Docs: current state only respected
- [x] Contracts respected (no contract source; `contracts.md` rows updated)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node --test*)`, `Bash(node .claude/scripts/check-slot.mjs *)` in `.claude/settings.json:36,38`; no deny rule matches)

```
Update the plan at .plans/20261210-102315-smaller-session-start.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Remove the "move the section into docs/code-conventions.md" rule from the unattended upgrade. The unattended session may write only merged/<n> for changed template paths, and docs/code-conventions.md is never one of them. In unattended.md, the section stays in the merged AGENTS.md, and the session adds one impact.changes line that tells the owner to ask the continued session to move it. Keep the move in checklist.md (interactive) only. Update the Decision bullet ("The bootstrap upgrade (interactive and unattended) …") and the After-merge web-repo check to match. (evidence: skills/bootstrap-project/references/unattended.md:7-9, :53; skills/bootstrap-project/scripts/upgrade-run.mjs:323, :345, :883)
2. Replace "passes unchanged in its asserts" in Tests with the list of existing asserts that must change, and say how each one changes: test/bootstrap-project.test.mjs:4787-4791 and :4800-4807 (the cut texts move out of Fresh sessions), :2440, :2464, :2471, :2481 (the consumer sentences of skill-6-finish, skill-3-test and skill-5-ship), :2043-2048 (a second AGENTS.md-only follow-up helper and its two-space indent check), :3803 (the compact_instructions sentence); test/compact-hooks.test.mjs:324 and :339 (env now has the lean keys: set AUTO_PIPELINE_LEAN_START=0 there or expect them). Correct the Breaking changes line: :2440 reads skill-6-finish and changes its expected string; it does not move to pipelineOf(). (evidence: those lines)

SHOULD FIX:
1. Define the pipelineOf() order as the old section order: SKILL.md, unit-suite.md, phase-implement-test.md, phase-verify.md, needs-decision.md, defects.md, phase-document-commit.md, phase-ship-finish.md. (evidence: test/bootstrap-project.test.mjs:2373-2377, :2395-2397)
2. Say which file keeps the split headings "## Phases" and "## If --stop-after=commit or pr — document", and that phase-verify.md and phase-ship-finish.md get new headings, so that "each old heading in exactly one file" can pass. (evidence: template SKILL.md:181, :279, :372)
3. In steps 5 and 6, add the file name and keep the section name (for example "the Scoped gate of `## Unit-suite runs` (`unit-suite.md`)"), so that the anchor counts and the asserts at :1664, :2324, :2376, :2395, :2397 still hold.
4. Take the old render for "No text lost" from a saved fixture copy or a pinned commit, not from origin/main. After the merge, origin/main is the new layout, and the test can no longer fail.
5. Add lean_start to CHAIN_FNS too, because start_session() calls it. (evidence: test/bootstrap-project.test.mjs:4329-4331)
6. In Breaking changes, replace "items 13 and 15 not written yet" with the two plan files and their shared files. (evidence: .plans/20261210-102246-big-file-read-rule.md, .plans/20261210-102505-compaction-defects.md:65, :118)
7. Add decision-sheet/SKILL.md:78 ("as `skill-auto-pipeline` says", for D<n> lines) to step 11 → defects.md.
8. In step 10, rewrite "in the order of the steps below" (AGENTS.md.tmpl:88) and "(above)" (AGENTS.md.tmpl:90) so that they name the other file. Update the assert at :3790 to match.
9. Step 9 and the "Compaction text" test: the post fallback says "the skill of the current phase", not "that phase". (evidence: compact-hooks.mjs:54, :315)
10. Key the "Where you are" table on the first phase that is not done, from the Timeline (the preflight sets RUNNING). Add rows for a commit-done resume (item 5.2, then ship) and for a NEEDS DECISION resume. (evidence: template SKILL.md:72, :97)
11. Keep the Failure budget line in one file only (the core). Remove it from step 5.
12. Call −33,000 bytes the core-only saving. A session also reads its phase files at the start.
13. Say whether `--start` runs before the "no result line" check of main(), or make the "no assistant turn" fixture hold a result line. (evidence: run-usage.mjs:562)
14. Correct "A resumed run after the upgrade reads the new core": a run reads its worktree copy until skill-5-ship merges the base.

ADD THESE EDGE CASES:
- A "to PR" run in flight when the upgrade lands: after the Step 2 merge, the old skill-5-ship text in context points to a `## Unit-suite runs` section that the new core does not have.
- The launch preflight checks only SKILL.md on the base; a base with the core but not the phase files.
- ~/.claude/skills/ folders that are not skills (for example `synced/`), and skills whose frontmatter name differs from the folder name.
- `--start` and the init lines of resumed sessions and of the compact_session() /compact call.
- Existing write_run_settings tests read the real HOME's skills folder; use a fake HOME or AUTO_PIPELINE_LEAN_START=0.

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.

.plans/.validations/20261210-102315-smaller-session-start-validation-claude-2.md
