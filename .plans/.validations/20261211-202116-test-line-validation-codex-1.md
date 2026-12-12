## Plan validation (codex): 20261211-202116-test-line.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Queue safety] Each process may use a different `CHECK_SLOT_BUDGET`, while `startHead()` uses the caller’s budget to admit any waiting ticket. A process using a higher override can therefore admit work beyond the budget used by another process. Lowering `budget.json` can also leave a head ticket whose fixed need exceeds the new budget, blocking the line indefinitely. — [.plans/20261211-202116-test-line.md:24](/Users/gorantubic/Workspace/claude-config/.plans/20261211-202116-test-line.md:24), [.plans/20261211-202116-test-line.md:93](/Users/gorantubic/Workspace/claude-config/.plans/20261211-202116-test-line.md:93) — Define one shared effective budget and how waiting tickets adapt when it changes; test conflicting overrides and a budget decrease.
- [Queue ordering] Filename order does not reliably give part order: unpadded part numbers sort `10` before `2`, and independently generated timestamps and PID tie-breaks do not establish atomic arrival order across concurrent enqueues. — [.plans/20261211-202116-test-line.md:47](/Users/gorantubic/Workspace/claude-config/.plans/20261211-202116-test-line.md:47), [.plans/20261211-202116-test-line.md:94](/Users/gorantubic/Workspace/claude-config/.plans/20261211-202116-test-line.md:94) — Assign an ordered sequence under the line lock, including the batch’s part order, and test simultaneous arrivals and at least 12 parts.
- [Compatibility] Existing projects use `slot-*.lock`, while the new line counts only `ticket-*.lock`. Projects upgrade separately, so old and new wrappers can run concurrently without counting each other, exceeding the intended machine-wide budget. — [check-slot.mjs:38](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:38), [.plans/20261211-202116-test-line.md:93](/Users/gorantubic/Workspace/claude-config/.plans/20261211-202116-test-line.md:93) — Specify and test a safe transition between old and new wrappers, or explicitly obtain an owner decision on a coordinated upgrade.
- [Test coverage] The proposed full-suite command omits `apps/dashboard/features/*/*.test.mjs`, which the current `npm test` includes. Following the upgrade instructions would silently remove those tests from the full gate. — [.plans/20261211-202116-test-line.md:103](/Users/gorantubic/Workspace/claude-config/.plans/20261211-202116-test-line.md:103), [package.json:9](/Users/gorantubic/Workspace/claude-config/package.json:9) — Preserve all current test globs in the proposed command.
- [Registration] Adding `one` to `SLOT_KEYS` also makes `pipeline.shards.one` pass the existing suite-key check, although the plan specifies automatic splitting of `one` arguments rather than a configurable shard count. — [render.mjs:192](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/scripts/render.mjs:192), [render.mjs:206](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/scripts/render.mjs:206) — Separate command validation keys from allowed shard suites and test that `pipeline.shards.one` is rejected.
- [Verification] The planned `grep` searches for the literal `check-slot.mjs one`, but the specified render implementation constructs that text through `${slotSuite[k]}`. The check can fail even when the implementation is correct. — [.plans/20261211-202116-test-line.md:96](/Users/gorantubic/Workspace/claude-config/.plans/20261211-202116-test-line.md:96), [render.mjs:684](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/scripts/render.mjs:684) — Replace it with a permitted, failing-on-error check of the rendered row, such as the planned render test.
- [Budget guarantee] Commands without a `<workers>` mark retain their existing behavior, so the wrapper cannot enforce that their actual worker use stays within their ticket’s need. Pool-error and CI bypasses also run outside the line. The plan nevertheless states that all machine test runs stay within the budget. — [.plans/20261211-202116-test-line.md:29](/Users/gorantubic/Workspace/claude-config/.plans/20261211-202116-test-line.md:29), [.plans/20261211-202116-test-line.md:37](/Users/gorantubic/Workspace/claude-config/.plans/20261211-202116-test-line.md:37) — Define enforceable behavior for unsupported commands and pool errors, and make the stated guarantee and release note match the actual scope.

### Non-blocking concerns

- [Documentation] The plan updates the check-slots section but leaves the separate configuration descriptions of `testScoped` and `pipeline.shards` describing the old behavior. — [contracts.md:202](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/references/contracts.md:202), [contracts.md:243](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/references/contracts.md:243) — Update those entries as part of the same change.
- [Output contract] The example promises a started/in-line summary that is absent from the message contract and implementation steps. — [.plans/20261211-202116-test-line.md:13](/Users/gorantubic/Workspace/claude-config/.plans/20261211-202116-test-line.md:13), [.plans/20261211-202116-test-line.md:46](/Users/gorantubic/Workspace/claude-config/.plans/20261211-202116-test-line.md:46) — Align the example and the specified messages.

### Edge cases the plan should address

- A wrapper exits or fails after enqueuing only part of its batch — remaining tickets must not hold or block the line.
- A ticket is marked running by another wrapper just as its owner receives a signal — the ticket and any child process group need one clear cleanup owner.
- `one` receives no file arguments or arguments that are runner options — define whether to reject the call and how worker need is determined.
- An existing `testScoped` command already contains a quoted `<file>` marker — define substitution without breaking shell quoting or argument boundaries.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [ ] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261211-202116-test-line.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Define one shared effective budget for all queue participants and a safe policy for waiting tickets when the budget decreases. Add tests for conflicting environment overrides and a decrease below a waiting ticket’s need. (evidence: .plans/20261211-202116-test-line.md:24, .plans/20261211-202116-test-line.md:93)
2. Assign queue order atomically under the line lock, preserving numerical part order within a batch. Test simultaneous arrivals and at least 12 parts. (evidence: .plans/20261211-202116-test-line.md:47, .plans/20261211-202116-test-line.md:94)
3. Specify and test a safe transition between old slot-based wrappers and new ticket-based wrappers, or ask the owner to decide on a coordinated upgrade. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:38, .plans/20261211-202116-test-line.md:93)
4. Preserve apps/dashboard/features/*/*.test.mjs in the proposed full-suite command. (evidence: .plans/20261211-202116-test-line.md:103, package.json:9)
5. Separate the command validation keys from the allowed pipeline.shards suites, and test that pipeline.shards.one is rejected. (evidence: skills/bootstrap-project/scripts/render.mjs:192, skills/bootstrap-project/scripts/render.mjs:206)
6. Replace the literal grep for “check-slot.mjs one” with a permitted check that can fail on an incorrect rendered row and pass with the specified interpolated implementation. (evidence: .plans/20261211-202116-test-line.md:96, skills/bootstrap-project/scripts/render.mjs:684)
7. Define enforceable behavior for commands without worker controls and for pool errors, and make the budget guarantee and release note match the actual scope, including CI and nested bypasses. (evidence: .plans/20261211-202116-test-line.md:29, .plans/20261211-202116-test-line.md:37)

SHOULD FIX:
1. Update the separate testScoped and pipeline.shards configuration descriptions to match the new behavior. (evidence: skills/bootstrap-project/references/contracts.md:202, skills/bootstrap-project/references/contracts.md:243)
2. Align the example’s started/in-line summary with the message contract and implementation steps. (evidence: .plans/20261211-202116-test-line.md:13, .plans/20261211-202116-test-line.md:46)

ADD THESE EDGE CASES:
- Cleanup after partial batch enqueue or setup failure.
- A signal racing with another wrapper marking a ticket running.
- A one call without file arguments or with runner options among the arguments.
- A testScoped command with an already quoted <file> marker.

Do not change anything the validation did not flag.
```