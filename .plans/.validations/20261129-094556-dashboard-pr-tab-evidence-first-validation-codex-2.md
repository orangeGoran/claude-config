## Plan validation (codex): 20261129-094556-dashboard-pr-tab-evidence-first.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Tests] The page allow-rule test sets `CUR_ISSUES` but omits `repo` from `CUR_PR_IMG`. The planned `prImgSrc()` explicitly reads `CUR_PR_IMG.repo`, so the allowed own-repo cases will fail even when the implementation follows the plan — [.plans/20261129-094556-dashboard-pr-tab-evidence-first.md:146](/Users/gorantubic/Workspace/claude-config/.plans/20261129-094556-dashboard-pr-tab-evidence-first.md:146), [.plans/20261129-094556-dashboard-pr-tab-evidence-first.md:174](/Users/gorantubic/Workspace/claude-config/.plans/20261129-094556-dashboard-pr-tab-evidence-first.md:174) — Set `CUR_PR_IMG.repo` from each case’s `repo` value.
- [Edge cases] The section parser says a line that *starts* with three backticks toggles fence state, while the server accepts leading whitespace. An indented fence containing a heading or task can therefore be split or counted differently, causing the wrong checkbox to be shown or updated — [.plans/20261129-094556-dashboard-pr-tab-evidence-first.md:149](/Users/gorantubic/Workspace/claude-config/.plans/20261129-094556-dashboard-pr-tab-evidence-first.md:149), [apps/dashboard/server.mjs:2002](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:2002) — Align fence detection with `taskLines()` and test an indented fence containing headings and tasks.
- [Security] Attachment membership is established by an arbitrary `html` substring match, and `attachmentUrl()` falls back to fetching the asset whenever that substring occurs anywhere. An asset ID in unrelated PR text or an unrelated image URL can therefore authorize a request that is not an image belonging to that PR — [.plans/20261129-094556-dashboard-pr-tab-evidence-first.md:133](/Users/gorantubic/Workspace/claude-config/.plans/20261129-094556-dashboard-pr-tab-evidence-first.md:133), [.plans/20261129-094556-dashboard-pr-tab-evidence-first.md:140](/Users/gorantubic/Workspace/claude-config/.plans/20261129-094556-dashboard-pr-tab-evidence-first.md:140) — Require a matching allowed image element and exact asset identity before download or cache access; test IDs appearing only in text and unrelated URLs.

### Non-blocking concerns

- [Verification] The real private-attachment `body_html` shape is not verified by the proposed offline tests. The plan calls for a post-merge check in Shipyard; that check is needed to establish whether signed addresses can be resolved — [.plans/20261129-094556-dashboard-pr-tab-evidence-first.md:53](/Users/gorantubic/Workspace/claude-config/.plans/20261129-094556-dashboard-pr-tab-evidence-first.md:53).
- [References] The parent plan names the server helper `prBodyHtml()`, while this plan names it `prHtml()` — [.plans/20261127-233245-hands-off-pipeline-parent.md](/Users/gorantubic/Workspace/claude-config/.plans/20261127-233245-hands-off-pipeline-parent.md) — Align the names to keep the parent’s file map accurate.

### Edge cases the plan should address

- A URL containing literal or percent-encoded dot segments can be normalized by `new URL()` before path validation — inspect the original path before normalization so the stated rejection cases can pass.
- Two simultaneous requests for the same uncached attachment can both download it — define whether sharing the in-flight download is required and test the chosen behavior.
- A stream can fail after `fetch()` succeeds — ensure reader errors become a controlled 404 without exposing a signed URL.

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
- [x] “How to verify” commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261129-094556-dashboard-pr-tab-evidence-first.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Set CUR_PR_IMG.repo from each case's repo value in the page allow-rule test; prImgSrc reads that field, not CUR_ISSUES. (evidence: .plans/20261129-094556-dashboard-pr-tab-evidence-first.md:146, .plans/20261129-094556-dashboard-pr-tab-evidence-first.md:174)
2. Align section-parser fence detection with taskLines(), including leading whitespace, and test an indented fence containing headings and task boxes so page and server task indexes stay aligned. (evidence: .plans/20261129-094556-dashboard-pr-tab-evidence-first.md:149, apps/dashboard/server.mjs:2002)
3. Require a matching allowed image element and exact asset identity before an attachment download or cache hit; do not authorize it from an arbitrary HTML substring. Test IDs found only in text and unrelated URLs. (evidence: .plans/20261129-094556-dashboard-pr-tab-evidence-first.md:133, .plans/20261129-094556-dashboard-pr-tab-evidence-first.md:140)

SHOULD FIX:
1. Preserve the post-merge private-attachment check and state that it verifies the unproven real body_html shape. (evidence: .plans/20261129-094556-dashboard-pr-tab-evidence-first.md:53)
2. Align the parent plan's server helper name with this plan's prHtml() name. (evidence: .plans/20261127-233245-hands-off-pipeline-parent.md)

ADD THESE EDGE CASES:
- Validate the original URL path before URL normalization so literal and encoded dot segments are rejected.
- Define and test the behavior of simultaneous requests for the same uncached attachment.
- Handle stream-reader failures as controlled 404 responses without exposing signed URLs.

Do not change anything the validation did not flag.
```