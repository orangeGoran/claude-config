## Plan validation (codex): 20261130-100002-mute-per-project.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Concurrency] The watcher captures project settings once at the start of a tick, then awaits network and project work before sending notifications. A successful mute during that tick can therefore still produce a macOS notification using the old `proj.mute` value — [server.mjs:2730](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:2730), [server.mjs:2745](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:2745) — Check current mute settings at notification time, including for all entries sharing a triage repo, and test a save during an in-flight tick.
- [Concurrency] An `/api/state` request started before a mute save can finish after it. The proposed local update can then be replaced by the stale response, and `refresh()` returns without scheduling another refresh when one is already running — [app.js:4739](/Users/gorantubic/Workspace/claude-config/apps/dashboard/page/app.js:4739), [app.js:4751](/Users/gorantubic/Workspace/claude-config/apps/dashboard/page/app.js:4751), [app.js:4778](/Users/gorantubic/Workspace/claude-config/apps/dashboard/page/app.js:4778) — Prevent an older response from overriding a completed mute save, ensure a subsequent refresh runs, and test that ordering.
- [Concurrency] The proposed guard runs before `await ringsHere(key)`. A mute can complete while that await is pending, after which `alertUser()` still creates the card, sound or browser notification — [app.js:4695](/Users/gorantubic/Workspace/claude-config/apps/dashboard/page/app.js:4695) — Recheck the current mute after the await, before alert side effects, and test that ordering.
- [Data safety] Synchronous registry writes serialize requests within one Node process, but the repository also supports another dashboard process with the same HOME — [server.mjs:180](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:180), [server.mjs:2718](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:2718) — Concurrent read-modify-write operations across processes can lose a mute or another registry change. Define cross-process coordination for registry writers and test concurrent saves through two servers sharing a HOME.

### Non-blocking concerns

- [Discrepancy] The plan says its parent still specifies saving mute through `/api/registry`, but the current parent specifies `/api/mute` — [plan:21](/Users/gorantubic/Workspace/claude-config/.plans/20261130-100002-mute-per-project.md:21), [parent:23](/Users/gorantubic/Workspace/claude-config/.plans/20261129-154259-project-picker-parent.md:23) — Update the rationale and reference deviation.
- [Tests] The endpoint test covers 400 and 403 but omits the requested 404 case — [plan:153](/Users/gorantubic/Workspace/claude-config/.plans/20261130-100002-mute-per-project.md:153), [server.mjs:4396](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:4396) — Add a request to an unknown route and assert 404.
- [Verification] The named prerequisite plan is still unmerged in this checkout, so the final callers and integration after it lands cannot yet be verified — [plan:5](/Users/gorantubic/Workspace/claude-config/.plans/20261130-100002-mute-per-project.md:5) — Recheck the merged code and notification callers before implementation.

### Edge cases the plan should address

- A project is muted while a watcher tick or `ringsHere()` is waiting — the completed save must govern later notification side effects.
- An older state response arrives after a successful save — it must not restore stale mute state.
- Two dashboard processes write the same registry concurrently — neither write should silently erase the other.
- A shared triage repo has muted and unmuted entries when mute changes during a tick — the decision must use current values.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile — prerequisite merge remains unverified
- [ ] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code — final prerequisite integration remains unverified
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261130-100002-mute-per-project.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Check current mute settings when sending watcher notifications, including all entries sharing a triage repo. Add a test that mutes during an in-flight tick. The watcher currently captures projects before asynchronous work. (evidence: apps/dashboard/server.mjs:2730, apps/dashboard/server.mjs:2745)
2. Prevent an /api/state response started before a successful mute save from overriding the saved value. Ensure a refresh requested while one is running is performed later, and test that ordering. (evidence: apps/dashboard/page/app.js:4739, apps/dashboard/page/app.js:4751, apps/dashboard/page/app.js:4778)
3. Recheck mute after the ringsHere() await and before alert side effects. Test a mute completed while that await is pending. (evidence: apps/dashboard/page/app.js:4695)
4. Define cross-process coordination for registry read-modify-write operations, and test concurrent saves through two dashboard servers sharing a HOME. Synchronous writes alone serialize only one process. (evidence: apps/dashboard/server.mjs:180, apps/dashboard/server.mjs:2718)

SHOULD FIX:
1. Update the claim that the parent requires /api/registry: the current parent specifies /api/mute. (evidence: .plans/20261130-100002-mute-per-project.md:21, .plans/20261129-154259-project-picker-parent.md:23)
2. Add an unknown-route 404 assertion to endpoint coverage. (evidence: .plans/20261130-100002-mute-per-project.md:153, apps/dashboard/server.mjs:4396)
3. Recheck notification callers and integration after the prerequisite plan merges. (evidence: .plans/20261130-100002-mute-per-project.md:5)

ADD THESE EDGE CASES:
- Mute completes while a watcher tick or ringsHere() is waiting.
- An older state response arrives after a successful mute save.
- Two dashboard processes write the shared registry concurrently.
- Mute changes during a triage tick for a repo shared by multiple entries.

Do not change anything the validation did not flag.
```