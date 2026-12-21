## Plan validation (codex): 20261221-130725-test-worker-snapshot-transport.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Correctness] The 60-second manifest cache is keyed only by root, so a later run can reuse a list made before a file was added, deleted, or changed. A warm worker can then reuse its old copy without requesting the changed file, so no batch hash check detects the stale result — [.plans/20261221-130725-test-worker-snapshot-transport.md:137](/Users/gorantubic/Workspace/claude-config/.plans/20261221-130725-test-worker-snapshot-transport.md:137) and [.plans/20261221-130725-test-worker-snapshot-transport.md:142](/Users/gorantubic/Workspace/claude-config/.plans/20261221-130725-test-worker-snapshot-transport.md:142) — scope sharing to a stable run snapshot and specify how changes, including additions and deletions, cause a refusal or a fresh build.
- [Correctness] The plan records a symlink’s target text as its content, but its batch step says to read the file and verify those bytes; a normal file read follows the link and does not return the target text — [.plans/20261221-130725-test-worker-snapshot-transport.md:137](/Users/gorantubic/Workspace/claude-config/.plans/20261221-130725-test-worker-snapshot-transport.md:137) — specify `readlink` for symlink batches, check the entry type again, and test a symlink through the complete transfer.
- [Correctness] A file reused from another path in the warm folder can be deleted before it is copied: the plan selects it as a local source, then deletes old paths before writing the new paths — [.plans/20261221-130725-test-worker-snapshot-transport.md:142](/Users/gorantubic/Workspace/claude-config/.plans/20261221-130725-test-worker-snapshot-transport.md:142) — stage verified local copies before cleanup and test a rename whose old path leaves the manifest.
- [Integration] The batch contract relies on `x-snapshot-files`, but the existing worker `request()` returns only `{ status, raw }` for raw responses and does not expose headers — [apps/test-worker/worker.mjs:418](/Users/gorantubic/Workspace/claude-config/apps/test-worker/worker.mjs:418), [apps/test-worker/worker.mjs:440](/Users/gorantubic/Workspace/claude-config/apps/test-worker/worker.mjs:440), and [.plans/20261221-130725-test-worker-snapshot-transport.md:71](/Users/gorantubic/Workspace/claude-config/.plans/20261221-130725-test-worker-snapshot-transport.md:71) — extend the request interface and its tests, or define and test another unambiguous way to advance through a partial batch.
- [Integration] The plan changes `projectOf()` to return a project entry, but the offer route currently passes its return value as `spec.project`; the book and worker views expect the project name — [.plans/20261221-130725-test-worker-snapshot-transport.md:140](/Users/gorantubic/Workspace/claude-config/.plans/20261221-130725-test-worker-snapshot-transport.md:140), [apps/dashboard/features/test-workers/routes.mjs:384](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/test-workers/routes.mjs:384), and [apps/dashboard/features/test-line/workers-view.js:49](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/test-line/workers-view.js:49) — retain the name in the book while using the entry’s root for validation, and test the job and refusal views’ project value.
- [Correctness] Snapshot jobs omit submodule state from the install key. Two jobs can have different clean submodule contents while their top-level install key files stay the same, causing the second job to reuse an install built for the first — [.plans/20261221-130725-test-worker-snapshot-transport.md:143](/Users/gorantubic/Workspace/claude-config/.plans/20261221-130725-test-worker-snapshot-transport.md:143) and [apps/test-worker/worker.mjs:589](/Users/gorantubic/Workspace/claude-config/apps/test-worker/worker.mjs:589) — include a deterministic identity for snapshot submodule contents in the key, or rerun the install when that identity cannot be established.
- [Resource limits] The listing step reads a file in full before checking its size against the 32 MB limit. A much larger file can therefore consume excessive dashboard memory before the intended refusal — [.plans/20261221-130725-test-worker-snapshot-transport.md:137](/Users/gorantubic/Workspace/claude-config/.plans/20261221-130725-test-worker-snapshot-transport.md:137) — check size before reading and use a bounded read that also handles growth during the read.
- [Security] Checking the offer root does not by itself confine later file reads: the listing and batch steps do not require parent components to remain inside that root when filesystem entries change — [.plans/20261221-130725-test-worker-snapshot-transport.md:137](/Users/gorantubic/Workspace/claude-config/.plans/20261221-130725-test-worker-snapshot-transport.md:137) and [.plans/20261221-130725-test-worker-snapshot-transport.md:140](/Users/gorantubic/Workspace/claude-config/.plans/20261221-130725-test-worker-snapshot-transport.md:140) — specify confined, race-aware reads and refuse a changed or escaping path; cover this in both listing and batch tests.

### Non-blocking concerns

- [Test coverage] The endpoint coverage summary claims both new endpoints have gone and unknown job cases, but the detailed POST test list does not name those cases — [.plans/20261221-130725-test-worker-snapshot-transport.md:156](/Users/gorantubic/Workspace/claude-config/.plans/20261221-130725-test-worker-snapshot-transport.md:156) and [.plans/20261221-130725-test-worker-snapshot-transport.md:163](/Users/gorantubic/Workspace/claude-config/.plans/20261221-130725-test-worker-snapshot-transport.md:163) — list the POST cases explicitly.
- [Git behavior] A snapshot folder has synthetic local history and no origin. Tests that inspect Git history or refs may behave differently from the current checkout-based worker — [.plans/20261221-130725-test-worker-snapshot-transport.md:37](/Users/gorantubic/Workspace/claude-config/.plans/20261221-130725-test-worker-snapshot-transport.md:37) — document this limitation and define a fallback for projects that need those facts.
- [Verification] Real-worker transfer size, speed, and behavior cannot be verified by reading. The plan’s post-merge check on the Mac mini would provide that evidence — [.plans/20261221-130725-test-worker-snapshot-transport.md:167](/Users/gorantubic/Workspace/claude-config/.plans/20261221-130725-test-worker-snapshot-transport.md:167).

### Edge cases the plan should address

- A source file changes after the manifest is built but is already present in the warm worker folder — no batch request checks it.
- A file is renamed while its content is reused locally — cleanup must not remove the only copy.
- A symlink changes type or target between listing and batch packing — refuse rather than transfer inconsistent bytes.
- A file grows beyond the limit during a bounded read — stop without buffering the excess.
- A clean submodule changes between jobs while the top-level lockfiles do not — the install must not be reused incorrectly.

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
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261221-130725-test-worker-snapshot-transport.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Scope manifest sharing to a stable run snapshot, and define how file additions, deletions and changes cause a fresh build or refusal, including when a worker already has the old bytes. (evidence: .plans/20261221-130725-test-worker-snapshot-transport.md:137, .plans/20261221-130725-test-worker-snapshot-transport.md:142)
2. Specify how batch packing reads and rechecks symlink target text, and test a symlink through the complete transfer. (evidence: .plans/20261221-130725-test-worker-snapshot-transport.md:137)
3. Stage verified local copies before cleanup can delete their source paths, and test a rename that reuses content from the old path. (evidence: .plans/20261221-130725-test-worker-snapshot-transport.md:142)
4. Extend the worker request interface to expose the batch count header, or specify another unambiguous partial-batch protocol, and test it. (evidence: apps/test-worker/worker.mjs:418, apps/test-worker/worker.mjs:440, .plans/20261221-130725-test-worker-snapshot-transport.md:71)
5. Keep the project name in the book when projectOf returns an entry for root validation, and test the project value in jobs and refusals. (evidence: .plans/20261221-130725-test-worker-snapshot-transport.md:140, apps/dashboard/features/test-workers/routes.mjs:384, apps/dashboard/features/test-line/workers-view.js:49)
6. Include a deterministic identity for snapshot submodule contents in the install key, or rerun the install when that identity cannot be established; test changed clean submodule contents with unchanged top-level lockfiles. (evidence: .plans/20261221-130725-test-worker-snapshot-transport.md:143, apps/test-worker/worker.mjs:589)
7. Check file size before reading and specify a bounded read that refuses a file that grows beyond the limit. (evidence: .plans/20261221-130725-test-worker-snapshot-transport.md:137)
8. Specify confined, race-aware source reads for both listing and batches, with refusal and tests for changed or escaping paths. (evidence: .plans/20261221-130725-test-worker-snapshot-transport.md:137, .plans/20261221-130725-test-worker-snapshot-transport.md:140)

SHOULD FIX:
1. List gone and unknown job tests explicitly for POST /worker/files. (evidence: .plans/20261221-130725-test-worker-snapshot-transport.md:156, .plans/20261221-130725-test-worker-snapshot-transport.md:163)
2. Document the synthetic Git history and absent origin, and define a fallback for projects whose tests require those Git facts. (evidence: .plans/20261221-130725-test-worker-snapshot-transport.md:37)

ADD THESE EDGE CASES:
- A source file changes after the manifest is built but the warm worker already has its old bytes.
- A renamed file reuses content from a path removed during cleanup.
- A symlink changes type or target between listing and batch packing.
- A file grows beyond the limit during a bounded read.
- A clean submodule changes between jobs while top-level lockfiles stay the same.

Do not change anything the validation did not flag.
```