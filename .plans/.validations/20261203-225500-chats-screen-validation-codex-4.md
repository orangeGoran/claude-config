## Plan validation (codex): 20261203-225500-chats-screen.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Routing] The plan leaves `selected` as the Plans screen’s open plan while the owner changes the picker on Chats. The existing refresh then moves the picker back to that plan’s project when it is outside the pick — `apps/dashboard/page/app.js:5485` — so the list, counts, and URL can revert on the next changed state response. Update the refresh’s scope-following rule for the Chats screen and test a picker change when the saved plan belongs to another project.
- [Routing] The gate covers calls that open plans with `renderDetail(true)`, but `chatJump()` opens a plan’s Files view with `renderDetail(false)` — `apps/dashboard/page/app.js:3229` — so a “view in diff” action from a chat can leave the user on Chats instead of opening the file. Route this explicit navigation through `toPlans()` and test it.
- [Empty state] The plan treats an empty `state` as “not loaded” — `.plans/20261203-225500-chats-screen.md:42` — but a successful `/api/state` response can be an empty array, and the page already distinguishes first paint with `firstPaint` — `apps/dashboard/page/app.js:5468` and `apps/dashboard/page/app.js:5535`. A stale `chat` link can therefore remain on “loading” indefinitely after the last project is removed. Use an explicit successful-load indicator and test a successful empty response.

### Non-blocking concerns

- [Verification] The planned load measurement reports the new payload and times, but it does not establish a before-and-after latency comparison as D2 claims — `.plans/20261203-225500-chats-screen.md:29` and `.plans/20261203-225500-chats-screen.md:139`. Either specify a baseline or narrow the claim.

### Edge cases the plan should address

- A saved plan is outside a newly chosen Chats picker scope when a later state refresh arrives — the picker must remain where the owner put it.
- A chat’s “view in diff” link opens a file while Chats is active — the file must appear on Plans.
- A stale chat URL loads successfully against an empty registry — loading must end and the invalid selection must clear.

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
- [x] "How to verify" commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261203-225500-chats-screen.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Update the state refresh’s scope-following rule so a saved Plans selection cannot move the picker back after the owner changes it on Chats. Add a test with the saved plan outside the new scope and a subsequent changed state response. (evidence: apps/dashboard/page/app.js:5485)
2. Route the explicit “view in diff” navigation in chatJump() through toPlans() before it draws the file, and test that it opens the Files view from Chats. The existing call uses renderDetail(false), so the renderDetail(true) search does not cover it. (evidence: apps/dashboard/page/app.js:3229)
3. Distinguish an initial state that has not loaded from a successful empty state. After a successful empty response, clear an invalid chat selection and leave loading; add a test for a stale chat URL with an empty registry. (evidence: .plans/20261203-225500-chats-screen.md:42; apps/dashboard/page/app.js:5468; apps/dashboard/page/app.js:5535)

SHOULD FIX:
1. Specify a baseline for the refresh latency comparison, or narrow D2’s before-and-after claim to the measurement the plan actually performs. (evidence: .plans/20261203-225500-chats-screen.md:29; .plans/20261203-225500-chats-screen.md:139)

ADD THESE EDGE CASES:
- A saved plan outside a newly chosen Chats scope remains open as the saved plan without moving the picker on refresh.
- A chat’s “view in diff” link opens its file on Plans.
- A stale chat URL receives a successful empty state and leaves loading.

Do not change anything the validation did not flag.
```