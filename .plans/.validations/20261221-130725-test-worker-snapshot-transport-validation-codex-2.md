## Plan validation (codex): 20261221-130725-test-worker-snapshot-transport.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Security] The proposed confinement check is vulnerable to a folder changing between its `realpathSync()` check and the later read. Caching that check once per folder widens the gap, and `O_NOFOLLOW` protects only the final entry — [plan:152](/Users/gorantubic/Workspace/claude-config/.plans/20261221-130725-test-worker-snapshot-transport.md:152) — A read can leave the validated root despite the stated boundary. Specify a race-resistant way to anchor reads to the validated root, including symlink entries, and test a parent replaced during a read.
- [Correctness] The build makes a new commit on every reuse, but the plan and documentation say the warm folder has one commit — [plan:161](/Users/gorantubic/Workspace/claude-config/.plans/20261221-130725-test-worker-snapshot-transport.md:161), [plan:165](/Users/gorantubic/Workspace/claude-config/.plans/20261221-130725-test-worker-snapshot-transport.md:165) — Later jobs retain earlier snapshots in Git history, which also grows over time. Define how each reuse maintains the promised single-commit state and test it after multiple jobs.
- [Tests] The 409 test requires the snapshot folder to be dropped, but the proposed keep rule retains a folder after a refusal before `onBuild()`; a 409 occurs during download, before that callback — [plan:161](/Users/gorantubic/Workspace/claude-config/.plans/20261221-130725-test-worker-snapshot-transport.md:161), [plan:163](/Users/gorantubic/Workspace/claude-config/.plans/20261221-130725-test-worker-snapshot-transport.md:163), [plan:184](/Users/gorantubic/Workspace/claude-config/.plans/20261221-130725-test-worker-snapshot-transport.md:184), [worker.mjs:951](/Users/gorantubic/Workspace/claude-config/apps/test-worker/worker.mjs:951) — The specified implementation and acceptance test cannot both pass. Choose the intended folder lifecycle and align the implementation and test.
- [Verification] The changelog validation command is allowed, but it is absent from the root Commands table and `package.json` — [plan:217](/Users/gorantubic/Workspace/claude-config/.plans/20261221-130725-test-worker-snapshot-transport.md:217), [AGENTS.md:158](/Users/gorantubic/Workspace/claude-config/AGENTS.md:158), [package.json:5](/Users/gorantubic/Workspace/claude-config/package.json:5) — The repository requires skill commands to come from those sources. Add the command to the Commands table, preserving its existing allow rule.

### Non-blocking concerns

- [Example] The opening example says to write a new `workers.json`, while the setup guide warns that replacing an existing file drops its token — [plan:13](/Users/gorantubic/Workspace/claude-config/.plans/20261221-130725-test-worker-snapshot-transport.md:13), [docs/plans-dashboard.md:323](/Users/gorantubic/Workspace/claude-config/docs/plans-dashboard.md:323). Say to edit the `snapshot` key in an existing file.
- [Integration] The endpoint and worker tests use separate fakes. Add a test connecting the real worker, worker port and snapshot module to exercise their shared protocol. The real network and speed claims remain unverified until the planned hand check.

### Edge cases the plan should address

- A parent directory or the validated worktree root changes while a manifest or batch is being read.
- Several jobs reuse one snapshot folder, including a download refusal before its build begins.
- Filesystem or compression operations reject in the new worker-port handlers: map failures to a fixed response without exposing internal paths, and keep the server available. The current handler has no outer error catch ([worker-port.mjs:96](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/test-workers/worker-port.mjs:96)).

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
- [ ] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261221-130725-test-worker-snapshot-transport.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Specify race-resistant reads anchored to the validated root, including symlink entries, and test a parent directory replaced during a read. A cached realpath check followed by a pathname open does not maintain confinement (evidence: .plans/20261221-130725-test-worker-snapshot-transport.md:152).
2. Define how each warm-folder reuse maintains the promised single-commit Git state, and test that state after multiple jobs. The specified ordinary commit adds history on every job (evidence: .plans/20261221-130725-test-worker-snapshot-transport.md:161 and :165).
3. Choose whether a 409 during download keeps or drops the folder, then align the lifecycle instructions and the end-to-end assertion. The current keep rule retains a folder after a pre-build refusal, but the test expects a drop (evidence: .plans/20261221-130725-test-worker-snapshot-transport.md:161, :163 and :184; apps/test-worker/worker.mjs:951).
4. Add the changelog validation command to the root Commands table, preserving its existing allow rule. The verification command is absent from that table and package.json (evidence: .plans/20261221-130725-test-worker-snapshot-transport.md:217; AGENTS.md:158; package.json:5).

SHOULD FIX:
1. Change the setup example to edit the snapshot key in an existing workers.json, preserving its token (evidence: .plans/20261221-130725-test-worker-snapshot-transport.md:13; docs/plans-dashboard.md:323).
2. Add an integration test that connects the real worker, worker port and snapshot module, in addition to the tests against fakes (evidence: .plans/20261221-130725-test-worker-snapshot-transport.md:177 and :184).

ADD THESE EDGE CASES:
- A parent directory or validated worktree root changes during a manifest or batch read.
- Multiple jobs reuse one snapshot folder, including a download refusal before its build starts.
- Filesystem or compression errors in the new worker-port handlers produce fixed responses, do not reveal internal paths, and leave the server available (evidence: apps/dashboard/features/test-workers/worker-port.mjs:96).

Do not change anything the validation did not flag.
```