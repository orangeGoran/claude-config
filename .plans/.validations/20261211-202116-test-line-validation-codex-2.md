## Plan validation (codex): 20261211-202116-test-line.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Retry and concurrency] A `one` call with more than 20 arguments can start some parts while others wait, but the wait limit returns exit 75, deletes its tickets and says no test ran. Retrying the whole command can repeat tests, and deleting a running ticket can release its cores while its child still runs. — `.plans/20261211-202116-test-line.md:32–33`, `.plans/20261211-202116-test-line.md:113–114` — Define timeout and cleanup around whether any part has started; keep running tickets until their process groups end, and test a timeout after one part starts.
- [Retry] The plan tells the caller to rerun an exit-75 command in the background, but gives foreground and background invocations the same 540-second limit. A background retry can therefore time out again. — `.plans/20261211-202116-test-line.md:33`, `.plans/20261211-202116-test-line.md:117` — Define how a background retry disables or extends the limit, including an allowed command or explicit interface, and test it.
- [Arguments] Splitting every 20 extra arguments can separate runner options from their values and omit options from later parts. The existing scoped gate passes all test files in one call, while `testScoped` is a generic project command. — `.plans/20261211-202116-test-line.md:32`, `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/unit-suite.md:21` — Specify a safe argument contract and splitting method that preserves options for every part, with tests for options and their values.
- [Queue recovery] `enqueue` writes tickets before advancing `line.seq`. If the wrapper dies between those writes, a later enqueue can reuse an existing ticket number; the plan defines no recovery for that interruption. — `.plans/20261211-202116-test-line.md:113` — Make sequence allocation crash-safe and test interruption at that boundary.
- [Budget change] The plan promises that tickets together hold at most the current budget, but a budget can drop while running tickets already hold more than the new value. The proposed start rule cannot reduce those allocations. — `.plans/20261211-202116-test-line.md:9`, `.plans/20261211-202116-test-line.md:26–27` — Define the invariant during a budget decrease and test active tickets across that change.

### Non-blocking concerns

- [Verification] The plan lists focused tests and changelog validation, but no full `npm test` run for its script and render logic changes. — `.plans/20261211-202116-test-line.md:45`, `AGENTS.md` Hard rules — Add the repository’s full-test command to verification.
- [Scope] The plan defers this repository’s generated `.claude/` copies and command rows to an owner upgrade, so the new line will not govern this repository’s runs immediately after the PR. — `.plans/20261211-202116-test-line.md:124`, `AGENTS.md:91–92` — Keep that limitation explicit in the release and review material.

### Edge cases the plan should address

- A signal or pool error after one part starts and another waits — running groups must be drained before their tickets are released.
- A wrapper dies after writing tickets but before updating the counter — later runs must recover without duplicate numbers or a blocked queue.
- A budget decreases below the cores already allocated — existing children cannot immediately honor the lower limit.
- A multi-part `one` call includes runner flags and option values — every part must receive the intended command arguments.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261211-202116-test-line.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Define timeout and cleanup for a multi-part `one` run after any part has started. Do not report that no test ran or release a running ticket before its process group ends. Add a test for a later part timing out after an earlier part starts. (evidence: .plans/20261211-202116-test-line.md:32–33, .plans/20261211-202116-test-line.md:113–114)
2. Define how an exit-75 retry in the background avoids the same 540-second limit, including its command or interface, and test it. (evidence: .plans/20261211-202116-test-line.md:33, .plans/20261211-202116-test-line.md:117)
3. Define a safe argument contract and splitting method for multi-part `one` runs that preserves runner options and their values for every part; add tests. (evidence: .plans/20261211-202116-test-line.md:32, skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/unit-suite.md:21)
4. Make ticket sequence allocation recover safely if a wrapper dies after writing tickets but before advancing `line.seq`, and test that interruption. (evidence: .plans/20261211-202116-test-line.md:113)
5. Define the core-budget invariant when the budget drops below allocations already held by running tickets, and test that case. (evidence: .plans/20261211-202116-test-line.md:9, .plans/20261211-202116-test-line.md:26–27)

SHOULD FIX:
1. Add the repository’s full-test command to verification for the script and render logic changes. (evidence: .plans/20261211-202116-test-line.md:45, AGENTS.md Hard rules)
2. Keep the deferred upgrade of this repository’s generated `.claude/` copies and command rows explicit in the release and review material. (evidence: .plans/20261211-202116-test-line.md:124, AGENTS.md:91–92)

ADD THESE EDGE CASES:
- A signal or pool error after one part starts and another waits.
- A wrapper dies between ticket creation and the counter update.
- The budget drops below the cores already allocated to running tickets.
- A multi-part `one` call contains runner flags and option values.

Do not change anything the validation did not flag.
```