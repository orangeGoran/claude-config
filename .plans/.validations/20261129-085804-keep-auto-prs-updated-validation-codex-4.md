## Plan validation (codex): 20261129-085804-keep-auto-prs-updated.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Queue] A valid branch such as `auto/team/feature` reaches `prUpdateHeld()` and lock-file creation before `updateOnePr()` validates its slug. The derived lock path contains a nested directory that was not created, so the write can throw and stop the project’s queue instead of producing the promised skipped result — `.plans/20261129-085804-keep-auto-prs-updated.md:161`, `.plans/20261129-085804-keep-auto-prs-updated.md:168`, `.plans/20261129-085804-keep-auto-prs-updated.md:189`; `apps/dashboard/server.mjs:3492` — validate the slug and path before any lock or worktree path is used, and test a nested `auto/*` branch.

- [Concurrency] The plan says the lock is visible to another dashboard, but its specified lock-file write is not atomic and is not fenced. After watcher ownership changes, an old watcher can overwrite or remove the new watcher’s plan lock; the new watcher can then push or move a worktree while another action starts — `.plans/20261129-085804-keep-auto-prs-updated.md:189`; `apps/dashboard/server.mjs:1960`, `apps/dashboard/server.mjs:1970` — specify atomic acquisition, ownership-checked removal, and fencing at acquisition and cleanup; test watcher takeover during an update.

- [Queue and events] For an unsupported version file, the plan directs the event and notification before deleting and saving the base, reversing the stated state-first rule. A crash or lost watcher lock can repeat the stop and notification. It also says queued entries for that base are silently dropped when the base was not read in part 1, although no stop event was sent in that case — `.plans/20261129-085804-keep-auto-prs-updated.md:185`, `.plans/20261129-085804-keep-auto-prs-updated.md:187`, `.plans/20261129-085804-keep-auto-prs-updated.md:189`; `apps/dashboard/server.mjs:2016` — save removal before emitting the single stop, including when only `prUpdates` remain, and test restart and version-file changes while entries are queued.

- [Version safety] The version-file configuration is read after one base fetch, but each PR update fetches the base again and uses the earlier configuration. If the base advances and changes `VERSION_FILE` between those fetches, the script can merge the newer base while updating the wrong file and push an invalid version — `.plans/20261129-085804-keep-auto-prs-updated.md:171`, `.plans/20261129-085804-keep-auto-prs-updated.md:176`, `.plans/20261129-085804-keep-auto-prs-updated.md:187`; `.claude/scripts/changelog-validate.mjs:184` — bind configuration and merge to the same fetched base SHA, or reread configuration after each fetch, and test a base advance between the reads.

### Non-blocking concerns

- [Specification] The lock description requires PID and command-line identity checks, but the implementation step describes only PID liveness — `.plans/20261129-085804-keep-auto-prs-updated.md:55`, `.plans/20261129-085804-keep-auto-prs-updated.md:168`; `apps/dashboard/server.mjs:1988` — make the implementation step match the intended stale-lock behavior.
- [Verification] The plan depends on two prerequisite plans that have not been validated as merged here. Recheck the resulting notification and finish-step interfaces against the merged code before implementation — `.plans/20261129-085804-keep-auto-prs-updated.md:5`.

### Edge cases the plan should address

- A valid `auto/*` branch with further slash-separated components must be skipped without interrupting other queued PRs.
- Watcher takeover while the old updater holds a plan lock must not release or overwrite the new owner’s lock.
- An unsupported version configuration discovered after PRs are already queued must produce one durable stop.
- A base that changes its version configuration between queue processing and the per-PR fetch must use configuration from the exact commit merged.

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
- [x] “How to verify” commands are real and can fail
- [x] Release note step present

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261129-085804-keep-auto-prs-updated.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Validate each PR slug and its derived paths before checking or creating a lock file; skip invalid slugs without interrupting the queue. Add a test for a valid nested branch such as auto/team/feature. (Evidence: .plans/20261129-085804-keep-auto-prs-updated.md:161, .plans/20261129-085804-keep-auto-prs-updated.md:168, .plans/20261129-085804-keep-auto-prs-updated.md:189, apps/dashboard/server.mjs:3492.)
2. Specify atomic plan-lock acquisition, watcher fencing, and ownership-checked lock removal so an old watcher cannot overwrite or remove a new watcher's lock after takeover. Add a takeover test. (Evidence: .plans/20261129-085804-keep-auto-prs-updated.md:189, apps/dashboard/server.mjs:1960, apps/dashboard/server.mjs:1970.)
3. Save removal of an unsupported-version base and its affected queued entries before emitting its single stop event and notification. Cover the case where only prUpdates remain, and test restart and a version-file change while entries are queued. (Evidence: .plans/20261129-085804-keep-auto-prs-updated.md:185, .plans/20261129-085804-keep-auto-prs-updated.md:187, .plans/20261129-085804-keep-auto-prs-updated.md:189, apps/dashboard/server.mjs:2016.)
4. Bind the version configuration to the exact fetched base commit that each update merges, or reread it after each per-PR fetch. Test a base advance that changes VERSION_FILE between the queue read and update fetch. (Evidence: .plans/20261129-085804-keep-auto-prs-updated.md:171, .plans/20261129-085804-keep-auto-prs-updated.md:176, .plans/20261129-085804-keep-auto-prs-updated.md:187, .claude/scripts/changelog-validate.mjs:184.)

SHOULD FIX:
1. Make the implementation step require the PID and command-line identity checks described in the lock decision. (Evidence: .plans/20261129-085804-keep-auto-prs-updated.md:55, .plans/20261129-085804-keep-auto-prs-updated.md:168, apps/dashboard/server.mjs:1988.)
2. Recheck notification and finish-step interfaces against the merged prerequisite plans before implementation. (Evidence: .plans/20261129-085804-keep-auto-prs-updated.md:5.)

ADD THESE EDGE CASES:
- A valid auto/* branch with further slash-separated components does not stop the queue.
- Watcher takeover during an update cannot overwrite or release the new owner's lock.
- An unsupported version configuration discovered with only PR entries queued produces one durable stop.
- The base changes its version configuration between queue processing and the per-PR fetch.

Do not change anything the validation did not flag.
```