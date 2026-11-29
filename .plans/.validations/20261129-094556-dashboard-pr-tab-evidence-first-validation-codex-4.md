## Plan validation (codex): 20261129-094556-dashboard-pr-tab-evidence-first.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Correctness] The proposed `Cache-Control: private, max-age=3600` lets the browser reuse an image without contacting the server for an hour. That bypasses the plan’s requirement to check attachment membership on every request and can show an outdated own-repo image after its branch changes. — [.plans/20261129-094556-dashboard-pr-tab-evidence-first.md:42](/Users/gorantubic/Workspace/claude-config/.plans/20261129-094556-dashboard-pr-tab-evidence-first.md:42), [.plans/20261129-094556-dashboard-pr-tab-evidence-first.md:151](/Users/gorantubic/Workspace/claude-config/.plans/20261129-094556-dashboard-pr-tab-evidence-first.md:151) — Require browser revalidation or `no-store`, and test removal of an attachment and a change to a repo image.

- [Task numbering] The plan preserves the existing renderer’s removal of HTML comments, but the server counts task-list lines inside those comments. A commented-out task before a visible task makes the page’s count differ from the server’s, so the owner cannot tick the visible box. — [app.js:2101](/Users/gorantubic/Workspace/claude-config/apps/dashboard/page/app.js:2101), [server.mjs:2002](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:2002), [server.mjs:2055](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:2055) — Specify one shared counting rule for hidden comment content and add a test with a commented-out task before a visible one.

### Non-blocking concerns

- [Verification] The real private-attachment `body_html` shape and redirect behavior remain unverified under this review’s read-only limits. The plan identifies a post-merge Shipyard check; that check is needed to establish that private pictures load. — [.plans/20261129-094556-dashboard-pr-tab-evidence-first.md:203](/Users/gorantubic/Workspace/claude-config/.plans/20261129-094556-dashboard-pr-tab-evidence-first.md:203)

### Edge cases the plan should address

- A cached image is removed from the PR, or an image at a branch ref changes, before the browser cache expires.
- A multiline HTML comment contains a task-list line before a visible task.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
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
Update the plan at .plans/20261129-094556-dashboard-pr-tab-evidence-first.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Replace the one-hour browser freshness policy with revalidation or no-store so each image load reaches the server's membership check and changed own-repo images are not served stale. Add tests for removal of an attachment and an image changing at a branch ref. (evidence: .plans/20261129-094556-dashboard-pr-tab-evidence-first.md:42, .plans/20261129-094556-dashboard-pr-tab-evidence-first.md:151)
2. Align server and page task counting for task-list lines inside multiline HTML comments, and test a commented-out task before a visible task. The page removes comments while the server counts their task lines, causing the task action's count check to reject the visible box. (evidence: apps/dashboard/page/app.js:2101, apps/dashboard/server.mjs:2002, apps/dashboard/server.mjs:2055)

SHOULD FIX:
1. Retain the post-merge Shipyard check for real private-attachment HTML and redirects; the fake-fetch tests cannot establish those integration details. (evidence: .plans/20261129-094556-dashboard-pr-tab-evidence-first.md:203)

ADD THESE EDGE CASES:
- A cached attachment is removed from the PR, or an image at a branch ref changes before browser cache expiry.
- A multiline HTML comment contains a task-list line before a visible task.

Do not change anything the validation did not flag.
```