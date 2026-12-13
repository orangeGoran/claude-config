## Plan validation (codex): 20261213-231135-test-workers-coordinator.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Integration] The worker does not initialize submodules before running a suite. The existing branch-suite setup runs `git submodule update --init --recursive` when `.gitmodules` exists, but the worker proceeds from worktree creation to the test command. A project with submodules can therefore produce a false failure or test incomplete code — [branch-suite.mjs:303](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/test-line/branch-suite.mjs:303), [plan:147](/Users/gorantubic/Workspace/claude-config/.plans/20261213-231135-test-workers-coordinator.md:147) — add equivalent submodule setup, or refuse such jobs until it is supported, and test the behavior.
- [Security] The worker validates the address returned by `dns.lookup()` and then makes a separate `fetch()` by hostname. The connection can resolve the hostname again to a different address, allowing the bearer token to reach an address that did not pass the Tailscale or loopback check — [plan:146](/Users/gorantubic/Workspace/claude-config/.plans/20261213-231135-test-workers-coordinator.md:146) — bind the connection to a validated address while preserving the intended Host header, or restrict HTTP URLs to validated literal addresses; add a test for a changing DNS answer.
- [Reliability] The worker sends `/worker/done` once and then removes the job worktree, with no specified retry or acknowledgement recovery. If the result request or its response is lost, the coordinator eventually marks the job lost and the wrapper runs it locally again even if the coordinator accepted the result — [plan:142](/Users/gorantubic/Workspace/claude-config/.plans/20261213-231135-test-workers-coordinator.md:142), [plan:147](/Users/gorantubic/Workspace/claude-config/.plans/20261213-231135-test-workers-coordinator.md:147) — define idempotent result submission and bounded retry or acknowledgement behavior, including the case where the first response is lost.
- [Integration] The worker’s startup cleanup deletes every folder under its shared jobs directory without establishing that another worker process is not using it. Starting a second worker with the same default home can remove a live job’s worktree — [plan:146](/Users/gorantubic/Workspace/claude-config/.plans/20261213-231135-test-workers-coordinator.md:146) — define exclusive ownership of the worker home or safe per-process recovery, and test concurrent starts.

### Non-blocking concerns

- [Configuration] The plan says the main dashboard is loopback-only, but the existing server binds `0.0.0.0` for ports below 1024 — [server.mjs:181](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:181), [plan:36](/Users/gorantubic/Workspace/claude-config/.plans/20261213-231135-test-workers-coordinator.md:36) — correct the description and account for the existing access checks.
- [Verification] The actual two-computer run and Tailscale behavior cannot be verified by this read-only review. The plan assigns that check to the owner’s first try — [plan:171](/Users/gorantubic/Workspace/claude-config/.plans/20261213-231135-test-workers-coordinator.md:171) — record its result when performed.

### Edge cases the plan should address

- A worker loses the response to a successful result submission — it needs to distinguish an accepted result from a job that must be retried.
- Two workers start with the same home while one has active jobs — cleanup must not remove another process’s worktree.
- A checked-out commit contains nested submodules — the worker must initialize them or refuse the job.
- DNS changes between URL validation and connection — the token must remain confined to a validated destination.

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
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261213-231135-test-workers-coordinator.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Add submodule initialization equivalent to the branch-suite setup, or refuse jobs containing submodules until it is supported; add tests. (evidence: apps/dashboard/features/test-line/branch-suite.mjs:303; .plans/20261213-231135-test-workers-coordinator.md:147)
2. Bind HTTP connections to an address that passed the Tailscale or loopback validation, or restrict HTTP URLs to validated literal addresses; test a changing DNS answer so the bearer token cannot reach an unvalidated address. (evidence: .plans/20261213-231135-test-workers-coordinator.md:146)
3. Specify idempotent result submission and bounded retry or acknowledgement behavior, including a lost response after successful submission; add tests. (evidence: .plans/20261213-231135-test-workers-coordinator.md:142 and :147)
4. Give the worker home exclusive ownership or implement safe per-process recovery so startup cleanup cannot remove another worker’s active job; test concurrent starts. (evidence: .plans/20261213-231135-test-workers-coordinator.md:146)

SHOULD FIX:
1. Correct the statement that the main dashboard always binds loopback and account for its existing access checks. (evidence: apps/dashboard/server.mjs:181; .plans/20261213-231135-test-workers-coordinator.md:36)
2. Record the result of the owner’s two-computer Tailscale try when it is performed. (evidence: .plans/20261213-231135-test-workers-coordinator.md:171)

ADD THESE EDGE CASES:
- A successful result submission whose response is lost.
- Two workers using the same home while one has active jobs.
- A commit with nested submodules.
- DNS changes between URL validation and connection.

Do not change anything the validation did not flag.
```