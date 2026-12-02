## Plan validation (codex): 20261202-213119-upgrade-stale-event.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Duplicate side effects] The plan clears `upgradeStale` when `prState` is unknown, including after a restart when the PR read fails. A later successful read of the same open PR emits the same event and notification again — `apps/dashboard/server.mjs:1193`, `apps/dashboard/server.mjs:2202`, `.plans/20261202-213119-upgrade-stale-event.md:84` — Preserve the saved key when the PR state cannot be established; clear it only on a confirmed non-stale state. Add a failure-and-recovery test.
- [Stale cache] `bootstrapStatus()` returns its previous result while a refresh is running, including after the templates or answers change. The planned watcher can therefore emit an event for an old hash before the new result arrives — `apps/dashboard/server.mjs:1132`, `apps/dashboard/server.mjs:1135`, `.plans/20261202-213119-upgrade-stale-event.md:84` — Give the watcher a way to distinguish a current result from a pending refresh, and retain the saved key until the current result is known.
- [Incorrect UI state] The planned page condition treats a missing `bootstrapHash` as a changed hash. The server can return an outdated cached status while the hash is unavailable, so an open PR can be shown as STALE without a known current hash — `apps/dashboard/server.mjs:710`, `apps/dashboard/page/app.js:4135`, `.plans/20261202-213119-upgrade-stale-event.md:89` — Require a known current hash and test the missing-hash case.

### Non-blocking concerns

- [Test coverage] The proposed assertion for a project without `bootstrap.json` does not exercise the `DASH_REPO` identity check — `.plans/20261202-213119-upgrade-stale-event.md:112` — Test the dashboard repo itself, or describe the identity check as unverified.
- [Documentation] The event and notification are saved after the watcher state, so a crash can lose them. The proposed documentation promises one of each without that qualification — `apps/dashboard/server.mjs:3451`, `.plans/20261202-213119-upgrade-stale-event.md:93` — Describe the existing at-most-once behavior.
- [Verification] The final `git grep` succeeds if the term appears in only one of the three named files — `.plans/20261202-213119-upgrade-stale-event.md:140` — Use checks that fail for each missing expected occurrence.

### Edge cases the plan should address

- A PR read fails after a restart, then recovers with the same open PR — the event must not repeat.
- Templates change while a cached status refresh is pending — do not report the old hash as the new value.
- The current hash is missing — do not show a stale row or emit an event.
- A second templates hash arrives while the same PR remains open — emit one event for that new hash.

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
- [ ] "How to verify" commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261202-213119-upgrade-stale-event.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Preserve the saved upgradeStale key when PR state is unknown, including after a failed PR read on restart; clear it only on a confirmed non-stale state. Add a failure-and-recovery test that proves the same event and notification do not repeat. (evidence: apps/dashboard/server.mjs:1193, apps/dashboard/server.mjs:2202, .plans/20261202-213119-upgrade-stale-event.md:84)
2. Distinguish a current bootstrap status from a pending refresh and retain the saved key until the current result is known. Add a test for a templates or answers change while a refresh is pending. (evidence: apps/dashboard/server.mjs:1132, apps/dashboard/server.mjs:1135, .plans/20261202-213119-upgrade-stale-event.md:84)
3. Require a known current bootstrap hash before showing a stale row, and test the missing-hash case. (evidence: apps/dashboard/server.mjs:710, apps/dashboard/page/app.js:4135, .plans/20261202-213119-upgrade-stale-event.md:89)

SHOULD FIX:
1. Test the DASH_REPO identity check against the dashboard repo itself, or state that the check is unverified. (evidence: .plans/20261202-213119-upgrade-stale-event.md:112)
2. Describe the existing at-most-once event and notification behavior in the proposed documentation. (evidence: apps/dashboard/server.mjs:3451, .plans/20261202-213119-upgrade-stale-event.md:93)
3. Make the verification checks fail separately for each missing expected occurrence of upgrade-stale. (evidence: .plans/20261202-213119-upgrade-stale-event.md:140)

ADD THESE EDGE CASES:
- A PR read fails after a restart, then recovers with the same open PR.
- Templates change while a cached status refresh is pending.
- The current hash is missing.
- A second templates hash arrives while the same PR remains open.

Do not change anything the validation did not flag.
```