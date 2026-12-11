## Plan validation (codex): 20261211-204950-codex-test-implement-steps.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Hook checks] The launcher falls back before running post-edit lint when Codex exits non-zero, times out, or emits a quota message. Codex may already have changed files, and the fallback keeps those changes. The plan therefore skips a required hook check on precisely those changes — [.plans/20261211-204950-codex-test-implement-steps.md:157](/Users/gorantubic/Workspace/claude-config/.plans/20261211-204950-codex-test-implement-steps.md:157), [.plans/20261209-132913-codex-per-step-parent.md:20](/Users/gorantubic/Workspace/claude-config/.plans/20261209-132913-codex-per-step-parent.md:20) — Run lint on changed files after the protected-path check and before every fallback, and carry any lint errors into the Claude handoff. Add a test where Codex changes a file and then fails.
- [Error handling] `mark`, `check`, and `finish` have a documented exit code 2 for bad calls, but the launcher specifies outcomes only for `check` exit 1 and `finish` exits 0 and 1; it gives no failure behavior for `mark`. A failed mark or check can leave the launcher without a valid baseline, yet the plan does not require it to stop — [.plans/20261211-204950-codex-test-implement-steps.md:148](/Users/gorantubic/Workspace/claude-config/.plans/20261211-204950-codex-test-implement-steps.md:148), [.plans/20261211-204950-codex-test-implement-steps.md:157](/Users/gorantubic/Workspace/claude-config/.plans/20261211-204950-codex-test-implement-steps.md:157) — Specify fail-closed handling and diagnosis for every unexpected exit or missing mark, with tests.
- [Verification] The browser-test server command begins with `DASH_PORT` but then places two more assignments before `node`; the available run rule matches `DASH_PORT=* node apps/dashboard/server.mjs*`, and no other listed rule allows the stated command — [.plans/20261211-204950-codex-test-implement-steps.md:213](/Users/gorantubic/Workspace/claude-config/.plans/20261211-204950-codex-test-implement-steps.md:213), [.claude/scripts/auto-pipeline.sh:78](/Users/gorantubic/Workspace/claude-config/.claude/scripts/auto-pipeline.sh:78) — Give an allowed bare command that also sets the required throwaway environment, or add the appropriate run allow rule through the project’s supported configuration.

### Non-blocking concerns

- [Integration] The planned post-edit lint runs after the protected-path check and can itself rewrite files. Consider checking protected paths again after lint so the final tree, rather than only the immediate Codex output, is checked — [.plans/20261211-204950-codex-test-implement-steps.md:157](/Users/gorantubic/Workspace/claude-config/.plans/20261211-204950-codex-test-implement-steps.md:157).
- [Verification] The real Codex CLI’s ability to write its last-message file outside the worktree remains unverified; the plan correctly records a first-run check and fallback — [.plans/20261211-204950-codex-test-implement-steps.md:200](/Users/gorantubic/Workspace/claude-config/.plans/20261211-204950-codex-test-implement-steps.md:200). A real post-upgrade run would prove it.

### Edge cases the plan should address

- A Codex process changes files and then exits non-zero or times out — the retained changes still need hook checks.
- The mark file cannot be written, is missing, or cannot be read during the check — the launcher must not treat an unverified tree as safe.
- Lint itself changes a protected path — the final tree should be checked before the chain continues.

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
Update the plan at .plans/20261211-204950-codex-test-implement-steps.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Run post-edit lint on changed files after the protected-path check and before fallback for a non-zero Codex exit, timeout, or quota message. Carry lint errors into the Claude handoff, and test a Codex process that changes a file before failing. The current order falls back before lint while retaining Codex's changes (evidence: .plans/20261211-204950-codex-test-implement-steps.md:157; .plans/20261209-132913-codex-per-step-parent.md:20).
2. Specify fail-closed behavior and a report diagnosis for a failed mark, a missing or unreadable mark, and unexpected check or finish exit codes. Add tests for these cases; do not continue with an unverified tree (evidence: .plans/20261211-204950-codex-test-implement-steps.md:148,157).
3. Make the browser-test server command match an existing headless allow rule, while preserving the throwaway environment, or add an appropriate rule through the supported project configuration (evidence: .plans/20261211-204950-codex-test-implement-steps.md:213; .claude/scripts/auto-pipeline.sh:78).

SHOULD FIX:
1. Check protected paths again after post-edit lint, because lint can rewrite files (evidence: .plans/20261211-204950-codex-test-implement-steps.md:157).

ADD THESE EDGE CASES:
- Codex changes a file and then exits non-zero or times out.
- The mark cannot be written, is missing, or cannot be read during the check.
- Lint changes a protected path.

Do not change anything the validation did not flag.
```