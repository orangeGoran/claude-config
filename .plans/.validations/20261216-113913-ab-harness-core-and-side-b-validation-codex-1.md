## Plan validation (codex): 20261216-113913-ab-harness-core-and-side-b.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Quota] A successful HTTP response with empty, missing or stale Claude windows is treated as permission to run. The dashboard can return `windows: []`, and `quotaHold()` returns no hold for missing or stale windows — [usage.mjs:43](apps/dashboard/routes/usage.mjs:43), [launch-gate.mjs:33](apps/dashboard/core/launch-gate.mjs:33), [plan:87](.plans/20261216-113913-ab-harness-core-and-side-b.md:87) — the harness can start without the quota reading required by the parent plan. Validate the response and require usable, fresh readings before starting or continuing; test empty, malformed and stale responses.

- [Isolation] The child inherits all of `process.env`, while the deny list only restricts selected tool calls — [plan:114](.plans/20261216-113913-ab-harness-core-and-side-b.md:114), [plan:117](.plans/20261216-113913-ab-harness-core-and-side-b.md:117) — credentials and configuration supplied through environment variables can reach the session, and unrestricted Bash can read paths or use network clients outside the listed commands. The stated isolation and protection of the main checkout and hidden tests therefore do not follow from the design. Define and test an environment allowlist and an enforceable isolation boundary, or obtain an owner decision that explicitly accepts the remaining exposure.

- [Plan leak] `planLeaks()` derives the validation glob from the old path’s basename without specifying removal of `.md` — [plan:92](.plans/20261216-113913-ab-harness-core-and-side-b.md:92), [plan:130](.plans/20261216-113913-ab-harness-core-and-side-b.md:130) — the described basename of `.plans/x.md` is `x.md`, but the intended glob is `x-*`; validation reports can remain in the base tree and reveal the solution. Specify how to remove the extension and test that matching validation files are absent from the sandbox commit.

- [Recovery] `prepare()` creates the ticket directory before archive, git, hidden-file and ticket metadata operations, while a later prepare refuses any existing directory and cleanup refuses one without `ticket.json` — [plan:93](.plans/20261216-113913-ab-harness-core-and-side-b.md:93), [plan:97](.plans/20261216-113913-ab-harness-core-and-side-b.md:97) — an interrupted or failed prepare can leave a sandbox that neither command can recover. Make preparation transactional or safely remove its own incomplete directory on failure, and test failure and retry.

### Non-blocking concerns

- [Verification] The changelog rules require `node .claude/scripts/changelog-validate.mjs --base origin/main`, but the verification section omits it — [changelog.d/AGENTS.md:7](changelog.d/AGENTS.md:7), [plan:151](.plans/20261216-113913-ab-harness-core-and-side-b.md:151). Add the check.
- [Metrics] A command beginning with a listed read-only command can contain a subsequent write, such as `ls && npm test`, yet the prefix rule counts it as read-only — [plan:102](.plans/20261216-113913-ab-harness-core-and-side-b.md:102). Define how compound commands are counted and add a test.
- [Verification limit] The real Claude login, permission behavior and candidate PR facts were not verified: the skill limits this review to repository reads. The plan reserves the real isolation check for the owner’s run — [plan:141](.plans/20261216-113913-ab-harness-core-and-side-b.md:141).

### Edge cases the plan should address

- A run fails to spawn or exits before a result line — record a failed status and usable metrics without leaving timers or processes behind.
- Two `run-b` or `prepare` commands start for the same ticket and run number — prevent collisions and partial worktrees.
- Cleanup is requested while a run is active — prevent deletion of a live worktree.
- A PR moves a plan with substantial edits, so Git does not detect the rename — do not silently retain the solution plan.
- A pool ticket root shares only a string prefix with the sandbox path — use path-aware containment when counting tickets.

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
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261216-113913-ab-harness-core-and-side-b.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Require valid, fresh quota readings before starting or continuing a run, and test empty, malformed and stale responses. The dashboard can return empty windows and quotaHold ignores missing or stale windows (evidence: apps/dashboard/routes/usage.mjs:43, apps/dashboard/core/launch-gate.mjs:33, .plans/20261216-113913-ab-harness-core-and-side-b.md:87).
2. Define and test an environment allowlist and an enforceable isolation boundary for side B, or ask the owner to accept the remaining exposure. The child currently inherits process.env and unrestricted Bash can bypass the listed path and network restrictions (evidence: .plans/20261216-113913-ab-harness-core-and-side-b.md:114, .plans/20261216-113913-ab-harness-core-and-side-b.md:117).
3. Specify removal of the .md extension when deriving the validation-report glob, and test that matching reports are absent from the sandbox commit (evidence: .plans/20261216-113913-ab-harness-core-and-side-b.md:92, .plans/20261216-113913-ab-harness-core-and-side-b.md:130).
4. Make prepare transactional or safely remove its own incomplete directory on failure; test interruption or failure followed by retry. An incomplete directory currently blocks both prepare and cleanup (evidence: .plans/20261216-113913-ab-harness-core-and-side-b.md:93, .plans/20261216-113913-ab-harness-core-and-side-b.md:97).

SHOULD FIX:
1. Add the required changelog validation command to verification (evidence: changelog.d/AGENTS.md:7, .plans/20261216-113913-ab-harness-core-and-side-b.md:151).
2. Define how compound Bash commands are counted and test a command that starts read-only but later writes (evidence: .plans/20261216-113913-ab-harness-core-and-side-b.md:102).

ADD THESE EDGE CASES:
- Spawn failure or exit without a result line, including timer and process cleanup.
- Concurrent prepare or run-b commands for the same ticket and run number.
- Cleanup while a run is active.
- A substantially edited plan move that Git does not detect as a rename.
- A test-line ticket root that shares only a string prefix with the sandbox path.

Do not change anything the validation did not flag.
```