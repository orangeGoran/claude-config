## Plan validation (codex): 20261210-151115-dotdot-folder-and-lead-guard-stdin.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Test harness] The proposed `node -e` child imports `lead-guard.mjs` without a script path in `process.argv[1]`. The module calls `realpathSync(process.argv[1] || '')` during import, so the child throws before it can call `readStdin()` — `apps/dashboard/lead-guard.mjs:41`, `.plans/20261210-151115-dotdot-folder-and-lead-guard-stdin.md:87` — give the child a valid script argument or update the entry-point guard so this import is safe, and retain the non-blocking regression check.
- [Tests for logic changes] The plan specifies only individual test files; it does not require the full `npm test` run mandated for logic changes — `AGENTS.md:14`, `AGENTS.md:98`, `.plans/20261210-151115-dotdot-folder-and-lead-guard-stdin.md:108` — add the full test command through the check slot after the scoped tests.
- [Verification] Both `grep` commands are expected to print nothing, but `grep` exits 1 when it finds no match and exits 0 when it finds the unwanted code — `.plans/20261210-151115-dotdot-folder-and-lead-guard-stdin.md:114` — replace them with permitted checks whose exit status is zero for the desired result and nonzero for a match or a read error.

### Non-blocking concerns

- [Reference availability] The copied implementation is on the cited remote-tracking branch, while the plan does not require PR #122 to be merged first — `.plans/20261210-151115-dotdot-folder-and-lead-guard-stdin.md:20` — specify how the run obtains the reference if that branch is unavailable.
- [Regression coverage] The fallback permits the non-blocking test to become only a late-writer test, which may pass with the original blocking read — `.plans/20261210-151115-dotdot-folder-and-lead-guard-stdin.md:87` — specify another deterministic EAGAIN harness or report the regression as unverified.

### Edge cases the plan should address

- A non-blocking input that remains incomplete through the retry limit — confirm the hook still denies rather than allowing an unchecked edit.
- A genuinely outside path beginning with `../` — retain a test that confirms it still receives no push state.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261210-151115-dotdot-folder-and-lead-guard-stdin.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Fix the non-blocking test child so importing lead-guard.mjs succeeds: give it a valid script argument or update the module's entry-point guard, while retaining the non-blocking regression check. The proposed node -e child has no script path in process.argv[1], and the current guard calls realpathSync on an empty string. (evidence: apps/dashboard/lead-guard.mjs:41; .plans/20261210-151115-dotdot-folder-and-lead-guard-stdin.md:87)
2. Add the full npm test run through the check slot after the scoped tests. (evidence: AGENTS.md:14; AGENTS.md:98; .plans/20261210-151115-dotdot-folder-and-lead-guard-stdin.md:108)
3. Replace the two negative grep checks with permitted checks that exit zero for the desired absence and nonzero for a match or a read error. (evidence: .plans/20261210-151115-dotdot-folder-and-lead-guard-stdin.md:114)

SHOULD FIX:
1. Specify how the run obtains the readStdin reference if the cited remote-tracking branch is unavailable. (evidence: .plans/20261210-151115-dotdot-folder-and-lead-guard-stdin.md:20)
2. Specify a deterministic alternative EAGAIN harness, or report the regression as unverified, if accessing process.stdin does not make the child descriptor non-blocking. (evidence: .plans/20261210-151115-dotdot-folder-and-lead-guard-stdin.md:87)

ADD THESE EDGE CASES:
- A non-blocking input remains incomplete through the retry limit: confirm the hook denies the edit.
- A genuinely outside path beginning with ../ still receives no push state.

Do not change anything the validation did not flag.
```