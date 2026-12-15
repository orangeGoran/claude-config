**Validation round:** 4

## Plan validation: 20261214-122554-compaction-restore-and-skill-list.md

**Verdict:** APPROVE WITH CHANGES

Scope of this round: the round 3 edits (diff against `-pre-round-3.md`), checked against `skills/bootstrap-project/templates/core/dot-claude/scripts/compact-hooks.mjs`, `auto-pipeline.sh` `write_run_settings()` (lines 425-473) and `test/bootstrap-project.test.mjs` (lines 459-494). Settled findings are not raised again. Round 3 F3 (a continuation-line marker does not count) stays settled.

### Blocking issues

- [Edge case / regression of round 3 F2] The new `byHand` rule ("the first line holds the marker outside a backtick code span", plan line 90) marks real automatic steps as by hand. The 33 first lines that round 3 counted are not all by-hand steps. Output of `grep -rhE "^[0-9]+\. .*owner, by hand" .plans/done` (read in full this round) holds at least four automatic steps whose marker is in a later sentence or in quoted text that the run writes:
  - `12. Release note: run /changelog-entry (...) ... The PR body lists under Open points: this repo's .claude/ copies come with its bootstrap upgrade (owner, by hand); ...`
  - `17. scripts/docs-media.mjs: ... Add export function copyDashboard(dest) ... so the run report lists "(owner, by hand) node scripts/docs-media.mjs" under Open items.` (the marker is inside double quotes, not a backtick span)
  - `7. templates/core/dot-claude/skills/skill-1-plan/SKILL.md, the "Commands must exist" bullet: append "... (owner, by hand, then /bootstrap-project --upgrade)."`
  - `23. Add the release note with /changelog-entry ... In the run report, under Open items: "(owner, by hand) after the merge, run ..."`

  Why it breaks: `openStep()` (plan line 91) skips a `byHand` step, so after a compaction just before such a step the hook prints the NEXT step as "Next open plan step". `/skill-2-implement` has no final check that every step got a Step line (`skills/bootstrap-project/templates/core/dot-claude/skills/skill-2-implement/SKILL.md:30-39`), so the session can silently drop real code or a release note. The other mistake is safe: when a real by-hand step is not detected, the hook prints its text, the marker is in that text, and the session skips it. Round 3 F3 already said this when it rejected the continuation-line rule (a skipped step drops work).

  Fix: count the marker only in the first sentence of the first line (before the first `. ` or `; ` outside a backtick span), right after the number, or right before the first `:`. This covers the real by-hand forms (`15. ... **(owner, by hand)**: add`, `11. ... (owner, by hand): they come`, `8. (owner, by hand, after the merge) ...`) and leaves out the four lines above. Also have `planLines()` print one line `Steps skipped as by hand: <n>, … (read them when unsure)` for the by-hand steps whose numbers are below the open step and have no Step line, so a wrong detection is visible. Add made-up unit cases for the forms "marker after a `; ` in a later clause" and "marker inside double quotes". With the fix they are not by hand, and the test fails against the round 3 rule.

- [Tests vs Steps] The "Small room" test (plan line 121) still sets its trigger with the old threshold: "so that `room` is under 1,200 … no step text". Round 3 F4 changed step 7 (plan line 94): the short form now starts when `room` minus the JSON length of the index and header lines is under 600. The fixture plan `acme-api` is small (a header of title + `- **Base**:` lines, 3-4 sections), so index + header take about 300-400 JSON characters. A `room` of, for example, 1,100 then leaves about 700 or more for the step text. A correct implementation prints a cut step text, and the test's "no step text" assertion fails. Fix: state the trigger as in step 7: "so that `room` minus the JSON length of the index and header lines is under 600, and still above the short form". Keep the existing assertions.

### Non-blocking issues

- [Breaking changes] `readReport()` has one more consumer that the list does not name: `skills/bootstrap-project/templates/core/dot-claude/scripts/run-report.selftest.mjs:318-326` (it imports `readReport` and reads `.after`). The new fields are additive, so nothing breaks. Add it to the consumer list. The list names "the two test files" for `postText()` and `jsonPrefix()`, but `test/compact-hooks.test.mjs` does not call them by name. Only the template selftest does (a grep for `postText|jsonPrefix|readReport` in `test/` matches only `bootstrap-project.test.mjs`, for `skillOverrides`).
- [Steps] Step 7's head with plan lines goes through `cut(head)` when the handoff file does not exist (`compact-hooks.mjs:275`). `cut()` counts raw characters, not JSON characters. The plan lines are inside the budget that `room` sets, so `postJson()` should not cut them. Still, say in step 7 that the no-handoff branch keeps the plan lines whole (the "never cut by `postJson()`" promise also covers this branch).
- Checked and correct: the round 3 fence rule and its tests (indented fence, four-backtick fence) fail against a column-0, three-backtick-only parser. The "No room" test can be built: with escape-heavy text, Step (3,000 raw) and Timeline (2 × 1,000 raw) take about 10,000 JSON characters (`fit()` counts raw length, `compact-hooks.mjs:139-153`), so `room` < 0 is possible. The header cut note of step 5 is separate from the handoff note (`jsonPrefix()` default, `compact-hooks.mjs:294`). Step 12's `none` / `on` / `main` changes match `test/bootstrap-project.test.mjs:480,485,491`, and 14 + 5 = 19 names. No template or module skill folder has a bundled name (core: 10 folders; modules: `skill-6-finish`, `decision-sheet`, `changelog-entry`, `contracts-jump`, `test-review`, `plans-parallel`), so the 19 names apply in the rendered-repo `on` case. The `dataviz` case uses the same `[ ! -d "$own/.claude/skills/$name" ]` check as `auto-pipeline.sh:435`. The How-to-verify commands have allow rules (`.claude/settings.json:25,38,49`) and use only the test rows.

### Edge cases the plan should address

- A step whose first line quotes the marker as text the run writes into the report or the PR body. Today this marks the step as by hand. See blocking item 1.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done): `run-report.selftest.mjs` is missing (non-blocking)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no HTTP API)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected: the "Small room" trigger contradicts step 7
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run

```
Update the plan at .plans/20261214-122554-compaction-restore-and-skill-list.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Step 3: narrow byHand. Count the marker "(owner, by hand" only in the first sentence of the item's first line (before the first ". " or "; " outside a backtick span), and outside backtick spans and double quotes. Real automatic steps in .plans/done put the marker in a later clause or in quoted report text (a changelog step "... upgrade (owner, by hand); ...", a code step with "the run report lists \"(owner, by hand) ...\""), and openStep() would skip them silently (skill-2-implement has no final check that every step has a Step line: skills/bootstrap-project/templates/core/dot-claude/skills/skill-2-implement/SKILL.md:30-39). In step 5, add one line "Steps skipped as by hand: <n>, … (read them when unsure)" for the by-hand steps below the open step that have no Step line. In Tests > byHand, add made-up cases: a marker after "; " in a later clause → not by hand; a marker inside double quotes → not by hand; keep the existing cases (8., 15., 16.).
2. Tests > "Small room": change the trigger from "room is under 1,200" to "room minus the JSON length of the index and header lines is under 600, and still above the short form", to match step 7 (plan line 94). With the small acme-api plan, room 1,100 leaves about 700 for the step text, so a correct implementation prints a cut step text and the current test fails.

SHOULD FIX:
1. Breaking changes > readReport(): add skills/bootstrap-project/templates/core/dot-claude/scripts/run-report.selftest.mjs (lines 318-326 import readReport) as a consumer; correct "the two test files" for postText()/jsonPrefix() (only the template compact-hooks.selftest.mjs calls them).
2. Step 7: say that with no handoff file (the cut(head) branch, compact-hooks.mjs:275) the plan lines also stay whole.

ADD THESE EDGE CASES:
- A step whose first line quotes the marker as text that the run writes into the report or the PR body: not by hand.

Do not change anything the validation did not flag.
```
