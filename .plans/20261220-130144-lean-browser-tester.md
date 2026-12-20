# Plan: Lean browser tester

- **Base**: main
- **Parent**: `.plans/20261220-130143-browser-test-diet-parent.md`
- **Lane**: full (R1 size: 9 files, limit 4)

## Goal

The browser test of `/skill-3-test` Step 2.5 runs in a new `browser-tester` agent with a lean start and a short brief, and stops after 2 rounds. This is plan 1 of the browser test diet (lever F of Pipeline diet 4). It cuts the tokens of round 1 (76% of the browser-test tokens) and removes rounds 3 and later, which found no new major defect in 41 rounds (parent plan, Evidence).

## Context

- Parent plan sections: Evidence, Owner decisions, Child plans in order (item 1).
- Decisions taken for this plan: max 2 rounds; 1B — a soft budget of about 60 tool calls in the agent text, no `maxTurns` (owner 2026-12-20).
- Open decisions this plan does not take: a hard stop after the measurement (parent plan, Open decisions); the replay round (plan 2); the diff facts script (plan 3).
- Today the brief makes the tester find the change again: one round 1 made 79 grep and sed calls into the source code, read `notes.md` 4 times and the skill 2 times (parent plan, Evidence). A general-purpose subagent also starts with every tool of the session.

## Hard rules

- **Restart after dashboard changes:** not touched. No file below `apps/dashboard/` changes.
- **No npm dependencies:** not touched. Markdown templates and tests only.
- **Public repo: no private data:** the agent and the template text are generic. Project values (profile name, app URL) come from the brief, not from the agent file. The plan names no client or project.
- **Global rules affect every project:** the global `skills/browser-usability-test/` does not change in this plan. The templates change every bootstrapped project only after `/bootstrap-project --upgrade` there.
- **Never stop processes by name:** not touched. Step 2.5 item 6 (`cleanup.mjs`) stays as it is.
- **Tests for logic changes:** the template text is checked by the bootstrap tests (`test/bootstrap-project.test.mjs`, `test/bootstrap-project-pr-body.test.mjs`), as for the `lean-reviewer` agent.
- **Docs: current state only:** no doc describes the round count. The changelog entry is the only note of the change.

## Contracts

None.

## Reference implementation

- Closest existing pattern: the `lean-reviewer` agent: a core template agent with a lean tool list, called by name from a template skill with a short brief.
- Files read end to end: `skills/bootstrap-project/templates/core/dot-claude/agents/lean-reviewer.md`, `skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md` (Step 2.5), the test `the lean reviewer renders` in `test/bootstrap-project.test.mjs`, the test `a browser-test project: Step 2.5 runs each round in a new Sonnet subagent` in `test/bootstrap-project-pr-body.test.mjs`, `skills/browser-usability-test/SKILL.md`, `skills/browser-usability-test/scripts/run.mjs`, `step()` in `skills/browser-usability-test/scripts/lib.mjs`.
- Mirror: `lean-reviewer.md` → `browser-tester.md` (frontmatter name, description, tools, model; sections Input, How to work, Limits, Output); the lean-reviewer test → a browser-tester test.
- Deviations: the agent has Bash, Write and Edit — it runs the skill's scripts and writes click scripts into the scratchpad; it still never edits the tree. Model `sonnet`, as Step 2.5 asks today.

## Affected files

- `skills/bootstrap-project/templates/core/dot-claude/agents/browser-tester.md` — new: the browser-tester agent.
- `skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md` — modified: Step 2.5 item 3 (the agent, the brief), item 5 (max 2 rounds, a blocked round does not count).
- `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/phase-implement-test.md` — modified: "after 3 rounds" becomes "after 2 rounds".
- `skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/decision-sheet/SKILL.md` — modified: both "Browser test" bullets treat an `incomplete` line as a Needs you item.
- `test/bootstrap-project.test.mjs` — modified: a new test for the rendered agent.
- `skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/skill-6-finish/SKILL.md` — modified: Part 3 item 6 makes the rerun's untested items a Needs you item.
- `skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/follow-ups.md` — modified: untested items go on the Open line.
- `test/bootstrap-project-pr-body.test.mjs` — modified: the Step 2.5 test checks the agent name, the brief and the 2 rounds; a new test checks the incomplete rules of the decision sheet, finish and follow-ups.
- `changelog.d/` — new: one entry of this change (made with /changelog-entry).

## Wiring & registration

| Thing | Declared in | Exported by | Imported by the consumer | Registration points |
| --- | --- | --- | --- | --- |
| `browser-tester` agent | `skills/bootstrap-project/templates/core/dot-claude/agents/browser-tester.md` | rendered to `.claude/agents/browser-tester.md` of each bootstrapped repo (core templates render every file, as `lean-reviewer.md`) | `/skill-3-test` Step 2.5 calls it with the Agent tool, subagent type browser-tester | none: Claude Code finds agents in `.claude/agents/` |

## Breaking changes

- Step 2.5 calls the subagent type browser-tester. A repo that gets the new `skill-3-test` gets the agent file in the same upgrade (both are core templates). The finish rerun (`skill-6-finish` item 6) and the PR follow-ups (`skill-5-ship/follow-ups.md`) run Step 2.5, so they use the agent too. The brief takes "the scope of this call" from the caller, so the follow-up's changed screens and the fast lane's new-code-only mode reach the agent. Finish says "one round only", which is below the new cap; its untested items become a Needs you item in finish itself (step 4a), so they do not depend on the report section that the sheet reads. The PR follow-ups put them on their Open line (step 4b). Finish Part 1 fixes only `deferred finding` items, so it never "fixes" an untested item. Ship's ticket-picture gate (`skill-5-ship` Step 5.5) stays: the evidence screenshots are never skipped for the budget; when they are still missing, Ship blocks as it does today. Known limit, not changed here: a finding found and fixed in the last round has no browser retest; the summary marks it `fixed, not retested`, and the PR Findings line keeps its form `fixed in <sha>`.
- The decision sheet's "Browser test" line (step 4c) changes from ✅ to 🔴 when the report has an `incomplete` line, in both ticket variants. A repo that has the new skill but not the agent file (a partial copy) uses the general-purpose fallback of step 2.
- The test of step 6 checks the heading **Run the test in a Sonnet subagent.** and `model: "sonnet"` today: drop the heading check; `model: "sonnet"` stays in the fallback sentence.

## Steps

1. Write `skills/bootstrap-project/templates/core/dot-claude/agents/browser-tester.md`, in the shape of `lean-reviewer.md`:
   - Frontmatter: name browser-tester; description "Runs one round of the browser test of /skill-3-test Step 2.5 with the browser-usability-test skill and a short brief. Dispatched by /skill-3-test — not for direct use."; tools Bash, Read, Write, Edit, Glob, Grep; model sonnet. No maxTurns (owner decision 1B).
   - **Input**: the caller gives the skill path, the `notes.md` and `flows/` paths, the plan's Browser test section in full (its checks and its "Same in every place" table), the scope of this call (the routes, the siblings, the widths, and the compare mode: old and new code, or the new code only; the plan's section gives them unless the caller's own rules change them, for example the fast lane or a PR follow-up), the app URLs that the compare mode needs, the changed files (`<status> <path>`), the command rules, the answer table, the Rules for every run, and from round 2 on the report, `items.json` and `QA_DIR` of round 1 with the list of the findings to retest and the items that round 1 did not test.
   - **How to work**: read the skill once and `notes.md` once, at the start; do not read them again, take notes in a scratchpad file when needed. Find selectors and texts in the changed files of the brief first; read other source files only when a changed file is not enough. Use the flow library first. Run a click script, read its `ok`/`FAIL` lines, and fix only the failing step. Run each script in the foreground (the agent has no tool to watch a background task); split a long run (for example 20 or more AI questions) into several scripts. Take the screenshots that the skill and the caller require (the smoke run, the sibling comparison, `beforeAfterShot` of a finding, the `changeShot` pairs of each changed view) and open each one once. Take no other screenshot, except for a layout check. In a round after round 1, test only the findings and the untested items of the brief and the screens that their fixes changed, at the widths of the finding.
   - **Budget**: about 60 tool calls per round. At the budget, stop testing, write the report and list each route, width and check that was not tested under "not tested". A not-tested item is not a finding (there is no known defect to fix): write it into the `notTested` list of `items.json` as `not tested (budget): <route>, <width>, <check>`. In a later round, remove an item from `notTested` when the round tests it, and add a finding only when the test finds a defect. The evidence screenshots that the caller requires are never skipped for the budget. Save `items.json` after each route.
   - **Limits**: never edit a file of the repo tree and never fix a finding. Write files only in the scratchpad, `QA_DIR`, the project's `flows/` folder (reusable scripts and `flows/INDEX.md`, as the skill says) and the report page that `compare.mjs` writes.
   - **Output**: the report of `references/report.md` of the skill, the report page link, the "not tested" list (or "not tested: none"), and each finding with its class (inside the plan, sibling place, another repo, outside the plan). Keep the chat report short: the details are in the report page and `items.json`.
2. In `skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md`, Step 2.5, the paragraph **Run the test in a Sonnet subagent.**: rename it **Run the test in the browser-tester agent.**; replace "a new subagent (Agent tool, `model: "sonnet"`, in the foreground)" with "a new browser-tester agent (Agent tool, `subagent_type: "browser-tester"`, in the foreground)"; after "the plan's Browser test section" in the brief, add "in full, and the scope of this call (routes, siblings, widths and compare mode: from the plan's Browser test section, unless the caller's own rules change them, for example the fast lane or a PR follow-up)"; replace "the URL of the old code (@@APP_URL@@) and of the new code from item 2" with "the URL of the new code from item 2, and the URL of the old code (@@APP_URL@@) only when the compare mode has the old code"; add to the brief "the changed files: the output of `git diff --name-status <base ref>...HEAD` plus the files of `git status --porcelain` (`<base ref>` as in Step 0 — Scope)" and, from round 2 on, "only the findings to retest (the fixed ones and the ones still open) and the items that round 1 listed as not tested". Add the fallback: "When the browser-tester agent is missing (the Agent call says the type is unknown), run the round in a general-purpose subagent with `model: "sonnet"` and the same brief, and say so in the summary: `browser-tester missing; general-purpose fallback, no budget`. The budget and the not-tested list are rules of the agent file, so they do not apply in the fallback." In the first paragraph of Step 2.5, after "stop and report `BLOCKED — browser test (<reason>)`", add "(in round 2, item 5 decides)". Keep the sentences "one per round", "the next round's subagent retests that screen", "When the subagent reports a refused command, run that round yourself" and the flows sentence, which the tests check.
3. Same file, Step 2.5 item 5: "at most 3 rounds" → "at most 2 rounds"; "after round 3" → "after round 2"; "still failing after 3 rounds" → "still failing after 2 rounds". Change the loop condition "until no finding inside the plan is open" to "until no finding inside the plan is open and the tester's `notTested` list has no item that starts with `not tested (budget):`". Add: "Only the `not tested (budget):` items count here; the other `notTested` items of the skill (a browser, a theme with no toggle, no sibling comparison) start no round and stay report notes. A `not tested (budget)` item is not a finding: item 4 does not fix it; it goes into the next round's brief. Items still not tested after the last round go to the summary's Browser test line as `incomplete: <k> items not tested`, each item listed, and one line per item under the summary's open points. When round 2 could not test, the `not tested (budget):` items of round 1 also go to that line. The general-purpose fallback writes no `not tested (budget):` items, so after a fallback round the loop reads only the findings. A finding fixed after the last round (also the one round of the finish rerun) is reported as `fixed, not retested`, never as passed." In Step 4 (Summary), the **Browser test** bullet, add "the `incomplete: <k> items not tested` line with its items, and the findings marked `fixed, not retested`". Add: "A round that could not test (the server did not start, the account was missing) does not count as a round: fix the setup and try once more. Round 1 that still cannot test: stop with `BLOCKED — browser test (<reason>)` as the start of Step 2.5 says. Round 2 that still cannot test: no BLOCKED; the results and findings of round 1 stay, and each retest of that round is an open point `not retested (<reason>)`. A refused command keeps the rule of item 3 (run that round yourself)."
4. In `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/phase-implement-test.md`: "In-scope findings still open after 3 rounds" → "In-scope findings still open after 2 rounds"; in the copy list of that item ("rounds, report page link, findings fixed, findings listed, test data made"), add "the `incomplete: <k> items not tested` line with its items, the findings marked `fixed, not retested`"; add "Each not-tested item is also one line under `## Open items` of the report (`browser test incomplete: <item>`), so Ship shows it also when the decision-sheet module is off." An incomplete test does not fail the run.
4a. In `skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/skill-6-finish/SKILL.md`, Part 3 item 6 (Browser test again): add "Items that the round lists as `not tested (budget):` are one Needs you item `browser test on the merged tree incomplete: <k> items not tested`, written with the new findings."
4b. In `skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/follow-ups.md`, the Step 2.5 bullet: after "any other finding goes on the Open line", add "Items that the tester lists as `not tested (budget):` go on the Open line too, as `browser test incomplete: <item>`."
4c. In `skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/decision-sheet/SKILL.md`, both "Browser test" bullets (with tickets and without tickets): add the condition "and the report has no `incomplete: <k> items not tested` line" to the ✅ rule, and add "items not tested (an `incomplete` line)" next to "a test that did not run" in the `no rule` Needs you item, with the real count. In both "Browser test: read …" sentences of the sheet's read step, add "and the `incomplete: <k> items not tested` line when there is one". So the owner decides about the untested screens, and finish (which fixes only `deferred finding` items) never touches them.
5. In `test/bootstrap-project.test.mjs`, after the test `the lean reviewer renders`, add the test `the browser tester renders`; in `test/bootstrap-project-pr-body.test.mjs`, add the test `an incomplete browser test reaches the owner: decision sheet, finish and follow-ups` (see Tests).
6. In `test/bootstrap-project-pr-body.test.mjs`, change the test `a browser-test project: Step 2.5 runs each round in a new Sonnet subagent, reads the flow library and has the fallback`: rename it `a browser-test project: Step 2.5 runs each round in a new browser-tester agent, reads the flow library and has the fallbacks`, and change its checks (see Tests).
7. Run the two test files with the "Test (one file)" row, then add the changelog entry with /changelog-entry.

## Tests

### Unit tests

- `the browser tester renders` (in `test/bootstrap-project.test.mjs`, with `bootstrapRepo()`): `.claude/agents/browser-tester.md` exists; `name: browser-tester`, `model: sonnet` and the tools line Bash, Read, Write, Edit, Glob, Grep; no `maxTurns` line; the text has "about 60 tool calls", "not tested", "read the skill once and `notes.md` once", "changed files", "never edit a file of the repo tree", "the project's `flows/` folder", "Run each script in the foreground", "compare mode", "Same in every place", "A not-tested item is not a finding", "`notTested` list", "never skipped for the budget"; no `@@` left. It fails when the file is not rendered.
- The Step 2.5 test (in `test/bootstrap-project-pr-body.test.mjs`, with `bootstrapRepo(webUi)`): Step 2.5 has `subagent_type: "browser-tester"`, "at most 2 rounds", "still failing after 2 rounds", "does not count as a round", "try once more", "the results and findings of round 1 stay", "not retested (<reason>)", "not tested (budget)", "the tester's `notTested` list is empty", "item 4 does not fix it", "incomplete: <k> items not tested", "fixed, not retested", "(in round 2, item 5 decides)", "general-purpose fallback, no budget", "git diff --name-status", "the scope of this call", "only when the compare mode has the old code", "has no item that starts with `not tested (budget):`", "the `not tested (budget):` items of round 1 also go to that line", "writes no `not tested (budget):` items", "When the browser-tester agent is missing", `model: "sonnet"` (kept, in the fallback sentence), and the kept sentences of step 2; it has no "at most 3 rounds". The rendered `phase-implement-test.md` has "after 2 rounds", "incomplete: <k> items not tested" and "browser test incomplete: <item>", and no "after 3 rounds". It fails on the old template.
- A new test in `test/bootstrap-project-pr-body.test.mjs`, `an incomplete browser test reaches the owner: decision sheet, finish and follow-ups`, with `bootstrapRepo(webUi)` (tickets) and the no-ticket fixture of the test `follow-up rule: a browser test without tickets keeps the browser step and drops the ticket step` (`webUi`, `p.git.tickets = {}`, `delete p.policy.backend.status`): in both variants the rendered `decision-sheet` skill has "the report has no `incomplete: <k> items not tested` line", "items not tested (an `incomplete` line)" and "and the `incomplete: <k> items not tested` line when there is one"; the rendered `skill-6-finish` has "browser test on the merged tree incomplete: <k> items not tested"; the rendered `follow-ups.md` has "browser test incomplete: <item>". It fails on the old template.
- Edge cases covered by the text and its checks: the budget reached before a route or a width is done, also in a round 1 with no finding (a `not tested (budget):` item starts round 2; the `incomplete` line and the Open items lines after round 2; a Needs you item in the sheet); other `notTested` items of the skill (no round, report notes only); the one-round finish rerun at the budget (a Needs you item of finish, step 4a); a PR follow-up at the budget (its Open line, step 4b); the decision-sheet module off (the report's Open items lines); a finding found and fixed in the last round (`fixed, not retested` in the summary); evidence pictures at the budget (never skipped; Ship's gate unchanged); a refused command in round 2 (the item 3 rule, round 1 results kept); a PR follow-up or a fast run (the scope of this call comes from the caller); a visible finding (its evidence screenshots stay).

### End-to-end tests

None: the change adds or changes no endpoint of the dashboard API, and "Test (end to end)" is "not available yet".

### Harness constraints

The tests check the rendered text only. The token saving and the found defects are measured on 3 real web runs after the merge (How to verify, after the merge).

### AI output

None.

## Browser test

None — the change is skill and agent text; no screen of the dashboard changes.

## How to verify

```bash
node .claude/scripts/check-slot.mjs one test/bootstrap-project.test.mjs
node .claude/scripts/check-slot.mjs one test/bootstrap-project-pr-body.test.mjs
```

Open item for the run report: this repo's own `.claude/skills/skill-3-test/SKILL.md` and `.claude/agents/` change only with `/bootstrap-project --upgrade` (a headless run cannot write `.claude/`).

After the merge (owner, by hand; not part of the pipeline run):

1. Run `/bootstrap-project --upgrade` in claude-config and in the web project. Check that `.claude/agents/browser-tester.md` is there.
2. Run the 3 waiting web runs. For each run, find the tester transcripts: the files `<session id>/subagents/agent-*.jsonl` below `~/.claude/projects/` whose `agent-*.meta.json` has `"agentType":"browser-tester"`. For each transcript, sum the usage (input, cache write, cache read, output) of each unique assistant message id, and count those ids as turns; this is the method of the parent plan's Evidence. Compare per round with the baseline (round 1: 10.8M and 74 turns on average; round 2: 3.6M). Also count the findings per round and the "not tested" items. Write the result into the parent plan and decide the open decision there.
