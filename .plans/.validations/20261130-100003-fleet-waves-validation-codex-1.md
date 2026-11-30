## Plan validation (codex): 20261130-100003-fleet-waves.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [State transitions] Retry resets the canary to `waiting`, but its failed run status still meets the timestamp test and is adopted again before `stepWave()` can launch it. Next canary leaves the failed or closed member in that state, so after another canary returns `same`, the “every member is `same` or `skipped`” condition can block the wave again — [.plans/20261130-100003-fleet-waves.md:127](/Users/gorantubic/Workspace/claude-config/.plans/20261130-100003-fleet-waves.md:127), [.plans/20261130-100003-fleet-waves.md:132](/Users/gorantubic/Workspace/claude-config/.plans/20261130-100003-fleet-waves.md:132), [.plans/20261130-100003-fleet-waves.md:139](/Users/gorantubic/Workspace/claude-config/.plans/20261130-100003-fleet-waves.md:139) — Define how retry excludes the previous attempt and how Next records the rejected member as terminal; test both through subsequent ticks.
- [Wave identity] A run is adopted by time alone, including when `bootstrapUpgrade()` reports an already-live run. A run from a superseded wave can therefore count as the new wave’s canary or follower, even though it used the old templates. Its PR could unlock followers or let the collector run for the wrong hash — [.plans/20261130-100003-fleet-waves.md:33](/Users/gorantubic/Workspace/claude-config/.plans/20261130-100003-fleet-waves.md:33), [.plans/20261130-100003-fleet-waves.md:127](/Users/gorantubic/Workspace/claude-config/.plans/20261130-100003-fleet-waves.md:127), [.plans/20261130-100003-fleet-waves.md:138](/Users/gorantubic/Workspace/claude-config/.plans/20261130-100003-fleet-waves.md:138) — Match runs to the wave’s template hash and wait for an incompatible live run to finish before starting the new one.
- [Concurrency] When no live watcher holds the lock, actions write without acquiring it. Two dashboards can both pass the ownership check, or a watcher can acquire the lock between the check and rename; they can overwrite each other or contend for the same `.tmp` file — [.plans/20261130-100003-fleet-waves.md:139](/Users/gorantubic/Workspace/claude-config/.plans/20261130-100003-fleet-waves.md:139), [server.mjs:2279](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:2279) — Require exclusive lock acquisition and fencing for every fleet write, including actions with the watcher disabled; test competing processes and lock takeover.
- [Collector recovery] The plan saves `collect.at` before starting the collector, but only specifies completion after a result is written. A crash between those operations leaves `collect` non-null with no result and no transition that can finish or recover the wave — [.plans/20261130-100003-fleet-waves.md:134](/Users/gorantubic/Workspace/claude-config/.plans/20261130-100003-fleet-waves.md:134), [.plans/20261130-100003-fleet-waves.md:138](/Users/gorantubic/Workspace/claude-config/.plans/20261130-100003-fleet-waves.md:138) — Define a durable interrupted-start state and an owner-visible recovery path that preserves the intended at-most-once behavior.
- [Baseline] If the first tick finds templates unready, it saves `baseline: null`. Once they become ready, the next tick treats the current hash as a change and starts a wave, contrary to the promised first baseline — [.plans/20261130-100003-fleet-waves.md:28](/Users/gorantubic/Workspace/claude-config/.plans/20261130-100003-fleet-waves.md:28), [.plans/20261130-100003-fleet-waves.md:138](/Users/gorantubic/Workspace/claude-config/.plans/20261130-100003-fleet-waves.md:138) — Distinguish an uninitialized baseline from an explicit Start wave request and test startup with dirty or unpushed templates.
- [Hash invalidation] Caching the templates hash by `newestMtime()` can miss a deletion or an edit to a file whose mtime remains below another file’s maximum. The watcher can then miss a committed template change — [.plans/20261130-100003-fleet-waves.md:137](/Users/gorantubic/Workspace/claude-config/.plans/20261130-100003-fleet-waves.md:137), [server.mjs:1049](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:1049) — Recompute the hash or use an invalidation key that detects additions, deletions and changes to every template; add regression cases.
- [Launch adoption] “Already live” can be returned during the interval after a child is spawned but before it writes a status file; `bootstrapRunOf()` can then return `null`, so reading `.startedAt` throws and leaves the member unresolved — [server.mjs:1125](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:1125), [server.mjs:1177](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:1177), [.plans/20261130-100003-fleet-waves.md:138](/Users/gorantubic/Workspace/claude-config/.plans/20261130-100003-fleet-waves.md:138) — Keep the member pending until a matching status appears or the start timeout expires; test that interval.

### Non-blocking concerns

- [Dependencies] The required `templatesHash`, `startBootstrapCollect` and `ownsConductors` symbols are absent in the current checkout. The plan includes a gate, but their final signatures and integration cannot yet be verified — [.plans/20261130-100003-fleet-waves.md:124](/Users/gorantubic/Workspace/claude-config/.plans/20261130-100003-fleet-waves.md:124) — Revalidate against the merged prerequisites before implementation.
- [Notifications] The plan says fleet notifications obey per-project mute, but its specified `notifyMac()` call carries no project identity. The current signature also has no project argument — [.plans/20261130-100003-fleet-waves.md:18](/Users/gorantubic/Workspace/claude-config/.plans/20261130-100003-fleet-waves.md:18), [server.mjs:2343](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:2343) — Specify how the merged mute implementation identifies the relevant project and how fleet-wide notices behave.

### Edge cases the plan should address

- A templates hash returns to a previously used value — the “no wave has this hash” rule prevents a new wave even when projects need the reverted templates.
- A collector start returns an error other than “nothing to collect” — the plan should state whether the wave fails, retries or finishes with an actionable error.
- A project’s status check returns `error` — silently excluding it can make a wave appear complete without upgrading that project.
- A template change occurs while an upgrade is running — verify which template hash the run actually used before counting its result.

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
- [x] "How to verify" commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261130-100003-fleet-waves.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Define how Retry excludes the previous failed run status and how Next makes the rejected canary terminal; test both across subsequent ticks. (evidence: .plans/20261130-100003-fleet-waves.md:127, :132, :139)
2. Match adopted runs to the wave's template hash. Wait for an incompatible live run to finish before starting the new wave's run, and test supersession while a run is live. (evidence: .plans/20261130-100003-fleet-waves.md:33, :127, :138)
3. Acquire and fence the watcher lock for every fleet write, including actions when the watcher is disabled; test competing dashboards and lock takeover. (evidence: .plans/20261130-100003-fleet-waves.md:139; apps/dashboard/server.mjs:2279)
4. Define an owner-visible recovery path for a crash after saving collect.at but before recording the collector result, while preserving at-most-once starts. Add a crash regression test. (evidence: .plans/20261130-100003-fleet-waves.md:134, :138)
5. Distinguish an uninitialized baseline from a manual Start wave request, and test first startup with dirty or unpushed templates. (evidence: .plans/20261130-100003-fleet-waves.md:28, :138)
6. Recompute the templates hash or use an invalidation key that detects every addition, deletion and content change; test deletion and changes below another file's maximum mtime. (evidence: .plans/20261130-100003-fleet-waves.md:137; apps/dashboard/server.mjs:1049)
7. Handle an already-live child whose status file does not yet exist: keep the member pending until a matching status appears or the timeout expires. Add a test for that interval. (evidence: apps/dashboard/server.mjs:1125, :1177; .plans/20261130-100003-fleet-waves.md:138)

SHOULD FIX:
1. Revalidate the prerequisite symbols and their signatures after phase 2 and PR #21 merge. (evidence: .plans/20261130-100003-fleet-waves.md:124)
2. Specify how project mute applies to member and fleet-wide notifications using the merged mute implementation. (evidence: .plans/20261130-100003-fleet-waves.md:18; apps/dashboard/server.mjs:2343)

ADD THESE EDGE CASES:
- A templates hash returns to a previously used value.
- Collector start fails for a reason other than "nothing to collect".
- A candidate project's status check returns an error.
- Templates change while an upgrade run is in progress.

Do not change anything the validation did not flag.
```