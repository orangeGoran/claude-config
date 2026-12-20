**Validation round:** 4

## Plan validation: 20261220-130144-lean-browser-tester.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Discrepancy: test string vs written text, round 3 fix F31 not finished] The Step 2.5 test checks "the URL of the old code only when" (plan line 84). Step 2 writes "the URL of the old code (@@APP_URL@@) only when the compare mode has the old code" (plan line 71). The test fixture `webUi` sets `appUrl: 'http://localhost:3000'` (`test/bootstrap-project-helpers.mjs:39`), and render fills `APP_URL: str(reg.appUrl)` (`skills/bootstrap-project/scripts/render.mjs:1120`). The rendered text is "the URL of the old code (http://localhost:3000) only when …", so `step.includes('the URL of the old code only when')` (`test/bootstrap-project-pr-body.test.mjs:548-558` pattern) fails on a correct implementation. The round 3 Claude report (`-validation-claude-3.md:15`) said the test string must follow the new wording; the plan did not change it. — Fix: in Tests, check "only when the compare mode has the old code" in place of "the URL of the old code only when".
- [Edge case / wrong data: the loop and the `incomplete` line read the whole `notTested` list] Step 3 makes the loop run "until … the tester's `notTested` list is empty", and step 3 sends "Items still not tested after round 2" to `incomplete: <k> items not tested`. But `notTested` is a general list of the skill, not a budget list: `skills/browser-usability-test/SKILL.md:138` names it as a normal `items.json` field, `scripts/compare.mjs:40` gives the example `"notTested": ["Safari", "…"]`, `SKILL.md:67` ("No comparison": write "not tested") and `SKILL.md:89` (a theme on a page with no toggle: "say it is not tested") put ordinary items there. Result: a run with one page with no theme toggle always starts round 2 (more tokens, against the Goal), and after round 2 always gets the `incomplete` line, so step 4a turns the sheet's Browser test line 🔴 with a Needs you item for something that no round can test. It also conflicts with the fallback sentence of step 2 ("the not-tested list … do not apply in the fallback"): the general-purpose subagent still writes `notTested`, and item 5 still reads it. — Fix: in step 3, make the loop condition and the `incomplete` count use only the items that start with `not tested (budget):` ("until no finding inside the plan is open and the tester's `notTested` list has no `not tested (budget)` item"); other `notTested` items stay as today (report only). Change the matching test string ("the tester's `notTested` list is empty") to the new wording.

### Non-blocking concerns

- [Breaking changes: finish rerun path not real] Breaking changes (plan line 58) says the finish rerun's untested items "reach the report through the `incomplete` line of item 5, and the rebuilt decision sheet makes them a Needs you item", and that finish "needs no change". But finish item 6 runs only Step 2.5 "one round only" and maps only "each new finding" and "test cannot start" to Needs you items (`skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/skill-6-finish/SKILL.md:136`). Finish does not run skill-3-test Step 4 and writes no `## Browser test` line, so the sheet rule of step 4a never sees an `incomplete` line from finish. — Suggestion: either add one sentence to finish item 6 ("`not tested (budget)` items are one Needs you item `browser test on the merged tree: <k> items not tested`", plus a test string), or write it as a known limit in Breaking changes and drop the claim.
- [Test fixtures: the no-tickets variant must be made] `test/bootstrap-project-pipeline-skill.test.mjs` has a with-tickets browser fixture (`SPLIT_FIXTURES.all`, `test/bootstrap-project-helpers.mjs:432`; the example has `git.tickets.evidence: true`) but no browser-test fixture without tickets, and it does not import `webUi` (line 9). The no-tickets render needs `p.git = { ...p.git, tickets: {} }` and `delete p.policy.backend.status`, or render rejects the example's `"same-as-ticket"` (`render.mjs:372`). The existing pattern is `test/bootstrap-project-pr-body.test.mjs:489`. — Suggestion: name both fixtures in the Tests section: `SPLIT_FIXTURES.all`, and `(p) => { p = SPLIT_FIXTURES.all(p); p.git = { ...p.git, tickets: {} }; delete p.policy.backend.status; return p; }`.
- [Step 4a: the read sentences] The decision sheet's read sentences for the Browser test (`decision-sheet/SKILL.md:56` with tickets, `:59` without) list what to take from the report (ticket counts; ran, rounds, link, open findings) and do not name the `incomplete` line. The ✅ rule (`:225`, `:228`) will need it. — Suggestion: add "and its `incomplete: <k> items not tested` line" to both read sentences.
- [Step 4a: wording] In the no-tickets bullet (`decision-sheet/SKILL.md:228`) "a test that did not run is a `no rule` Needs you item" becomes plural after the addition ("… or items not tested (an `incomplete` line) are …"). Keep the exact test string "items not tested (an `incomplete` line)" intact when fixing the grammar.

Quoted-string check (done): every agent test string ("about 60 tool calls", "not tested", "read the skill once and `notes.md` once", "changed files", "never edit a file of the repo tree", "the project's `flows/` folder", "Run each script in the foreground", "compare mode", "Same in every place", "A not-tested item is not a finding", "`notTested` list", "never skipped for the budget") is in step 1. The Step 2.5 strings `subagent_type: "browser-tester"`, "the scope of this call", "git diff --name-status", "When the browser-tester agent is missing", "general-purpose fallback, no budget", "(in round 2, item 5 decides)", `model: "sonnet"` are in step 2; "at most 2 rounds", "still failing after 2 rounds", "does not count as a round", "try once more", "the results and findings of round 1 stay", "not retested (<reason>)", "not tested (budget)", "the tester's `notTested` list is empty", "item 4 does not fix it", "incomplete: <k> items not tested", "fixed, not retested" are in step 3, inside the `between(t3, '## Step 2.5', '## Step 3')` range. "after 2 rounds" and "incomplete: <k> items not tested" for `phase-implement-test.md` are in step 4 (current text at `phase-implement-test.md:15`). The decision-sheet strings "the report has no `incomplete: <k> items not tested` line" and "items not tested (an `incomplete` line)" are in step 4a. Only exception: "the URL of the old code only when" (blocking item 1). No other test or app file checks "3 rounds" or "Sonnet subagent" (searched `test/` and `apps/`).

### Edge cases the plan should address

- A `notTested` item that no round can test (no theme toggle, "No comparison", another browser) — must not start round 2 or make the sheet 🔴 (blocking item 2).
- A finish rerun that stops at the budget — today its untested items reach no sheet line (non-blocking item 1).

### Checklist

- [ ] All referenced files, lines, sections and symbols exist as stated (one test string does not match the rendered text)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done) — the finish claim is not backed (non-blocking)
- [x] Wiring & registration matches the code (core agents render with no list; no registration in render.mjs, contracts.md or apps/)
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
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` in `.claude/settings.json:38` and `RUN_EXTRA_ALLOW`, `auto-pipeline.sh:82`)

```
Update the plan at .plans/20261220-130144-lean-browser-tester.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In Tests (the Step 2.5 test), replace the check "the URL of the old code only when" with "only when the compare mode has the old code": step 2 writes "the URL of the old code (@@APP_URL@@) only when …", and the fixture renders @@APP_URL@@ as http://localhost:3000, so the old string never appears. (evidence: skills/bootstrap-project/scripts/render.mjs:1120, test/bootstrap-project-helpers.mjs:39)
2. In step 3, make the loop condition and the `incomplete: <k> items not tested` count use only the `notTested` items that start with `not tested (budget):`, for example "until no finding inside the plan is open and the tester's `notTested` list has no `not tested (budget)` item". Other `notTested` items (no theme toggle, "No comparison", another browser) stay report-only, start no round 2 and make no `incomplete` line. Update the matching test string. (evidence: skills/browser-usability-test/SKILL.md:67, :89, :138; skills/browser-usability-test/scripts/compare.mjs:40)

SHOULD FIX:
1. Either add one sentence to skill-6-finish item 6 that turns `not tested (budget)` items of the finish round into one Needs you item `browser test on the merged tree: <k> items not tested` (with a test string), or write in Breaking changes that a finish rerun's untested items are a known limit; drop the claim that the rebuilt sheet sees them. (evidence: skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/skill-6-finish/SKILL.md:136)
2. In Tests, name the two fixtures of the decision-sheet test: SPLIT_FIXTURES.all (with tickets) and (p) => { p = SPLIT_FIXTURES.all(p); p.git = { ...p.git, tickets: {} }; delete p.policy.backend.status; return p; } (without tickets; render rejects "same-as-ticket" without a board). (evidence: test/bootstrap-project-helpers.mjs:432, test/bootstrap-project-pr-body.test.mjs:489, render.mjs:372)
3. In step 4a, also add "and its `incomplete: <k> items not tested` line" to the two Browser test read sentences of the decision sheet. (evidence: skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/decision-sheet/SKILL.md:56, :59)

ADD THESE EDGE CASES:
- A notTested item that no round can test (no theme toggle, no comparison, another browser): no round 2, no incomplete line, no Needs you item.
- A finish rerun that stops at the budget: where its untested items go.

Do not change anything the validation did not flag.
```
