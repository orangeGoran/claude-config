## Plan validation (codex): 20261216-230014-revert-checks-no-full-suite.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Project rules] The plan changes the `Revert checks:` line but leaves `qualityFields()` unchanged. The dashboard rule requires a change to that parser and its tests whenever this line format changes, including in bootstrap templates — [apps/dashboard/AGENTS.md:45](/Users/gorantubic/Workspace/claude-config/apps/dashboard/AGENTS.md:45), [plan:77](/Users/gorantubic/Workspace/claude-config/.plans/20261216-230014-revert-checks-no-full-suite.md:77) — add the required parser and test changes, including any run-log version change needed for a new field.
- [Verification] The final grep cannot pass as specified: Step 7 requires test assertions containing the literal `sandbox: check slot`, while the verify command searches all of `test` and expects no matches — [plan:79](/Users/gorantubic/Workspace/claude-config/.plans/20261216-230014-revert-checks-no-full-suite.md:79), [plan:115](/Users/gorantubic/Workspace/claude-config/.plans/20261216-230014-revert-checks-no-full-suite.md:115) — scope the search to the rendered template or otherwise make the check exclude its own assertions and distinguish an error from the expected no-match result.
- [Integration] The Codex replacement delegates the skip rule to Claude’s Step 2, but the stated compatibility case includes projects retaining old rendered text. The existing Codex skill reads that project’s `.claude/skills/test-review/SKILL.md`, whose current Step 2 has no skip rule; its baseline instruction also says to run the command before the later full-suite exception — [Codex template:8](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/modules/test-review/dot-codex/skills/test-review/SKILL.md:8), [Codex template:13](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/modules/test-review/dot-codex/skills/test-review/SKILL.md:13), [Claude template:34](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/modules/test-review/dot-claude/skills/test-review/SKILL.md:34) — make the Codex skip and its precedence explicit before command validation or baseline, including when the Claude files are old.
- [Integration] Step 2 places the new skip bullet after the existing uniqueness and production-code checks. A skipped command with a non-unique `find` or a non-production file can therefore become `INVALID` before it is classified `NOT RUN`, contrary to the plan’s stated result for every such command — [Claude template:34](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/modules/test-review/dot-claude/skills/test-review/SKILL.md:34), [plan:74](/Users/gorantubic/Workspace/claude-config/.plans/20261216-230014-revert-checks-no-full-suite.md:74) — define and test classification precedence before the other checks.

### Non-blocking concerns

- [Tests] The proposed compatibility assertion extracts the parser’s regex and tests it separately; it does not exercise `qualityFields()` or report parsing — [plan:92](/Users/gorantubic/Workspace/claude-config/.plans/20261216-230014-revert-checks-no-full-suite.md:92), [ledger.mjs:124](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/insights/ledger.mjs:124) — test the new and old report lines through the existing insights test harness.
- [Discrepancy] The plan says the project has no HTTP API, but the dashboard documents one — [plan:102](/Users/gorantubic/Workspace/claude-config/.plans/20261216-230014-revert-checks-no-full-suite.md:102), [docs/plans-dashboard.md](/Users/gorantubic/Workspace/claude-config/docs/plans-dashboard.md) — state that this change adds or changes no endpoint.

### Edge cases the plan should address

- A `not run:` command with a non-unique find or a non-production file — classification must be deterministic.
- An updated Codex template used with an old Claude skill and old reviewer — neither a baseline nor a revert edit should run for a full-suite command.
- Existing report lines without the fourth count — historical insights must remain readable.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [ ] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261216-230014-revert-checks-no-full-suite.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Add the required qualityFields() and dashboard test changes for the new Revert checks line format, including any run-log version change needed for a new field. (evidence: apps/dashboard/AGENTS.md:45; .plans/20261216-230014-revert-checks-no-full-suite.md:77)
2. Fix the final grep verification so its search excludes the negative test assertions that contain the searched literal, and distinguishes a grep error from the expected no-match result. (evidence: .plans/20261216-230014-revert-checks-no-full-suite.md:79; .plans/20261216-230014-revert-checks-no-full-suite.md:115)
3. Make the Codex rule explicitly skip full-suite and not-run commands before command validation or baseline, even when the rendered Claude skill and reviewer are old. (evidence: skills/bootstrap-project/templates/modules/test-review/dot-codex/skills/test-review/SKILL.md:8; skills/bootstrap-project/templates/modules/test-review/dot-codex/skills/test-review/SKILL.md:13; skills/bootstrap-project/templates/modules/test-review/dot-claude/skills/test-review/SKILL.md:34)
4. Define and test NOT RUN classification before find-uniqueness and production-code checks, so those checks cannot override the stated result. (evidence: skills/bootstrap-project/templates/modules/test-review/dot-claude/skills/test-review/SKILL.md:34; .plans/20261216-230014-revert-checks-no-full-suite.md:74)

SHOULD FIX:
1. Test old and new report lines through the insights report-parsing harness rather than only extracting the regex. (evidence: .plans/20261216-230014-revert-checks-no-full-suite.md:92; apps/dashboard/features/insights/ledger.mjs:124)
2. Replace the claim that the project has no HTTP API with the fact that this change adds or changes no endpoint. (evidence: .plans/20261216-230014-revert-checks-no-full-suite.md:102; docs/plans-dashboard.md)

ADD THESE EDGE CASES:
- A not-run command with a non-unique find or a non-production file.
- An updated Codex template used with an old Claude skill and reviewer.
- Historical report lines without the fourth count.

Do not change anything the validation did not flag.
```