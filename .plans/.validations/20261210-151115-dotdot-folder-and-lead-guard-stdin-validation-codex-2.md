## Plan validation (codex): 20261210-151115-dotdot-folder-and-lead-guard-stdin.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Security] The proposed reader returns bytes collected before a timeout or read error, and the plan assumes those bytes cannot parse as JSON. A valid JSON prefix can parse before EOF; `leadDecision()` can then allow it, including when the prefix names a non-write tool. This breaks the guard’s fail-closed behavior — [.plans/20261210-151115-dotdot-folder-and-lead-guard-stdin.md:87](/Users/gorantubic/Workspace/claude-config/.plans/20261210-151115-dotdot-folder-and-lead-guard-stdin.md:87), [lead-guard.mjs:29](/Users/gorantubic/Workspace/claude-config/apps/dashboard/lead-guard.mjs:29) — Make the reader report failure unless it reaches EOF, and make the hook deny on timeout or read error. Add a test with a valid JSON prefix followed by a stalled writer.

### Non-blocking concerns

- [Verification] The plan’s non-blocking pipe test depends on Node making fd 0 non-blocking when `process.stdin` is accessed. The plan includes a revert check, but that behavior cannot be verified by reading alone. Run the stated revert check during implementation and report its result — [.plans/20261210-151115-dotdot-folder-and-lead-guard-stdin.md:109](/Users/gorantubic/Workspace/claude-config/.plans/20261210-151115-dotdot-folder-and-lead-guard-stdin.md:109).

### Edge cases the plan should address

- A valid JSON prefix is received, but the writer stays open until timeout or a read error occurs — parsing the prefix must not authorize the hook.
- An outside-root path such as `../other/plan.md` must remain outside while `..cache/plan.md` becomes inside.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile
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
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261210-151115-dotdot-folder-and-lead-guard-stdin.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Change the stdin reader and hook integration so a timeout or read error denies the edit even when the bytes received so far form valid JSON. Return or parse input only after EOF, and add a test with a valid JSON prefix and a stalled writer. Explain this necessary deviation from the reference reader. (evidence: .plans/20261210-151115-dotdot-folder-and-lead-guard-stdin.md:87; apps/dashboard/lead-guard.mjs:29)

SHOULD FIX:
1. Keep the stated revert check for the non-blocking fd test and report its result if the Node version does not reproduce EAGAIN. (evidence: .plans/20261210-151115-dotdot-folder-and-lead-guard-stdin.md:109)

ADD THESE EDGE CASES:
- A valid JSON prefix followed by a stalled writer or read error must result in denial.
- A path such as ../other/plan.md remains outside the root while ..cache/plan.md is inside.

Do not change anything the validation did not flag.
```