# Plan: A smaller session start for pipeline runs

- **Base**: main
- **Parent**: .plans/20261208-161147-pipeline-diet-3-parent.md
- **Tickets**: orangeGoran/claude-config#116
- **Sprint**: pipeline-diet-3d

## Goal

Each fresh pipeline session reads less before it does any work. Today a fresh session of the web repo starts at about 64k tokens (parent plan, **Findings of the compaction check (2026-12-10)**, item d): the whole `skill-auto-pipeline` skill (about 14k), the project `AGENTS.md` (about 9k), a list of 57 skills, the claude.ai connectors and more. That start is carried in every turn of the session. 15–20k less is about 7–9M tokens less per run (estimate of the parent plan).

This plan delivers item 12 of the parent plan, in three parts:

1. **Split the pipeline skill.** `skill-auto-pipeline/SKILL.md` becomes a short core (about 3.5–4k tokens, at most 16,000 bytes; today 49,443 bytes: the hard rules, the report rules, fresh sessions, and a "where you are" table). The phase text goes into one file per phase. The session reads a phase file with the Read tool only when it reaches that phase.
2. **Move the long, step-specific rules out of `AGENTS.md`.** The "Follow-ups on an open PR" rule goes into a file next to `skill-5-ship`; `AGENTS.md` keeps a two-sentence pointer. Project text that only one step needs (for example the frontend conventions of a web repo) gets a fixed place, `docs/code-conventions.md`, that the implement, test, verify and finish skills read; the upgrade moves such a section there.
3. **Start pipeline sessions lean.** The run settings turn off the claude.ai connectors, the MCP servers of the repo, the user-level skills that the run does not use, auto memory and the built-in git instructions. One switch (`AUTO_PIPELINE_LEAN_START=0`) turns this part off.

It also adds a measurement: `run-usage.mjs --start` prints the context of the first turn of each session, so the owner compares a run before and after the change.

## Context

- Parent plan sections: **Findings of the compaction check (2026-12-10)** (item d), **Plans** item 12, **Measurement**.
- Decisions taken for this plan: see **Decisions taken for the owner** below.
- Open decisions this plan does not take: None.

### Facts measured in this session

- `wc -c .claude/skills/skill-auto-pipeline/SKILL.md` → 49,443 bytes (this repo's rendered copy); `wc -c skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md` → 58,166 bytes (the template, with all module blocks).
- Bytes per section of the rendered copy (`awk` over the `## ` headings): Operating context 5,000; Step 0 2,616; Fresh sessions 5,083; Report protocol 1,329; Unit-suite runs 7,375; Phases 5,026; Needs decision 2,665; Defects in other repos 1,454; If `--stop-after=verify` 552; Take over 238; If `--stop-after=commit` or `pr` — document 8,975; Hand-off 7,763; Next — your part 554.
- `wc -c AGENTS.md` → 18,252 bytes (this repo). The "Follow-ups on an open PR" rule (from its bullet to `- Merge style`) is 5,476 bytes of it (`awk`). The web repo's `AGENTS.md` is 33 KB (owner's measurement in the parent plan); its frontend conventions are project text that the template does not hold (`grep -n -i convention skills/bootstrap-project/scripts/render.mjs` finds nothing).
- `auto-pipeline.sh` starts each session with `claude -p "$prompt" --permission-mode acceptEdits --settings "$5" … --allowedTools … --verbose --output-format stream-json` (`start_session()`); the run settings file comes from `write_run_settings()`.
- No pipeline skill or script calls an MCP tool (`grep -rln "mcp__\|ToolSearch" skills .claude/skills .claude/scripts` finds nothing). The browser test reads `browser-usability-test` by its file path in a Sonnet subagent (`skill-3-test` Step 2.5 item 3), not through the skill list.
- `render.mjs` → `renderAll()` renders every file below `templates/core` and each module folder (`walk()`), so new files in `templates/core/dot-claude/skills/skill-auto-pipeline/` render with the same `@@IF@@` rules and need no registration.

### Claude Code options (docs read in this session)

- `--strict-mcp-config` (https://code.claude.com/docs/en/cli-reference.md): skips the MCP servers of `.mcp.json`, `~/.claude.json` and plugins, and loads only the ones of `--mcp-config`. The docs do not say that it drops the claude.ai connectors.
- `disableClaudeAiConnectors: true` (https://code.claude.com/docs/en/mcp.md, settings index): Claude Code does not fetch the claude.ai connectors; `true` in any settings source wins. `ENABLE_CLAUDEAI_MCP_SERVERS=false` has the same effect for one shell.
- `skillOverrides` (https://code.claude.com/docs/en/skills.md): per skill name `"on"`, `"name-only"`, `"user-invocable-only"` or `"off"` (hidden in the list and in the `/` menu); any settings file. Plugin skills are not affected.
- `CLAUDE_CODE_DISABLE_AUTO_MEMORY=1` (https://code.claude.com/docs/en/env-vars.md): no auto memory.
- `CLAUDE_CODE_DISABLE_GIT_INSTRUCTIONS=1` (env-vars): removes the built-in commit and PR instructions and the git status snapshot from the context.
- Not used, with the reason: `--bare` (it also skips CLAUDE.md, the project hooks and the project skills, which the run needs); `--disable-slash-commands` (it disables all skills, and the run starts with `/skill-auto-pipeline`); `disableBundledSkills` (the run needs the bundled `/code-review`); `CLAUDE_CODE_DISABLE_CLAUDE_MDS` (it also drops the project `AGENTS.md`); `--setting-sources` without `user` (the docs say it stops the claude.ai skill sync, but it also drops every user setting, and the docs do not list what else; see **Later**).
- The docs give no direct "context of the first turn" number. The stream-json log has `message.usage` on each assistant line (`run-usage.mjs` already reads it, `parseLog()`): input + cache write + cache read of the first assistant line of a session is the context of its first turn.

## Decisions taken for the owner

- **Split layout: one core file and seven read-on-demand files.** The core keeps what every session needs (the hard rules, Step 0, the report rules, the general fresh-session rules, the "where you are" table, the failure budget). The other sections move word for word, with their headings and item numbers, into `phase-implement-test.md`, `unit-suite.md`, `phase-verify.md`, `phase-document-commit.md`, `phase-ship-finish.md`, `needs-decision.md` and `defects.md`. Reason: the item numbers (`item 5.2`, `item 7.6`) and section names (`## Unit-suite runs`) are referenced by other skills, the launcher, the dashboard Timeline lines and three pushed plans; a move without rewording keeps every reference true.
- **The cut rules (0), (a)–(e) move to the phase file where the cut happens.** Reason: a session needs a cut rule only at the end of its phase; the core keeps what a cut is and the handoff file fields.
- **No `Waits for` line on the three pushed plans that edit the same skill** (#103, #112, #113). Reason: owner rule "Waits for only for real code dependencies"; this plan builds on none of their code. The split keeps headings and item numbers, so a later merge (`/merge-parent`) moves their edits into the phase file that now holds the section. Shared files are listed under **Breaking changes**.
- **The follow-up rule moves to `.claude/skills/skill-5-ship/follow-ups.md`.** `AGENTS.md` keeps the bold title, the one-paragraph trigger and a pointer. Reason: the ship skill opens the PR and already tells the chat to follow this rule; pipeline sessions before the PR never need its 5.5 KB.
- **Project text for one step goes to `docs/code-conventions.md`.** `skill-2-implement`, `skill-3-test`, `skill-4-verify`, `skill-6-finish` and the follow-up rule read it when it exists; `AGENTS.md` keeps a one-line pointer; the **Docs** step of `skill-5-ship` (Step 1.5) records a new code convention there when the file exists, else in `AGENTS.md` as today. The file is under `docs/`, not `.claude/`, because a pipeline run cannot write `.claude/`. The interactive bootstrap upgrade moves a project section of `AGENTS.md` that is only about how to write code (for example "Frontend conventions") there; the unattended upgrade keeps it and names it in `impact.changes`, so the owner's continued session moves it. Reason: the template cannot know project sections; one fixed file name lets every repo use the same rule.
- **Core budget 16,000 bytes, not 14,000.** The kept sections measure about 12,990 bytes in this repo's render (validator, round 1, `awk` per section), and the **Where you are** section adds about 1,500; the full-module render is a little bigger. Reason: the owner's "about 3k" is a target; 16,000 bytes (about 4k tokens) is still about −33,000 bytes at each session start (a session reads one or two phase files later, only when it reaches them, so the net saving per session is smaller; the after-measurement gives the real number), and a tighter budget would mean rewording the hard rules.
- **One plan, not two.** The validator proposed a split into lean start + `--start` and the skill split + `AGENTS.md` move. Kept as one plan: it is below the plan-size limit of the parent plan item 6 (about 40 KB or 40 files), and the owner's ticket #116 names all three parts.
- **Lean start, one switch.** `AUTO_PIPELINE_LEAN_START=0` turns off all of part 3; any other value or unset = on. Reason: the same pattern as `AUTO_PIPELINE_FRESH_SESSIONS` and `AUTO_PIPELINE_COMPACT_WINDOW`, so the owner can measure with and without.
- **User-level skills off, except `browser-usability-test`.** The run settings set `"off"` in `skillOverrides` for each folder name in `~/.claude/skills/` except `browser-usability-test` and except each name that also has a folder in the repo's `.claude/skills/` (`skillOverrides` is keyed by name only, so a user skill with the name of a project skill must not hide the project skill). Project skills (`.claude/skills/`) and bundled skills stay on. Reason: the run invokes only project skills and the bundled `/code-review`; the browser test is read by path, but it stays listed in case a subagent uses the list.
- **The global `CLAUDE.md` stays loaded.** Reason: it holds rules for every project (no AI attribution, no hardcoded contract values); it is about 2k tokens.
- **The "after" measurement runs after the merge.** A pipeline run starts sessions with the launcher of the main checkout, so the run that builds this plan cannot measure its own change. The run has no allow rule for `wc` or `node skills/bootstrap-project/scripts/render.mjs`, and its `.claude/scripts/run-usage.mjs` is the old copy without `--start`. So the "before" sizes are the numbers of **Facts measured in this session**; the run gets the "after" sizes from a test that renders the fixtures and prints the bytes with `t.diagnostic()` (`node --test` is allowed); the owner measures the first-turn context of an old and a new run after the upgrade (**After merge**).

## Hard rules

- **Restart after dashboard changes.** Not touched: no file of `apps/dashboard/` changes.
- **No npm dependencies.** `run-usage.mjs` keeps Node built-ins only; the launcher uses `jq` and Bash as today.
- **Public repo: no private data.** The templates stay generic: the example section name is "Frontend conventions", no client name; test fixtures use made-up paths (`/tmp/...`, `Ana Example`). The before numbers in the PR body name no client repo, only "API repo" and "web repo".
- **Global rules affect every project.** The root `CLAUDE.md` and `skills/` are not changed, except `skills/bootstrap-project/` (the templates and their references), which changes every project only through `/bootstrap-project --upgrade`. The change stays generic.
- **Never stop processes by name.** Not touched: no step starts or stops a server.
- **Tests for logic changes.** `write_run_settings()` and `start_session()` changes get tests in `test/compact-hooks.test.mjs` and `test/bootstrap-project.test.mjs`; `run-usage.mjs --start` gets tests in `run-usage.selftest.mjs`; the split gets render tests in `test/bootstrap-project.test.mjs`.
- **Docs: current state only.** `skills/bootstrap-project/references/contracts.md`, `checklist.md` and `unattended.md` describe the new files as they are, in ASD-STE100, no history.

## Contracts

The project has no shared contract source. Changed contracts of the pipeline (listed in `skills/bootstrap-project/references/contracts.md`):

- The file layout of `skill-auto-pipeline`: `SKILL.md` + seven read-on-demand files. The section headings, item numbers, status words and Timeline lines do not change.
- The run settings file of `write_run_settings()`: new keys `disableClaudeAiConnectors`, `skillOverrides`, `env.CLAUDE_CODE_DISABLE_AUTO_MEMORY`, `env.CLAUDE_CODE_DISABLE_GIT_INSTRUCTIONS` (lean start on only).
- The launcher env var `AUTO_PIPELINE_LEAN_START` and the Timeline line `lean start: on` / `lean start: off (AUTO_PIPELINE_LEAN_START=0)`.
- `run-usage.mjs --start` (new option).
- The rendered `AGENTS.md` "Follow-ups on an open PR" rule: its steps move to `.claude/skills/skill-5-ship/follow-ups.md`; the references to it ("AGENTS.md, Git, 'Follow-ups on an open PR'") name the new file.
- `docs/code-conventions.md` (optional project file).

## Reference implementation

- Closest existing pattern: a skill that reads another file only at one point — `skill-auto-pipeline` item 4 ("read `.claude/skills/skill-5-ship/SKILL.md` and do its **Docs** step") and item 7 ("Read `.claude/skills/skill-5-ship/SKILL.md` and follow it end to end"); `skill-4-verify/security-checklist.md` is an extra file in a skill folder that renders with the skill. For the run settings: the compaction part of `write_run_settings()` (an env value and hooks only when a switch is on, `compact_window()` reads the switch).
- Files read end to end: `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md`, `skills/bootstrap-project/templates/core/AGENTS.md.tmpl`, `write_run_settings()` and `start_session()` of `skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh`, `renderAll()` of `skills/bootstrap-project/scripts/render.mjs`.
- Mirror: `skill-4-verify/security-checklist.md` → `skill-auto-pipeline/phase-*.md`, `unit-suite.md`, `needs-decision.md`, `defects.md`, and `skill-5-ship/follow-ups.md`; `compact_window()` + the `$hooks == "on"` block of `write_run_settings()` → `lean_start()` + a `$lean == "on"` block; the `compaction window: …` Timeline line of `start_session()` → the `lean start: …` line.
- Deviations: the core has a "where you are" table that the reference skills do not have — a session that starts at `--start-at` or after a compaction must find its phase file without the text of the earlier phases.

## Affected files

- `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md` — modified: the core only (Operating context, Step 0 with Resume, the general part of Fresh sessions, Report protocol, the failure budget, the new **Where you are** table).
- `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/phase-implement-test.md` — new: `## Phases` items 1 and 2 (with their module blocks), cuts (0) and (a).
- `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/unit-suite.md` — new: `## Unit-suite runs` (Scoped gate, Final run, Flaky rule, Fix round) and cut (e).
- `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/phase-verify.md` — new: `## Phases` item 3, cuts (b) and (c), `## If --stop-after=verify` with its Take over block.
- `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/phase-document-commit.md` — new: items 4, 5 (5.1–5.7) and 6, and the **commit mode** part with the Hand-off block.
- `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/phase-ship-finish.md` — new: **pr mode** items 7, 7.5, 7.6 and 8, cut (d), the Next — your part block.
- `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/needs-decision.md` — new: `## Needs decision`.
- `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/defects.md` — new: `## Defects in other repos`.
- `skills/bootstrap-project/templates/core/dot-claude/scripts/compact-hooks.mjs` — modified: `CONTINUE_RULE` and the fallback text name the core `SKILL.md` and the phase file.
- `skills/bootstrap-project/templates/core/dot-claude/scripts/compact-hooks.selftest.mjs` — modified: the new text.
- `skills/bootstrap-project/templates/core/AGENTS.md.tmpl` — modified: the follow-up rule shrinks to its title, trigger and pointer; one line points to `docs/code-conventions.md`.
- `skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/follow-ups.md` — new: the steps of the follow-up rule, with their module blocks, moved word for word.
- `skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md` — modified: the "PR is open" text names `follow-ups.md`; the Final-run exception and **Reuse of a green suite** name `unit-suite.md`; the **Docs** step (Step 1.5) writes a code convention to `docs/code-conventions.md` when it exists.
- `skills/bootstrap-project/templates/core/dot-claude/skills/skill-2-implement/SKILL.md` — modified: read `docs/code-conventions.md` before the first code edit, when it exists.
- `skills/bootstrap-project/templates/core/dot-claude/skills/skill-4-verify/SKILL.md` — modified: the rule audit reads `docs/code-conventions.md` when it exists; the "defect of another repo" line names `defects.md`.
- `skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md` — modified: the unit-suite paragraph and item 2a name `unit-suite.md`; the "defect of another repo" line names `defects.md`; it reads `docs/code-conventions.md` before it writes a test.
- `skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/skill-6-finish/SKILL.md` — modified: Part 1 reads `docs/code-conventions.md` before a fix; the redaction rule, Part 1 item 8, Part 2 item 4, Part 4 item 1 and the item 7.5 references name `defects.md`, `unit-suite.md` and `phase-ship-finish.md`.
- `skills/bootstrap-project/templates/partials/reporting-rules-after-pr.md` — modified: names `follow-ups.md`.
- `skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/decision-sheet/SKILL.md` — modified: names `follow-ups.md`; the Codex `--fix` item names `skill-auto-pipeline/defects.md`.
- `skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh` — modified: `lean_start()`, the `$lean` block of `write_run_settings()`, `--strict-mcp-config` and the `lean start: …` Timeline line in `start_session()`, the header comment for `AUTO_PIPELINE_LEAN_START`, and the compaction text (`compact_instructions()`) names `follow-ups.md`.
- `skills/bootstrap-project/templates/core/dot-claude/scripts/run-usage.mjs` — modified: the `--start` option.
- `skills/bootstrap-project/templates/core/dot-claude/scripts/run-usage.selftest.mjs` — modified: tests of `--start`.
- `skills/bootstrap-project/references/contracts.md` — modified: the rows of the changed contracts.
- `skills/bootstrap-project/references/checklist.md` — modified: the upgrade moves a code-only project section of `AGENTS.md` into `docs/code-conventions.md`.
- `skills/bootstrap-project/references/unattended.md` — modified: the same rule for the unattended upgrade.
- `test/bootstrap-project.test.mjs` — modified: a helper that reads the whole pipeline text, new render tests, the follow-up tests read `follow-ups.md`, the `pipelineBash` function lists add `lean_start`.
- `test/compact-hooks.test.mjs` — modified: the `pipelineBash` function list adds `lean_start`; the `env` asserts (lines 324 and 339) expect the lean keys; a temporary `HOME`.
- `changelog.d/20261210-smaller-session-start.yaml` — new: the release note.

## Wiring & registration

| Thing | Declared in | Exported by | Imported by the consumer | Registration points |
| --- | --- | --- | --- | --- |
| Phase files of `skill-auto-pipeline` | `templates/core/dot-claude/skills/skill-auto-pipeline/*.md` | `renderAll()` (`walk()` of `templates/core`) | the pipeline session, with the Read tool, by the **Where you are** table of the core | none: `walk()` picks up every file |
| `skill-5-ship/follow-ups.md` | `templates/core/dot-claude/skills/skill-5-ship/` | `renderAll()` | chat follow-up turns (pointer in `AGENTS.md`), `skill-5-ship`, `compact_instructions()` | none |
| `lean_start()` | `auto-pipeline.sh` | shell function | `write_run_settings()`, `start_session()` | the test function lists of `pipelineBash` in `test/bootstrap-project.test.mjs` and `test/compact-hooks.test.mjs` |
| `--start` of `run-usage.mjs` | `run-usage.mjs` → `main()` | CLI | the owner | AGENTS.md Commands row "Run usage (one pipeline run)" keeps its command; the option is in the script header |

## Breaking changes

- **Readers of the pipeline skill text.** `test/bootstrap-project.test.mjs` reads it with `skillOf(repo, 'skill-auto-pipeline')` (58 matches of `skill-auto-pipeline` in the file) and once with `readFileSync(… 'skill-auto-pipeline/SKILL.md')`. After the split, the asserted text is in the phase files: a new helper `pipelineOf(repo)` returns `SKILL.md` + the seven files, joined in the order their sections had in the old file, and the tests that read the pipeline text use it. Other skills read sections of it by name: `skill-3-test` (Unit-suite runs, Flaky rule, Defects in other repos), `skill-5-ship` (Unit-suite runs), `skill-6-finish` (Defects in other repos, Unit-suite runs, item 7.5, item 7.5.6) and `skill-4-verify` (Defects in other repos); step 11 points each one to the new file. No code reads the text: `verify.mjs` checks only the folder and the `disable-model-invocation` line, `auto-pipeline.sh` checks only that `SKILL.md` exists on the base (`git cat-file -e`), and the dashboard reads no skill file.
- **The follow-up rule.** The tests at "follow-up rule: …" read it from `AGENTS.md` (`followUpRule()` helper, from `- **Follow-ups on an open PR`); after the change `followUpRule()` returns the `AGENTS.md` bullet plus `follow-ups.md`, because the asserts need text from both. The tests at `test/bootstrap-project.test.mjs` lines 731, 764, 767, 776, 2440 and 4589 (validator, round 1) also read the pipeline text and move to `pipelineOf()`. The text references in `skill-5-ship`, `reporting-rules-after-pr.md`, `decision-sheet` and `compact_instructions()` change in this plan.
- **Shared files with pushed, not-yet-run plans** (no `Waits for`; may need `/merge-parent`):
  - `.plans/20261209-025957-finish-without-second-suite.md` (#103): the pipeline `SKILL.md` template (Unit-suite runs, item 7.6, Fresh sessions), `auto-pipeline.sh`, `skill-6-finish`, `contracts.md`, `test/bootstrap-project.test.mjs`.
  - `.plans/20261209-132846-ship-by-script.md` (#113): the pipeline `SKILL.md` template (items 5.1, 5.2, 6), `skill-5-ship/SKILL.md`, `AGENTS.md.tmpl`, `auto-pipeline.sh` (`write_run_settings()`), `render.mjs`, `verify.mjs`, `contracts.md`, `checklist.md`, `test/bootstrap-project.test.mjs`.
  - `.plans/20261209-132913-codex-review-steps.md` (#112): the pipeline `SKILL.md` template (item 3), `auto-pipeline.sh`, `skill-4-verify/SKILL.md`, `contracts.md`, `test/bootstrap-project.test.mjs`.
  - `.plans/20261209-132816-run-usage-subagent-attribution.md` (#111): `run-usage.mjs` and its selftest.
  - `.plans/20261210-102246-big-file-read-rule.md` (parent item 13, #115, same sprint): `auto-pipeline.sh`, `skill-2-implement/SKILL.md`, `AGENTS.md.tmpl`, `test/bootstrap-project.test.mjs`, `test/compact-hooks.test.mjs`.
  - `.plans/20261210-102505-compaction-defects.md` (parent item 15, #117, same sprint): `auto-pipeline.sh` (run settings), `compact-hooks.mjs` and its selftest, the pipeline `SKILL.md` template, `decision-sheet/SKILL.md`, `test/compact-hooks.test.mjs`, `test/bootstrap-project.test.mjs`. Whichever merges second must expect the other's keys in the run settings `env` (lean start adds two keys also without a slug).
  - When one of them merges first, this run's `/merge-parent` puts its new text into the phase file that holds that section (same heading, same item number). When this plan merges first, their runs do the same.
- **Runs in flight.** A run reads the skill files of its own worktree, so a run that started before the upgrade keeps the old single file, also when it is resumed. One case mixes: a "to PR" run whose ship step merges the base after the upgrade lands gets the new files in its tree while its session holds the old text; the old text still names `SKILL.md`, `## Unit-suite runs`, which the session already read. The owner upgrades between runs (**After merge**). No status word or Timeline line changes, so the dashboard and the launcher read both.

## Steps

1. **Before numbers.** Copy the byte counts of **Facts measured in this session** (template `SKILL.md` 58,166; rendered `SKILL.md` 49,443; `AGENTS.md` 18,252; follow-up rule 5,476) under `## Implementation` of the run report as the "before" row. Run no `wc`: the run has no allow rule for it.
2. In `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/`, create `needs-decision.md` and `defects.md`: move the sections `## Needs decision` and `## Defects in other repos` word for word, with their `@@IF@@` blocks. Each file starts with one line: `Part of /skill-auto-pipeline. Read SKILL.md (the core) first.`
3. Create `unit-suite.md`: move `## Unit-suite runs` word for word, and append cut (e) of `## Fresh sessions` under a heading `## Suite cut entry (fresh sessions)`.
4. Create `phase-implement-test.md`: `## Phases` items 1 and 2 with their sub-bullets and module blocks, cut (0) and cut (a) of `## Fresh sessions`, and the line "Open questions → read `needs-decision.md`". Item 2's browser-test bullets keep their `@@IF HAS_BROWSER_TEST@@` block.
5. Create `phase-verify.md`: item 3 with its sub-bullets (the regression gate names "`unit-suite.md`, `## Unit-suite runs`", the `D<n>` bullet names `defects.md`), a pointer to the failure budget of the core, cuts (b) and (c), and `## If --stop-after=verify` with the Take over block.
6. Create `phase-document-commit.md`: `## If --stop-after=commit or pr — document` items 4, 5 (5.1–5.7) and 6, and the **commit mode** part with the Hand-off block. The Final-run sentences name "`unit-suite.md`, `## Unit-suite runs`".
7. Create `phase-ship-finish.md`: the **pr mode** items 7, 7.5, 7.6 and 8, cut (d), and the Next — your part block.
8. Rewrite the core `SKILL.md`: keep the frontmatter (with `disable-model-invocation: true` and the same `argument-hint`), `## Operating context — read first`, `## Step 0 — Parse arguments and preflight` (with Resume), `## Report protocol`, the general part of `## Fresh sessions` (what a cut is, the switch values, "a stop state is no cut", the exact Timeline line list, compaction, `--start-at` entry, "the report wins", the handoff file fields), the **Failure budget** line, and a new `## Where you are` section: (a) the rule "Before you start a phase, Read its file in this folder (`.claude/skills/skill-auto-pipeline/<file>`) with the Read tool, whole. Never run a phase from memory. After a compaction, read the core and the file of the current phase again."; (b) a table keyed on the `--start-at` option and the Timeline, not on the Status line (the preflight sets `RUNNING` on every resume): no finished phase → `phase-implement-test.md`; Implement done / `--start-at=test` → `phase-implement-test.md`; Test done / `--start-at=verify` → `phase-verify.md`; Verify done / `--start-at=document` → `phase-document-commit.md`; the plan's commit on the branch and no `PR:` line → `phase-document-commit.md` (item 5.2 decides); a `PR: <url>` line / `--start-at=finish` → `phase-ship-finish.md`; `--suite-result` → `unit-suite.md`, then the file of the phase that the suite cut names; a resume after `NEEDS DECISION` → `needs-decision.md`, then the file of the first unfinished phase. The split headings: `## Phases` stays as a heading in `phase-implement-test.md` (items 1–2) and `phase-verify.md` repeats it for item 3; `## If --stop-after=commit or pr — document` is the heading of `phase-document-commit.md`; `phase-ship-finish.md` starts with `## pr mode`. The **Failure budget** line is in the core only; the phase files point to it; (c) the files that a phase reads when it needs them: `unit-suite.md` (every test gate and the Final run), `needs-decision.md` (open questions), `defects.md` (a finding of another repo). The whole core stays at or below 16,000 bytes for the full-module render (test in step 14).
   In every moved text and in the core, replace each relative reference ("(below)", "as above", "(next section)", "the section below") with the file and section it means (for example "`unit-suite.md`, Final run"), because the text it pointed at may now be in another file.
9. In `skills/bootstrap-project/templates/core/dot-claude/scripts/compact-hooks.mjs`, extend `CONTINUE_RULE` and the fallback text of the post hook (the `cut(\`This session was compacted. …\`)` line) so they keep their words for the step skill ("the skill of that phase" in `CONTINUE_RULE`, "the skill of the current phase" in the fallback; for example `/skill-2-implement`) and add: "and `.claude/skills/skill-auto-pipeline/SKILL.md` with the file that its **Where you are** table names, when that section exists". The hooks run from the main checkout, so the text must also fit a run whose worktree still has the old single file. Update `compact-hooks.selftest.mjs` for the new text.
10. Create `skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/follow-ups.md`: the steps of the follow-up rule of `AGENTS.md.tmpl` (from "A follow-up turn that changes code …" to the `Done:` / `Open:` / `Who acts:` line), word for word, with their `@@IF@@` blocks, plus the step "When `docs/code-conventions.md` exists and the turn changes code, read it first." In `AGENTS.md.tmpl`, keep the bullet's first paragraph (trigger, staging, push, PR body) and end it with: "Before the first such turn, read `.claude/skills/skill-5-ship/follow-ups.md` and end each such turn with its steps, in order." Add under **Code rules**: "- When `docs/code-conventions.md` exists, read it before you write code. It holds the project's code conventions."
11. Update every reference to the moved rule: `skill-5-ship/SKILL.md` ("The PR is open. …"), `partials/reporting-rules-after-pr.md`, `modules/decision-sheet/dot-claude/skills/decision-sheet/SKILL.md` (the `Decided by the owner.` bullet), `compact_instructions()` of `auto-pipeline.sh` (last line) and the `contracts.md` row of the decision sheet. Each says `.claude/skills/skill-5-ship/follow-ups.md`. Add the `docs/code-conventions.md` read to `skill-2-implement/SKILL.md` (before the first code edit), `skill-3-test/SKILL.md` (before it writes a test), the rule audit of `skill-4-verify/SKILL.md` and Part 1 of `skill-6-finish/SKILL.md` (before a fix). In the **Docs** step of `skill-5-ship/SKILL.md` (Step 1.5), a new code convention goes to `docs/code-conventions.md` when that file exists.
    Update every skill that names a moved section of the pipeline skill, so it reads the new file:
    - `skill-3-test/SKILL.md`: the "Unit suite in a pipeline run" paragraph and item 2a (Flaky rule) → `.claude/skills/skill-auto-pipeline/unit-suite.md`; the "defect of another repo" line → `defects.md`.
    - `skill-5-ship/SKILL.md`: the Final-run exception and **Reuse of a green suite** → `unit-suite.md`.
    - `modules/decision-sheet/dot-claude/skills/skill-6-finish/SKILL.md`: the redaction rule → `defects.md`; Part 1 item 8 and Part 4 item 1 (Scoped gate, Final run) → `unit-suite.md`; the `D<n>` format, the item 7.5 re-run (Part 2 item 4) and item 7.5.6 → `phase-ship-finish.md`; the "Report lines by script" rule (item 7.5 lines) → `phase-ship-finish.md`.
    - `skill-4-verify/SKILL.md`: the "defect of another repo" line → `defects.md`.
    - `modules/decision-sheet/dot-claude/skills/decision-sheet/SKILL.md` (Codex ON item 4, "as `skill-auto-pipeline` says") → `defects.md`.
    In `follow-ups.md` and the shortened `AGENTS.md` bullet, rewrite "the steps below" and "(above)" to name the file and the step.
    A `grep -rn "skill-auto-pipeline/SKILL.md" skills/bootstrap-project/templates` after this step finds only lines that mean the core (the run entry, Step 0, Report protocol, Fresh sessions, Where you are).
12. In `run-usage.mjs`, add `--start`: for each main session of the log, print one line `session <n>: first turn <k>k (input <a>, cache write <b>, cache read <c>)` from the `message.usage` of its first `assistant` line, then the average. A main session is a `system`/`init` stream that `parseLog()` does not mark as a compaction (the `comp` state of `parseLog()`, with its rule for a compaction without a result line); compaction streams get no row and do not count in the average. `main()` today returns 1 when the log has no result line; `--start` runs before that check, so it works on a log of a session that is still running. A main session whose first assistant line has no `usage` prints `session <n>: first turn unavailable` and is left out of the average. Update the usage line, the header comment and `main()`; reuse the usage reader of `parseLog()`. Add selftests in `run-usage.selftest.mjs`. The run does not run `--start` on real logs (the run's `.claude/scripts/run-usage.mjs` is the old copy); the owner does it after the upgrade (**After merge**).
13. In `auto-pipeline.sh`: add `lean_start()` (prints `on`, or `off: AUTO_PIPELINE_LEAN_START=0`), modeled on `compact_window()`; in `write_run_settings()`, when it is on, add `disableClaudeAiConnectors: true`, `skillOverrides` with `"off"` for each folder name in `$HOME/.claude/skills/` that holds a `SKILL.md` (so a folder such as `synced/` is skipped), except `browser-usability-test` and except each name that has a folder in `.claude/skills/` of the worktree (`$3`; the main checkout `$REPO` when `$3` is empty) (a missing folder gives an empty object), and `env.CLAUDE_CODE_DISABLE_AUTO_MEMORY = "1"` and `env.CLAUDE_CODE_DISABLE_GIT_INSTRUCTIONS = "1"`, merged with the compaction `env` (both blocks can be on). In `start_session()`, add `--strict-mcp-config` to both `claude -p` calls (the session and `compact_session()`) when it is on, and write the Timeline line `lean start: on` or `lean start: off (AUTO_PIPELINE_LEAN_START=0)` next to the `compaction window:` line. Document `AUTO_PIPELINE_LEAN_START` in the header comment, and move the line range of `usage()` (`sed -n '2,39p'`) so the help text still prints the whole header.
14. Tests (see **Tests**), in `test/bootstrap-project.test.mjs`, `test/compact-hooks.test.mjs`, `run-usage.selftest.mjs` and `compact-hooks.selftest.mjs`; add `lean_start` to every `pipelineBash` function list that holds `write_run_settings`.
15. Update `skills/bootstrap-project/references/contracts.md` (the pipeline skill layout, the run settings keys, `AUTO_PIPELINE_LEAN_START`, the `lean start:` line, `follow-ups.md`, `code-conventions.md`, `run-usage.mjs --start`), and add to `checklist.md` (interactive upgrade): "A project section of `AGENTS.md` that is only about how to write code (for example 'Frontend conventions') moves word for word into `docs/code-conventions.md`; `AGENTS.md` keeps the Code rules pointer. List it under 'What changes in your current setup'." Add to `unattended.md`: the unattended upgrade keeps such a section in `AGENTS.md` (it may write only the `merged/<n>` files, `upgrade-run.mjs`) and adds an `impact.changes` line that names the section and says "move it to `docs/code-conventions.md` in the continued session".
16. **After numbers (static).** Run `node --test test/bootstrap-project.test.mjs` and take the bytes that the size test prints with `t.diagnostic()` (the core `SKILL.md`, each of the seven files and `AGENTS.md` of the full-module fixture); write them under `## Implementation`, next to the before row.
17. Add the release note `changelog.d/20261210-smaller-session-start.yaml` (`/changelog-entry`).
18. This repo's own copies under `.claude/` and the root `AGENTS.md` (owner, by hand): they come with this repo's `/bootstrap-project --upgrade` after the merge. Not part of the run; the PR body lists it under **After merge** with the after-measurement.

## Tests

### Unit tests

- **Core size.** Render a fixture with every module on (make one in the test with the fixture builder of `test/bootstrap-project.test.mjs`, when no such fixture exists): the core `SKILL.md` is at most 16,000 bytes, and the seven files exist. Fails on today's single 49 KB file.
- **No text lost (anchor check).** For three fixtures (all modules on; no decision sheet; no browser test), the test checks a fixed list of anchors, not every line (step 8 rewrites relative references, so a full-line compare would fail on purpose): the list of anchor lines (each status word, each Timeline line that the launcher reads — `Test starts`, `Verify starts`, `Document starts`, `Finish starts`, `suite full runs between sessions; then` —, `item 5.2`, `item 7.6`, `## Unit-suite runs`, `## Needs decision`, `## Defects in other repos`) and asserts that each one occurs across the new files at least as many times as in the old render (the anchors repeat today: `item 7.6` and `## Unit-suite runs` occur several times), and that each `## ` heading of the old render is a heading in exactly one of the new files. The expected counts are numbers written into the test (taken once from the old render before step 2), not a render of `origin/main`, so the test stays stable after the merge. Phase files that name `unit-suite.md` keep the words "`## Unit-suite runs`" next to the file name (for example "`unit-suite.md`, `## Unit-suite runs`"), so the counts hold.
- **Where you are.** The core names each of the seven files; each phase file starts with the "Read SKILL.md (the core) first" line; no `@@` marker is left in any rendered file.
- **Module blocks still work.** With the decision-sheet module off, `phase-ship-finish.md` has no item 7.6 and `phase-document-commit.md` has no item 5; with it on, both are there (the existing tests through `pipelineOf()`).
- **Existing pipeline tests.** Every test that read the pipeline text with `skillOf(…, 'skill-auto-pipeline')` reads `pipelineOf()`, which joins the core and the seven files in the order their sections had in the old file, so order-based asserts (for example lines 2373–2397) keep working. Asserts whose text this plan changes on purpose are updated, each to the new file and text: the cut texts that leave `## Fresh sessions` (lines 4787–4807), the consumer sentences that step 11 rewrites (lines 2440, 2464, 2471, 2481, which read `skill-6-finish`), the second follow-up helper that reads only `AGENTS.md` (lines 2043–2048), the old `compact_instructions()` sentence (line 3803), and the run-settings `env` asserts of `test/compact-hooks.test.mjs` (lines 324 and 339: lean start adds two keys). Add `lean_start` to `CHAIN_FNS` (line 4329), because `start_session()` calls it. Tests that call `write_run_settings` set `HOME` to a temporary folder, so they do not read the real `~/.claude/skills/`.
- **Follow-up rule.** `AGENTS.md` has the bold title and the pointer to `follow-ups.md`, and not the step list (assert that "Commit by path." is not in `AGENTS.md`); `follow-ups.md` holds every closing step in order (the existing "follow-up rule: …" tests read it); `skill-5-ship`, `reporting-rules-after-pr.md`, `decision-sheet` and `compact_instructions()` name `follow-ups.md` and no longer say `"Follow-ups on an open PR"` as a section of `AGENTS.md`.
- **Code conventions.** `AGENTS.md` Code rules, `skill-2-implement`, `skill-3-test`, `skill-4-verify`, `skill-6-finish` (decision-sheet module on), the **Docs** step of `skill-5-ship` and `follow-ups.md` name `docs/code-conventions.md`; no rendered file names `.claude/code-conventions.md`.
- **Lean start on.** `write_run_settings` with a fake `HOME` that has `~/.claude/skills/{browser-usability-test,merge-parent,hand-review}`: the JSON has `disableClaudeAiConnectors: true`, `skillOverrides` = `{"merge-parent":"off","hand-review":"off"}` (no `browser-usability-test`), and both env keys; with the compaction window on, `env` also keeps `CLAUDE_CODE_AUTO_COMPACT_WINDOW`.
- **Lean start off.** `AUTO_PIPELINE_LEAN_START=0`: none of the four keys; the compaction keys as before.
- **Name collision.** A fake `HOME` with `~/.claude/skills/skill-3-test` and a repo with `.claude/skills/skill-3-test`: `skillOverrides` has no `skill-3-test` key.
- **Consumers read the new files.** Render the full-module fixture: `skill-3-test`, `skill-5-ship` and `skill-6-finish` name `skill-auto-pipeline/unit-suite.md`; `skill-6-finish` names `phase-ship-finish.md` for item 7.5 and `defects.md` for the redaction rule; no rendered file outside `skill-auto-pipeline/` has the text `SKILL.md\`, section \`## Unit-suite runs` or `item 7.5 of \`.claude/skills/skill-auto-pipeline/SKILL.md`. Fails before the change.
- **Sizes.** The size test prints the bytes of the core, of each of the seven files and of `AGENTS.md` with `t.diagnostic()` (step 16 reads them).
- **No skills folder.** A fake `HOME` without `~/.claude/skills/`: `skillOverrides` is `{}` and the function exits 0.
- **Launcher flags.** The launcher source has `--strict-mcp-config` in both `claude -p` calls, inside the lean condition, and the `lean start:` Timeline line; `bash -n` passes on the rendered script.
- **run-usage --start.** A fixture log with two `init` lines and assistant lines with known `usage`: the output has `session 1: first turn …` and `session 2: …` with the right sums (input + cache write + cache read of the first assistant line only) and the average; a log with no assistant line prints `no assistant turn`; an unknown option still exits 1. A fixture with a compaction stream between the two main sessions (one with a result line, one without): still two rows, and session 2 takes the first assistant line after the compaction ends. A session whose first assistant line has no `usage`: the row says `unavailable` and the average uses the other sessions only.
- **Compaction text.** `CONTINUE_RULE` and the post fallback keep "the skill of that phase" and name `.claude/skills/skill-auto-pipeline/SKILL.md` and "Where you are" (`compact-hooks.selftest.mjs`).

### End-to-end tests

None: the project has no HTTP API and no end-to-end suite ("Test (end to end)" is "not available yet").

### Harness constraints

The tests cannot start a real `claude -p` session, so they cannot prove that Claude Code honors `disableClaudeAiConnectors`, `skillOverrides` and `--strict-mcp-config`, or how many tokens the first turn uses. That proof is the owner's after-measurement (**After merge**): `run-usage.mjs --start` on the first run after the upgrade, and the `system`/`init` line of its log (`mcp_servers` empty, no claude.ai connector).

### AI output

None.

## Browser test

None — no screen changes: the plan changes skill texts, the launcher, a script and tests.

## How to verify

```bash
node --test test/bootstrap-project.test.mjs
node --test test/compact-hooks.test.mjs
node --test skills/bootstrap-project/templates/core/dot-claude/scripts/run-usage.selftest.mjs
node --test skills/bootstrap-project/templates/core/dot-claude/scripts/compact-hooks.selftest.mjs
node .claude/scripts/changelog-validate.mjs --base origin/main
node .claude/scripts/check-slot.mjs full
```

## After merge

- Run `/bootstrap-project --upgrade` in this repo, the API repo and the web repo (owner, by hand). In the web repo, check that the frontend conventions are in `docs/code-conventions.md` (an interactive upgrade moves them; after an unattended upgrade, its `impact.changes` line names the section and the continued session moves it).
- Measure one ordinary "to PR" run per repo: `node .claude/scripts/run-usage.mjs <run .log> --start` on the newest run log from before the upgrade (the "before" first-turn number) and on the first run after it, and compare. Target: 15–20k less per session start. Check the `system`/`init` line of the log: no claude.ai connector in `mcp_servers`.

## Later (not in this plan)

- The claude.ai-synced and plugin skills (for example `anthropic-skills:*`) stay in the list: `skillOverrides` does not affect plugin skills, and the only documented switch (`--setting-sources` without `user`) also drops every user setting. A later plan can test it on one run and compare.
