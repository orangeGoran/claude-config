# Plan: Revert checks never run the full suite when there is no "Test (one file)" row

- **Base**: main
- **Tickets**: #290
- **Sprint**: pipeline-diet-3b
- **Lane**: full (off: pipeline.fastLane is not set)

## Goal

In a project whose AGENTS.md says "Test (one file) | not available yet", the test-reviewer agent template tells the reviewer to use "Test (full)" as the command of each revert check. `/test-review` then runs the whole unit suite once per check (up to `--max-checks` times: 3 in the pipeline, see `skill-4-verify` → `--max-checks 3`; 10 by default when run by hand), and each run holds the machine-wide test line. After the batched full suite (#274), this is the last place where a pipeline step runs the full suite many times.

After this plan: the reviewer still proposes the revert checks (a person can run them by hand), but a check with no one-file command gets the command `not run: no Test (one file) row`. `/test-review` does not apply and does not run such a check, and it does not run a check whose command is the "Test (full)" row (this also covers a project that still has the old agent text). The check gets the result `NOT RUN (<reason>)` in the revert-check table and one line under `Open for a human`. The `Revert checks:` summary line keeps its format (Insights reads it). A check of an end-to-end test still runs with the "Test (end to end)" row, as today. `/test-review --fix` also runs no full suite for a new test when there is no one-file row.

Concrete example: a project has `| Test (one file) | not available yet |` and `| Test (full) | node .claude/scripts/check-slot.mjs full (runs pnpm test in the test line) |`. The pipeline runs `/test-review --fix --max-checks 3`, and the reviewer returns 3 revert checks. Today: 3 full-suite runs (for example 3 × 4 min, the test line held for about 12 min). After: 0 runs, the table shows R1–R3 as `NOT RUN (no Test (one file) row)`, the summary says `Revert checks: 0 killed, 0 survived, 0 invalid.` and `Open for a human: NOT RUN: R1, R2, R3 (no Test (one file) row)`.

## Context

- Parent plan sections: `docs/roadmap.md` has no section for this. It is a follow-up of the batched full suite plan (#274, source PR #289), sprint pipeline-diet-3b.
- Joined tickets checked: #348 and #320 (stale tests in `apps/dashboard/test/chat-pr-checklist-modules.test.mjs`, `apps/dashboard/test/dashboard-scope-page.test.mjs`, `test/ship-script.test.mjs`) and #340 (`apps/dashboard/features/test-line/branch-suite.mjs` install key). None of them changes a file of this plan (this plan changes only the test-review templates and their tests), so none is joined.
- Decisions taken for this plan: see ## Decisions taken for the owner.
- Open decisions this plan does not take: None.
- The repo's own `AGENTS.md` has a "Test (one file)" row (`node .claude/scripts/check-slot.mjs one <file>`), so this repo's own revert checks do not change. Only the rendered projects with no such row see the change.

## Decisions taken for the owner

- **Keep the checks, mark them "not run" (not: drop the checks).** The reviewer still lists the revert checks with a fixed command text, and `/test-review` reports them as `NOT RUN`. Reason: the ticket proposes this, and the reviewer report keeps the edits that a person can run by hand; the Codex validate-implementation template already does the same ("run no test and name that in the report").
- **A new result `NOT RUN (<reason>)`, not `INVALID`.** Reason: INVALID means "the test did not load or run after the edit". A check that was never started is a different fact.
- **The `Revert checks:` summary line keeps its format; NOT RUN checks go under `Open for a human`.** Reason: `apps/dashboard/AGENTS.md` ("Run-report lines that Insights reads are a contract") says a change of that line format changes `qualityFields()`, its tests and `LINE_V` in the same change. Keeping the line avoids a dashboard change and a restart, and a NOT RUN check is a thing a person must see anyway.
- **NOT RUN is decided first in Step 2, before the `find` and production-code checks.** Reason: one command decides the result, the same in every case; a check that never runs needs no `find` check.
- **The Codex test-review skill has its own NOT RUN rules: a new bullet for Step 2 (before every Step 2 check and the `--max-checks` choice) and one sentence in its `--fix` bullet.** Reason: the Codex skill reads the project's rendered Claude skill, which can be old (no Step 2 rule, no `--fix` rule); its own rules must hold alone. `INVALID (sandbox: check slot)` becomes `NOT RUN (full suite)`, so both engines give the same result.
- **A new test that `--fix` cannot run is not verified, and goes under `Open for a human`.** Reason: without it, a MISSING behavior looks fixed in the PR summary with no passing test.
- **This repo's own rendered copies (`.claude/agents/test-reviewer.md`, `.claude/skills/test-review/SKILL.md`, `.codex/skills/test-review/SKILL.md`) are not part of the run.** Reason: a headless run cannot write `.claude/` or `.codex/`, and this repo has a one-file row, so its behavior does not change; the owner's next `/bootstrap-project --upgrade` brings the new text.

## Hard rules

- Restart after dashboard changes: not touched; no file under `apps/dashboard/` changes (the `Revert checks:` line keeps its format, so `qualityFields()` does not change).
- No npm dependencies: not touched; only Markdown templates and existing tests change.
- Public repo: no private data: the template text is generic; no project name, path or secret.
- Global rules affect every project: the templates in `skills/bootstrap-project/templates/` reach every project at its next upgrade. The change is one rule in three files, worded generically (it uses only the row names of the Commands table).
- Never stop processes by name: not touched; no process is started or stopped.
- Tests for logic changes: the rendered text is the logic of the skill; the plan adds a test in `test/bootstrap-project-check-slots.test.mjs` and changes the asserts of the Codex label in `test/bootstrap-project.test.mjs` and `test/test-line-guard.test.mjs`.
- Docs: current state only: the new sentences describe the current behavior in ASD-STE100; no change history. `docs/plans-dashboard.md` (the quality panels paragraph) names the `Revert checks:` line, which does not change, so it needs no edit.

## Contracts

None changed. The `Revert checks: <k> killed, <s> survived, <i> invalid.` line of `## Summary for the PR` keeps its format (consumer: `qualityFields()` → `REVERT_RE` in `apps/dashboard/features/insights/ledger.mjs`). The `Open for a human` line gets one more item kind (NOT RUN); no code parses that line (`grep -rn "Open for a human" apps .claude/scripts` finds no parser).

## Reference implementation

- Closest existing pattern: the Codex validate-implementation template, `skills/bootstrap-project/templates/modules/codex/dot-codex/skills/validate-implementation/SKILL.md` (the sentence "when that row is "not available yet", run no test and name that in the report"), and its test in `test/test-line-guard.test.mjs` (`run no test and name that in the report`, `no Test (full) row`).
- Files read end to end: `skills/bootstrap-project/templates/modules/test-review/dot-claude/agents/test-reviewer.md`, `skills/bootstrap-project/templates/modules/test-review/dot-claude/skills/test-review/SKILL.md`, `skills/bootstrap-project/templates/modules/test-review/dot-codex/skills/test-review/SKILL.md`; the test parts that read them: `test/bootstrap-project-check-slots.test.mjs` (the test with `const want = { 'skill-2-implement': 2, … 'test-review': 1 }`), `test/bootstrap-project.test.mjs` (test "the Codex test-review skill renders with the test-review module …"), `test/test-line-guard.test.mjs` (the `.codex/skills/test-review/SKILL.md` assert), `test/bootstrap-project-codex-steps.test.mjs` (the `.claude/agents/test-reviewer.md` asserts).
- Mirror: validate-implementation "run no test and name that in the report" → test-reviewer "`not run: no Test (one file) row`" + test-review `NOT RUN (<reason>)` + the `--fix` rule "do not run it, name it in Fixes".
- Deviations: the check is still listed (not dropped) — a revert check is an edit a person can run later; validate-implementation has no such artifact.

## Affected files

- `skills/bootstrap-project/templates/modules/test-review/dot-claude/agents/test-reviewer.md` — modified: the command rule of item 5 (no "Test (full)" fallback; the fixed text `not run: no Test (one file) row`)
- `skills/bootstrap-project/templates/modules/test-review/dot-claude/skills/test-review/SKILL.md` — modified: Step 2 NOT RUN rule first, the max-checks sentence, Step 3 item 4 without the "Test (full)" row, Step 4 items 2 and 3, Step 5 table and Open for a human line
- `skills/bootstrap-project/templates/modules/test-review/dot-codex/skills/test-review/SKILL.md` — modified: a new NOT RUN first bullet before the Baseline first bullet; the old "Test (full)" sentence of the Baseline first bullet goes; the Step 4 (--fix) bullet gets its own no-full-suite rule
- `test/bootstrap-project-check-slots.test.mjs` — modified: new test for the rendered agent and skill text
- `test/bootstrap-project.test.mjs` — modified: the Codex label and its order in the Codex test-review test
- `test/test-line-guard.test.mjs` — modified: the Codex label in the test-review assert
- `changelog.d/20261216-revert-checks-no-full-suite.yaml` — new: the release note

## Wiring & registration

No new wiring — no model, module, route, queue or cross-module provider. The three template files are already rendered by the test-review module of `skills/bootstrap-project/scripts/render.mjs`; no new file or placeholder is added.

## Breaking changes

- The Codex result `INVALID (sandbox: check slot)` is renamed to `NOT RUN (full suite)`. Consumers: the two test asserts named in Step 7 (`grep -rn "sandbox: check slot"` over `test apps skills .claude/scripts` finds only the template and these two tests), and `skill-4-verify` item 4 "Fallback cases" in `skills/bootstrap-project/templates/core/dot-claude/skills/skill-4-verify/SKILL.md`: today a check marked `INVALID (sandbox: …)` makes the step run the Claude test review again. A `NOT RUN (full suite)` check does not match that rule, so no second review (and no second full suite) runs. This is wanted: the Claude review would mark the same check NOT RUN. No change to `skill-4-verify`.
- The `Revert checks:` line: unchanged.

## Steps

1. In `skills/bootstrap-project/templates/modules/test-review/dot-claude/agents/test-reviewer.md`, item 5, the `command` bullet: replace the sentence `When the row says "not available yet", use "Test (full)" and say so in Notes.` with: `When the row you need says "not available yet", write the command `not run: no Test (one file) row` (or `not run: no Test (end to end) row`) and still give find and replace: a person can run the check by hand. Never use "Test (full)": it runs the whole suite once per check.` Keep the rest of the bullet (the sentence `The caller runs every test row command in the background` stays word for word; a test asserts it).
2. In `skills/bootstrap-project/templates/modules/test-review/dot-claude/skills/test-review/SKILL.md`, Step 2, add a bullet **first**, before the `find` bullet: `First the command. When `command` starts with `not run:`, or is the "Test (full)" row (also with a filter), do not check, apply or run the check: its result is `NOT RUN (no Test (one file) row)` (or `NOT RUN (no Test (end to end) row)`, or `NOT RUN (full suite)`). The checks below do not apply to it.` Then change the sentence `Keep the first `--max-checks` valid checks.` to `Keep the first `--max-checks` valid checks. A NOT RUN check is not a valid check: it does not count against `--max-checks`, and the report lists it.`
3. Same file, Step 3 item 4: change `A command that is the "Test (full)" row, "Test (one file)", or "Test (end to end)" (also with a filter)` to `A command that is the "Test (one file)" or "Test (end to end)" row (also with a filter)`. Keep the `run_in_background: true` text and the `check-slot.mjs wait` text once in this item (the count test in `test/bootstrap-project-check-slots.test.mjs` wants exactly one `SLOT_WAIT` in test-review).
4. Same file, Step 4: in item 2, after `Run it against the unchanged code. It must pass.`, add: `Run it with the "Test (one file)" row, or the "Test (end to end)" row for an end-to-end test, as Step 3 item 4 says. When that row is "not available yet", do not run it, never with "Test (full)": the test is not verified. List it under `## Fixes` as `not run (no Test (one file) row)` (or `not run (no Test (end to end) row)`), and add it to `Open for a human`.` In item 3, add `A NOT RUN check stays NOT RUN.` after `Run the matching revert check again (Step 3), when one exists.`
5. Same file, Step 5: in the `## Revert checks` table item, the result list becomes `KILLED / SURVIVED / INVALID / NOT RUN and the reason`. In the summary block, keep the line `Revert checks: <k> killed, <s> survived, <i> invalid.` word for word, and change the `Open for a human` line to `Open for a human: <none | one line per item: SURVIVED or MISSING not fixed, POSSIBLE PRODUCTION BUG, NOT RUN (the check ids and the reason), a new test not run (its file and the reason)>`.
6. In `skills/bootstrap-project/templates/modules/test-review/dot-codex/skills/test-review/SKILL.md`, section `## Replacements`:
   - Add a new bullet **before** the `**Baseline first**` bullet (after the Step 1 bullet): `- **NOT RUN first** (Step 2, before every other check of Step 2 and before the `--max-checks` choice). A check whose command starts with `not run:` or is the "Test (full)" row (also with a filter) is `NOT RUN (no Test (one file) row)` (or `NOT RUN (no Test (end to end) row)`, or `NOT RUN (full suite)`): no `find` check, no production-code check, no command check, no baseline, no revert edit, and it does not count against `--max-checks`. List it in the report table and under `Open for a human`. This holds also when the Claude files are older and do not name NOT RUN.`
   - In the `**Baseline first**` bullet, delete the sentence `A check whose command is the "Test (full)" row (the whole suite is the Claude verify step's run) → `INVALID (sandbox: check slot)`, not run.` Keep the rest of the bullet word for word.
   - In the `**Step 4 (`--fix`).**` bullet, add at the end: `Run a new or stronger test only with the "Test (one file)" row (or "Test (end to end)" for an end-to-end test). When that row is "not available yet", do not run it, never with "Test (full)": the test is not verified; list it under `## Fixes` as `not run (no Test (one file) row)` (or `not run (no Test (end to end) row)`) and under `Open for a human`. This holds also when the Claude files are older.`
7. In `test/bootstrap-project.test.mjs` (test "the Codex test-review skill renders with the test-review module …"), replace `'INVALID (sandbox: check slot)'` in the list with `'NOT RUN (full suite)'`, and add: the file does not contain `sandbox: check slot`; the index of `**NOT RUN first**` is smaller than the index of `**Baseline first**` (the rule comes before Step 2's other checks and the baseline); the text between `**NOT RUN first**` and `**Baseline first**` contains `before the \`--max-checks\` choice` and `This holds also when the Claude files are older`; the text of the `**Step 4 (\`--fix\`).**` bullet contains `never with "Test (full)"` and `not run (no Test (end to end) row)`. In `test/test-line-guard.test.mjs` (the `.codex/skills/test-review/SKILL.md` assert), replace `tr.includes('INVALID (sandbox: check slot)')` with `tr.includes('NOT RUN (full suite)')`. Write the negative assert with the text built from two parts (`'sandbox: ' + 'check slot'`), so the grep of How to verify does not find the test.
8. In `test/bootstrap-project-check-slots.test.mjs`, add a test (use `bootstrapRepo()`, `readF`, `skillOf` and `between` as the test with `const want = {` does) — see Tests.
9. Add `changelog.d/20261216-revert-checks-no-full-suite.yaml` with `/changelog-entry` (kind: changed, audience: internal, scope: bootstrap-project; no `customer` key). Run `node .claude/scripts/changelog-validate.mjs --base origin/main`.

## Tests

### Unit tests

New test in `test/bootstrap-project-check-slots.test.mjs`: "test-review: with no Test (one file) row, revert checks are NOT RUN, never Test (full)". It renders with `bootstrapRepo((p) => { p.stack.commands.testScoped = ''; return p; })`, as the test "the three test rows run through check-slot.mjs in the test line, with the real command as a note" does, so the rendered `AGENTS.md` has `| Test (one file) | not available yet |`: the case of the ticket. The template text is the same in both renders (the rule is not conditional), so the asserts below hold for the default render too.

- The rendered `.claude/agents/test-reviewer.md` contains `not run: no Test (one file) row` and `Never use "Test (full)"`, and does not contain `use "Test (full)" and say so in Notes`. Proves the reviewer no longer proposes the full suite (fails on the old template).
- The rendered test-review `SKILL.md`, between `## Step 2` and `## Step 3`: it contains `starts with \`not run:\``, `the "Test (full)" row`, `NOT RUN (full suite)` and `it does not count against \`--max-checks\``; and the index of `starts with \`not run:\`` is smaller than the index of `must occur **exactly once**` (NOT RUN is decided before the `find` check). Proves the caller refuses both forms first, before it checks or edits a file.
- Between `Run \`command\` exactly as given.` and `A command that is not bare`, the text does not contain `"Test (full)"` and still matches `/run_in_background: true/`. Proves Step 3 no longer starts the full suite and still starts the other rows in the background.
- Between `## Step 4` and `## Step 5`: it contains `never with "Test (full)"`, `not run (no Test (one file) row)`, `not run (no Test (end to end) row)`, `as Step 3 item 4 says` and `add it to \`Open for a human\``. Proves `--fix` runs no full suite for a new test, names the right missing row, runs the row the same way as Step 3, and shows the unverified test to a person.
- The summary block still contains `Revert checks: <k> killed, <s> survived, <i> invalid.` word for word and does not contain `not run.` on that line; the `Open for a human` line contains `NOT RUN (the check ids and the reason)` and `a new test not run (its file and the reason)`. Proves the Insights contract line is unchanged and NOT RUN checks and unrun tests reach a person.
- The existing count test (`'test-review': 1`) stays green: one `SLOT_WAIT` in test-review.

Changed asserts in `test/bootstrap-project.test.mjs` and `test/test-line-guard.test.mjs`: the Codex file names `NOT RUN (full suite)`, no longer `sandbox: check slot`; its `**NOT RUN first**` bullet comes before `**Baseline first**` and names the `--max-checks` choice and older Claude files; its `--fix` bullet forbids "Test (full)" (fails on the old Codex template).

Edge cases covered: a `not run:` or "Test (full)" check with a non-unique `find`, a non-production file, or a place after `--max-checks` → NOT RUN, in Claude (Step 2 order assert) and in Codex with an old Claude skill (the `**NOT RUN first**` bullet runs before all of Step 2 and does not refer to the Claude Step 2 text); a new end-to-end test with no "Test (end to end)" row → `not run (no Test (end to end) row)` under `## Fixes` and `Open for a human` (Claude and Codex asserts); the new Codex template with an old Claude skill in `--fix` → the Codex `--fix` rule stands alone; old run reports without NOT RUN → the `Revert checks:` line is unchanged, so Insights reads old and new reports the same way.

Would they pass without the fix? No: each new assert reads text that only the new templates have, and each negative assert finds the old sentence in the old templates.

### End-to-end tests

None — the change adds or changes no endpoint of the dashboard, and the project has no end-to-end suite ("Test (end to end)" is not available yet). The change is skill text.

### Harness constraints

The tests check the rendered skill text, not a live `/test-review` run (a live run needs a Claude session and a subagent). The behavior of the model that reads the text is checked only by the next pipeline run of a project with no one-file row. The run report names this limit under Open items.

### AI output

None.

## Browser test

None — no screen changes; only skill templates and their tests.

## How to verify

```bash
node .claude/scripts/check-slot.mjs one test/bootstrap-project-check-slots.test.mjs
node .claude/scripts/check-slot.mjs one test/bootstrap-project.test.mjs
node .claude/scripts/check-slot.mjs one test/test-line-guard.test.mjs
node .claude/scripts/check-slot.mjs one test/bootstrap-project-codex-steps.test.mjs
node .claude/scripts/changelog-validate.mjs --base origin/main
grep -rn "sandbox: check slot" skills
```

The last command must print nothing and exit 1 (no match). Exit 2 is a grep error, not a pass.
