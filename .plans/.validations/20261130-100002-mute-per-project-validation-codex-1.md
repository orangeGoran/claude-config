## Plan validation (codex): 20261130-100002-mute-per-project.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Data safety] The proposed `saveMute()` reads and replaces the whole registry. Two bell saves, or a bell save concurrent with Settings or a group save, can each read the same snapshot and overwrite the other’s changes — [app.js:6245](/Users/gorantubic/Workspace/claude-config/apps/dashboard/page/app.js:6245), [server.mjs:4309](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:4309). Disabling one bell does not protect other bells, tabs or registry writers. Use a server-side targeted update or concurrency control that preserves unrelated changes, and test overlapping saves.
- [Data safety] The plan knowingly allows an already-open Settings form to restore an old mute value when saved — [app.js:3773](/Users/gorantubic/Workspace/claude-config/apps/dashboard/page/app.js:3773), [app.js:3855](/Users/gorantubic/Workspace/claude-config/apps/dashboard/page/app.js:3855). This can silently turn notifications back on after the user muted them. Preserve the current mute values when Settings saves and test both mute and unmute while Settings is open.
- [Integration] The plan assumes `refresh()` immediately updates the bell and the alert guard, but `refreshOnce()` defers applying a changed state while a text selection is live — [app.js:4713](/Users/gorantubic/Workspace/claude-config/apps/dashboard/page/app.js:4713). After a successful mute, the page can keep the old `state` and continue alerting until the selection clears. Apply mute changes to alert decisions promptly while preserving the selection, and test that case.

### Non-blocking concerns

- [Error handling] A failed registry fetch can reject before `saveMute()` returns an answer, leaving the disabled bell without the planned error message — [app.js:6245](/Users/gorantubic/Workspace/claude-config/apps/dashboard/page/app.js:6245). Handle rejected requests and restore the control.
- [Verification] The `grep` checks only prove that a matching string exists; they do not prove every caller passes the project or that the bell works — [20261130-100002-mute-per-project.md:178](/Users/gorantubic/Workspace/claude-config/.plans/20261130-100002-mute-per-project.md:178). Keep the behavioral tests as the verification gate.
- [Not verified] The claim about the conductor branch could not be verified from the checked files. Compare that branch with the actual base available when implementation starts.

### Edge cases the plan should address

- Simultaneous saves from different bells, tabs, Settings and group controls — each must preserve unrelated registry changes.
- A registry request fails or returns malformed data — the control must recover and show a useful error.
- A mute is saved while page text is selected — the mute must take effect without destroying the selection.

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
- [ ] "How to verify" commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261130-100002-mute-per-project.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Replace the whole-registry read/modify/write mute flow with a targeted server update or concurrency control that preserves unrelated registry changes. Add tests for overlapping bell, group and Settings saves across tabs. (evidence: apps/dashboard/page/app.js:6245, apps/dashboard/server.mjs:4309)
2. Preserve current mute values when a Settings form opened before a bell change is saved. Test both mute and unmute while Settings is open. (evidence: apps/dashboard/page/app.js:3773, apps/dashboard/page/app.js:3855)
3. Make a successful mute update the page's alert decisions promptly even when a live text selection delays the normal state repaint. Preserve the selection and test this case. (evidence: apps/dashboard/page/app.js:4713)

SHOULD FIX:
1. Handle rejected or malformed registry requests, show an error and restore the disabled bell. (evidence: apps/dashboard/page/app.js:6245)
2. Make behavioral tests, rather than string-presence grep checks, the verification gate for caller wiring and bell behavior. (evidence: .plans/20261130-100002-mute-per-project.md:178)
3. Recheck the conductor branch against the actual implementation base before relying on the claim that it adds no notification caller. (evidence: .plans/20261130-100002-mute-per-project.md:98)

ADD THESE EDGE CASES:
- Simultaneous saves from different bells, tabs, Settings and group controls.
- Failed or malformed registry responses.
- Saving a mute while page text is selected.

Do not change anything the validation did not flag.
```