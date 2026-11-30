## Plan validation (codex): 20261130-100004-insights-more-panels.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Project scope] Step 9 falls back to all chip names when the selected scope has no matching names — `.plans/20261130-100004-insights-more-panels.md:151`; `apps/dashboard/AGENTS.md:5` — this shows other projects’ counts under the selected project or group. Keep the empty scope empty and test that no out-of-scope data appears.
- [Picker integration] The plan says chip and group handlers use the scoped names, but the existing handlers call `insNames()` themselves — `.plans/20261130-100004-insights-more-panels.md:151`; `apps/dashboard/page/app.js:6851` — a single visible chip can be turned off because hidden projects count toward the last-chip rule, and group toggles can use the wrong membership. Update both handlers to use the same scoped names as the drawing and test switching scopes and toggling chips.
- [Redraw] The proposed PR redraw key omits `pr.isDraft` and `archived`, although Waiting for you displays draft status and excludes archived plans — `.plans/20261130-100004-insights-more-panels.md:153`; `apps/dashboard/page/app.js:4745` — changes to either field can leave the panel stale until another redraw. Include both fields in the key and test each transition.

### Non-blocking concerns

- [Reference implementation] The preview is identified as a QA artifact rather than a repository file — `.plans/20261126-113131-plans-insights-parent.md:13`; `.plans/20261130-100004-insights-more-panels.md:80` — its contents and the claimed mirroring were not verified. Provide a reviewable reference or enough specifications in the plan to verify the intended behavior.
- [Colours] `insLook()` treats the supplied list’s indices as positions in the complete registered-project list — `apps/dashboard/page/app.js:6722` — passing the picker-filtered list can assign incorrect colours. Preserve the complete list for colour lookup.

### Edge cases the plan should address

- A selected project or group has no matching chip — scoped panels must remain empty.
- The only visible chip is clicked, and a group chip is toggled after changing the picker — hidden projects must not affect the controls.
- An open PR changes draft status or its plan becomes archived without another PR-field change — Waiting for you must refresh.
- The scout or usage request fails after a previous successful reading — make clear whether stale data remains visible and how the failure is shown.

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
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261130-100004-insights-more-panels.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Remove the fallback to all chip names when the selected project or group has no matching names. Keep scoped panels empty and add a test that other projects do not appear. (evidence: .plans/20261130-100004-insights-more-panels.md:151; apps/dashboard/AGENTS.md:5)
2. Update the project-chip and group-chip handlers to use the same picker-scoped names as renderInsights, including the last-chip rule. Add tests for toggles after changing scope. (evidence: .plans/20261130-100004-insights-more-panels.md:151; apps/dashboard/page/app.js:6851)
3. Include pr.isDraft and archived in the redraw key, and test draft-status and archive transitions while Insights is open. (evidence: .plans/20261130-100004-insights-more-panels.md:153; apps/dashboard/page/app.js:4745)

SHOULD FIX:
1. Provide a reviewable preview reference or specify enough of its intended behavior in the plan to validate the mirror. The preview is identified as a QA artifact and was not verified. (evidence: .plans/20261126-113131-plans-insights-parent.md:13; .plans/20261130-100004-insights-more-panels.md:80)
2. Keep the complete project-name list for insLook colour lookup when the picker filters the displayed chips. (evidence: apps/dashboard/page/app.js:6722)

ADD THESE EDGE CASES:
- A selected project or group has no matching chip; scoped panels remain empty.
- The only visible chip is clicked, and a group chip is toggled after changing the picker.
- An open PR changes draft status or its plan becomes archived without another PR-field change.
- Scout or usage loading fails after a previous successful reading; specify how stale data and the failure are shown.

Do not change anything the validation did not flag.
```