## Plan validation (codex): 20261215-133937-test-workers-install-and-submodules.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Lifecycle] Warm folders survive a worker restart, but the free list and counters exist only in memory. A restarted worker can try to add folder `1` where an existing worktree is still registered, causing setup refusals instead of reusing it. Pruning does not remove a worktree whose directory still exists. — `.plans/20261215-133937-test-workers-install-and-submodules.md:122`, `.plans/20261215-133937-test-workers-install-and-submodules.md:125`, `apps/test-worker/worker.mjs:414` — Define startup recovery that discovers and safely validates or discards retained folders, initializes counters without collisions, and tests restart after both a completed and an interrupted job.
- [Correctness] The install key covers file contents but omits the install command, and a skipped install leaves the old key in place. A later commit can change the command, or remove and restore the manifest or install step, while retaining the same key; the worker then skips an install that is required for the current job. — `.plans/20261215-133937-test-workers-install-and-submodules.md:124` — Include the effective command and relevant configuration in the key, invalidate the saved key when installation is skipped, and test these transitions.
- [Concurrency] The output filename currently uses `path.basename(folder)`. Warm folders for different repos can both be named `1`, so simultaneous jobs can write and delete the same `jobs/1.out`, corrupting results. — `apps/test-worker/worker.mjs:339`, `.plans/20261215-133937-test-workers-install-and-submodules.md:122` — Keep output paths unique per job or include the repo key, and test simultaneous jobs from different repos.
- [Verification] The final `grep` is required to find nothing, which makes it exit 1 on success. It cannot serve as a passing verification command, and an error is also nonzero. — `.plans/20261215-133937-test-workers-install-and-submodules.md:177` — Replace it with an allowed check that exits 0 only when the text is absent and distinguishes a search error, while respecting the one-command rule.

### Non-blocking concerns

- [References] The wiring table and breaking-changes section name a `ghLogin` option for `makeWorker()`, while the implementation step passes `ghPath`. — `.plans/20261215-133937-test-workers-install-and-submodules.md:104`, `.plans/20261215-133937-test-workers-install-and-submodules.md:120` — Use one interface consistently.
- [Not verified] The private GitHub authentication and real package-manager behavior cannot be established by this read-only review or the proposed fake tests. The plan’s owner-run check is needed to verify them. — `.plans/20261215-133937-test-workers-install-and-submodules.md:156`

### Edge cases the plan should address

- A worker stops while waiting in the per-repo install chain — ensure it does not start an install after cancellation.
- A submodule is removed or moved between commits — ensure stale submodule files and configuration do not affect the next job.
- A setup process ignores SIGTERM or leaves descendants — ensure a folder is not reused while a descendant can still write to it.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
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
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261215-133937-test-workers-install-and-submodules.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Define startup recovery for retained warm folders: discover and safely validate or discard them, initialize counters without collisions, and test restarts after both completed and interrupted jobs. The in-memory free list and counters are lost on restart while cleanHome keeps the folders. (evidence: .plans/20261215-133937-test-workers-install-and-submodules.md:122, .plans/20261215-133937-test-workers-install-and-submodules.md:125, apps/test-worker/worker.mjs:414)
2. Include the effective install command and relevant configuration in the install key, invalidate the saved key when installation is skipped, and test command changes and removal and restoration of the install step or manifest. (evidence: .plans/20261215-133937-test-workers-install-and-submodules.md:124)
3. Make job output paths unique across repositories and test simultaneous jobs from different repos. The existing output path uses the folder basename, which can be 1 for both repos. (evidence: apps/test-worker/worker.mjs:339, .plans/20261215-133937-test-workers-install-and-submodules.md:122)
4. Replace the final grep with an allowed check that exits 0 only when the text is absent and distinguishes a search error, while following the one-command rule. The current grep exits 1 on the required result. (evidence: .plans/20261215-133937-test-workers-install-and-submodules.md:177)

SHOULD FIX:
1. Use one consistent makeWorker authentication option in the wiring table, breaking changes and implementation steps: ghLogin and ghPath currently differ. (evidence: .plans/20261215-133937-test-workers-install-and-submodules.md:104, .plans/20261215-133937-test-workers-install-and-submodules.md:120)

ADD THESE EDGE CASES:
- Cancellation while a job waits in the per-repo install chain must prevent its install from starting.
- A submodule removed or moved between commits must leave no stale files or configuration that affects the next job.
- A setup process that ignores SIGTERM or leaves descendants must not be able to write to a folder after that folder is reused.

Do not change anything the validation did not flag.
```