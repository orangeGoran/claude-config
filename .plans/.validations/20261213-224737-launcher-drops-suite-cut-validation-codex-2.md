## Plan validation (codex): 20261213-224737-launcher-drops-suite-cut.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Tests] Step 8 removes the launch assertion for the suite output files but does not remove the separate cleanup assertion. That assertion requires the exact `rm -f` line that Step 4 deletes — `test/bootstrap-project-fresh-sessions.test.mjs:311`, `.plans/20261213-224737-launcher-drops-suite-cut.md:83` — the scoped test will fail after the planned change. Add removal of the cleanup assertion to Step 8.
- [Verification] The leftover search expects no matches, which makes `grep` exit 1 on success and exit 0 when it finds a leftover — `.plans/20261213-224737-launcher-drops-suite-cut.md:91` and `:131` — the command’s exit status reports the opposite of the desired gate. Replace it with an allowed check that exits 0 for no matches and nonzero for matches or search errors.

### Non-blocking concerns

- [Comments] Step 2 removes suite handling but does not explicitly remove the remaining comment that describes a suite cut’s forward rule — `skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:802` — update that comment to describe only step phases.

### Edge cases the plan should address

- A search error during the leftover check — distinguish it from the expected “no matches” result so an unreadable path cannot pass verification.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261213-224737-launcher-drops-suite-cut.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Add removal of the cleanup assertion that requires the suite-output rm line to Step 8. Step 4 deletes that line, so the retained assertion would fail. (Evidence: test/bootstrap-project-fresh-sessions.test.mjs:311; .plans/20261213-224737-launcher-drops-suite-cut.md:83)
2. Replace the leftover-search verification with a headless-allowed check that exits 0 when there are no matches and nonzero when there are matches or a search error. The current grep exits 1 for the desired no-match result and 0 for a match. (Evidence: .plans/20261213-224737-launcher-drops-suite-cut.md:91 and :131)

SHOULD FIX:
1. Explicitly remove the stale suite-cut forward-rule comment when updating next_fresh_phase(), leaving a comment for step phases only. (Evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:802)

ADD THESE EDGE CASES:
- A leftover-search error must fail the check rather than count as no matches.

Do not change anything the validation did not flag.
```