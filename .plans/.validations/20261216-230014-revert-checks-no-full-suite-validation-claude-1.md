**Validation round:** 1

## Plan validation: 20261216-230014-revert-checks-no-full-suite.md

**Verdict:** APPROVE WITH CHANGES

The quoted texts, files and test anchors in the plan exist as the plan states them. I checked each quote of Steps 1, 3, 4 and 6 word for word against the three templates. Two blocking points must be fixed: one "How to verify" command fails after the plan's own Step 7, and the dashboard folder rule for the `Revert checks:` line asks for an insights test change in the same change.

### Blocking issues

- [How to verify / self-contradiction] The last verify command, `grep -rn "sandbox: check slot" skills test`, "must print nothing". But Step 7 adds an assert to `test/bootstrap-project.test.mjs` and `test/test-line-guard.test.mjs` that the rendered Codex file "does not contain `sandbox: check slot`". That assert writes the text `sandbox: check slot` into a file under `test/`, so the grep finds it and the check fails on correct work. Evidence: plan lines 79, 124 and 127. Today the text is in `test/test-line-guard.test.mjs:138` and `test/bootstrap-project.test.mjs:690`, and the new negative assert puts it back. Fix: limit the grep to `skills` (`grep -rn "sandbox: check slot" skills`), or write the negative assert so that the literal text does not occur in the test source (for example `/sandbox: check\x20slot/`). Then say which one you chose in How to verify.
- [Folder rule: insights line contract] `apps/dashboard/AGENTS.md:45` says: "`qualityFields()` in `features/insights/ledger.mjs` reads ... the `Revert checks:` line of `/test-review` ... A change to those line formats (also in `skills/bootstrap-project/templates/`) changes `qualityFields()` and its tests in the same change". The plan changes that line format (plan line 43, Step 5) and says that no file under `apps/dashboard/` changes (plan line 33). It puts the regex check in a bootstrap test that copies the regex out of `ledger.mjs` (plan line 92). The plan does not name this rule. Fix: add a case to the existing `revert` asserts in `apps/dashboard/features/insights/insights-more.test.mjs` (next to lines 318-323, which already test `; 4 not run (cap)`): `Revert checks: 0 killed, 0 survived, 0 invalid, 6 not run.` → `{ killed: 0, survived: 0, invalid: 0 }`. List the file in Affected files and Steps. The plan already runs that file in How to verify (line 122). A test file is not imported by the server, so no restart is needed: say so under Hard rules. Then drop the regex-copy assert from `test/bootstrap-project-check-slots.test.mjs`, or keep it and give a reason.

### Non-blocking concerns

- [Breaking changes: missed consumer] `skills/bootstrap-project/templates/core/dot-claude/skills/skill-4-verify/SKILL.md:219` starts the Claude fallback test review when "any revert check [is] marked `INVALID (sandbox: …)`". Today a Codex "Test (full)" check gives `INVALID (sandbox: check slot)`, so the run falls back to the Claude test review, and that review runs the full suite again. After Step 6 the result is `NOT RUN (full suite)`, so no fallback happens. This is the right effect, but it is a behavior change in a consumer that Breaking changes does not list. The grep in plan line 69 cannot find it, because the consumer uses `INVALID (sandbox: …)` and not the full text. Suggestion: list it under Breaking changes, and add one sentence to the test that proves the Codex file no longer gives an `INVALID (sandbox:` result for "Test (full)".
- [Docs: current state only] `docs/plans-dashboard.md:613` states the line format `Revert checks: <k> killed, <s> survived, <i> invalid.`. After the change, the template writes `, <n> not run` at the end. Suggestion: add the optional tail to that sentence (the panel still reads the first three counts).
- [Estimates vs measurements] The Goal says "up to 10" full-suite runs. The pipeline calls `/test-review --fix --max-checks 3` (`skill-4-verify/SKILL.md:198` and `:216`), so a pipeline run starts at most 3 revert check runs, plus the `--fix` re-runs. Suggestion: say "up to 3 in a pipeline run (10 by hand)", so the saving is not overstated.
- [Weak assert] Step 7 replaces `'INVALID (sandbox: check slot)'` with `'NOT RUN'`. The Codex file can contain `NOT RUN` for many reasons. Suggestion: assert the full new phrase (for example `row or starts with \`not run:\` → \`NOT RUN\``).
- [Order in the Codex bullet] In the Codex "Baseline first" bullet, the "Test (full)" sentence comes after "Else run the check's `command` once on the unchanged code" (`dot-codex/skills/test-review/SKILL.md:13`). The Claude Step 2 filter comes first in practice, but the Codex text reads as if a baseline could run before the NOT RUN rule. Suggestion: put the NOT RUN sentence next to the `INVALID (command)` check, before "Else run".
- [Step 2 wording] Step 2 of the skill says "Keep the first `--max-checks` valid checks" (`dot-claude/skills/test-review/SKILL.md:37`). The new bullet says that a NOT RUN check "does not count against `--max-checks`". Suggestion: also say that NOT RUN checks are listed in the report and are not "valid" checks, so the cap text and the new bullet agree.
- [Reference implementation] The validate-implementation sentence quoted in plan line 47 is confirmed by `test/test-line-guard.test.mjs:135-136`. The mirror is fine.

### Edge cases the plan should address

- `--fix` with no "Test (one file)" row: Step 4 item 2 of the skill ("Run it against the unchanged code", `dot-claude/skills/test-review/SKILL.md:63`) names no command. The model can pick "Test (full)" for each new or stronger test, up to 2 rounds. That is the same many-full-runs pattern as in the ticket. Say what Step 4 runs in that case (for example: no run, mark the new test "not run: no Test (one file) row" under `Open for a human`), or state that it is out of scope and give the reason.
- A reviewer that returns a "Test (full)" command with a filter or extra arguments (for example `node .claude/scripts/check-slot.mjs full -- <name>`): Step 2 says "(also with a filter)". Make sure the test asserts that wording.
- All checks NOT RUN, together with `--fix`: Step 4 must not treat a NOT RUN check as SURVIVED. Step 4 of the plan covers this ("A NOT RUN check stays NOT RUN"). Good.
- A project with the old agent text and the new skill text (no `--upgrade` of the agent alone is possible, but a hand-edited agent can exist): the Step 2 "Test (full)" refusal covers it. Good.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done): the skill-4-verify fallback at line 219 is missing
- [x] Wiring & registration matches the code (declared, exported, imported, registered): no new wiring, and the test-review module already renders the three templates
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint: no endpoint (no HTTP API)
- [x] Restart after dashboard changes respected (a test-file addition under apps/dashboard/features/insights/ also needs no restart)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected: the insights test of the line contract is missing (apps/dashboard/AGENTS.md:45)
- [ ] Docs: current state only respected: docs/plans-dashboard.md:613 states the old line format
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run: all have allow rules (`Bash(node .claude/scripts/check-slot.mjs *)`, `Bash(node .claude/scripts/changelog-validate.mjs*)`, `Bash(grep *)` in .claude/settings.json; no deny rule matches), but the grep fails after Step 7

```
Update the plan at .plans/20261216-230014-revert-checks-no-full-suite.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make the last "How to verify" command able to pass: Step 7 adds a negative assert with the literal text `sandbox: check slot` to test/bootstrap-project.test.mjs and test/test-line-guard.test.mjs, so `grep -rn "sandbox: check slot" skills test` finds it. Limit the grep to `skills`, or write the negative assert so that the literal text is not in the test source (for example a regex with `check\x20slot`). (evidence: plan lines 79, 124, 127; test/test-line-guard.test.mjs:138; test/bootstrap-project.test.mjs:690)
2. Follow apps/dashboard/AGENTS.md:45 (a change to the `Revert checks:` line format, also in the templates, changes qualityFields() and its tests in the same change): add a case `Revert checks: 0 killed, 0 survived, 0 invalid, 6 not run.` → `{ killed: 0, survived: 0, invalid: 0 }` to the revert asserts in apps/dashboard/features/insights/insights-more.test.mjs (next to lines 318-323). Add the file to Affected files and Steps. Under Hard rules, say that a test file is not imported by the server, so no restart is needed. Drop the regex-copy assert from test/bootstrap-project-check-slots.test.mjs, or keep it with a reason. (evidence: apps/dashboard/AGENTS.md:45; plan lines 33, 92)

SHOULD FIX:
1. Under Breaking changes, list skills/bootstrap-project/templates/core/dot-claude/skills/skill-4-verify/SKILL.md:219: it starts the Claude fallback when a revert check is `INVALID (sandbox: …)`. After Step 6, a Codex "Test (full)" check is `NOT RUN (full suite)` and no longer starts the fallback, and with it a Claude full-suite run. (evidence: skill-4-verify/SKILL.md:219)
2. Update docs/plans-dashboard.md:613 so that the line format names the optional `, <n> not run` tail. (evidence: docs/plans-dashboard.md:613)
3. Correct the "up to 10" in the Goal: the pipeline calls /test-review with `--max-checks 3`. (evidence: skill-4-verify/SKILL.md:198, :216)
4. In Step 7, assert the full new Codex phrase, not only `NOT RUN`. (evidence: plan line 79)
5. In Step 6, put the NOT RUN sentence before "Else run the check's `command` once", next to the `INVALID (command)` check. (evidence: dot-codex/skills/test-review/SKILL.md:13)
6. In Step 2, say that NOT RUN checks are listed in the report and are not "valid" checks for the `--max-checks` cap. (evidence: dot-claude/skills/test-review/SKILL.md:37)

ADD THESE EDGE CASES:
- `--fix` with no "Test (one file)" row: Step 4 item 2 ("Run it against the unchanged code") names no command, so the model can run "Test (full)" for each new test. Say what happens there, or say that it is out of scope and why.
- A "Test (full)" command with a filter or extra arguments: the test asserts the "(also with a filter)" wording of Step 2.

Do not change anything the validation did not flag.
```
