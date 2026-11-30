## Plan validation (codex): 20261130-100001-watcher-lane-followups.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Safety] A successful lane checker can return JSON `null`, `false`, or `0`. Step 6 treats a falsy result as “no lane check” and launches the plan, although D6 requires invalid lane data to hold it. `runLanes()` returns parsed JSON without validating its shape. — [plan:132](/Users/gorantubic/Workspace/claude-config/.plans/20261130-100001-watcher-lane-followups.md:132), [server.mjs:264](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:264) — Distinguish a project with no checker from an invalid checker result; pass every checker result through validation and test falsy JSON values.

- [Safety] `laneHold()` skips a holder missing from `plans[]`. A manual launch can start during the lane-check await, but the checker’s snapshot may not contain that plan. The watcher can then launch a conflicting plan without knowing the holder’s files. — [plan:126](/Users/gorantubic/Workspace/claude-config/.plans/20261130-100001-watcher-lane-followups.md:126), [server.mjs:2678](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:2678) — Hold when a known live or starting holder has no usable footprint, and test a manual launch that begins while the lane checker runs.

- [Security] The proposed failure reason copies the lane checker’s error into an event and notification after only truncating it. `runLanes()` constructs that error from the subprocess error, and the dashboard’s existing contract requires command output to have secrets removed. — [plan:125](/Users/gorantubic/Workspace/claude-config/.plans/20261130-100001-watcher-lane-followups.md:125), [server.mjs:267](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:267), [watch.mjs:114](/Users/gorantubic/Workspace/claude-config/apps/dashboard/watch.mjs:114) — Redact the error before storing, emitting, or displaying it, and test a secret-bearing error.

### Non-blocking concerns

- [State] The plan updates a saved hold only when its reason or blocker slugs change. If the same blockers hold different files, the stored files and chip title remain stale. — [plan:132](/Users/gorantubic/Workspace/claude-config/.plans/20261130-100001-watcher-lane-followups.md:132) — Refresh the saved hold’s file list without emitting another notification.

- [Verification] The conductor files are specified as coming from a prerequisite branch, so their final signatures and integration cannot be verified against the current checkout. — [plan:24](/Users/gorantubic/Workspace/claude-config/.plans/20261130-100001-watcher-lane-followups.md:24) — Recheck `eventLine()` and event delivery after the prerequisite merges.

### Edge cases the plan should address

- A checker returns valid JSON of the wrong type, including `null` or `false` — the watcher must hold the candidate.
- A new manual launch is absent from the lane snapshot — its unknown footprint must not be treated as free.
- A checker error contains a token or URL query — persisted events and notifications must contain only redacted text.
- A blocker’s file list changes while its slug remains the same — the displayed hold must reflect the current files without repeated notifications.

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
Update the plan at .plans/20261130-100001-watcher-lane-followups.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Distinguish a project without a lane checker from a checker that returns invalid falsy JSON. Validate every checker result and hold the candidate when the result is invalid; add tests for null, false, and 0. (evidence: .plans/20261130-100001-watcher-lane-followups.md:132; apps/dashboard/server.mjs:264)
2. Hold a candidate when a known live or starting holder is absent from the lane snapshot or lacks a usable footprint. Add a test where a manual launch starts during the lane-check await. (evidence: .plans/20261130-100001-watcher-lane-followups.md:126; apps/dashboard/server.mjs:2678)
3. Redact lane-check errors before they enter saved holds, events, or notifications, and test a secret-bearing error. (evidence: .plans/20261130-100001-watcher-lane-followups.md:125; apps/dashboard/server.mjs:267; apps/dashboard/watch.mjs:114)

SHOULD FIX:
1. Refresh the saved hold’s file list when the blocker slugs remain the same but their shared files change, without sending another notification. (evidence: .plans/20261130-100001-watcher-lane-followups.md:132)
2. Recheck the conductor eventLine signature and event delivery after the prerequisite merges. (evidence: .plans/20261130-100001-watcher-lane-followups.md:24)

ADD THESE EDGE CASES:
- The checker returns valid JSON of the wrong type, including null or false.
- A manual launch begins during the lane check and is absent from its snapshot.
- A checker error contains a token or URL query.
- A blocker retains the same slug while its shared file list changes.

Do not change anything the validation did not flag.
```