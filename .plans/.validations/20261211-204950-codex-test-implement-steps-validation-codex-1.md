## Plan validation (codex): 20261211-204950-codex-test-implement-steps.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Preflight] The plan assumes the launcher performs the whole Claude preflight before Codex implement, but it does not perform the configured service checks. Those checks can block a run before implementation; starting Codex first bypasses them — `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:64`, `skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:1441` — add equivalent service checks and blocking behavior before the first Codex session, with tests.
- [Result validation] `finish` accepts any output containing a `## Result:` line unless it matches the named failure form; it does not require `## Result: done` or the required phase sections. A malformed or truncated response can therefore mark an incomplete phase complete and advance the chain — `.plans/20261211-204950-codex-test-implement-steps.md:147` — validate the complete result contract and fall back without writing on malformed or incomplete output.
- [Verification] The final `grep -c` exits with status 1 when it finds zero matches, the desired result, and exits 0 when it finds a forbidden match. It also checks the Node helper while the watchdog that stops Codex is planned in the shell launcher — `.plans/20261211-204950-codex-test-implement-steps.md:152`, `.plans/20261211-204950-codex-test-implement-steps.md:222` — replace it with an allowed check whose exit status fails on a forbidden stop-by-name command in the launcher.
- [Tests for logic changes] The new helper’s behavioral selftest is outside the files selected by `npm test`, and the planned root test does not run it. The full suite therefore does not exercise that logic — `package.json:8`, `.plans/20261211-204950-codex-test-implement-steps.md:148`, `.plans/20261211-204950-codex-test-implement-steps.md:172` — have a root test run the rendered helper’s selftest, following the existing suite-mark pattern in `test/bootstrap-project-pipeline-skill.test.mjs:192`.
- [Browser test safety] The browser test directs a save to a test dashboard but does not require the identity check before interaction. Dashboard rules require proving that the server’s project roots belong to the test folder before a script clicks or posts — `.plans/20261211-204950-codex-test-implement-steps.md:204`, `apps/dashboard/AGENTS.md:20` — add that check before the save.

### Non-blocking concerns

- [Integration] The real CLI’s output-file behavior and process-list visibility remain unverified; the plan records them as open items. A first real run after upgrade is needed to prove both — `.plans/20261211-204950-codex-test-implement-steps.md:191`.

### Edge cases the plan should address

- A result contains `## Result: done` but omits Steps, Test runs, or open questions — it must not advance the chain.
- A configured service is down before Codex implement — the run must block before it changes the worktree.
- A stale process occupies the browser-test port — verify the dashboard identity before saving.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [ ] Never stop processes by name respected
- [ ] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261211-204950-codex-test-implement-steps.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Add the configured service checks before the first Codex implement session, preserving the existing BLOCKED behavior when a service is down, and test that Codex does not start. (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:64; skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:1441)
2. Require an exact successful result and all required phase-specific result sections before finish writes a status or cut; fall back without writes on malformed or incomplete output, and test those cases. (evidence: .plans/20261211-204950-codex-test-implement-steps.md:147)
3. Replace the final grep with an allowed check that exits nonzero when a forbidden stop-by-name command appears in the launcher, where the watchdog is implemented. (evidence: .plans/20261211-204950-codex-test-implement-steps.md:152; .plans/20261211-204950-codex-test-implement-steps.md:222)
4. Make a root test run the rendered codex-step selftest so npm test exercises its behavior, following the suite-mark pattern. (evidence: package.json:8; test/bootstrap-project-pipeline-skill.test.mjs:192; .plans/20261211-204950-codex-test-implement-steps.md:172)
5. Require the browser test to verify that every project root in /api/state belongs to its test folder before clicking or posting. (evidence: apps/dashboard/AGENTS.md:20; .plans/20261211-204950-codex-test-implement-steps.md:204)

SHOULD FIX:
1. Keep the real CLI output-file and process-list checks as explicit open items for the first real run after upgrade. (evidence: .plans/20261211-204950-codex-test-implement-steps.md:191)

ADD THESE EDGE CASES:
- A successful result heading with missing required phase sections must not advance the chain.
- A configured service is down before Codex implement starts.
- A stale process occupies the browser-test port.

Do not change anything the validation did not flag.
```