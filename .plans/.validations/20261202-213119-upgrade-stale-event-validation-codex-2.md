## Plan validation (codex): 20261202-213119-upgrade-stale-event.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Deduplication] A single `upgradeStale` key cannot guarantee at most one event per PR and hash. If the current hash changes from A to B and back to A, the proposed helper emits A twice. Clearing the key when the run or status is temporarily missing can also cause a repeat when it returns. — [plan:84](/Users/gorantubic/Workspace/claude-config/.plans/20261202-213119-upgrade-stale-event.md:84), [server.mjs:1190](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:1190) — Retain enough per-PR hash history to meet the stated guarantee, and distinguish transient unreadable inputs from confirmed non-stale states. Add tests for A → B → A and temporary loss of the run or status.
- [Incorrect stale detection] The proposed condition accepts a missing `run.hash` as different from the current hash, so an incomplete run record can produce a false stale event and row. It also labels every hash difference a template change, although the hash changes when project answers change. — [plan:86](/Users/gorantubic/Workspace/claude-config/.plans/20261202-213119-upgrade-stale-event.md:86), [plan:100](/Users/gorantubic/Workspace/claude-config/.plans/20261202-213119-upgrade-stale-event.md:100), [render.mjs:28](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/scripts/render.mjs:28) — Require a known valid prior hash in both paths and use wording that covers templates **or answers**; test missing prior hashes and answer-only changes.

### Non-blocking concerns

- [Verification] The plan adds a changelog entry but omits the changelog validation required by its folder rules. — [changelog.d/AGENTS.md:9](/Users/gorantubic/Workspace/claude-config/changelog.d/AGENTS.md:9) — Add `node .claude/scripts/changelog-validate.mjs --base origin/main` to verification.
- [Timing] The example promises detection at the next watcher tick, but status refresh is asynchronous and its cache has a ten-minute TTL when its key does not change. — [server.mjs:1131](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:1131) — Describe detection after the status refresh rather than promising the next tick.
- [Test reliability] The event is written before the notification, so reading the event and immediately asserting the notification can race the notifier process. — [server.mjs:3505](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:3505) — Wait for the notification independently.

### Edge cases the plan should address

- A hash returns to a value already reported for the same PR.
- The upgrade status file is temporarily unreadable or the bootstrap status temporarily lacks a hash.
- The prior upgrade hash is missing or malformed.
- Project answers change without a template change.
- The event is visible before the notifier has written its log.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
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
- [x] "How to verify" commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261202-213119-upgrade-stale-event.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Replace the single-key deduplication design with enough per-PR hash history to guarantee at most one event per PR and hash, including A → B → A. Preserve that history across temporarily unreadable run or status inputs, and specify when it can be cleared. Add tests for these cases. (evidence: .plans/20261202-213119-upgrade-stale-event.md:84; apps/dashboard/server.mjs:1190)
2. Require a known valid prior run hash in both watcher and page stale checks. Change event, notification, page and documentation wording to cover changes to templates or project answers, and test missing prior hashes and answer-only changes. (evidence: .plans/20261202-213119-upgrade-stale-event.md:86; .plans/20261202-213119-upgrade-stale-event.md:100; skills/bootstrap-project/scripts/render.mjs:28)

SHOULD FIX:
1. Add `node .claude/scripts/changelog-validate.mjs --base origin/main` to verification. (evidence: changelog.d/AGENTS.md:9)
2. Describe detection after the asynchronous status refresh instead of promising the next watcher tick. (evidence: apps/dashboard/server.mjs:1131)
3. Wait independently for the notification in the watcher test, because it follows the event write. (evidence: apps/dashboard/server.mjs:3505)

ADD THESE EDGE CASES:
- A hash returns to a previously reported value for the same PR.
- The upgrade status file is temporarily unreadable or bootstrap status temporarily lacks a hash.
- The prior upgrade hash is missing or malformed.
- Answers change without a template change.
- The event is visible before the notification log is written.

Do not change anything the validation did not flag.
```