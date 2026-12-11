## Plan validation (codex): 20261211-175008-checklist-plan-peek-and-search.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Race condition] A checklist request started before composition begins can still paint during composition. The proposed guard runs only at the start of `renderChecklist()`, but the existing request paints after awaiting `/api/ledger` — `.plans/20261211-175008-checklist-plan-peek-and-search.md:132`, `apps/dashboard/page/js/checklist/panel.js:66` and `:91` — the paint can replace the input while an input method is building a word. Recheck composition immediately before painting, and arrange a repaint after composition ends.
- [Race condition] A plan-text request can finish after the peek closes and populate the shared cache after the next peek has cleared it. The generation check protects painting but not the cache write — `.plans/20261211-175008-checklist-plan-peek-and-search.md:120` and `:123` — reopening the same plan can reuse text from the previous session, contrary to D5. Scope cache writes to the current peek session or discard results from an earlier session.
- [Integration shape] Adding `data-peek-sprint` in every `sprintRowHtml()` call also changes table links inside warning cards. Those cards call `sprintDetailHtml()` too — `apps/dashboard/page/js/checklist/sprints.js:425` and `:431`; `.plans/20261211-175008-checklist-plan-peek-and-search.md:113` — this conflicts with D3, which keeps warning-row links opening the full page. Pass an explicit peek-enabled context only for the intended live and history tables, and test the warning-card sibling.

### Non-blocking concerns

- [Documentation] The roadmap currently says there are four plans and plans 2–4 are not written, while the parent lists five and plan 3 has a file — `docs/roadmap.md:48`, `.plans/20261211-172343-dashboard-navigation-parent.md:57` — update the line to reflect the actual parent-plan state when marking plan 2 built.
- [Verification] Browser behavior, including native dialog focus and input-method event ordering, is not verified by this read-only review. The planned browser test would establish it.

### Edge cases the plan should address

- A ledger request starts before composition and returns during it — the input must survive and the completed query must eventually render.
- A plan-text request returns after the peek closes and a new peek opens — the new session must not reuse the old response.
- A warning card contains a sprint table with an open plan — its link must retain the full-page behavior.
- The current plan disappears from the sprint or plan list while its text request is pending — invalidate the pending paint even when the new selection has no plan entry.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile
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
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261211-175008-checklist-plan-peek-and-search.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Guard against a ledger request that started before composition painting while composition is in progress. Recheck composition immediately before painting and ensure compositionend schedules the deferred paint. (evidence: apps/dashboard/page/js/checklist/panel.js:66, apps/dashboard/page/js/checklist/panel.js:91, .plans/20261211-175008-checklist-plan-peek-and-search.md:132)
2. Scope plan-text cache writes to the current peek session, or discard a response from an earlier session before it can populate the cache. Add a close-and-reopen race test. (evidence: .plans/20261211-175008-checklist-plan-peek-and-search.md:120, .plans/20261211-175008-checklist-plan-peek-and-search.md:123)
3. Enable peek links only in the intended live sprint and history tables. Keep links in warning-card tables opening the full page, and test that sibling path. (evidence: apps/dashboard/page/js/checklist/sprints.js:425, apps/dashboard/page/js/checklist/sprints.js:431, .plans/20261211-175008-checklist-plan-peek-and-search.md:113)

SHOULD FIX:
1. When updating the roadmap parent line, correct its plan count and written-plan status to match the parent plan. (evidence: docs/roadmap.md:48, .plans/20261211-172343-dashboard-navigation-parent.md:57)

ADD THESE EDGE CASES:
- A ledger request starts before composition and returns during it; preserve the input and render the completed query.
- A plan-text request returns after close and reopening; do not reuse that response in the new session.
- A warning card contains a sprint table with an open plan; its link opens the full page.
- The current plan disappears while its text request is pending; invalidate that request even if the new selection has no plan entry.

Do not change anything the validation did not flag.
```