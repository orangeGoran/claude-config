**Validation round:** 2

## Plan validation: 20261216-230014-revert-checks-no-full-suite.md

**Verdict:** APPROVE WITH CHANGES

All round-1 fixes (F1 to F13) are in the plan, and they are correct against the repo. Every quoted sentence, test name and assert matches the current files. No blocking issue is left. The open points are small gaps in wording and consistency.

### Blocking issues

None.

### Non-blocking concerns

- [Consistency] The Codex skill has its own NOT RUN rule for the revert checks (Decision 5: "the Codex skill reads the project's rendered Claude skill, which can be old"). Its Step 4 (`--fix`) replacement gets no rule like that. When the Codex file is new and the Claude skill is old, Codex `--fix` can still run "Test (full)" for a new test. The Goal says "`/test-review --fix` also runs no full suite for a new test when there is no one-file row". — `skills/bootstrap-project/templates/modules/test-review/dot-codex/skills/test-review/SKILL.md:15` (the Step 4 bullet names only POSSIBLE PRODUCTION BUG and the sandbox markers); plan Step 6 changes only line 13. — Add one sentence to the Codex Step 4 bullet: "Never run "Test (full)" for a new or stronger test: when there is no "Test (one file)" row, list it under `## Fixes` as `not run (no Test (one file) row)`". Assert it in `test/bootstrap-project.test.mjs`. Or write in Decisions why this case does not need the rule. Both engines are rendered by the same module, so the risk is low.
- [Wording] In Step 4, the new item-2 text says "Run it with the "Test (one file)" row (or "Test (end to end)" for an end-to-end test). When that row is "not available yet" … `not run (no Test (one file) row)`". For an end-to-end test with no e2e row, the reason text is wrong. — plan Step 4 (line 78). — Write `not run (no Test (one file) row)` (or `not run (no Test (end to end) row)`), the same way as Steps 1, 2 and 6.
- [Wording] Plan Step 6 puts a sentence that starts "First, a check whose command starts with `not run:` …" directly in front of the existing "First check the `command` as Step 3 item 4 says" (`dot-codex/.../test-review/SKILL.md:13`). Two "First" sentences in a row are hard to read. — Start the new sentence with "Before anything else," or change the old one to "Then check the `command`". If you change the old text, the order assert of Step 7 still holds, because it anchors on `` `INVALID (command)`, and you do not run it ``.
- [Test line] The new Step 4 item 2 sentence tells the caller to run the "Test (one file)" or "Test (end to end)" row. It does not say to start the row in the background and wait with `check-slot.mjs wait`, as AGENTS.md requires for each test row. Step 3 item 4 has that text (`dot-claude/.../test-review/SKILL.md:51`), and Step 4 has no such text today. — Add "as Step 3 item 4 says (in the background, then `check-slot.mjs wait`)". This adds no second `SLOT_WAIT` text, so the count test (`test/bootstrap-project-check-slots.test.mjs:99`, `'test-review': 1`) stays green.
- [Edge case / visibility] With no one-file row, `--fix` now writes new or stronger tests that never run in the review (and the scoped gate also batches). A broken new test is then found only by the batched full suite after the merge. The plan lists such a test only under `## Fixes`, which the PR summary does not show. — Also list it under `Open for a human`, for example `NOT RUN: new test <file> (no Test (one file) row)`, so that the reviewer of the PR sees that the test is unverified. You can also decide that this is not necessary and write that down.

### Edge cases the plan should address

- New Codex skill with an old Claude skill in `--fix` mode: the Claude Step 4 text has no new rule, so Codex can still start "Test (full)" for a new test (see the first concern).
- An end-to-end new test in `--fix` when the "Test (end to end)" row is "not available yet": the reason text must name the e2e row.
- All revert checks are NOT RUN: the summary says `0 killed, 0 survived, 0 invalid.`. Verified harmless: `apps/dashboard/features/insights/insights-math.js:444` only adds the counts, so a run with all zeros adds nothing and divides by nothing new. No change needed. Note it in Tests as covered.

### Verified facts (evidence)

- Agent template, item 5 `command` bullet: the sentence `When the row says "not available yet", use "Test (full)" and say so in Notes.` is at `dot-claude/agents/test-reviewer.md:50`. `The caller runs every test row command in the background` is in the same bullet and is asserted at `test/bootstrap-project-check-slots.test.mjs:101`.
- Claude skill: the Step 2 bullets are at lines 34–35, `Keep the first --max-checks valid checks.` is at :37, the Step 3 item 4 text is at :51, Step 4 items 2 and 3 are at :63–64, and the Step 5 table and summary are at :72 and :78–80. All quoted texts match.
- Codex skill: the Baseline bullet is at :13. The sentence `A check whose command is the "Test (full)" row … → INVALID (sandbox: check slot), not run.` is there word for word.
- `sandbox: check slot` consumers: `test/bootstrap-project.test.mjs:690`, `test/test-line-guard.test.mjs:138`, the Codex template, and this repo's own `.codex/skills/test-review/SKILL.md` (Decision 6 leaves that copy alone, and How to verify greps only `skills`). The `skill-4-verify` fallback on `INVALID (sandbox: …)` is at `templates/core/dot-claude/skills/skill-4-verify/SKILL.md:219`. The Breaking changes section describes it correctly.
- `--max-checks 3` is at `skill-4-verify/SKILL.md:198` and :216.
- `REVERT_RE` (`apps/dashboard/features/insights/ledger.mjs:88`) stays matched because the line format does not change. "Open for a human" has no parser in `apps` or `.claude/scripts`: only `insights-more.test.mjs` has the text, as fixture input.
- The verify Tests row fails only on POSSIBLE PRODUCTION BUG, SURVIVED or MISSING (`skill-4-verify/SKILL.md:200`), so a NOT RUN check does not fail the row. This is consistent with the plan.
- The existing rule that the rendered Claude files have no "check slot" (`test/bootstrap-project-check-slots.test.mjs:107`, `/check slot/i`) still holds with the new text.
- The test helpers `bootstrapRepo`, `readF`, `skillOf` and `between` exist (`test/bootstrap-project-helpers.mjs:17`, :88). The `testScoped = ''` render pattern is at `test/bootstrap-project-check-slots.test.mjs:47`.
- The changelog uses kind `changed`, which is in `KINDS` (`.claude/scripts/changelog-validate.mjs:39`), and scope `bootstrap-project`, which is kebab-case. The validate command is named in `changelog.d/AGENTS.md:8`.
- Allow rules: `Bash(node .claude/scripts/check-slot.mjs *)` (`.claude/settings.json:38`), `Bash(node .claude/scripts/changelog-validate.mjs*)` (:49) and `Bash(grep *)` (:25). No deny rule (:55–69) matches. The test commands go through the "Test (one file)" row, so the test-line hook does not block them.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered): no new wiring
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint: not applicable (no endpoint)
- [x] Restart after dashboard changes respected (no file under apps/dashboard changes)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected (generic template text)
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (the Revert checks line is unchanged)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run

```
Update the plan at .plans/20261216-230014-revert-checks-no-full-suite.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. Give the Codex Step 4 (--fix) replacement its own rule, as the revert checks have one: never run "Test (full)" for a new or stronger test; with no "Test (one file)" row, list it under ## Fixes as `not run (no Test (one file) row)`. Add an assert in test/bootstrap-project.test.mjs. Or write in ## Decisions why it is not needed. (evidence: skills/bootstrap-project/templates/modules/test-review/dot-codex/skills/test-review/SKILL.md:15; plan Decision 5)
2. In Step 4 item 2, name the e2e reason too: `not run (no Test (one file) row)` (or `not run (no Test (end to end) row)`). (evidence: plan Step 4)
3. In Step 6, do not put two sentences that start with "First" next to each other. Start the new sentence with "Before anything else," or change the old "First check the `command`" to "Then check the `command`". (evidence: dot-codex/skills/test-review/SKILL.md:13)
4. In Step 4 item 2, say that the row runs as Step 3 item 4 says (in the background, then check-slot.mjs wait), without a second copy of the "the row can wait in the test line first" text. (evidence: dot-claude/skills/test-review/SKILL.md:51; test/bootstrap-project-check-slots.test.mjs:99)
5. Decide whether a new test that --fix could not run also goes under `Open for a human` (for example `NOT RUN: new test <file> (no Test (one file) row)`), so the PR reviewer sees that it is unverified. Write down the choice. (evidence: plan Step 4 and Step 5)

ADD THESE EDGE CASES:
- New Codex skill with an old Claude skill in --fix mode: no "Test (full)" run for a new test.
- An e2e new test in --fix when "Test (end to end)" is "not available yet": the reason names the e2e row.
- All checks NOT RUN gives `0 killed, 0 survived, 0 invalid.`: harmless for Insights (insights-math.js:444 only adds the counts). Note it as covered.

Do not change anything the validation did not flag.
```
