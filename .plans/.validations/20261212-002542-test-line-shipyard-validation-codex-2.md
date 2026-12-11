## Plan validation (codex): 20261212-002542-test-line-shipyard.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Race condition] `liveOldSlots()` counts every slot for which `lockIsStale()` is false, but that function also returns false when a file disappears during the read. A slot deleted between listing and reading can therefore be reported as live and added to the displayed core use. The predecessor’s `coresInUse()` has the same race. — [plan:155](/Users/gorantubic/Workspace/claude-config/.plans/20261212-002542-test-line-shipyard.md:155), [predecessor check-slot.mjs:303](/Users/gorantubic/Workspace/worktrees/claude-config/20261211-202116-test-line/skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:303), [predecessor check-slot.mjs:480](/Users/gorantubic/Workspace/worktrees/claude-config/20261211-202116-test-line/skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:480) — Require a successful read before counting an old slot, address the same race in `coresInUse()`, and test deletion during the read.
- [Test coverage] The plan calls the real-server checks its endpoint integration coverage but specifies no 404 case. The validation process requires success, validation error, access denial and 404 coverage for each new endpoint. — [plan:204](/Users/gorantubic/Workspace/claude-config/.plans/20261212-002542-test-line-shipyard.md:204), [plan:209](/Users/gorantubic/Workspace/claude-config/.plans/20261212-002542-test-line-shipyard.md:209) — Add real-server checks for a missing route or unsupported method for both endpoint paths.

### Non-blocking concerns

- [Portability] The gate uses `os.cpus().length`, while the setting and wrapper use `os.availableParallelism()` when available. The plan assumes these agree on macOS, but the code does not establish that they agree in every environment. A mismatch can make the gate apply a different default or capped budget from the line. — [plan:161](/Users/gorantubic/Workspace/claude-config/.plans/20261212-002542-test-line-shipyard.md:161), [routes.mjs:316](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/launch/routes.mjs:316) — Use one core-count rule for the real machine, while retaining the load-file test hook.
- [Dependency] Plan 1 is unmerged. Its referenced functions were checked against its current worktree, but their final signatures cannot be verified until it merges. — [plan:32](/Users/gorantubic/Workspace/claude-config/.plans/20261212-002542-test-line-shipyard.md:32) — Keep the existing implementation-time signature check and reconcile any merged changes.
- [Verification] The browser-test account setup describes creating repositories, registry data and ticket files, but does not name executable setup commands. Their headless permissions and failure behavior therefore cannot be verified from the plan. — [plan:240](/Users/gorantubic/Workspace/claude-config/.plans/20261212-002542-test-line-shipyard.md:240) — Specify the permitted setup method and checks.

### Edge cases the plan should address

- An old slot disappears after directory listing but before its contents are read — neither the count nor core use should include it.
- The available parallelism differs from the CPU array length — the setting, wrapper and launch gate should agree on the effective budget.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile — predecessor exports remain subject to merge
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
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run — browser setup is unspecified
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261212-002542-test-line-shipyard.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Require liveOldSlots() to count a slot only after a successful read, fix the same disappearing-file race in coresInUse(), and add a test that removes a slot between listing and reading. lockIsStale() returns false for a missing file, which otherwise counts it as live. (evidence: .plans/20261212-002542-test-line-shipyard.md:155; ../worktrees/claude-config/20261211-202116-test-line/skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:303 and :480)
2. Add real-server 404 coverage for both new endpoint paths, alongside the specified success, validation and access-denial cases. (evidence: .plans/20261212-002542-test-line-shipyard.md:204 and :209)

SHOULD FIX:
1. Use the same real-machine core-count rule for the setting, wrapper and launch gate, while preserving the load-file test hook. (evidence: .plans/20261212-002542-test-line-shipyard.md:161; apps/dashboard/features/launch/routes.mjs:316)
2. Specify the browser-test setup method and its failure checks so its headless permissions can be verified. (evidence: .plans/20261212-002542-test-line-shipyard.md:240)
3. Reconcile plan 1's final merged exports and signatures before implementation; its current worktree is not the final merged contract. (evidence: .plans/20261212-002542-test-line-shipyard.md:32)

ADD THESE EDGE CASES:
- An old slot disappears between listing and reading; neither oldSlots nor used includes it.
- Available parallelism differs from the CPU array length; the setting, wrapper and gate agree on the budget.

Do not change anything the validation did not flag.
```