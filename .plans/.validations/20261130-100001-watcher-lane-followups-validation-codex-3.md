## Plan validation (codex): 20261130-100001-watcher-lane-followups.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Security] The waiting list and warning chips put plan-derived conditions, notes, file paths and slugs into HTML, but Step 14 does not require escaping them. The existing drawer escapes text and attributes separately — [app.js:4122](/Users/gorantubic/Workspace/claude-config/apps/dashboard/page/app.js:4122), [app.js:4132](/Users/gorantubic/Workspace/claude-config/apps/dashboard/page/app.js:4132), [plan:154](/Users/gorantubic/Workspace/claude-config/.plans/20261130-100001-watcher-lane-followups.md:154) — a crafted plan or lane result could inject markup or an attribute into the dashboard — require `esc()` for text and `escA()` for attributes, with a test containing HTML and quotes.
- [Edge cases] The release check treats the absence of an open or merged PR in `allByBranch` as proof that none exists, but the PR list covers at most the newest 200 PRs, keeps only the newest PR per branch, and retains cached results after a failed refresh — [server.mjs:2055](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:2055), [server.mjs:2072](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:2072), [server.mjs:2078](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:2078), [plan:143](/Users/gorantubic/Workspace/claude-config/.plans/20261130-100001-watcher-lane-followups.md:143) — an open or merged PR can be missed or a stale PR can release a currently running blocker, contrary to owner decision 1A — define and test a reliable branch-specific PR lookup and its failure behavior before deciding release.

### Non-blocking concerns

- [Error handling] `redact()` removes recognized secret patterns but does not remove arbitrary local paths from checker stderr. D6 says no local path goes into an event — [watch.mjs:119](/Users/gorantubic/Workspace/claude-config/apps/dashboard/watch.mjs:119), [plan:40](/Users/gorantubic/Workspace/claude-config/.plans/20261130-100001-watcher-lane-followups.md:40) — either sanitize paths explicitly or narrow that claim and test the chosen behavior.

### Edge cases the plan should address

- A checker returns plan text containing HTML, quotes or an attribute payload — the drawer must display it as text.
- A PR refresh fails, a branch has multiple PRs, or its PR falls outside the newest 200 — release must follow the owner’s rule with a known PR state.
- A checker error includes a local path outside the command-failure line — the event should follow the plan’s stated privacy behavior.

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
Update the plan at .plans/20261130-100001-watcher-lane-followups.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Require HTML escaping for every plan- and lane-derived value added to the waiting list and warning chips: use esc() for text and escA() for attributes. Add a test with HTML and quote payloads. (evidence: apps/dashboard/page/app.js:4122, apps/dashboard/page/app.js:4132, .plans/20261130-100001-watcher-lane-followups.md:154)
2. Define and test a reliable branch-specific PR lookup and its failure behavior before releasing a running blocker. The existing allByBranch cache reads at most 200 PRs, keeps only the newest PR per branch, and retains old data on refresh failure. Preserve owner decision 1A: only a still-running run without an open or merged PR holds. (evidence: apps/dashboard/server.mjs:2055, apps/dashboard/server.mjs:2072, apps/dashboard/server.mjs:2078, .plans/20261130-100001-watcher-lane-followups.md:143)

SHOULD FIX:
1. Sanitize local paths from checker error text before writing events, or narrow D6's claim that no local path can appear; test the chosen behavior. (evidence: apps/dashboard/watch.mjs:119, .plans/20261130-100001-watcher-lane-followups.md:40)

ADD THESE EDGE CASES:
- A checker returns plan text containing HTML, quotes or an attribute payload.
- A PR refresh fails, a branch has multiple PRs, or its PR falls outside the newest 200.
- A checker error includes a local path outside the command-failure line.

Do not change anything the validation did not flag.
```