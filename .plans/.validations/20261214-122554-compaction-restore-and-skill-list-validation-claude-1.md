**Validation round:** 1

## Plan validation: 20261214-122554-compaction-restore-and-skill-list.md

**Verdict:** APPROVE WITH CHANGES

TLDR: The plan cites real code. The functions, constants, test names, the lean block and `PLAN_SECTION_DEFAULTS` all exist as stated. Two design gaps would give wrong output. (1) Nothing checks that the session is in the Implement phase, so a plan step can show up after a compaction in Test or Verify. (2) The new plan parts do not fit in the 10,000-character limit next to the parts that are already there, so `postJson()` cuts the end of the text without a word. One skill in the "off" list, `contracts-jump`, is used by a pipeline run, so the plan's reason for it is wrong.

### Blocking issues

- [Edge cases / verify step that cannot fail] The design has no Implement-phase gate, but the Goal (plan line 11) and the test claim (plan line 110: "This fails when the change prints the plan part in every phase") assume one. Steps 3–6 print the plan parts whenever `openStep()` finds a step number with no Step line, in any phase. Evidence:
  - `skill-2-implement/SKILL.md:39` (template) writes Step lines only as `done` or as `skipped` "for a step that waits for an owner answer". It has no rule for a `(owner, by hand)` step.
  - `skill-1-plan/SKILL.md:235` (template) asks for such steps ("Mark a step that changes `.claude/` or `.vscode/` "(owner, by hand)""). This plan has one too: step 7.
  - Such a step often has no Step line. A compaction in Test, Verify, Document or the `/skill-6-finish` part would then print `PLAN_RULE`, "Next open plan step 7" and "Do not read the whole plan again".
  - The Status line cannot replace a phase check: `skill-auto-pipeline/SKILL.md:126` says "the preflight sets `RUNNING` on every resume", and `SKILL.md:114` sets `RUNNING` again during items 7.5–7.6.
  - The planned test "all steps done → old rule" passes with or without a phase gate.
  - Fix: add a real Implement-phase check to `planLines()`/`postText()`. One option: the report has no `## Implementation` section yet (`phase-implement-test.md:5` writes it when Implement ends) and the Status is not `IMPLEMENTED`/`TESTED`/`VERIFIED`/`DOCUMENTED`/`PR OPEN`. Also decide how a `(owner, by hand)` step counts: skip items whose text has "(owner, by hand)" in `openStep()`, or make `skill-2-implement` write `Step <n>: skipped — owner, by hand`. Add a test: a report with every step done except a by-hand step, plus an `## Implementation` section → the old `CONTINUE_RULE` and no `Next open plan step`.
- [Hook limit and budgets] The new budgets do not fit next to the parts that are already there, and the planned test cannot catch it.
  - `postText()` (`compact-hooks.mjs:274-279`) gives the handoff text the room that is left: `room = MAX_CHARS - jsonLength(head) - ENVELOPE - 2`. The comment there says "so the facts above are never cut".
  - Worst case of the head today: `CONTINUE_RULE` (about 720) + the Plan line (≤606) + the report path + the Status (≤248) + 2 Timeline groups (about 1,000 each, `BUDGET.timeline/2` plus indent) + the Step lines (`BUDGET.steps` 3,000 plus 3 characters of indent per line) + labels. That is already about 7,000 characters.
  - The plan adds about 4,100 more: header 600 + step 2,500 + index 900 + labels. `PLAN_RULE` is also longer than `CONTINUE_RULE`. The worst case is then about 11,000+ characters before JSON escapes.
  - With a normal plan (about 20 Step lines, about 1,200 characters) the head is still about 9,500 characters plus escapes. So `room` is near zero or negative, and `jsonPrefix()` returns `''` (`compact-hooks.mjs:296`).
  - With no handoff file, `cut(head)` cuts by text length, not JSON length. `postJson()` (`compact-hooks.mjs:310-317`) then cuts the end of the text. With the order of step 6, the end is the plan index (the line ranges that `PLAN_RULE` tells the model to use) and the handoff line.
  - The planned test ("the whole JSON is at most 10,000 characters, also with a 9,000-character step text and a 6,000-character handoff file", plan line 109) always passes: `postJson()` enforces that limit by itself.
  - Fix: write the budget arithmetic into the plan. Size the plan parts from the room that is left after the existing head, or lower the plan budgets so the worst-case head fits in `MAX_CHARS - ENVELOPE` with a reserve for the handoff line. Put the section index before the step text, so a cut takes the step tail, which has its own line-range note. Change the test: with 60 Step lines, full Timeline groups, a 9,000-character step and a 6,000-character handoff, assert that `Plan sections (title: lines):` with `Hard rules`, the `Handoff file:` line and the step's line-range note are all in the output, and that the text does not end with the `postJson` cut note `(cut: read the report for the rest)`.

### Non-blocking issues

- [Skill list / scope] `contracts-jump` is not "a repo skill that only a person starts" (plan step 10b). The plans dashboard writes a jump plan and starts it as a pipeline run (`modules/contracts-jump/.../contracts-jump/SKILL.md:3,14-17`: "Use when a plan header has a "- **Contracts jump**:" line"; "the dashboard starts it"). The jump plan names the file by path (`apps/dashboard/features/contracts-jump/contracts-jump.mjs:189`: "When `.claude/skills/contracts-jump/SKILL.md` exists, follow it"), so a Read by path still works with `"off"`. Correct the reason, or keep `contracts-jump` on. Add it to the step 11 "stays on" test if it stays on.
- [Skill list check] I searched the template skills for Skill-tool calls (`grep Skill\(|skill: "`). They call only `code-review` (`skill-4-verify/SKILL.md:63,109`, `phase-fast.md:24`), `test-review` (`skill-4-verify/SKILL.md:198`) and, from a person-started skill, `skill-auto-validate-plan` (`skill-1-plan/SKILL.md:355`). The phases invoke `/skill-2-implement` and the other chain skills (`phase-implement-test.md:5`). None of these is in the off list. `staging-review` (`skill-5-ship/SKILL.md:419`) is only named in text. No pipeline phase calls `skill-1-plan`, `skill-validate-plan`, `skill-auto-validate-plan` or `plans-parallel`. The lead chats run validation (`conductor.mjs:459`), and they do not use the run settings. I could not check that the 14 bundled names are real Claude Code skill names, or that `code-review` calls none of them. The plan takes the names from one transcript.
- [Test strength] The new test "the skills that a pipeline run calls stay on" (step 11) passes today and only checks a hardcoded list. It does not catch a future Skill-tool call to a name in the off list. Build the list from the templates instead (each `Skill(skill: "<name>"` and each `/skill-*` that `skill-auto-pipeline/*.md` invokes), and assert that none of them is in `skillOverrides`.
- [Signatures] `postText({ facts, report, ended })` (`compact-hooks.mjs:253`) has no `root`. Step 6 adds it, but the existing selftest and test callers pass no root, and `facts.plan` can be null. `path.resolve(undefined, …)` and `path.resolve(root, null)` throw. Say in step 4 that `planLines()` returns null when `root` or `facts.plan` is missing and catches every error (the hook never fails).
- [Data source of openStep] `facts.steps` holds Step texts, not numbers. A range line is listed once, and the list stops at 60 texts (`readReport()`, `compact-hooks.mjs:117-122`). `openStep(facts, numbers)` would have to parse the texts again with `STEP_RE`. With more than 60 distinct texts, step 61 and later look open. Have `readReport()` also return the handled step numbers (the keys of its `byStep` map), and use them.
- [Parsing edge cases] `planParts()` counts a `## ` line or an `N. ` line inside a fenced code block (plans quote report sections and commands). Skip lines inside ``` fences. Also say how a title is matched: trim it, and decide whether `## Steps (each 2–5 minutes)` matches `Steps`. Decide what happens when `### ` subsections in the steps section start their numbers again at 1 (today the first match wins without a word).
- [Test gap] The selftest checks the skill part of `CONTINUE_RULE` (`compact-hooks.selftest.mjs:123`). Add the same checks for `PLAN_RULE` (`skill-auto-pipeline/SKILL.md`, **Where you are**, "Step lines apply only to the Implement phase").
- [Skipped steps] A skipped step counts as handled. After the policy answers a skipped step (`needs-decision.md:7`), a compaction during that work shows the next step, not the step in progress. The old rule text stays in `PLAN_RULE`, so the risk is small. Name this case in the plan.
- [Public repo] Plan lines 19–22 name the client project and run, while plan line 40 says "no client project value goes into a file". The parent plan and `docs/plans-dashboard.md` already hold the name, so this follows what the repo does today. Change the line 40 claim to match, or use a generic run name in this plan.

### Edge cases the plan should address

- A plan whose steps start at 0: the selftest fixture uses `0.`–`3.`. Covered.
- A range Step line (`Step 1-3: done`): covered in the tests. Also cover a range wider than `MAX_RANGE` (60): only its first step counts (`compact-hooks.mjs:109`).
- A plan moved to `.plans/done/`: `run()` calls `planNow()` before `postText()` (`compact-hooks.mjs:440`), so the moved path is read. Add one post case with the plan only in `.plans/done/`.
- A `(owner, by hand)` step with no Step line, and a compaction in Test, Verify or `/skill-6-finish` (status `RUNNING` after a resume): see the first blocking issue.
- No `## Hard rules` section, or a different title: `PLAN_RULE` names that range even when the index has no such line. Use a short fallback text in that case.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [ ] Scope stays inside the goal; no open decision is taken silently (the `contracts-jump` reason is wrong)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no HTTP API: not applicable)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [ ] Public repo: no private data respected (the plan text names the client project, against its own line 40)
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (the phase test and the limit test cannot fail as written)
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)`, `Bash(node .claude/scripts/changelog-validate.mjs*)`, `Bash(grep *)` in `.claude/settings.json`; no deny rule matches)

```
Update the plan at .plans/20261214-122554-compaction-restore-and-skill-list.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Add a real Implement-phase check before the plan parts are printed (for example: the report has no "## Implementation" section yet, and the Status is not IMPLEMENTED, TESTED, VERIFIED, DOCUMENTED or PR OPEN). Decide how a "(owner, by hand)" step counts in openStep() (skip it, or have skill-2-implement write a skipped Step line for it). Add a test: every step is done except a by-hand step, and the report has an "## Implementation" section; the output has the old CONTINUE_RULE and no "Next open plan step". (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-2-implement/SKILL.md:39; skill-1-plan/SKILL.md:235; skill-auto-pipeline/SKILL.md:114,126; plan line 110)
2. Write the character budget arithmetic into the plan. Size the plan parts from the room that is left after the existing head, or lower their budgets so that the worst-case head fits in MAX_CHARS minus ENVELOPE with room for the handoff line. Put the section index before the step text. Change the limit test: with 60 Step lines, full Timeline groups, a 9,000-character step and a 6,000-character handoff, assert that the "Plan sections" line with "Hard rules", the "Handoff file:" line and the step's line-range note are all in the output, and that no postJson cut note is there. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/compact-hooks.mjs:129,274-279,296,310-317)

SHOULD FIX:
1. Correct the reason for contracts-jump in step 10b: the dashboard starts a jump plan as a pipeline run. Keep the skill on, or say that the jump plan reads it by path. (evidence: templates/modules/contracts-jump/dot-claude/skills/contracts-jump/SKILL.md:3,14-17; apps/dashboard/features/contracts-jump/contracts-jump.mjs:189)
2. Make the "stays on" test build its list from the templates (Skill(skill: "...") calls and the skills that skill-auto-pipeline invokes), not from a hardcoded list. (evidence: skill-4-verify/SKILL.md:63,109,198; phase-fast.md:24)
3. Say in step 4 that planLines() returns null when root or facts.plan is missing, and catches every error. (evidence: compact-hooks.mjs:253)
4. Have readReport() also return the handled step numbers, and give them to openStep(). Do not parse the Step texts again: that list stops at 60 texts. (evidence: compact-hooks.mjs:117-122)
5. In planParts(), skip lines inside fenced code blocks. Trim titles before you compare them. Say what happens when "###" subsections start their step numbers again at 1.
6. Add a selftest that checks the skill part of PLAN_RULE, like the CONTINUE_RULE test. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/compact-hooks.selftest.mjs:123)
7. Change the claim in the Hard rules line so that it matches the Context lines that name the client run, or use a generic run name. (evidence: plan lines 19 and 40)

ADD THESE EDGE CASES:
- A post case with the plan only in .plans/done/.
- A range Step line wider than 60 steps: only its first step counts.
- A plan with no "## Hard rules" section: the rule text must not point at a range that does not exist.
- A skipped step that the policy answered: the hook shows the next step, not the step in progress.

Do not change anything the validation did not flag.
```
