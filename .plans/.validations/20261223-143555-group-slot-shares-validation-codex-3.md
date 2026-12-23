## Plan validation (codex): 20261223-143555-group-slot-shares.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Wiring] The planned `startReadyReader(ctx)` extraction does not provide the `goUnfetched` map that `refreshOrder()` reads and `watchProject()` updates — `apps/dashboard/features/watcher/watcher.mjs:549`, `:553`, `:662`, `:672`; `.plans/20261223-143555-group-slot-shares.md:152` — a literal move leaves the reader without that binding, and its catch can return without updating start readiness — pass the same map to both consumers and test a failed fetch followed by a refresh.
- [Project rules] The Settings panel is instructed to statically import the launch feature, with no missing-feature fallback — `apps/dashboard/AGENTS.md:15`; `.plans/20261223-143555-group-slot-shares.md:77`; `apps/dashboard/routes/page.mjs:82` — this breaks the required feature-loading boundary and can prevent the Settings module from loading when launch is absent — pass the card through `FEATURE_PAGES` with a fallback and test the missing-feature case.
- [Scheduling] The hold reset detects a start only when a group’s running count increases — `.plans/20261223-143555-group-slot-shares.md:140`; `apps/dashboard/features/launch/routes.mjs:364` — if one run ends and another starts between checks, the count can stay unchanged and an expired skip survives despite the promised reset — track a group-specific start signal and test simultaneous completion and start.
- [Settings] The plan promises that the first save fixes the displayed defaults, but posts shares only when their values changed and requires an unchanged form to post nothing — `.plans/20261223-143555-group-slot-shares.md:43`, `:175`, `:199`; `apps/dashboard/features/settings/panel.js:281` — the owner cannot save the displayed defaults without changing them, so later registry changes can unexpectedly change shares — expose whether settings have been saved and provide a first-save path for unchanged defaults.
- [Error handling] JSON `null` reaches the shared request handler’s exception response before the new route runs — `apps/dashboard/server.mjs:709`, `:711`, `:714`; `.plans/20261223-143555-group-slot-shares.md:67` — the proposed endpoint returns an internal exception string, contrary to the validation rule for new error paths — handle a null POST body before project lookup, return a fixed validation error, and test the response.

### Non-blocking concerns

- [Documentation] The roadmap step says all other child plans are unwritten, but the parent already names a written plan 2a — `.plans/20261223-143555-group-slot-shares.md:179`; `.plans/20261223-143554-global-conductor-parent.md:60` — record the current status of each child when updating the roadmap.

### Edge cases the plan should address

- A failed origin fetch for an ordered go plan, followed by a start-order refresh — the moved reader must see the same fetch-failure state as the watcher.
- A run ends while another run of the same skipped group starts between gate checks — an unchanged running count must not preserve the skip.
- The owner saves the initial weights without editing them, then a group is added or renamed — the saved values must remain fixed.
- The launch feature is absent while Settings is present — Settings must still load.
- A POST body is JSON `null` — the response must be a fixed validation error without an internal exception.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [ ] Docs: current state only respected
- [x] Contracts respected
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261223-143555-group-slot-shares.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Pass the same goUnfetched map to the extracted startReadyReader and the watcher, and test a failed origin fetch followed by a start-order refresh. (evidence: apps/dashboard/features/watcher/watcher.mjs:549, :553, :662, :672; .plans/20261223-143555-group-slot-shares.md:152)
2. Replace the static Settings-to-launch feature import with FEATURE_PAGES wiring and a missing-feature fallback. Add a test with Settings present and launch absent. (evidence: apps/dashboard/AGENTS.md:15; apps/dashboard/routes/page.mjs:82; .plans/20261223-143555-group-slot-shares.md:77)
3. Track a group-specific start signal so a start clears an expired share skip even when another run ends and the group’s running count stays unchanged. Add a test for that case. (evidence: .plans/20261223-143555-group-slot-shares.md:140; apps/dashboard/features/launch/routes.mjs:364)
4. Expose whether group shares have been saved and allow the owner to save the displayed defaults without first changing them. Test that later registry changes do not alter those saved values. (evidence: .plans/20261223-143555-group-slot-shares.md:43, :175, :199; apps/dashboard/features/settings/panel.js:281)
5. Handle a JSON null POST body before project lookup, return a fixed validation error without an internal exception string, and test that response for /api/group-shares. (evidence: apps/dashboard/server.mjs:709, :711, :714; .plans/20261223-143555-group-slot-shares.md:67)

SHOULD FIX:
1. Update the roadmap step to reflect the actual status of each child plan, including the already written plan 2a. (evidence: .plans/20261223-143555-group-slot-shares.md:179; .plans/20261223-143554-global-conductor-parent.md:60)

ADD THESE EDGE CASES:
- An ordered go plan’s origin fetch fails, then the start order refreshes.
- A run ends while another run of the same skipped group starts between gate checks.
- The owner saves the initial weights unchanged, then a group is added or renamed.
- Settings loads when the launch feature is absent.
- POST /api/group-shares receives JSON null.

Do not change anything the validation did not flag.
```