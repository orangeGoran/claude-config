## Plan validation (codex): 20261129-094556-dashboard-pr-tab-evidence-first.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Security / repository identity] The allow rule checks the project’s `origin` repository, but the download uses `repos/{owner}/{repo}`, which can resolve to a different GitHub CLI base repository. An allowed URL can therefore return an image from another repository at the same ref and path — the discrepancy is acknowledged in [.plans/20261129-094556-dashboard-pr-tab-evidence-first.md:45](/Users/gorantubic/Workspace/claude-config/.plans/20261129-094556-dashboard-pr-tab-evidence-first.md:45), and the proposed call is at [.plans/20261129-094556-dashboard-pr-tab-evidence-first.md:145](/Users/gorantubic/Workspace/claude-config/.plans/20261129-094556-dashboard-pr-tab-evidence-first.md:145); `issuesUrlFor()` derives its value from `origin` at [server.mjs:185](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:185). Use the validated owner and repository explicitly in the API call, and test a project whose GitHub CLI base differs from `origin`.

- [Integration shape] The section parser splits the first decision-sheet start and end comments across separate rendered sections, while the unchanged renderer removes comments only when both delimiters occur in the same input — the proposed split and renderer are at [.plans/20261129-094556-dashboard-pr-tab-evidence-first.md:153](/Users/gorantubic/Workspace/claude-config/.plans/20261129-094556-dashboard-pr-tab-evidence-first.md:153) and [.plans/20261129-094556-dashboard-pr-tab-evidence-first.md:155](/Users/gorantubic/Workspace/claude-config/.plans/20261129-094556-dashboard-pr-tab-evidence-first.md:155); the current removal is in [app.js:2100](/Users/gorantubic/Workspace/claude-config/apps/dashboard/page/app.js:2100). The normal plan 2 body can display raw marker text. Preserve marker detection while removing each complete HTML comment before rendering, and test the rendered output for both markers.

### Non-blocking concerns

- [Discrepancy] A slash-containing ref cannot always be recognized from the URL: `auto/x/docs/shot.png` can also mean ref `auto` and path `x/docs/shot.png`. The proposed one-segment parsing may display a different existing image instead of falling back to a link — [.plans/20261129-094556-dashboard-pr-tab-evidence-first.md:39](/Users/gorantubic/Workspace/claude-config/.plans/20261129-094556-dashboard-pr-tab-evidence-first.md:39). Describe this ambiguity accurately and test it, or resolve refs before displaying the image.
- [Not verified] The private attachment `body_html` shape and real redirect behavior cannot be proved by reading this repository. The plan provides a post-merge check, but the core private-image path remains unverified until that check runs — [.plans/20261129-094556-dashboard-pr-tab-evidence-first.md:198](/Users/gorantubic/Workspace/claude-config/.plans/20261129-094556-dashboard-pr-tab-evidence-first.md:198).

### Edge cases the plan should address

- A PR body with the first decision-sheet markers on opposite sides of a section heading — both comments must remain invisible while the correct section retains decision styling.
- An own-repository picture whose URL has an ambiguous slash-containing ref and whose shorter ref also exists — the dashboard must not silently present unrelated evidence.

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
Update the plan at .plans/20261129-094556-dashboard-pr-tab-evidence-first.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Use the explicitly validated origin owner and repository in the own-repo image API call, rather than GitHub CLI's potentially different {owner}/{repo} base. Add a test where the CLI base differs from origin and verify that the image comes only from the validated repository. (evidence: .plans/20261129-094556-dashboard-pr-tab-evidence-first.md:45, .plans/20261129-094556-dashboard-pr-tab-evidence-first.md:145, apps/dashboard/server.mjs:185)
2. Preserve decision-marker detection while removing complete HTML comments from each rendered section. Add a rendered-output test with the first decision-sheet start and end markers on opposite sides of the Needs you heading; assert that neither marker is visible and that Needs you retains decision styling. (evidence: .plans/20261129-094556-dashboard-pr-tab-evidence-first.md:153, .plans/20261129-094556-dashboard-pr-tab-evidence-first.md:155, apps/dashboard/page/app.js:2100)

SHOULD FIX:
1. Correct the claim that slash-containing refs always fall back to a link. Specify and test how an ambiguous URL behaves when both the shorter ref and the intended slash-containing ref exist, or resolve the ref before showing the image. (evidence: .plans/20261129-094556-dashboard-pr-tab-evidence-first.md:39)
2. Keep the private GitHub attachment HTML shape and real redirect behavior identified as unverified until the specified post-merge check provides evidence. (evidence: .plans/20261129-094556-dashboard-pr-tab-evidence-first.md:198)

ADD THESE EDGE CASES:
- Decision-sheet markers split across section boundaries.
- An ambiguous slash-containing ref where the shorter ref also exists and contains a different image.

Do not change anything the validation did not flag.
```