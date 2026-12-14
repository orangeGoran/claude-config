**Validation round:** 2

## Plan validation: 20261214-122554-compaction-restore-and-skill-list.md

**Verdict:** APPROVE WITH CHANGES

The round 1 fixes are in. The Implement-phase guard is correct for every run shape that I checked. Four test or method details are still wrong. Each one makes a correct implementation fail its own test, or makes a test that cannot fail. Each fix is small.

### Blocking issues

- [Tests / discrepancy] The step 12 search for `` `/<name>` `` mentions in the skill-4-verify template finds `/skill-1-plan`. Step 11 (b) turns that name off, so the "stays on" test fails on a correct implementation. — `skills/bootstrap-project/templates/core/dot-claude/skills/skill-4-verify/SKILL.md:15` (`` `/skill-1-plan` → `/skill-2-implement` → … ``). A grep for `` `/[a-z0-9-]+ `` in that file returns skill-1-plan, skill-2-implement, skill-3-test, skill-4-verify, skill-5-ship, skill-auto-pipeline, apply-validation and decision-sheet. It does not return `code-review` or `test-review`. — The kept list would contain `skill-1-plan`, and step 12 asserts that `skillOverrides` has no kept name as a key. — Fix: build the Skill-tool names only from `Skill(skill: "<name>"` matches. Those matches are skill-4-verify:63, :109 (`code-review`), :198 (`test-review`) and phase-fast.md:24 (`code-review`). Search every template skill file except the five person-only skills: `skill-1-plan/SKILL.md:355` calls `skill: "skill-auto-validate-plan"`, so a search of all files would bring a person-only name back in. Drop the backtick part.
- [Tests / discrepancy] The `readReport` test expects `handled` to hold every number of a `1-65: done` range. The existing range rule counts a range of 60 or more numbers only for its first step. — `compact-hooks.mjs:62` (`MAX_RANGE = 60`), `:109` (`Number(s[2]) - from < MAX_RANGE`). The existing test `compact-hooks.selftest.mjs:257-259` asserts that a too-wide range counts only its first step. Here 65 − 1 = 64 ≥ 60. — If step 2 reuses the existing range rule (and it should, so that `steps` and `handled` agree), the test fails. If the implementer widens the rule to pass the test, the two fields disagree, or the existing behaviour changes silently. — Fix: use a range under 60 in the test (for example `Step 1-50: done` plus 70 single lines for the over-60 case). In step 2, say "a range line counts for each number in it, with the same `MAX_RANGE` rule as `steps`".
- [Tests can't fail] Neither of the two "later phase" cases of **Tests** (the old-text bullet) fails when the phase check is missing, but the plan says they do. — Case 1: a report with `## Implementation` and a by-hand step 7 with no Step line. Step 4 never treats a by-hand step as open, so `openStep()` gives null with or without `implementing`. Case 2: a report with `handoff: written; Verify starts …` and a skipped step. Step 2 counts a skipped step as handled, so `openStep()` again gives null. — Neither test proves the guard of step 2 / step 5. — Fix: in each later-phase case, leave one step that is not by hand and has no Step line (for example a step whose Step line write failed). Then only `implementing === false` gives the old text. Keep the by-hand and skipped cases as extra `openStep` cases.
- [Budget / method contradiction] Step 5 cuts the header and the step text with `cut()`, which counts plain characters. Step 7 gives `room` in JSON characters. — `compact-hooks.mjs:74-79` (`cut()` uses `text.length` and has a fixed note `read the report for the rest`); `:286` (`jsonLength()`). — A 9,000-character step text full of quotes, backslashes and line ends is about 2× longer in JSON. If it is cut to `room` plain characters, the head goes over 10,000 JSON characters. Then `postJson()` cuts the end, and the handoff line and the step's cut note are lost. The worst-case test of **Tests** fails, as it should, but the plan tells the implementer to use the wrong tool. Also, `cut()` takes no note parameter, so it cannot print `… (cut: read plan lines <from>-<to> for the rest)`. Its fixed note ("read the report") is wrong for the plan header. — Fix: in step 5, cut the step text with a JSON-aware cut: give `jsonPrefix()` an optional `note` parameter (default: today's handoff note), or add a sibling function. Count the index and the header lines with `jsonLength()` when you take them from `room`. Give the header cut a note that names the plan (for example `read plan lines 1-<n>`). List the signature change of `jsonPrefix()` or `cut()` under **Breaking changes** (consumers: `postText()` and the selftests).

### Non-blocking issues

- [Budget] Step 7 does not say which rule text is in "the head without the plan lines". `room` must be measured with `PLAN_RULE` (the longer text) before `planLines()` is called. If `planLines()` gives null, the head must be built again with `CONTINUE_RULE`. If `room` is measured with `CONTINUE_RULE` and the text then switches to `PLAN_RULE`, the plan lines get about 150–250 characters too many. — Say it in step 7.
- [Budget] The small-room fallback still prints the full index (budget 900) plus the next-step line. When `room` is under the index size, `postJson()` cuts the end, so "The plan lines are never cut by `postJson()`" is not true. The head can reach that size: the Timeline and Step budgets count plain characters, so Step lines heavy with escapes can give more than 8,500 JSON characters. — Fit the index to `room` too (for example `fit(index, Math.min(900, room - <next line>))`), or return null below a floor so that the old text is used. The small-room test must build `room` < 1,200 with Step lines heavy with escapes: plain long lines cannot get there, because `fit()` caps them at 3,000 + 2 × 1,000 characters. Name that in **Tests**.
- [Phase guard] Step 2 matches a line that is "exactly `## Implementation`". `codex-step.mjs:282` `setSection()` trims trailing whitespace before it compares. Match `/^## Implementation\s*$/` in the same way, so that a heading with a trailing space that the model writes (phase-implement-test.md:5, "Copy its summary into the report under `## Implementation`") still ends the phase.
- [Phase guard, run shapes] The guard is checked and correct for these shapes, and it falls back safely in one more:
  - Fresh sessions off: the `## Implementation` section of phase-implement-test.md:5 is the only signal, and it is there before Test. Correct.
  - `--fresh-sessions=all`: phase-implement-test.md:34/37 writes the `handoff: written; Test starts …` line after the section. Correct.
  - Codex implement: `codex-step.mjs:408-421` writes `## Implementation` and the cut line in one report write. Correct.
  - Codex fallback to Claude (auto-pipeline.sh:1235-1241): finish never wrote the section, so `implementing` stays true. Correct.
  - Fast run: phase-fast.md:8 runs item 1 of phase-implement-test.md (the section). The fast-to-full fallback sets `IMPLEMENTED`. Correct.
  - A resume after `NEEDS DECISION` (full or fast) re-implements the answered step while `## Implementation` already exists. The hook gives the old text: safe, but no saving. Add one sentence to **Context** so the after-measurement does not count it as a defect.
- [Unsourced claim] Step 4 says "A by-hand step gets no Step line from `/skill-2-implement`". `skill-2-implement/SKILL.md:39` says nothing about `(owner, by hand)` steps. The `byHand` rule is still right (a by-hand step must never be open), but cite it as a rule of this plan, not as a fact of the skill.
- [Tests fixture] The selftest's default `REPORT_TEXT` (`compact-hooks.selftest.mjs:25-39`) has Step 1 done, Step 2 skipped and Step 3 done. With plan items `0.` to `3.`, the open step is 0, not 2. The "post with an open step" case must write its own report (Step 0 and Step 1 done). The `openStep` case "handled 0–6, step 7 by hand → step 8" needs a plan with more than four items. Say so in **Tests**, so the implementer does not change the shared fixture.
- [Step 7 text] "− 400 (kept for the handoff line and a short handoff start)": the handoff line is already the last line of the head (`compact-hooks.mjs:272`), so the 400 is only for the handoff start. This is harmless, but the comment that step 7 asks for should say it correctly.
- [Cross-references] After the renumbering, every reference resolves: step 5 → step 7 (`room`), step 9 → **Tests**, step 12 → step 11 (b), Tests → step 10 and step 12, Breaking changes → no step numbers. The round 1 log (lines 36) matches the file.

### Edge cases the plan should address

- `room` smaller than the index — today the end is cut silently (see above).
- A resume after `NEEDS DECISION` gives the old text (by design; document it).
- A `## Implementation` heading with trailing whitespace.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (`readReport`, `CONTINUE_RULE`, `postText`, `planNow`, `jsonPrefix`, `postJson`, `ENVELOPE` and `jsonLength` (module-private, declared after `postText`, fine at call time), `run` passes `root` at :435-453; `write_run_settings()` lean block auto-pipeline.sh:425-438; `PLAN_SECTION_DEFAULTS` render.mjs:86; `pathsOf` suite-mark.mjs:308)
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (the `cut()` / `jsonPrefix()` note parameter is missing, see B4)
- [x] Wiring & registration matches the code (no new wiring)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope — n/a (no HTTP API)
- [x] Restart after dashboard changes respected (no apps/dashboard file)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected (as settled in round 1, F11)
- [x] Global rules affect every project respected (pipeline sessions only)
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (present, but B1–B3 make some tests wrong or unable to fail)
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` settings.json:38 and RUN_EXTRA_ALLOW; `Bash(node .claude/scripts/changelog-validate.mjs*)` settings.json:49; `Bash(grep *)` settings.json:25; no deny rule matches; the test runners go through check-slot)

```
Update the plan at .plans/20261214-122554-compaction-restore-and-skill-list.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In step 12, build the Skill-tool names only from `Skill(skill: "<name>"` matches, searched in every template skill file except the five person-only skills of step 11 (b); drop the search for backtick `/<name>` mentions (it finds `/skill-1-plan` and makes the test fail). (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-4-verify/SKILL.md:15; skill-1-plan/SKILL.md:355)
2. In Tests (readReport), replace the `1-65: done` range with a range under MAX_RANGE (for example `1-50`); in step 2, say that `handled` uses the same MAX_RANGE rule as `steps`. (evidence: compact-hooks.mjs:62, :109; compact-hooks.selftest.mjs:257-259)
3. In Tests (the old-text bullet), make each later-phase case leave one step that is not by hand and has no Step line, so that only the phase check gives the old text; keep the by-hand and skipped cases as openStep cases. (evidence: plan steps 2 and 4; a by-hand step and a skipped step already give openStep() null)
4. In step 5, cut the step text with a JSON-aware cut (jsonPrefix() with an optional note parameter, or a sibling function) and count the index and header with jsonLength() against room; give the header cut a note that names the plan; list the signature change under Breaking changes. (evidence: compact-hooks.mjs:74-79, :286, :292-304)

SHOULD FIX:
1. In step 7, say that room is measured with PLAN_RULE in the head, and that the head is built again with CONTINUE_RULE when planLines() gives null. (evidence: compact-hooks.mjs:260-279)
2. In step 7, fit the small-room index to room (or return null below a floor) so that postJson() never cuts the plan lines; in Tests, build the small room with Step lines heavy with escapes. (evidence: compact-hooks.mjs:129, :139-153, :310-318)
3. In step 2, match `## Implementation` with trailing whitespace allowed, as setSection() does. (evidence: codex-step.mjs:282)
4. In step 4, state the by-hand rule as a rule of this plan; skill-2-implement does not mention by-hand steps. (evidence: skill-2-implement/SKILL.md:39)
5. In Tests, say that the "post with an open step" case writes its own report (Steps 0 and 1 done) and that the by-hand openStep case uses a plan with more than four items. (evidence: compact-hooks.selftest.mjs:25-39)
6. In Context, add that a resume after NEEDS DECISION gives the old text (the report already has ## Implementation). (evidence: phase-implement-test.md:5, phase-fast.md:70-72)

ADD THESE EDGE CASES:
- room smaller than the index
- a resume after NEEDS DECISION (old text by design)
- a `## Implementation` heading with trailing whitespace

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.
