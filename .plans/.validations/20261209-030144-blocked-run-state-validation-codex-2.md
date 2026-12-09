## Plan validation (codex): 20261209-030144-blocked-run-state.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Duplicate side effects] The page can alert twice when a live run stops with `run.blocked`: both the existing stop branch and the proposed `wasBlocked` branch match the same transition. The proposed source check would not detect duplicate alerts. — `.plans/20261209-030144-blocked-run-state.md:112`, `apps/dashboard/page/app.js:5606` — Make one branch own the alert and add a behavioral test that asserts one alert for that transition.
- [State persistence] The plan sets `next.lostRung` in the notification loop, after the watcher saves `next`. The PID therefore is not durably recorded before notification, and a later transition or restart can ring again for the same lost session. — `.plans/20261209-030144-blocked-run-state.md:110`, `apps/dashboard/server.mjs:4082` — Calculate and persist the lost-session markers before `saveWatch()`, while retaining the saved markers for notification decisions.
- [Secrets] The proposed Bash filter accepts any first or second word consisting of letters, digits, dots, underscores, slashes or hyphens. A command such as `echo secret-value` would send that value as a denial reason; the plan also copies status text into the reason without a comparable restriction. The existing `redact()` handles named patterns, not arbitrary secrets. — `.plans/20261209-030144-blocked-run-state.md:104`, `.plans/20261209-030144-blocked-run-state.md:106`, `apps/dashboard/watch.mjs:175` — Use a safe, explicitly bounded representation that cannot expose arbitrary arguments or status content, and test secret-like values in both sources before they reach state, events and notifications.

### Non-blocking concerns

- [Verification] The browser-test comparison assumes the existing dashboard on port 4899 has the same throwaway project and reports as the test server, but the plan does not explain how it obtains them. — `.plans/20261209-030144-blocked-run-state.md:157` — Specify a reproducible baseline using the same isolated data.
- [Coverage] The page test checks source text rather than behavior, so it cannot establish that alerts fire once or that the first load is quiet. — `.plans/20261209-030144-blocked-run-state.md:129` — Exercise the transitions in a page harness.

### Edge cases the plan should address

- A blocked transition that coincides with a live-to-stopped transition — it must produce one page alert.
- A lost session that flips to running and back after a watcher restart — its persisted PID must prevent a second notification.
- A denied command or report status containing an arbitrary secret that does not match `redact()` patterns — it must not enter the new event or notification.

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
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261209-030144-blocked-run-state.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make one page-alert branch own a transition where a live run stops with run.blocked, and add a behavioral test that asserts exactly one alert. Both proposed branches currently match that transition. (evidence: .plans/20261209-030144-blocked-run-state.md:112; apps/dashboard/page/app.js:5606)
2. Compute and persist lostRung markers before saveWatch(), while using the previously saved markers to decide whether to notify. The notification loop follows the state save, so the proposed assignment is not durable at that point. (evidence: .plans/20261209-030144-blocked-run-state.md:110; apps/dashboard/server.mjs:4082)
3. Define a safe, explicitly bounded representation for denial and status reasons that cannot expose arbitrary command arguments or status content. Test secret-like values that do not match redact() patterns before the values reach state, events and notifications. The proposed first-two-word filter permits arbitrary secret values. (evidence: .plans/20261209-030144-blocked-run-state.md:104; .plans/20261209-030144-blocked-run-state.md:106; apps/dashboard/watch.mjs:175)

SHOULD FIX:
1. Specify how the browser comparison uses the same isolated project and reports for both versions; the existing dashboard is not shown to have the throwaway data. (evidence: .plans/20261209-030144-blocked-run-state.md:157)
2. Replace or supplement the page source check with behavioral transition tests, including first-load silence. (evidence: .plans/20261209-030144-blocked-run-state.md:129)

ADD THESE EDGE CASES:
- A blocked transition coincides with a live-to-stopped transition and produces one page alert.
- A lost session flips to running and back after a watcher restart and does not ring again for the same PID.
- A denied command or report status contains an arbitrary secret that does not match redact() patterns.

Do not change anything the validation did not flag.
```