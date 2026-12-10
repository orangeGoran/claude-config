**Validation round:** 1

## Plan validation: 20261210-102315-smaller-session-start.md

**Verdict:** NEEDS REWORK

TLDR: The three ideas are sound and the lean-start settings exist in the installed Claude Code (2.1.337). Three problems would break things or block the run. (1) Other skills read the pipeline skill by file path and section name, so the "word for word, every reference stays true" claim is false. (2) The 14,000-byte core budget cannot be met with word-for-word moves. (3) Several Steps use commands that a headless run refuses.

### Blocking issues

- [Breaking changes / references] Other skills name `.claude/skills/skill-auto-pipeline/SKILL.md` **plus a section or item that the split moves out of that file**. After the split, a session that follows them opens the core and does not find the text. Places:
  - `templates/core/dot-claude/skills/skill-3-test/SKILL.md:159`: "read `.claude/skills/skill-auto-pipeline/SKILL.md`, section `## Unit-suite runs`".
  - `skill-3-test/SKILL.md:171`: the Flaky rule of `## Unit-suite runs`.
  - `templates/core/dot-claude/skills/skill-5-ship/SKILL.md:133` and `:138`: "read `.claude/skills/skill-auto-pipeline/SKILL.md`, section `## Unit-suite runs`".
  - `templates/modules/decision-sheet/dot-claude/skills/skill-6-finish/SKILL.md:70` and `:123`: the same section.
  - `skill-6-finish/SKILL.md:101`: "item 7.5 of `.claude/skills/skill-auto-pipeline/SKILL.md`".
  - `skill-6-finish/SKILL.md:129`: "item 7.5.6".
  - `skill-6-finish/SKILL.md:22`: the redaction rule of "Defects in other repos".
  - The test `test/bootstrap-project.test.mjs:2440` asserts the exact skill-6-finish text.

  Plan Decisions (line 47) says "a move without rewording keeps every reference true", and Affected files (lines 87–112) does not list `skill-3-test` or `skill-6-finish`. Why it breaks: the test, ship and finish sessions look in the wrong file for the Scoped gate, the Final run and the ticket rules. Those are the gates that decide green or red. Fix: add `skill-3-test/SKILL.md` and `skill-6-finish/SKILL.md` to Affected files, and in Step 11 change each path+section reference to the new file (`unit-suite.md`, `phase-ship-finish.md` item 7.5, `defects.md`). Update the test at line 2440, and add a test that no template names `skill-auto-pipeline/SKILL.md` together with a moved heading.

- [Estimates vs measurements / Tests] The core cannot be ≤ 14,000 bytes when the sections move word for word. I measured the rendered copy with `awk` (it counts bytes; the sum matches `wc -c` 49,443):
  - frontmatter 813
  - Operating context 5,000
  - Step 0 2,616
  - Fresh sessions 5,083, minus the cut lines (0), (a)–(e) of 2,027 = 3,056
  - Report protocol 1,329
  - Failure budget about 170

  That is about 12,990 bytes before the new **Where you are** section (rule + 6-row table + file list, about 1,200–1,500 bytes): about 14,200–14,500 for this repo's render. The "full-module" render is larger, because it adds the `HAS_SERVICES` block and the `HAS_BOARD` line of Step 0 (template `SKILL.md:64-68`, `:76-78`). Plan Step 8 (line 144) and Tests "Core size" (line 160) make this a hard test, so the run fails `FAILED: test` or the implementer trims text and breaks the "word for word" rule. The Goal (line 14) also says "about 3k tokens", which is about 12 KB, not 14 KB. Fix: choose one of these:
  - (a) Move Operating context's "Background helpers" and "Owner decisions"/"Decision policy" paragraphs (about 1.8 KB) to the phase files that need them, and set the budget from a measurement.
  - (b) Raise the budget to a measured number plus a margin (for example 16,000) and correct the Goal.

  Also define "the full-module fixture": no such fixture exists in `test/bootstrap-project.test.mjs` (grep for `allOn|fullModule|all modules` finds nothing). Name the `bootstrapRepo()` edit that turns every module, services and a board on.

- [Commands / headless allow rules] Steps 1, 12 and 16 run commands that have no allow rule in `.claude/settings.json:4-51`, `RUN_EXTRA_ALLOW` (`.claude/scripts/auto-pipeline.sh:71`) or the fixed rules of `write_run_settings()`:
  - `wc -c` (Step 1, Step 16)
  - the `awk` measurement
  - `node skills/bootstrap-project/templates/core/dot-claude/scripts/run-usage.mjs <log> --start` (Step 12; only `Bash(node .claude/scripts/run-usage.mjs *)` is allowed, and that old copy has no `--start` until the upgrade)
  - `node skills/bootstrap-project/scripts/render.mjs <repo>` (Step 16; it also needs `.claude/bootstrap.json` and does not "render into a stage" without options, `render.mjs:1548-1551`)

  A headless run refuses them, and the skill tells the session to write the denial into the diagnosis (`SKILL.md:41`), so the run may stop BLOCKED. Fix: take the static sizes inside a `node --test` test (it renders anyway; print or assert the byte counts), or use `ls -l` (allowed by `Bash(ls *)`). Move the "before" first-turn measurement with `--start` to **After merge** (owner), or let the selftest run `main()` on a copied log.

### Non-blocking concerns

#### Should fix

- [Breaking changes] Other test reads of the pipeline text are missing from the list. Plan line 125 says "once with `readFileSync(… 'skill-auto-pipeline/SKILL.md')`". Other reads exist: `read(r, '.claude/skills/skill-auto-pipeline/SKILL.md')` at `test/bootstrap-project.test.mjs:731`, `:764`, `:767`, `:776` (`codex-report` text of item 5.3, which moves to `phase-document-commit.md`), and `readFileSync` at `:4589` (asserts `A compaction is no cut` and the `Step <n>: done` text of Needs decision). List them and switch them to `pipelineOf()`.

- [Text moved word for word] Relative references break after the move. Examples:
  - "the handoff file (below)" in cuts (0)–(d) (`SKILL.md:86-95`); the handoff fields stay in the core.
  - "Write the Timeline lines exactly as above" (`:106`); the cut lines move out.
  - "A defect of another repo (next section)" (`:239`), in `needs-decision.md`.
  - "See 'Needs decision' below" (`:49`), in the core.
  - In the follow-up rule: "in the order of the steps below" (`AGENTS.md.tmpl:88`) stays in AGENTS.md while the steps move, and "for the touched files (above)" (`AGENTS.md.tmpl:90`) moves away from the paragraph it points to.

  Add a step that rewrites each "above/below/next section" to a file name, and adjust the asserts that hold the old text (`test/bootstrap-project.test.mjs:3740`, `:3790`).

- [Tests] The "No text lost" spec cannot pass. It asserts each anchor "exactly once across the files", but `item 5.2`, `item 7.6`, `Test starts` and `## Unit-suite runs` occur 4, 7, 2 and 8 times in today's render (`grep -o` on `.claude/skills/skill-auto-pipeline/SKILL.md`). The old render is also gone after the change, so "every line of the old render" needs a saved baseline (`git show origin/main:<template>` rendered in the test, or a fixture). Fix: compare the count per anchor with the count in a render of the base template, or assert "at least once" plus each heading exactly once.

- [Tests] The follow-up rule tests need both files. The `want` list (`test/bootstrap-project.test.mjs:3739-3742`) has texts of the first paragraph ("in the order of the steps below", "--body-file <file>", "This rule overrides"), which stays in `AGENTS.md`. The order list (`:3778`) starts with "ends with these steps, in this order". Say that `followUpRule()` returns the AGENTS.md bullet + `follow-ups.md`.

- [Compaction text] Step 9 drops the invoked skill. Today `CONTINUE_RULE` (`compact-hooks.mjs:53-57`) says "read git status, the skill of that phase and the plan". The new text names only the core and the phase file. In the Implement, Test and Verify phases, the session follows `/skill-2-implement`, `/skill-3-test` or `/skill-4-verify`, and must read that skill again too. Keep "and the skill that the phase invokes". Also, the text "the skill of the current phase" is in the **post** fallback (`compact-hooks.mjs:315`), not the pre hook as Step 9 says.

- [Runs in flight] The hooks run `compact-hooks.mjs` of the **main checkout** (`write_run_settings()`, template `auto-pipeline.sh:325`), but the skill comes from the worktree. After the upgrade, a run that started on the old single file gets a `CONTINUE_RULE` that names a **Where you are** table its `SKILL.md` does not have. Breaking changes line 133 says "No status word or Timeline line changes", but it does not cover this. Word the rule so that it also works with the old file ("…and the phase file that its Where you are table names, when it has one").

- [Launcher] The usage range is missing. `usage()` prints `sed -n '2,39p'` (template `auto-pipeline.sh:113`). Step 13 adds header lines for `AUTO_PIPELINE_LEAN_START` but does not move the range. Add that to Step 13, plus a test that `--help` prints the new lines.

- [Shared files] Shared files with sibling plans of the same sprint are not listed. `.plans/20261210-102246-big-file-read-rule.md` (item 13) and `.plans/20261210-102505-compaction-defects.md` (item 15) also edit `write_run_settings()` (the `hooks`/`env` part of the jq call), `start_session()` Timeline lines, the usage header, `compact-hooks.mjs` and `contracts.md`. Item 15 even asserts "with no slug, no `hooks` and no `env`" and "with the window off … there is no `env`" (its Tests, line 170). With lean start on by default, the env keys exist in both cases, so its test fails after this plan merges. Add both plans to Breaking changes, and say which `env` shape wins.

- [Code conventions location] `.claude/code-conventions.md` sits in a folder that a headless run cannot write (`SKILL.md:39`, "Never edit files under `.claude/`"). Today the Docs step records new conventions in `AGENTS.md` (`skill-5-ship/SKILL.md:42-44`). After the move, a run's new code convention lands in `AGENTS.md` again (the Docs step does not know the new file) or goes to Open items. Conventions then drift between two files. Fix: pick a path outside `.claude/`, or add a Docs-step rule that names the file and says that a run lists such an edit under Open items. Also add the read to `skill-3-test` (it writes test code) and `skill-6-finish` (it fixes deferred findings), not only to implement and verify.

- [Scope] One PR for about 28 files and four independent changes: the skill split, the AGENTS.md move with a new upgrade behavior, lean start, and `run-usage --start`. The owner's planning rule splits work of about 10+ files that has parts the owner can try alone. Lean start + `--start` (launcher, script and tests: about 8 files) can be measured alone and first. The split + AGENTS.md move is the second plan. Consider 12a/12b in the parent plan. Parent item 12 (`.plans/20261208-161147-pipeline-diet-3-parent.md:142`) still says "not written yet"; link the plan there.

- [run-usage --start] The parsing rules are vague. Step 12 says "each `system`/`init` line starts one". But the end-of-run `/compact` resume (`compact_session()`, "-> compacting session" text line) also writes an init line, and `parseLog()` already skips that segment (`run-usage.mjs:113-137`). Base `--start` on the `events` of `parseLog()` (non-compaction, non-subagent) and say so. Also, `main()` returns 1 on a log with no result line (`run-usage.mjs:562`), so "a log with no assistant line prints `no assistant turn`" needs a log that has a result line; say which.

#### Nits

- [Wording] "one core file and six read-on-demand files" (plan line 47) then lists seven, and Contracts (line 71) says seven.
- [Wording] **Failure budget** goes both into the core (Step 8) and into `phase-verify.md` (Step 5). Keep it in one place.
- [Launcher] `--strict-mcp-config` placement: the fake claude of `test/bootstrap-project.test.mjs:3041` prints `$2` as the prompt, so put the flag after `-p "$prompt"`. Keep it out of the variadic `--allowedTools`/`--disallowedTools` lists.
- [Lean start] `skillOverrides` built from folder names of `~/.claude/skills/` also lists the claude.ai sync folder `synced` (it exists on this machine). That is harmless but noisy; skip names that hold no `SKILL.md`. Folder names can differ from a skill's `name:`; say that the folder name is the key.
- [Lean start] Env from the settings `env` key: the compaction window is both exported in `start_session()` (template `auto-pipeline.sh:826`) and set in settings `env` (`:338`). For an env var that Claude Code may read before it loads the settings, mirror that: also export `CLAUDE_CODE_DISABLE_AUTO_MEMORY` and `CLAUDE_CODE_DISABLE_GIT_INSTRUCTIONS` (not verified which one applies).
- [Breaking changes] "this run's `/merge-parent`" (plan line 132): `/merge-parent` is a user skill (`~/.claude/skills/merge-parent`) that the owner runs, not a pipeline step. Lean start turns it off inside runs, which is fine; reword the line.
- [Launch preflight] The launch preflight checks only `SKILL.md` on the base (template `auto-pipeline.sh:1137`, `verify.mjs:259`). A partial upgrade commit without the phase files passes. Consider also checking `unit-suite.md`.

### Checked and true

- These files, functions and helpers exist as stated: `write_run_settings()` (template `auto-pipeline.sh:293`), `start_session()` (`:814`), `compact_window()` (`:671`), `compact_session()` (`:707`), `compact_instructions()` (`:527`, last line `:544` names the AGENTS.md rule), `CONTINUE_RULE` (`compact-hooks.mjs:53`), `parseLog()`/`main()` (`run-usage.mjs:93`, `:544`), `skillOf` (`test/bootstrap-project.test.mjs:1607`), `pipelineBash` (`:118`; `test/compact-hooks.test.mjs:40`), `followUpRule()` (`:3728`), and the follow-up tests `:3735-3850`.
- The 58 matches of `skill-auto-pipeline` in the test file are right.
- `renderAll()`/`walk()` (`render.mjs:1106-1125`) pick up new files with no registration. `skill-4-verify/security-checklist.md` exists as the reference pattern.
- The other references to the follow-up rule (`skill-5-ship/SKILL.md:428`, `partials/reporting-rules-after-pr.md:2`, `decision-sheet/SKILL.md:93`, `contracts.md:22`) are all in Step 11. The dashboard injects no follow-up text (`grep` of `apps/dashboard` for "Follow-ups on an open PR", "closing steps", "Who acts" finds nothing). Follow-up chats load the worktree's `AGENTS.md`, so the pointer reaches them. Dashboard chats do not use the run settings file (`server.mjs:6484-6492`), so lean start does not change follow-up chats.
- Lean start keys: `grep -a` on the installed binary (`~/.local/bin/claude`, 2.1.337) finds `skillOverrides`, `disableClaudeAiConnectors`, `CLAUDE_CODE_DISABLE_AUTO_MEMORY`, `CLAUDE_CODE_DISABLE_GIT_INSTRUCTIONS` and `strict-mcp-config`. Not verified: that they behave as the docs say (the Harness constraints say so).
- The run needs no MCP tool: no `mcp__`/`ToolSearch` in the templates or in `~/.claude/skills/browser-usability-test/SKILL.md`; its "playwright" hits are a Node library.
- The user skills in `~/.claude/skills/` (bootstrap-project, browser-usability-test, commit-message, hand-review, merge-parent, merge-review, pr, synced) are not invoked by any pipeline template. `browser-usability-test` stays on, and its scripts are run by path (`RUN_EXTRA_ALLOW`).
- Not verified: whether `/code-review` is bundled or a plugin skill. Either way, `skillOverrides` of user folders does not turn it off.
- No `.claude/` edit is in the run (Step 18 leaves this repo's copies and root `AGENTS.md` to the owner's upgrade).
- How to verify: all five commands exist and have allow rules (`Bash(node --test*)`, `Bash(node .claude/scripts/check-slot.mjs *)`); no deny rule matches; each can fail.
- Hard rules section: covers each root rule. Dashboard is not touched, so no restart is needed.

### Edge cases the plan should address

- A session at `--start-at=finish` or a suite-result entry that needs `defects.md` (redaction rule, `D<n>` format) for item 7.5, and `unit-suite.md` for the finish Final run. The table (c) must name them for the ship/finish entry, not only "a finding of another repo".
- `AUTO_PIPELINE_FRESH_SESSIONS=0` (one session for the whole run): the session reads every phase file, so the run costs more than today. Say so in the Goal or in contracts.
- A repo with a project MCP server that its own `AGENTS.md` rules use in a run (`--strict-mcp-config` drops it). Say that lean start removes it and that `AUTO_PIPELINE_LEAN_START=0` is the fix.
- `~/.claude/skills` entries that are symlinks, files, or folders without `SKILL.md`.
- The tests of `write_run_settings` that use the real `HOME` (`test/bootstrap-project.test.mjs:171`, `:4147`, `:4195`, `:4249`, `:4307`; `test/compact-hooks.test.mjs:314`) would put the owner's skill names into the JSON. Give them a fake `HOME`.

### Checklist
- [ ] All referenced files, lines, sections and symbols exist as stated (post-fallback vs pre-hook text; "once" `readFileSync` is five reads)
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done): skill-3-test, skill-6-finish, test:2440, items 13 and 15 missing
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [ ] Scope stays inside the goal; no open decision is taken silently (one PR for four changes; code-conventions.md goes beyond parent item 12's "into the skills")
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (n/a: no HTTP API)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (core-size and "exactly once" tests cannot pass as specified)
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (How to verify: yes; Steps 1, 12, 16: no allow rule)

```
Update the plan at .plans/20261210-102315-smaller-session-start.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Add skill-3-test/SKILL.md and skill-6-finish/SKILL.md (decision-sheet module) to Affected files and Step 11. Change every reference that names `.claude/skills/skill-auto-pipeline/SKILL.md` with a moved section or item to the new file: `## Unit-suite runs` → unit-suite.md, item 7.5 / 7.5.6 → phase-ship-finish.md, "Defects in other repos" redaction → defects.md. Update the assert at test/bootstrap-project.test.mjs:2440, and add a test that no template pairs `skill-auto-pipeline/SKILL.md` with a moved heading. Remove the claim "a move without rewording keeps every reference true". (evidence: skill-3-test/SKILL.md:159,171; skill-5-ship/SKILL.md:133,138; skill-6-finish/SKILL.md:22,70,101,123,129)
2. Make the core budget real. Measured: the core pieces are about 12,990 bytes before the Where you are section (frontmatter 813, Operating context 5,000, Step 0 2,616, Fresh sessions without cuts 3,056, Report protocol 1,329, Failure budget about 170). Either move more text out of the core (for example Background helpers, Owner decisions, Decision policy) or set the budget from a measurement with a margin. Correct "about 3k tokens" in the Goal, and define the full-module fixture as a concrete bootstrapRepo() edit. (evidence: plan lines 14, 144, 160; template SKILL.md:15-53, 64-68, 76-78)
3. Replace the Step 1, 12 and 16 commands that have no headless allow rule (wc -c, awk, node skills/.../run-usage.mjs --start, node skills/bootstrap-project/scripts/render.mjs). Measure the sizes inside a node --test test or with `ls -l`, and move the first-turn "before" measurement to After merge or into a selftest. (evidence: .claude/settings.json:4-51; .claude/scripts/auto-pipeline.sh:71; render.mjs:1548-1551)

SHOULD FIX:
1. List all test reads of the pipeline text: read() at test/bootstrap-project.test.mjs:731,764,767,776 and readFileSync at :4589, not "once".
2. Add a step that rewrites the relative references that the moves break: "the handoff file (below)", "exactly as above", "(next section)", "See 'Needs decision' below", "in the order of the steps below" and "(above)" of the follow-up rule. Adjust the asserts at test:3740 and :3790. (evidence: template SKILL.md:49,86-95,106,239; AGENTS.md.tmpl:88,90)
3. Rewrite the "No text lost" test. The anchors occur several times today (item 5.2 ×4, item 7.6 ×7, Test starts ×2, ## Unit-suite runs ×8), and the old render must come from a baseline.
4. Let followUpRule() read the AGENTS.md bullet plus follow-ups.md (the want list at test:3739-3742 and the order list at :3778).
5. In the new CONTINUE_RULE, keep "and the skill that the phase invokes", word it so that it also works with an old single-file SKILL.md ("when it has one"), and correct the location: the "skill of the current phase" text is the post fallback (compact-hooks.mjs:53-57, :315).
6. In Step 13, move the `usage()` sed range (template auto-pipeline.sh:113) when the header gets the AUTO_PIPELINE_LEAN_START lines, and test --help.
7. Add .plans/20261210-102246-big-file-read-rule.md and .plans/20261210-102505-compaction-defects.md to Breaking changes (both edit the write_run_settings jq hooks/env, start_session and the usage header). Say which env shape wins: item 15 asserts "no env" without a slug or window.
8. Rethink `.claude/code-conventions.md`. A headless run cannot write under .claude/ (SKILL.md:39), and the Docs step writes conventions to AGENTS.md (skill-5-ship/SKILL.md:42-44). Choose a path outside .claude/ or add a Docs-step rule. Also add the read to skill-3-test and skill-6-finish.
9. Consider splitting into 12a (lean start + run-usage --start) and 12b (skill split + AGENTS.md move). Link the plan in parent item 12 (pipeline-diet-3-parent.md:142, still "not written yet").
10. Define --start on parseLog() events (skip the compaction segment and subagent lines), and say what a log with a result line but no assistant line prints (main() exits 1 with no result line, run-usage.mjs:562).

ADD THESE EDGE CASES:
- The finish and suite-result entries need defects.md (item 7.5 redaction, D<n> format) and unit-suite.md: name them in the Where you are table.
- AUTO_PIPELINE_FRESH_SESSIONS=0: one session reads every file, so it costs more than today.
- A repo whose own rules use a project MCP server: --strict-mcp-config drops it; AUTO_PIPELINE_LEAN_START=0 is the way back.
- ~/.claude/skills entries that are symlinks, plain files, or folders without SKILL.md (for example `synced`).
- The write_run_settings tests that use the real HOME (test/bootstrap-project.test.mjs:171,4147,4195,4249,4307; test/compact-hooks.test.mjs:314) need a fake HOME, or their JSON holds the owner's skill names.

Do not change anything the validation did not flag.
```
