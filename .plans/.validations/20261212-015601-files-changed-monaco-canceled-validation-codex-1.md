## Plan validation (codex): 20261212-015601-files-changed-monaco-canceled.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Error handling] The proposed page-wide listeners identify errors only by their name and message, so they also suppress an unrelated `Error` with those values. Step 1 says to retain the guard even if the source is elsewhere. That contradicts the goal that every other error remains visible — [.plans/20261212-015601-files-changed-monaco-canceled.md:9](/Users/gorantubic/Workspace/claude-config/.plans/20261212-015601-files-changed-monaco-canceled.md:9), [.plans/20261212-015601-files-changed-monaco-canceled.md:62](/Users/gorantubic/Workspace/claude-config/.plans/20261212-015601-files-changed-monaco-canceled.md:62), [.plans/20261212-015601-files-changed-monaco-canceled.md:63](/Users/gorantubic/Workspace/claude-config/.plans/20261212-015601-files-changed-monaco-canceled.md:63) — Require a fix that can distinguish the confirmed Monaco cancellation from unrelated errors, and stop for replanning if the source or a reliable distinction cannot be confirmed. Test an unrelated error with the same name and message.
- [Browser test safety] The plan starts a test dashboard and directs browser interaction without checking that the responding server owns the test project roots — [.plans/20261212-015601-files-changed-monaco-canceled.md:62](/Users/gorantubic/Workspace/claude-config/.plans/20261212-015601-files-changed-monaco-canceled.md:62), [.plans/20261212-015601-files-changed-monaco-canceled.md:99](/Users/gorantubic/Workspace/claude-config/.plans/20261212-015601-files-changed-monaco-canceled.md:99), [apps/dashboard/AGENTS.md:28](/Users/gorantubic/Workspace/claude-config/apps/dashboard/AGENTS.md:28) — A stale server could receive clicks intended for the test. Require the `/api/state` ownership check before scripts click or post.
- [Tests] The proposed group-fold test checks only the in-memory toggle and absence of a thrown error, or permits a source check. The existing `ReferenceError` is caught inside the persistence `try`, so folding can appear to work while the saved state is missing — [apps/dashboard/features/pr/monaco.js:420](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/pr/monaco.js:420), [.plans/20261212-015601-files-changed-monaco-canceled.md:79](/Users/gorantubic/Workspace/claude-config/.plans/20261212-015601-files-changed-monaco-canceled.md:79) — Require a behavioral test that verifies the persisted group state and restoration after a reload or reinitialization.

### Non-blocking concerns

- [Accuracy] The plan says the group-fold handler throws a page error, but its bare `closedGroups` reference is inside a `try` with an empty `catch`; the visible defect is failed persistence — [apps/dashboard/features/pr/monaco.js:424](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/pr/monaco.js:424). Correct the goal and old-app comparison.
- [Wiring] A single module-level boolean does not provide the stated “once per window” behavior for two distinct window objects — [.plans/20261212-015601-files-changed-monaco-canceled.md:63](/Users/gorantubic/Workspace/claude-config/.plans/20261212-015601-files-changed-monaco-canceled.md:63). Specify per-window tracking or narrow the contract to one window and test it accordingly.
- [Verification] The actual source, event type and error shape of the reported cancellations were not verified: this review permits reading only. The planned browser investigation can establish them before implementation.

### Edge cases the plan should address

- An unrelated rejection or error with the same `Canceled` name and message — it must remain visible.
- A folded group after page reload — its saved state must be restored.
- Repeated registration and, if supported, registration on two windows — listeners must be installed as specified.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code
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
Update the plan at .plans/20261212-015601-files-changed-monaco-canceled.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Replace the page-wide name-and-message-only suppression with a fix that can distinguish the confirmed Monaco cancellation from unrelated errors. Stop for replanning if the source or a reliable distinction cannot be confirmed. Add a test proving an unrelated error with the same name and message remains visible. (evidence: .plans/20261212-015601-files-changed-monaco-canceled.md:9, .plans/20261212-015601-files-changed-monaco-canceled.md:62, .plans/20261212-015601-files-changed-monaco-canceled.md:63)
2. Require the test dashboard's /api/state project roots to be checked against the test's own folder before any script clicks or posts. (evidence: .plans/20261212-015601-files-changed-monaco-canceled.md:62, apps/dashboard/AGENTS.md:28)
3. Require a behavioral group-fold test that verifies persistence and restoration after reload or reinitialization; the in-memory toggle and a source check do not prove the fix. (evidence: apps/dashboard/features/pr/monaco.js:420, apps/dashboard/features/pr/monaco.js:424, .plans/20261212-015601-files-changed-monaco-canceled.md:79)

SHOULD FIX:
1. Correct the claim that the group-fold error appears as a page error: the existing catch absorbs it, while persistence fails. Update the old-app comparison accordingly. (evidence: apps/dashboard/features/pr/monaco.js:424)
2. Specify per-window listener tracking or narrow the contract to one window, and align the tests with that contract. (evidence: .plans/20261212-015601-files-changed-monaco-canceled.md:63)

ADD THESE EDGE CASES:
- An unrelated rejection or error with the same Canceled name and message remains visible.
- A folded group remains folded after reload.
- Repeated registration and, if supported, registration on two windows install listeners as specified.

Do not change anything the validation did not flag.
```