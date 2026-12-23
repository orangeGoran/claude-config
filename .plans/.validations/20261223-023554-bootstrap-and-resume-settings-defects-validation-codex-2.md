## Plan validation (codex): 20261223-023554-bootstrap-and-resume-settings-defects.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Integration] The watcher change checks for a Codex start only *after* removing compaction lines. `lastSession()` currently removes everything after the last compaction marker until another Claude init line, so it also removes a later Codex start when no Claude session follows — `apps/dashboard/core/watch.mjs:206`, `.plans/20261223-023554-bootstrap-and-resume-settings-defects.md:128` — the old limit stop can still trigger an unwanted auto-resume. Preserve the later Codex marker while excluding the compact session, and test that sequence.
- [Data and checks] Step 5 assigns `paramsWrites` from the MCP result whenever rules exist. The existing value also records a changed hash, changed answers formatting, or a retired key — `skills/bootstrap-project/scripts/upgrade-run.mjs:899`, `.plans/20261223-023554-bootstrap-and-resume-settings-defects.md:106` — replacing a true value with false can skip the install and checks before an apply that writes `bootstrap.json`. Preserve the existing value with an OR or the existing `!paramsWrites` guard; add an upgrade-run regression test.
- [Resume state] The plan treats `BLOCKED: preflight` as safe for Codex, but `block_preflight()` overwrites the preceding status — `skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:820`, `.plans/20261223-023554-bootstrap-and-resume-settings-defects.md:113` — a preflight failure during a later resume can hide an earlier `FAILED` or `NEEDS DECISION` state. Preserve or recover the prior state, or keep the ambiguous resume on Claude, and test a failed phase followed by a failed preflight.
- [Resume context] A resumed Codex Test prompt is told to inspect the tree, but it is not given the handoff or report to read. The Codex test skill takes its scope from the plan and branch diff, while the pipeline’s resume contract requires the handoff and report for decisions and phase state — `skills/bootstrap-project/templates/modules/codex/dot-codex/skills/pipeline-test/SKILL.md:11`, `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:82`, `.plans/20261223-023554-bootstrap-and-resume-settings-defects.md:124` — the resumed step can proceed without decisions from earlier sessions. Pass the necessary context to the resumed Codex session and test the prompt and handoff handling.

### Non-blocking concerns

- [Verification] The planned fake Codex tests establish routing and prompt text, but cannot establish that Codex correctly continues partially completed work — `.plans/20261223-023554-bootstrap-and-resume-settings-defects.md:181`. Keep this limitation visible in the run report.

### Edge cases the plan should address

- A Claude limit stop followed by `/compact`, then a Codex-only resume that fails before another Claude init.
- An upgrade where the answers hash or layout changes but no MCP field needs importing.
- A failed phase whose status is replaced by a failed resume preflight.
- A handoff containing an earlier decision that affects the resumed Test step.

### Checklist

- [x] Referenced files, functions and types checked
- [ ] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring and registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes cover the blocking cases
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] “How to verify” commands are real, can fail, and have headless allow rules
- [x] Release note step present

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261223-023554-bootstrap-and-resume-settings-defects.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Change the watcher step so a Codex start after an old /compact marker remains visible even when no later Claude init exists. Add a regression test that checks both runLimit() and runLimitStop(). The current compaction filter removes all lines after the marker until another Claude init. (evidence: apps/dashboard/core/watch.mjs:206; .plans/20261223-023554-bootstrap-and-resume-settings-defects.md:128)
2. Preserve the existing true value of paramsWrites when adding the MCP check, using an OR or the existing !paramsWrites guard. Add an upgrade-run regression test where a hash or answers-layout change requires a write but there is no MCP field to import. (evidence: skills/bootstrap-project/scripts/upgrade-run.mjs:899; .plans/20261223-023554-bootstrap-and-resume-settings-defects.md:106)
3. Do not treat BLOCKED: preflight as sufficient evidence that the earlier phase is safe for Codex. Preserve or recover the prior status, or route an ambiguous resume to Claude. Test a failed phase followed by a failed resume preflight and another resume. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:820; .plans/20261223-023554-bootstrap-and-resume-settings-defects.md:113)
4. Give a resumed Codex Test session the handoff and report context needed to follow earlier decisions and phase state, and test the prompt and handoff handling. The current Codex test skill takes its scope from the plan and branch diff, while the pipeline resume contract requires the handoff and report. (evidence: skills/bootstrap-project/templates/modules/codex/dot-codex/skills/pipeline-test/SKILL.md:11; skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:82; .plans/20261223-023554-bootstrap-and-resume-settings-defects.md:124)

SHOULD FIX:
1. Keep the fake Codex harness limitation visible in the run report: it proves routing and prompt text, not the quality of continuation on a partially completed tree. (evidence: .plans/20261223-023554-bootstrap-and-resume-settings-defects.md:181)

ADD THESE EDGE CASES:
- A Claude limit stop, an old /compact marker, and a Codex-only resume that fails before another Claude init.
- An upgrade with a changed answers hash or layout and no MCP field to import.
- A failed phase followed by a failed resume preflight.
- An earlier handoff decision that affects the resumed Test step.

Do not change anything the validation did not flag.
```