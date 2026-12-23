## Plan validation (codex): 20261223-143555-group-slot-shares.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Scheduling] The proposed watcher share checks run even when the launch line is off, contrary to the plan’s rule that there are no shares in that mode. With `DASH_QUEUE_MS=0` and the watcher enabled, the watcher still calls `gateNow()` for automatic resumes and starts. The planned `shareWait()` has no `queueOn()` check — `.plans/20261223-143555-group-slot-shares.md:37`, `.plans/20261223-143555-group-slot-shares.md:148`, `apps/dashboard/features/watcher/watcher.mjs:494`, `apps/dashboard/features/watcher/watcher.mjs:548`, `apps/dashboard/server.mjs:340` — automatic watcher work can acquire a new share wait when shares are meant to be disabled. Make the share check conditional on the line being on, and test both watcher paths with it off.

- [Persistence] Initial group order and weights are not saved unless the owner changes the shares form. While the settings file remains missing, `groupList()` assigns the start weights again from the current registry order. Renaming, adding or reordering groups can therefore give a new group a nonzero weight or change existing shares, contrary to the stated rename rule — `.plans/20261223-143555-group-slot-shares.md:28`, `.plans/20261223-143555-group-slot-shares.md:43`, `.plans/20261223-143555-group-slot-shares.md:133`, `.plans/20261223-143555-group-slot-shares.md:174` — persist an initial group snapshot, or specify another durable way to distinguish initial groups from later additions. Test a registry change before any shares edit.

- [Endpoint contract] A JSON `null` POST body fails before the new route can validate it. The server reads `b.project` before invoking the handler, and its outer catch returns a 500 with the exception text — `apps/dashboard/server.mjs:704`, `apps/dashboard/server.mjs:709`, `.plans/20261223-143555-group-slot-shares.md:67` — the planned invalid-body response cannot be guaranteed by `share-store.mjs` alone. Handle this at the request-dispatch boundary or otherwise ensure the route receives a safe body; test the actual endpoint with `null`.

### Non-blocking concerns

- [Documentation] The zero-share explanation says a group waits for a group *above* it. Under the turn rule, a later ready group below its share also goes first; when all weights are zero, lending follows the order — `.plans/20261223-143555-group-slot-shares.md:32`, `.plans/20261223-143555-group-slot-shares.md:34`, `.plans/20261223-143555-group-slot-shares.md:41`, `.plans/20261223-143555-group-slot-shares.md:167`. Correct the card and guide text to match the allocation rule.

- [Verification] The incident counts and waiting times in the context were not verified. The cited run records and watcher events were not supplied; those records would be needed to substantiate the claim — `.plans/20261223-143555-group-slot-shares.md:26`.

### Edge cases the plan should address

- A group named `__proto__` or `constructor` in every group-keyed structure, including readiness, running counts and holds — the registry accepts these names, while the plan explicitly protects only the slots object (`apps/dashboard/core/groups.mjs:14`, `.plans/20261223-143555-group-slot-shares.md:134`).
- A zero-share group before a ready group that is below its share, and all weights set to zero — these distinguish share priority from lending order.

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
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261223-143555-group-slot-shares.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make share checks conditional on the launch line being on, including watcher auto-resume and auto-start, and add tests for both paths with DASH_QUEUE_MS=0. The watcher still calls gateNow() in that mode, while the planned shareWait() does not check queueOn() (evidence: .plans/20261223-143555-group-slot-shares.md:37, .plans/20261223-143555-group-slot-shares.md:148, apps/dashboard/features/watcher/watcher.mjs:494, apps/dashboard/features/watcher/watcher.mjs:548, apps/dashboard/server.mjs:340).
2. Specify durable initialization of the initial group order and weights so that a later rename, addition or registry reorder cannot receive or redistribute the initial weights before the owner edits shares. Add a test for a registry change before any shares edit (evidence: .plans/20261223-143555-group-slot-shares.md:28, .plans/20261223-143555-group-slot-shares.md:43, .plans/20261223-143555-group-slot-shares.md:133, .plans/20261223-143555-group-slot-shares.md:174).
3. Handle a JSON null POST body before the request dispatcher reads b.project, or otherwise ensure the group-shares route receives a safe body and returns its invalid-body response. Add a real-server test for null (evidence: apps/dashboard/server.mjs:704, apps/dashboard/server.mjs:709, .plans/20261223-143555-group-slot-shares.md:67).

SHOULD FIX:
1. Correct the zero-share explanation in the card and guide: a ready group later in the order can go first when it is below its share; lending follows the order when no ready group is below its share (evidence: .plans/20261223-143555-group-slot-shares.md:32, .plans/20261223-143555-group-slot-shares.md:34, .plans/20261223-143555-group-slot-shares.md:41, .plans/20261223-143555-group-slot-shares.md:167).
2. Verify the incident counts and waiting times against the run records and watcher events, or mark that context as unverified (evidence: .plans/20261223-143555-group-slot-shares.md:26).

ADD THESE EDGE CASES:
- Groups named __proto__ and constructor in every group-keyed structure, including readiness, running counts and holds (evidence: apps/dashboard/core/groups.mjs:14, .plans/20261223-143555-group-slot-shares.md:134).
- A zero-share group before a ready group below its share, and the all-zero-weights lending case (evidence: .plans/20261223-143555-group-slot-shares.md:32, .plans/20261223-143555-group-slot-shares.md:34).

Do not change anything the validation did not flag.
```