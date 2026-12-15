**Validation round:** 3

## Plan validation: 20261214-122554-compaction-restore-and-skill-list.md

**Verdict:** APPROVE WITH CHANGES

Most round 2 edits do what their findings asked and match the code:
- `MAX_RANGE` for `handled`: compact-hooks.mjs:62 and :109.
- `## Implementation` with trailing whitespace: codex-step.mjs:282 `setSection()`.
- The `handoff: written; ` cut lines: auto-pipeline.sh:772, codex-step.mjs:421, phase-implement-test.md:34-39, phase-verify.md:40, phase-ship-finish.md:20.
- `jsonPrefix()` gets an optional `note` and keeps its old behaviour: compact-hooks.mjs:292-304.
- The room is measured with `PLAN_RULE`, and the head is built again with `CONTINUE_RULE` on null.
- The `skill: "<name>"` search finds exactly `code-review` and `test-review` outside the person-only skills (skill-4-verify/SKILL.md:63,109,198; phase-fast.md:24), plus `skill-auto-validate-plan` in skill-1-plan/SKILL.md:355, which the test leaves out.

One round 2 edit (the `byHand` rule, F1) creates a new defect. The repo's real plans show it.

### Blocking issues

- [Edge case / round 2 regression] The new `byHand` rule (step 3) counts the marker only when it comes right after the number: "`<number>. (owner, by hand`". Real plans also put the marker later in the first line of a step. So the hook can name a by-hand step as the "Next open plan step".
  - Evidence: `grep -rhoE "^[0-9]+\. .{0,80}\(owner, by hand[^)]*\)" .plans/done` finds 18 by-hand step lines. 5 of them do not match the new rule:
    - "15. `.claude/settings.json` **(owner, by hand)"
    - "13. **(owner, by hand, after the merge)"
    - "11. This repo's own copies under `.claude/` and the root `AGENTS.md` Commands rows (owner, by hand)"
    - "16. The PR body lists under Open items (owner, by hand)"
    - "14. The PR body lists under Open items (owner, by hand, not steps of the run)"
  - The writer's rule does not fix where the marker goes: skills/bootstrap-project/templates/core/dot-claude/skills/skill-1-plan/SKILL.md:141 and :235 only say "marked "(owner, by hand)"".
  - skill-2-implement/SKILL.md:39 writes Step lines only for steps that are done or skipped for an owner answer. So a by-hand step that is not detected never becomes handled. `openStep()` (step 4) takes the smallest unhandled number, so it returns that step at every later compaction in the run. Example: by-hand step 11, steps 12 to 15 done, a compaction in step 13 gives "Next open plan step 11". `PLAN_RULE` (step 6) also says "Do not read the whole plan again". The session gets the wrong step text and no pointer to step 13. A by-hand step edits `.claude/`, which a headless run cannot write.
  - The planned unit case makes this worse. Line 109 of the plan says a step "marked (owner, by hand) in a later sentence or a quote" is not by hand, so it locks in the miss for "16. The PR body lists under Open items (owner, by hand)".
  - Fix: count the marker when it is on the first line of the item and outside a backtick code span, with optional `**` before it. A marker inside backticks (this plan's step 3, the cause of round 2 F1) or on a continuation line does not count. Change the unit case of plan line 109 to match:
    - by hand: "8. (owner, by hand, after the merge)", "15. `.claude/settings.json` **(owner, by hand)**" and "11. This repo's own copies (owner, by hand)"
    - not by hand: "3. … `<number>. (owner, by hand` …" (inside backticks) and a marker on the second line of an item

### Non-blocking issues

- [Budget] The 1,200 limit in step 7 is smaller than the parts that `planLines()` puts before the step text.
  - Evidence: step 5 gives the index up to 900 JSON characters and the header up to 600, plus three labels and the line ends. That is about 1,600 or more before the step text.
  - Effect: with `room` from 1,200 to about 1,600, the step text gets room 0 or less. `jsonPrefix()` then returns '' (compact-hooks.mjs:296). The output has the label "Next open plan step (plan lines a-b):" with no text and no cut note. No planned test covers this, because the worst-case test uses a small index and a small header.
  - Suggestion: decide on the step text's own room. When the room left for the step text after the index and the header is under about 200, use the short line `Next open plan step: <n> (plan lines …): read it with Read.`, not a fixed 1,200 on the total room.
- [Budget] The plan does not say what happens when `room` is too small even for the short form, or below 0.
  - Evidence: the head that `postText()` builds is measured in plain characters. The budgets are `fit(..., budget - 80)` with BUDGET timeline 2,000 and steps 3,000 (compact-hooks.mjs:129, :144). Step and Timeline lines full of escapes can make the head JSON longer than 10,000 − ENVELOPE − 400.
  - Effect: `postJson()` cuts the end (compact-hooks.mjs:313-315). The plan lines and the "Handoff file:" line are lost, but the head still says (`PLAN_RULE`) that they are below. Step 7 says "The plan lines are never cut by postJson()", but that is not true for this input. The small-room test must be tuned so that `room` lands between the size of the short form and 1,200.
  - Suggestion: add one sentence to step 7. When `room` is smaller than the JSON length of the short form (the `Hard rules` entry plus the "Next open plan step: …" line), `planLines()` gives null, so the old `CONTINUE_RULE` text is printed. Add a unit case for it.
- [Clarity] Step 5 says to use `jsonPrefix(text, room, note)` for the header, but it gives no note text for the header. The default note ("read the handoff file") would be wrong there. Name the header note, for example `… (cut: read plan lines 1-<n> for the rest)`.
- [Test gap] The step 11 (a) rule "a repo skill of that name wins" has no test case. The new test does not cover a bundled name that is also a repo folder, for example a worktree with `.claude/skills/simplify/`. Add one assertion to the step 12 test: that name is not in `skillOverrides`.
- [Consistency] Step 12 changes "the expected `skillOverrides` objects". This also covers the `none` case at test/bootstrap-project.test.mjs:490-491, which expects `{}` today and will hold the 19 fixed names. That is correct, but say it explicitly, so the implementer does not keep `{}` there.
- [Known gap, not a regression] A skipped step that the owner has answered (a resume during Implement) still counts as handled in `openStep()`. The hook then shows the next unhandled step. `PLAN_RULE` keeps the sentence about skipped steps (step 6), so the session can still find the answered step. Think about one line in the Context "Known gap" item.

### Edge cases the plan should address

- A by-hand marker that is not right after the number (5 of 18 real cases in .plans/done). It must not become the open step.
- `room` between 1,200 and the size of index + header: the step text is empty.
- `room` below the short form or below 0: fall back to the old text, so that no plan lines are lost under `PLAN_RULE`.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (readReport, MAX_RANGE, jsonPrefix, jsonLength, ENVELOPE, postText, postJson, run, planNow, setSection, write_run_settings lean block, lean_start, PLAN_SECTION_DEFAULTS)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done; existing post tests use no plan with a Steps section, so their text stays the same)
- [x] Wiring & registration matches the code (no new wiring)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope: not applicable (no HTTP API)
- [x] Restart after dashboard changes respected (no apps/dashboard file)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected (the run name is already in the parent plan; the fixtures are made up)
- [x] Global rules affect every project respected (templates; pipeline sessions only)
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule (.claude/settings.json:25 `Bash(grep *)`, :38 check-slot, :49 changelog-validate; no deny rule matches)

```
Update the plan at .plans/20261214-122554-compaction-restore-and-skill-list.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In step 3, change the byHand rule: the marker "(owner, by hand" counts when it is on the first line of the item and outside a backtick code span (optional ** before it), not only right after the number. A marker inside backticks or on a continuation line does not count. In Tests (the byHand case), add as by hand: "15. `.claude/settings.json` **(owner, by hand)**" and "11. This repo's own copies (owner, by hand)". Add as not by hand: a marker inside backticks and a marker on the second line of the item. Remove the "later sentence" not-by-hand case. (evidence: 5 of 18 by-hand step lines in .plans/done put the marker after other words, for example "16. The PR body lists under Open items (owner, by hand)"; skill-1-plan/SKILL.md:141 and :235 do not fix where the marker goes; skill-2-implement/SKILL.md:39 writes no Step line for such a step, so openStep() returns it at every later compaction)

SHOULD FIX:
1. In step 7, decide on the step text's own room, not on room < 1,200. When the room left for the step text after the index and the header is under about 200, print the short line "Next open plan step: <n> (plan lines …): read it with Read." (evidence: index 900 + header 600 + labels > 1,200; jsonPrefix() returns '' at compact-hooks.mjs:296)
2. In step 7, add: when room is smaller than the JSON length of the short form (Hard rules entry + Next-open-step line), planLines() gives null and the old CONTINUE_RULE text is printed. Add a unit case for it. (evidence: the head with escape-heavy Step and Timeline lines can be longer than the JSON budget; postJson() cuts the end at compact-hooks.mjs:313-315)
3. In step 5, name the cut note for the header (for example "… (cut: read plan lines 1-<n> for the rest)"), not the default handoff note. (evidence: compact-hooks.mjs:294)
4. In step 12, add one assertion: a bundled name that is also a folder in the worktree's .claude/skills/ (for example simplify) is not in skillOverrides. Also say that the `none` case (test/bootstrap-project.test.mjs:490-491) now expects the 19 fixed names, not {}.

ADD THESE EDGE CASES:
- A by-hand marker after other words on the first line of a step
- room between 1,200 and the size of index + header (the step text is empty)
- room below the short form or below 0 (fall back to the old text)

Do not change anything the validation did not flag.
```
