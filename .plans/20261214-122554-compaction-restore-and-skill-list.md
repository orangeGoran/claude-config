# Plan: The plan parts after a compaction, and a shorter skill list in pipeline sessions

- **Base**: main
- **Parent**: `.plans/20261208-161147-pipeline-diet-3-parent.md`
- **Lane**: full (off: pipeline.fastLane is not set)

## Goal

Two token cuts in every pipeline session of every bootstrapped project (parent plan item 16):

1. After a compaction inside the Implement phase, the restore hook prints the plan parts that the next step needs: the plan header, the full text of the next open plan step, and an index of the plan's `## ` sections with their line ranges. The session reads only the `## Hard rules` range and the ranges that the step needs, not the whole plan again.
2. The run settings hide the bundled skills and the repo skills that a pipeline run never calls (`skillOverrides` "off"), so each turn carries a shorter skill list. Only pipeline sessions get this: the owner's chats keep every skill.

Expected saving: about $0.21 per compaction (part 1) and about $0.50–0.85 per run (part 2); about 5% of a normal run (measurement in **Context**).

## Context

- Parent plan sections: **Findings of the compaction check (2026-12-10)** (item d: the session start), **Plans** item 12 (a smaller session start, built: it added lean start and `skillOverrides` for the user-level skills), **Measurement**.
- Measured on galileon-solver-api run `20261211-214051-cause-check-at-confirm-d4-fs2-1126`, implement session `8757a299` (the transcript in `~/.claude/projects/`, read with a Python script in the chat of 2026-12-14):
  - $40.40 exact (the `total_cost_usd` of its result line), 428 assistant turns, average context 124k, 17 compactions inside the session.
  - The session read the whole plan file 20 times (585,013 characters of Read results; the plan has 65,116 characters, `wc -c`), mostly right after a compaction. The trigger is `CONTINUE_RULE` in `compact-hooks.mjs`: "read git status, the skill of that phase … and the plan again before you continue".
  - The first turn holds 46,196 tokens (input + cache read + cache write of the first assistant line). Its skill list is 25,541 characters (the `skill_listing` attachment of the transcript). Of these: 14 bundled skills that no run calls, 6,412 characters; 5 repo skills that no run calls, 2,313 characters; 13 `anthropic-skills` skills, about 9,500 characters.
  - Prices from the same result line: cache read 0.1×, 1-hour cache write 2×, output 5× of about $3.16 per million input tokens.
- Saving estimate (part 1): about 13k tokens less per compaction (a 16k plan re-read replaced by about 3k of hook text): written once at 2× and carried about 25 turns at 0.1×, plus one Read turn less: about $0.21 per compaction. 1126: 17 compactions, about $3.50. Runs 519 and 1123 (4 and 2 compactions): about $0.15–0.30.
- Saving estimate (part 2): about 8,700 characters, about 2.3k tokens less on every turn: about $0.50–0.85 per run of 600–1,000 turns.
- Decisions taken for this plan (owner, 2026-12-14, in chat): 1A — the hook prints the plan parts itself (not a rule that asks the model to find them); 2A — cut the unused bundled and repo skills now, for pipeline sessions only.
- Facts from the Claude Code docs (code.claude.com/docs/en/skills.md, read 2026-12-14): `skillOverrides` "off" hides a bundled skill ("set one skill to "off" in skillOverrides to hide it"); "Plugin skills are not affected by skillOverrides". `--settings` applies for that session only (settings.md, "Change a setting for one session").
- Not in scope, with the reason:
  - The `anthropic-skills` skills: `claude plugin list --json` does not list them (it lists 6 `@builtin` plugins), and `skillOverrides` does not affect plugin skills. No documented switch is known. The parent plan records the finding.
  - `plugin-authoring` (275 characters): a skill of the built-in plugin `cc-plugin-plugin-authoring@builtin`; the docs show `enabledPlugins` only with a marketplace plugin. Too small for a second mechanism.
  - The 200k compaction window: measured in the chat of 2026-12-14, an earlier or a later compaction costs more.
  - The 1-hour cache: a separate measurement.
  - The re-read of the phase skill after a compaction: the summary does not keep the skill rules, so that re-read stays.
- Known gap: a skipped step that the owner or the policy answered later still counts as handled for the hook; `PLAN_RULE` keeps the sentence that tells the session to do such a step first, and the Step lines are printed.
- Known gap: a resume after NEEDS DECISION that compacts after the `## Implementation` section exists gets the old restore text; that case gets no saving, which is safe.
- Open decisions this plan does not take: None.

## Hard rules

- **Restart after dashboard changes**: not touched; no file under `apps/dashboard/`.
- **No npm dependencies**: `compact-hooks.mjs` keeps only Node built-ins; `auto-pipeline.sh` keeps `jq` and Bash.
- **Public repo: no private data**: the tests use made-up plans and reports (`acme-api`, Ana Example); the skill names in the list are public Claude Code and template names; no client value goes into a code, test or doc file; this plan file names the measured run, as the parent plan already does.
- **Global rules affect every project**: the change is in the templates, so every project gets it with its next bootstrap upgrade. Both parts touch only pipeline sessions: the restore hook runs only with the run settings (`write_run_settings()` adds it), and `skillOverrides` is only in the run settings file that `--settings` passes to the run's `claude -p` calls. The owner's chats, the conductor and the lead chats do not use that file.
- **Never stop processes by name**: not touched; no process is started or stopped.
- **Tests for logic changes**: the hook logic gets cases in the template `compact-hooks.selftest.mjs` and in `test/compact-hooks.test.mjs`; the run settings get cases in `test/bootstrap-project.test.mjs`.
- **Docs: current state only**: `skills/bootstrap-project/references/contracts.md` and the parent plan describe the current state, one line per paragraph.

## Contracts

- New optional read of `rules.planSections.steps` of `<repo>/.claude/bootstrap.json` by `compact-hooks.mjs` (the heading of the steps section; default `Steps`, the same as `PLAN_SECTION_DEFAULTS.steps` in `skills/bootstrap-project/scripts/render.mjs`). The key exists today; `render.mjs` checks it (`checkParams()`).
- The run settings file of `write_run_settings()`: `skillOverrides` gets more `"off"` names (lean start on only). The key exists today.

## Reference implementation

- Closest existing pattern: the post hook of `compact-hooks.mjs` (it already reads the report, the Step lines and the handoff file, and fits each part into a budget), and the lean start block of `write_run_settings()` in `auto-pipeline.sh` (it already writes `skillOverrides`).
- Files read end to end: `skills/bootstrap-project/templates/core/dot-claude/scripts/compact-hooks.mjs` (header, `CONTINUE_RULE`, `readReport()`, `fit()`, `stepLines()`, `timelineLines()`, `planNow()`, `postText()`, `jsonPrefix()`, `postJson()`, `fallbackText()`, `run()`); `.claude/scripts/compact-hooks.selftest.mjs` (test list, the continue-text test); `test/compact-hooks.test.mjs` (test list); `skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh` → `write_run_settings()` lean block and `lean_start()`; `test/bootstrap-project.test.mjs` → the tests `lean_start: …` and `write_run_settings: the lean start keys, …`; `skills/bootstrap-project/scripts/render.mjs` → `PLAN_SECTION_KEYS`, `PLAN_SECTION_DEFAULTS`; `.claude/scripts/suite-mark.mjs` → `pathsOf()` (a script that reads `bootstrap.json` when it runs).
- Mirror:
  - `stepLines(facts)` → new `planLines(facts, root)`: one more part of `postText()`, with its own budget and a "cut" note.
  - `planNow(dir, plan)` → the plan path that `planLines()` reads.
  - `suite-mark.mjs` → `pathsOf()` (read `bootstrap.json`, missing file or key gives the default) → new `stepsHeading(root)`.
  - The lean block `names+=(…)` loop of `write_run_settings()` → the same `skills` object gets the fixed names too.
- Deviations: `stepsHeading()` falls back to a fixed `Steps` and does not import `render.mjs`: `render.mjs` does not ship into the projects. A test in `test/compact-hooks.test.mjs` keeps the two defaults the same.

## Affected files

- `skills/bootstrap-project/templates/core/dot-claude/scripts/compact-hooks.mjs` — modified: stepsHeading(), readReport() (new fields handled and implementing), planParts(), openStep(), planLines(), PLAN_RULE, postText() (new root field, order and budget), run() (passes root), the header comment.
- `skills/bootstrap-project/templates/core/dot-claude/scripts/compact-hooks.selftest.mjs` — modified: the new cases.
- `skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh` — modified: the fixed "off" names in the lean block of write_run_settings(), and the comments of that block and of lean_start().
- `test/compact-hooks.test.mjs` — modified: the rendered-repo cases and the default check.
- `test/bootstrap-project.test.mjs` — modified: the lean start test expects the fixed names; a new test keeps the names the run calls switched on.
- `skills/bootstrap-project/references/contracts.md` — modified: the rule of the restore hook and the lean start skill list.
- `.plans/20261208-161147-pipeline-diet-3-parent.md` — modified: item 16 says built, and the `anthropic-skills` finding.
- `changelog.d/20261214-compaction-restore-and-skill-list.yaml` — new: the release note.

## Wiring & registration

No new wiring — no model, module, route, queue or cross-module provider. The restore hook and the run settings file exist and are already wired by `write_run_settings()`.

## Breaking changes

- `readReport()` of `compact-hooks.mjs`: two new fields (`handled`, `implementing`); the old fields stay the same. Consumers: `preText()`, `postText()`, `run()`, the template `compact-hooks.selftest.mjs`, `test/compact-hooks.test.mjs`, and `run-report.selftest.mjs` (it imports `readReport()`; the new fields are additive).
- `postText()` of `compact-hooks.mjs`: a new optional `root` field; its text changes only in the Implement phase (no `## Implementation` section and no cut line in the report) when the plan has an open step in its steps section. Consumers: the post hook command (`run()`), `compact-hooks.selftest.mjs`, `test/compact-hooks.test.mjs`. The old `CONTINUE_RULE` text stays for every other case (other phases, no plan, no steps section), so the tests that read it keep passing.
- `jsonPrefix(text, room)` of `compact-hooks.mjs`: a new optional third parameter `note`; with no third argument it gives the same result as today. Consumers: `postText()` and the template `compact-hooks.selftest.mjs`.
- `write_run_settings()`: `skillOverrides` holds more names. Consumers: `test/bootstrap-project.test.mjs` (its expected object changes), and the run's `claude -p` calls. No skill that a run calls is in the list (the new test proves it).

## Steps

1. In `skills/bootstrap-project/templates/core/dot-claude/scripts/compact-hooks.mjs`, add `stepsHeading(root)`: read `<root>/.claude/bootstrap.json` (`readFileSync`, `JSON.parse`) and return `rules.planSections.steps` when it is a text that is not empty, else `'Steps'`. A missing file, bad JSON or any error gives `'Steps'` (the hook never fails). Doc comment in ASD-STE100.
2. In the same file, `readReport()`: also return `handled`, the sorted list of every step number that has a done or skipped Step line (a range line counts for each number in it), with no count cap (the `steps` texts stay capped at 60 for display); a range line follows the same `MAX_RANGE` rule as `steps` today (a range wider than 60 counts only for its first step). Also return `implementing`: true when the report has no line that is `## Implementation` (trailing whitespace allowed, as `setSection()` in `codex-step.mjs` matches it) and no line that holds `handoff: written; ` (the cut line that the skill and the launcher write at the end of each step, also after a Codex step). Either line means the Implement phase is over, so `implementing` is false. Update its doc comment.
3. In the same file, add `planParts(text, heading)`: from the plan text, return `{ header, index, steps }`. Lines inside a fenced code block are never headings or step items: a fence is a line whose first non-space characters are three or more backticks or tildes (any indent, so a fence inside a list item counts), and the block ends at the next fence line of the same character with at least the same length. `header`: the lines before the first line that starts with `## ` (the title and the `- **…**:` lines). `index`: one entry per line that starts with `## `: `{ title, from, to }` (the title trimmed; 1-based line numbers; `to` is the line before the next `## ` line, or the last line). `steps`: inside the section whose trimmed title equals the trimmed `heading`, one entry per line that starts at column 0 with `<number>. ` (the first line of each number wins): `{ number, from, to, text, ownerMark }`, where `to` is the line before the next such line or the end of the section, and `ownerMark` is true when the first line of the item holds the marker `(owner, by hand` (with or without `**` around it) outside a backtick code span. `ownerMark` only adds a note (step 5); it never makes a step skip. Reason: in `.plans/done/`, 33 step first lines hold the marker (`grep -rhE "^[0-9]+\. .*owner, by hand" .plans/done`, counted with `wc -l`), and in many of them the marker covers only a part of the step (for example `20261210-111919-unit-suite-covers.md` step 12, a release-note step with "… upgrade (owner, by hand); …", or a quote that the run writes into the report). No such section gives `steps: []`. Pure function, no file read.
4. In the same file, add `openStep(handled, steps)`: the step entry with the smallest number that is not in `handled`. None gives null. A step is never skipped because of its owner marker: skipping could drop the automatic part of a mixed step, while showing a step that is all owner work costs only the note of step 5.
5. In the same file, add `planLines(root, facts, room)`: return null when `facts.implementing` is false, when `facts.plan` is null, or on any error (the hook never fails); else read the plan at `path.resolve(root, facts.plan)`, take `stepsHeading(root)`, `planParts()` and `openStep(facts.handled, parts.steps)`; return null when there is no open step. Else return the lines in this order: `Plan sections (title: lines):` + first the `Hard rules` entry (always kept), then the other index entries (budget 900 JSON characters for the index; when entries are left out, the last line says how many and to find the other `## ` headings with Grep); `Plan header:` + the header (budget 600 JSON characters, cut with the note `… (cut: read the top of the plan for the rest)`); `Next open plan step (plan lines <from>-<to>):` + the step text, cut to `room` minus the JSON length of the lines above, with the note `… (cut: read plan lines <from>-<to> for the rest)`. Every part is measured and cut in JSON characters (`jsonLength()`, line ends counted as `\n`): give `jsonPrefix(text, room, note)` an optional third parameter `note` (default: today's handoff note) and use it for the header and the step text. When the index has no `Hard rules` entry, the index starts with the line `The plan has no ## Hard rules section.` When the step has `ownerMark`, a line follows the step text: `This step names owner work (owner, by hand). Do its automatic part, then write its Step line: done when the automatic part is finished, or skipped — owner, by hand when the whole step is the owner's.` (so the next compaction does not show it again). `room` comes from `postText()` (step 7).
6. In the same file, add the constant `PLAN_RULE`: the same text as `CONTINUE_RULE`, except that "and the plan again before you continue" becomes: "Do not read the whole plan again: the line ranges of the plan sections, the plan header and the next open plan step are below. Read the `## Hard rules` range now with Read (offset and limit) when the list names it, and read another range only when this step needs it." Keep the skill part ("the skill of that phase" and the `skill-auto-pipeline` core with its **Where you are** table) and the sentence about done and skipped Step lines the same.
7. In `postText({ facts, report, ended, root })` (new `root` field; `run()` passes the `root` it already has): build the head as today. When `planLines()` gives lines, the head starts with `PLAN_RULE` in place of `CONTINUE_RULE`, and the plan lines go after the Step lines and before the handoff line. The budget, in JSON characters (`jsonLength()`, so escapes count): `room` for `planLines()` = `MAX_CHARS` − `ENVELOPE` − the JSON length of the head without the plan lines, measured with `PLAN_RULE` in the head − 400 (kept for a short handoff start). When `planLines()` gives null, the head is built again with `CONTINUE_RULE`. The handoff text then gets the room that is left (`jsonPrefix()` as today, which may be empty). With no handoff file (the `cut(head)` branch), the plan lines also stay whole: the head with the plan lines is at most `MAX_CHARS` by the same room rule. The plan lines are never cut by `postJson()`: the decision uses the room left for the step text (`room` minus the JSON length of the index and header lines): when that is under 600, print only the `Hard rules` index entry, as many other index entries as fit in `room` minus 200, and the line `Next open plan step: <number> (plan lines <from>-<to>): read it with Read.`; when `room` is too small even for that short form (or below 0, for example with Step and Timeline lines full of characters that JSON escapes), `planLines()` gives null and the text is the old one with `CONTINUE_RULE`. When `planLines()` gives null, the text is the same as today. Update the header comment of the file (the post line) and the comment above the handoff room in ASD-STE100. Budget facts for the plan (measured from the code): today's fixed head is the rule (about 800 characters) plus Timeline 2 × 1,000, Step lines 3,000 and the labels; the plan lines are at most 900 + 600 + the step text.
8. (owner, by hand, after the merge) This repo's own copies `.claude/scripts/compact-hooks.mjs`, `.claude/scripts/compact-hooks.selftest.mjs` and `.claude/scripts/auto-pipeline.sh` come with the owner's bootstrap upgrade (`/bootstrap-project --upgrade`). A headless run cannot write `.claude/`, so the run changes only the templates.
9. In `skills/bootstrap-project/templates/core/dot-claude/scripts/compact-hooks.selftest.mjs`, add the unit cases of **Tests** (planParts, openStep, stepsHeading, post with an open step, post with no open step, the 10,000-character limit).
10. In `test/compact-hooks.test.mjs`, add the rendered-repo cases of **Tests**, and one case that reads `PLAN_SECTION_DEFAULTS.steps` from `skills/bootstrap-project/scripts/render.mjs` and the `'Steps'` default of the rendered `compact-hooks.mjs` (call `stepsHeading()` on a repo with no `bootstrap.json`) and asserts that they are equal.
11. In `skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh`, lean block of `write_run_settings()`: after the `~/.claude/skills` loop, add two fixed Bash arrays to `names`, each with a comment. (a) `# bundled skills that no pipeline step calls`: `claude-api`, `claude-approvals`, `dataviz`, `eval-builder`, `fewer-permission-prompts`, `init`, `keybindings-help`, `loop`, `run`, `schedule`, `security-review`, `simplify`, `update-config`, `workflow-authoring`; each one only when the repo has no folder of that name in `.claude/skills/` (the same check as the loop: a repo skill of that name wins). (b) `# repo skills that only a person starts` (not `contracts-jump`: the dashboard starts a jump plan as a pipeline run, `contracts-jump/SKILL.md`): `skill-1-plan`, `skill-validate-plan`, `skill-auto-validate-plan`, `plans-parallel`, `staging-review`; these are the repo's own skills, so they get "off" with no folder check. A name that is in neither the repo nor Claude Code does no harm. Update the comment above the block and the comment of `lean_start()`.
12. In `test/bootstrap-project.test.mjs`, test `write_run_settings: the lean start keys, …`: change the expected `skillOverrides` objects to hold the fixed names too. Add a test `write_run_settings: the skills that a pipeline run calls stay on`. Fixture: a rendered repo from `bootstrapRepo()` passed as the run worktree (`$3`), and a fake `HOME` whose `~/.claude/skills/` has `browser-usability-test`, `merge-parent` and `skill-3-test`. The kept names are built, not typed: every folder name under `skills/bootstrap-project/templates/core/dot-claude/skills/` and `skills/bootstrap-project/templates/modules/*/dot-claude/skills/` except the five person-only names of step 11 (b), plus every name in a `skill: "<name>"` match in the template skill files, except the files of the five person-only skills (today `code-review` and `test-review`; `skill-1-plan/SKILL.md` calls `skill-auto-validate-plan`, which a run never reaches; the test fails when the search finds no name), plus `browser-usability-test`. With lean start on, `skillOverrides` has none of the kept names as a key (so a new template skill or a new Skill-tool call to a name in the off list fails the test), and it has `merge-parent`. With `AUTO_PIPELINE_LEAN_START=0` the file has no `skillOverrides` key. The existing no-worktree case (`skill-3-test` off when the main checkout has no such folder) stays as it is. The existing `none` case (no `~/.claude/skills/` folder) now expects the 19 fixed names in place of `{}`; the `on` and `main` cases expect their names plus the 19. Add one case: a repo with a `.claude/skills/dataviz` folder → `skillOverrides` has no `dataviz` key (a repo skill of a bundled name wins).
13. In `skills/bootstrap-project/references/contracts.md`, in the row of `compact-hooks.mjs` and in the lean start text: the post hook prints the plan header, the next open step and the section index in the Implement phase; lean start also hides the listed bundled and repo skills. Current state only, ASD-STE100.
14. In `.plans/20261208-161147-pipeline-diet-3-parent.md`, item 16: name this plan file as built; add one line under **Later (not a plan yet)**: the `anthropic-skills` skills (about 9,500 characters per session start) have no known switch (`claude plugin list --json` does not list them; `skillOverrides` does not affect plugin skills).
15. Release note: run `/changelog-entry` (`changelog.d/20261214-compaction-restore-and-skill-list.yaml`, `audience: internal`; developer note: the restore hook prints the plan parts in place of a whole re-read, and lean start hides 19 more skills).

## Tests

### Unit tests

In the template `compact-hooks.selftest.mjs` (made-up plan `acme-api`, steps section `## Steps` with items `0.` to `3.`, a `## Hard rules` section, a `## Tests` section):

- `ownerMark`: `8. (owner, by hand, after the merge) …`, `15. A file change **(owner, by hand)**` and `16. Run X; the upgrade (owner, by hand)` have `ownerMark: true`; a first line with the marker only inside a backtick span (`` `(owner, by hand)` ``) and a step whose marker is on a continuation line (`   **(owner, by hand)** Add …`) have `ownerMark: false`.
- `planParts`: the header is the title and the `- **Base**:` lines; the index lists every `## ` section with the right line ranges (the last section ends at the last line), with trimmed titles; step 2 runs from `2. ` to the line before `3. `, also with continuation lines; a `## ` line and a `5. ` line inside a fenced code block are neither a section nor a step, also for a fence indented three spaces inside a list item and for a four-backtick fence that holds a three-backtick line; a heading that does not exist gives `steps: []`.
- `planParts` with a custom heading (`## Implementation steps`): step 1 is found; with the heading `Steps` it is not.
- `openStep`: handled 0 and 1 → step 2; handled 1–3 from a range line → the first number after 3 that the plan has; a skipped step counts as handled; a step with `ownerMark` is still open (a plan with items 0–8: handled 0–6 and step 7 marked → step 7); all handled → null; a plan that starts at 1 and nothing handled → 1.
- `readReport`: `handled` holds every number of 70 Step lines and of a `1-50: done` range (more than the 60 display texts), and a `1-65: done` range counts only for step 1 (`MAX_RANGE`, as `steps` today); `implementing` is true for a report with Step lines only, false with a `## Implementation` line, false with a `handoff: written; Test starts in a new session` line.
- `stepsHeading`: no `bootstrap.json` → `Steps`; `rules.planSections.steps` = `Implementation steps` → that text; bad JSON → `Steps`; an empty text → `Steps`.
- post with an open step (its own report with `Step 0: done` and `Step 1: done`, and a plan with items 0–3): the text starts with the `PLAN_RULE` text, holds `Next open plan step (plan lines …)` with the text of step 2 and not of step 3, the header, and the section index with `Hard rules`.
- The skill part of `PLAN_RULE`: it holds `the skill of that phase`, `` `.claude/skills/skill-auto-pipeline/SKILL.md` ``, `**Where you are**` and `when that section exists` (the same check as the existing `CONTINUE_RULE` test).
- Worst case: a report with 60 long Step lines and long Timeline lines, a 9,000-character step text full of quotes, backslashes and line ends (escape-heavy), and a 6,000-character handoff file: the JSON is at most 10,000 characters, and the output still holds every index line, the `Handoff file:` line and the cut note `read plan lines <from>-<to>` of the step. This fails when `postJson()` has to cut the end.
- An index over its budget (a plan with 40 `## ` sections, `## Hard rules` the 30th): the `Hard rules` entry is in the output, with the "left out" line.
- No room: a head so long (escape-heavy Step and Timeline lines) that `room` is below the short form: the text is the old `CONTINUE_RULE` text with no plan lines, and the JSON is at most 10,000 characters.
- Small room: a report with 60 Step lines full of quotes and backslashes (escape-heavy, so the JSON head is long) so that the room left for the step text (step 7: `room` minus the index and header lines) is under 600 and `room` still fits the short form: the output holds the `Hard rules` entry and `Next open plan step: <n> (plan lines …): read it with Read.`, no step text, and the JSON is at most 10,000 characters with the `Handoff file:` line in it.
- A plan with no `## Hard rules` section: the output says `The plan has no ## Hard rules section.`
- Owner note: post with the open step 7 marked `(owner, by hand)` after automatic work on its first line: the output holds the step text and the line `This step names owner work (owner, by hand). …`; the same step without the marker has no such line.
- A plan moved to `.plans/done/` (the report's Plan line keeps the old path): the step is still found (`planNow()`).
- The old text stays: post with no open step (all handled), post with no plan file, and post in a later phase (a report with a `## Implementation` section and a normal step 3 with no Step line; and a report with a `handoff: written; Verify starts in a new session` line and a normal step 2 with no Step line): each text starts with the old `CONTINUE_RULE` ("and the plan again") and has no `Next open plan step` line. The later-phase cases fail when the phase check is missing.
- The existing continue-text test keeps passing (the old rule is unchanged).

### End-to-end tests

In `test/compact-hooks.test.mjs` (a rendered repo through `bootstrapRepo()`):

- post on a rendered repo with a report that has `Step 1: done` and a plan with steps 1–3: `additionalContext` names step 2 and its line range, and the Timeline gets "compaction inside a step: context restored".
- The same repo with `rules.planSections.steps` = `Implementation steps` in its `bootstrap.json` and a plan with that heading: step 2 is found.
- The same repo after the Implement phase (the report has `## Implementation`): the old `CONTINUE_RULE` text, no plan lines.
- The default check of step 10 (`PLAN_SECTION_DEFAULTS.steps` equals the hook default).

In `test/bootstrap-project.test.mjs`: the two `write_run_settings` cases of step 12. The project has no HTTP API, so there are no endpoint cases.

### Harness constraints

The tests cannot start a real `claude -p` session, so they cannot prove that Claude Code hides the listed skills or that the session reads only the ranges. That proof is the owner's after-measurement: `node .claude/scripts/run-usage.mjs <run .log> --start` on the next run of a project after its bootstrap upgrade shows the first-turn size (expected about 2.3k tokens less), the first turn's skill list in the run transcript no longer names the 19 hidden skills (Claude Code may not know every name in the list: a name it lists anyway stays a finding), and the run transcript shows no whole-plan Read after a `compaction inside a step: context restored` line.

### AI output

None.

## Browser test

None — no screen changes; the change is in a hook script, the run settings and docs.

## How to verify

```bash
node .claude/scripts/check-slot.mjs one skills/bootstrap-project/templates/core/dot-claude/scripts/compact-hooks.selftest.mjs
node .claude/scripts/check-slot.mjs one test/compact-hooks.test.mjs
node .claude/scripts/check-slot.mjs one test/bootstrap-project.test.mjs
node .claude/scripts/changelog-validate.mjs --base origin/main
grep -n "PLAN_RULE" skills/bootstrap-project/templates/core/dot-claude/scripts/compact-hooks.mjs
```
