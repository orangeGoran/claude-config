**Validation round:** 3

## Plan validation: 20261220-130144-lean-browser-tester.md

**Verdict:** APPROVE WITH CHANGES

The round 1 and round 2 fixes landed. Every sentence that the tests look for is in the step that writes it. One round 2 fix (F16/F18: each not-tested item becomes an open finding "inside the plan") has a side effect that the plan does not list. The decision sheet and `/skill-6-finish` Part 1 treat that finding as a code defect to fix, decided by policy, not as a test that did not run.

### Blocking issues

- [Breaking changes / wrong data] A `not tested (budget)` finding that is still open after round 2 becomes a `deferred finding` in the decision sheet. The policy decides it with no owner, and finish Part 1 then runs a "fix round" for it, although there is no code to fix. — `skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/decision-sheet/SKILL.md:225` and `:228` ("open findings are a `deferred finding` item; a test that did not run is a `no rule` Needs you item"); `skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/decision-policy.md:32` (`deferred finding` … "open browser-test findings" → "Fix it in one more round" → "Decided by policy"); `skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/skill-6-finish/SKILL.md:70-75` (Part 1 takes every ticked `deferred finding`; its only results are `fixed` or `needs you` after a failed fix). — The plan says the sheet shows the incomplete test "with no change of their text" (plan line 56) and that an untested item is "never reported as passed" (step 4, line 70). In practice the owner is not asked about an untested screen. Finish has no "nothing to fix" result, so it can write `- F<n>: fixed` for a screen that nobody tested. That is the false pass this plan wants to stop. — Fix: make a `not tested (budget)` finding count as part of "a test that did not run". In `decision-sheet/SKILL.md` lines 225 and 228, add "a `not tested (budget)` finding" next to "a test that did not run", so it becomes a `no rule` Needs you item. List this file under Affected files and Breaking changes, and add a check for it to the Step 2.5 test. The lane is already over its limit (5 > 4), so one more file does not change the lane. Another option: add `not tested (budget)` findings to the "Never on the list" sentence of finish Part 1 (line 70) and make them a Needs you item there. Pick one and state it.

### Non-blocking concerns

- [Discrepancy, round 2 fix F22] Step 2 adds "the URL of the old code only when the compare mode has the old code", but the brief keeps its earlier text "the URL of the old code (@@APP_URL@@) and of the new code from item 2" (`skill-3-test/SKILL.md:151`). The two parts of the same brief contradict each other. — Replace that earlier text instead of adding a second sentence: "the URL of the new code from item 2, and the URL of the old code (@@APP_URL@@) only when the compare mode has the old code". The test string "the URL of the old code only when" then needs to match the new wording.
- [Edge case, item 4] Step 3 says a `not tested (budget)` finding "starts round 2 like any open finding inside the plan". Item 4 says for a finding inside the plan: "fix it now, without asking. Add a unit test when one can catch it" (`skill-3-test/SKILL.md:155`, `:158`). The caller can then try to fix code for an item that is not a defect. — Add to step 3: "it has no code fix; item 4 skips it and gives it to the next round's brief".
- [Round 2 fix F20, reporting] `fixed, not retested` and `incomplete: <k> items not tested` are only in item 5. Three places do not carry them. The Step 4 summary bullet "Browser test:" (`skill-3-test/SKILL.md:214`, `:217`) lists only "rounds, …, findings fixed, …". The copy list of `phase-implement-test.md:15` has the same gap. The PR Findings format allows only `F<n> fixed in <sha>` or `open` (`skill-5-ship/SKILL.md:309`). So a `fixed, not retested` finding reaches the PR as a plain "fixed". This is no regression: a fix in round 3 had no retest either. — Add both markers to the Step 4 bullet and to the copy list in `phase-implement-test.md:15` (that line changes in step 4 already). Say which Findings line a `fixed, not retested` finding gets, for example `F<n> fixed in <sha> (not retested)`.
- [Screenshot order] "take the `changeShot` pairs first" (step 1) contradicts the skill's "Start with `scripts/smoke.mjs` … for a fast baseline" (`skills/browser-usability-test/SKILL.md:76`). It also says nothing about the no-tickets variant, which asks for no pairs (`skill-3-test/SKILL.md:141`), or about the fast lane, which has no old side (`phase-fast.md:18`). The agent is core, so it renders in every project. — Write "when the brief asks for `changeShot` pairs, take them before any other screenshot (before the smoke run too)".
- [Round 2 fix F21, consistency] The start of Step 2.5 still says without a condition: "When it cannot run … stop and report `BLOCKED — browser test (<reason>)`" (`skill-3-test/SKILL.md:123`). Only item 5 gives the round 2 exception. Finish item 6 has its own rule (`skill-6-finish/SKILL.md:136`: a Needs you item, no BLOCKED). — Add "(round 1; item 5 covers a later round)" to line 123, or point to item 5 there.
- [Template scope] `browser-tester.md` is a core template, so it also renders in projects with no browser test (the `HAS_BROWSER_TEST` flag, `render.mjs:1119`). The cost is small: one more agent in the list. Say in Wiring that this is intended, the same as `lean-reviewer.md`.
- [items.json] Not-tested items are listed twice: as findings in `items` and in the existing `notTested` list (`compare.mjs:40`, `:367`). Their `severity` is not set. — Say whether the agent also fills `notTested`, and give a severity (for example Medium), so the report page does not show "—".

### Edge cases the plan should address

- A `not tested (budget)` item still open at the decision sheet and in finish Part 1: it must be a Needs you item, never a policy fix.
- Round 2 also stops at the budget: is a newly untested item a new `not tested (budget)` finding? Yes as the text stands. Check that the `incomplete: <k>` count includes it.
- A no-tickets project or a fast run: no `changeShot` pairs to take first.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (Step 2.5 text at `skill-3-test/SKILL.md:121-166`, `phase-implement-test.md:15`, both tests at `bootstrap-project.test.mjs:710` and `bootstrap-project-pr-body.test.mjs:544`, finish item 6 at `skill-6-finish/SKILL.md:136`, follow-ups at `follow-ups.md:10`)
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done): the decision sheet, the policy and finish Part 1 treat the new finding kind in a way that the plan does not describe
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoint)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)`, `.claude/settings.json:38`)

Quoted-sentence check (done): the agent test strings "about 60 tool calls", "not tested", "read the skill once and `notes.md` once", "changed files", "never edit a file of the repo tree", "the project's `flows/` folder", "Run each script in the foreground", "compare mode", "Same in every place", "take the `changeShot` pairs first" and "the problem `not tested (budget)`" are all in step 1. The Step 2.5 test strings `subagent_type: "browser-tester"`, "the scope of this call", "the URL of the old code only when", "git diff --name-status", "When the browser-tester agent is missing" and `model: "sonnet"` are all in step 2. "at most 2 rounds", "still failing after 2 rounds", "not tested (budget)", "starts round 2 like any open finding", "fixed, not retested", "does not count as a round", "try once more", "the results and findings of round 1 stay" and "not retested (<reason>)" are all in step 3. The kept sentences "one per round", "the next round's subagent retests that screen", "When the subagent reports a refused command, run that round yourself" and the flows sentence are still in the current file and are not changed by step 2. "after 2 rounds" and "not tested (budget)" for `phase-implement-test.md` are in step 4. No other test checks "3 rounds" or "Sonnet subagent" (searched in test/ and apps/).

```
Update the plan at .plans/20261220-130144-lean-browser-tester.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make a `not tested (budget)` finding a Needs you item, not a `deferred finding`. Add "a `not tested (budget)` finding" next to "a test that did not run" in skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/decision-sheet/SKILL.md lines 225 and 228. Another option: add it to the "Never on the list" sentence of skill-6-finish Part 1 line 70. Add that file to Affected files and Breaking changes, and add a check to the Step 2.5 test (or to a decision-sheet test). Correct the Breaking changes sentence "show an incomplete test with no change of their text". (evidence: decision-sheet/SKILL.md:225,228; decision-policy.md:32; skill-6-finish/SKILL.md:70-75)

SHOULD FIX:
1. In step 2, replace the brief's "the URL of the old code (@@APP_URL@@) and of the new code from item 2" with one sentence that gives the old-code URL only when the compare mode has the old code. Do not add a second sentence that contradicts it. (evidence: skill-3-test/SKILL.md:151)
2. In step 3, say that a `not tested (budget)` finding has no code fix: item 4 skips it, and it goes into the next round's brief. (evidence: skill-3-test/SKILL.md:155,158)
3. Carry `incomplete: <k> items not tested` and `fixed, not retested` into the Step 4 "Browser test:" bullet and the copy list of phase-implement-test.md line 15. Name the PR Findings line for a `fixed, not retested` finding. (evidence: skill-3-test/SKILL.md:214,217; phase-implement-test.md:15; skill-5-ship/SKILL.md:309)
4. In step 1, write "when the brief asks for `changeShot` pairs, take them before any other screenshot (before the smoke run too)". (evidence: browser-usability-test/SKILL.md:76; skill-3-test/SKILL.md:141; phase-fast.md:18)
5. Limit the BLOCKED sentence at the start of Step 2.5 to round 1, or point it to item 5. (evidence: skill-3-test/SKILL.md:123)
6. Say whether not-tested items also go into `notTested` of items.json, and give them a severity. (evidence: compare.mjs:40,367)

ADD THESE EDGE CASES:
- A `not tested (budget)` item still open at the decision sheet and in finish Part 1 (Needs you, never a policy fix).
- Round 2 also stops at the budget: new untested items count in `incomplete: <k>`.
- A no-tickets project or a fast run: no `changeShot` pairs to take first.

Do not change anything the validation did not flag.
```
