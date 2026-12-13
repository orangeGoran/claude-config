## Plan validation (codex): 20261213-231135-test-workers-coordinator.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Wiring] `testWorkersRoutes(ctx, { book, start = startWorkerPort })` requires a second argument, but feature registration calls every builder with only `ctx`. The proposed feature will throw during dashboard startup. — [plan:131](/Users/gorantubic/Workspace/claude-config/.plans/20261213-231135-test-workers-coordinator.md:131), [features/index.mjs:49](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/index.mjs:49) — Default the options object and construct a production book when one is not injected; test feature construction through `featureRoutes()`.
- [Recovery] The plan exits the polling loop when no part is waiting, then waits for remote promises. If the last remote job becomes lost, the loop that must enqueue it has already ended, so the part cannot reliably return to the local line. — [plan:128](/Users/gorantubic/Workspace/claude-config/.plans/20261213-231135-test-workers-coordinator.md:128), [check-slot.mjs:1139](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:1139) — Keep the scheduler active until every part has completed, and test loss when all parts are remote.
- [Duplicate execution] An offer can be accepted while its response is lost or times out: the wrapper treats that as no offer and keeps its ticket, while the worker may already run the job. A ticket can also become runnable locally while the offer is in flight. — [plan:125](/Users/gorantubic/Workspace/claude-config/.plans/20261213-231135-test-workers-coordinator.md:125), [plan:127](/Users/gorantubic/Workspace/claude-config/.plans/20261213-231135-test-workers-coordinator.md:127), [check-slot.mjs:1121](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:1121) — Specify an idempotent reservation and acknowledgement protocol, including an atomic transition from the local ticket, timeout reconciliation, and cancellation; test lost responses and concurrent local admission.
- [Worker capacity] The worker immediately polls again after starting a job, but its free-core reading can occur before the child acquires a ticket. The coordinator can assign several jobs against the same free capacity. — [plan:134](/Users/gorantubic/Workspace/claude-config/.plans/20261213-231135-test-workers-coordinator.md:134), [check-slot.mjs:1029](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:1029) — Reserve capacity before the next poll and reconcile it with the worker’s test line; test simultaneous assignments and startup failures.
- [Install contract] The worker checks `stack.commands.install`, but the repository’s bootstrap contract uses `stack.installCmd`. Projects that require installation can therefore run without it. — [plan:135](/Users/gorantubic/Workspace/claude-config/.plans/20261213-231135-test-workers-coordinator.md:135), [upgrade-run.mjs:692](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/scripts/upgrade-run.mjs:692) — Check `stack.installCmd` and test a fixture using that field.
- [Commit eligibility] `git branch -r --contains HEAD` accepts a branch from any remote, although the worker fetches only `origin`. A commit present only on another remote can be offered and then fail on the worker. — [plan:125](/Users/gorantubic/Workspace/claude-config/.plans/20261213-231135-test-workers-coordinator.md:125), [plan:135](/Users/gorantubic/Workspace/claude-config/.plans/20261213-231135-test-workers-coordinator.md:135) — Restrict the check to origin branches and test a commit present only on another remote.
- [Secrets] The plan sends the raw Git origin to the coordinator and worker and permits it in git commands without specifying credential removal or rejection. Git URLs can contain credentials, which could reach requests, process arguments or output. — [plan:125](/Users/gorantubic/Workspace/claude-config/.plans/20261213-231135-test-workers-coordinator.md:125), [plan:135](/Users/gorantubic/Workspace/claude-config/.plans/20261213-231135-test-workers-coordinator.md:135) — Reject credential-bearing origins before transmission and specify fixed, redacted error output; test credential-bearing URLs.

### Non-blocking concerns

- [Reference] `PORT` is already in the server context, so the planned addition is unnecessary. — [server.mjs:525](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:525) — Correct the affected-files and wiring descriptions.
- [Output] The coordinator keeps only the last 4 MB of output, whereas a local run retains its full output. This can hide early failures. — [plan:129](/Users/gorantubic/Workspace/claude-config/.plans/20261213-231135-test-workers-coordinator.md:129) — Make truncation explicit in the returned output and documentation.
- [Verification] The real two-computer and Tailscale behavior is not verified by this review or the automated harness. — [plan:160](/Users/gorantubic/Workspace/claude-config/.plans/20261213-231135-test-workers-coordinator.md:160) — Keep the documented owner-run check after merge.

### Edge cases the plan should address

- A worker receives cancellation or loses its lease while its child is still running — define how it stops the process group and prevents a late result from replacing a newer attempt.
- The coordinator or worker restarts during an accepted job — define ownership and cleanup of the job worktree and remote marker.
- A job’s commit predates the upgraded wrapper or lacks the requested shard configuration — define a clear failure or local fallback.
- Multiple jobs use the same warm clone concurrently — serialize clone, fetch and worktree operations where needed.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [ ] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [ ] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261213-231135-test-workers-coordinator.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Default the testWorkersRoutes options object and construct a production book when none is injected; test construction through featureRoutes(), which passes only ctx. (evidence: .plans/20261213-231135-test-workers-coordinator.md:131, apps/dashboard/features/index.mjs:49)
2. Keep the scheduler active until every part has completed so an all-remote run can re-enqueue a lost part; add a test for that case. (evidence: .plans/20261213-231135-test-workers-coordinator.md:128, skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:1139)
3. Specify an idempotent reservation and acknowledgement protocol that atomically transfers ownership from the local ticket, reconciles offer timeouts, and cancels abandoned jobs; test a lost response and concurrent local admission. (evidence: .plans/20261213-231135-test-workers-coordinator.md:125, .plans/20261213-231135-test-workers-coordinator.md:127, skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:1121)
4. Reserve worker capacity before polling again and reconcile it with the worker’s test line; test simultaneous assignments and child startup failures. (evidence: .plans/20261213-231135-test-workers-coordinator.md:134, skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:1029)
5. Check stack.installCmd, rather than stack.commands.install, and test a fixture using the actual bootstrap field. (evidence: .plans/20261213-231135-test-workers-coordinator.md:135, skills/bootstrap-project/scripts/upgrade-run.mjs:692)
6. Restrict commit eligibility to origin branches and test a commit present only on another remote. (evidence: .plans/20261213-231135-test-workers-coordinator.md:125, .plans/20261213-231135-test-workers-coordinator.md:135)
7. Reject credential-bearing Git origins before transmission and specify fixed, redacted error output; test credential-bearing URLs. (evidence: .plans/20261213-231135-test-workers-coordinator.md:125, .plans/20261213-231135-test-workers-coordinator.md:135)

SHOULD FIX:
1. Correct the affected-files and wiring descriptions: PORT is already in CTX. (evidence: apps/dashboard/server.mjs:525)
2. Mark truncated remote output explicitly and document the 4 MB limit. (evidence: .plans/20261213-231135-test-workers-coordinator.md:129)

ADD THESE EDGE CASES:
- Cancellation or lease loss while the worker child still runs, including rejection of late results.
- Coordinator or worker restart during an accepted job, including job worktree and remote marker cleanup.
- A commit that predates the upgraded wrapper or lacks the requested shard configuration.
- Concurrent clone, fetch and worktree operations against the same warm clone.

Do not change anything the validation did not flag.
```