## Plan validation (codex): 20261211-175008-checklist-plan-peek-and-search.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Behavior] The search handler sets `ctx.ckView = 'sprint'`, but clearing the query does not restore the previous view. The plan also expects the Now view to return after clearing — `.plans/20261211-175008-checklist-plan-peek-and-search.md:118`, `.plans/20261211-175008-checklist-plan-peek-and-search.md:153`; the existing view state is shared through `checklistOperations` in `apps/dashboard/page/app.js:3837` — a search started from Now leaves the checklist in Sprint view. Keep the temporary search view separate from `ckView`, or save and restore the prior view, and test that transition.

- [Accessibility] The reduced-motion rule disables the animation that triggers removal of `ck-blink`, while the close behavior relies on `animationend` to remove it — `.plans/20261211-175008-checklist-plan-peek-and-search.md:36`, `.plans/20261211-175008-checklist-plan-peek-and-search.md:119` — the outline can remain indefinitely for an owner who prefers reduced motion. Give the static outline an explicit timed cleanup and test repeated closes with reduced motion enabled.

- [Behavior] `peekPlanText()` reads every response as text and caches it without checking `response.ok` — `.plans/20261211-175008-checklist-plan-peek-and-search.md:115` — HTTP errors resolve normally, so an error response can be rendered and cached as plan content instead of showing the specified failure message. Check the response before reading and caching it; do not cache failures, and cover an HTTP error followed by a successful retry.

### Non-blocking concerns

- [Parent plan] The parent says search filters the **plans** of every sprint, while this plan returns whole matching ticket rows, including their other plan links — `.plans/20261211-172343-dashboard-navigation-parent.md:36`, `.plans/20261211-175008-checklist-plan-peek-and-search.md:37`. Clarify whether ticket-level results satisfy the owner’s decision before treating the behavior as settled.

- [Keyboard] D8 excludes `[contenteditable]`, but the proposed selector excludes only `[contenteditable="true"]` — `.plans/20261211-175008-checklist-plan-peek-and-search.md:38`, `.plans/20261211-175008-checklist-plan-peek-and-search.md:117`. Include empty and inherited editable regions so `/` does not steal their input.

### Edge cases the plan should address

- A pending plan-text request completes after the peek closes or reopens — invalidate the request on close and verify that an old response cannot update a later peek.
- A search repaint is pending when Esc clears the field or the checklist changes — cancel or invalidate the pending repaint so stale input cannot return or affect the new view.
- The same plan appears in multiple ticket rows — define which row blinks on close and test it.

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
Update the plan at .plans/20261211-175008-checklist-plan-peek-and-search.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Keep the temporary search view separate from ckView, or save and restore the previous view when the query clears; add a test that starts in Now, searches, and clears. The current handler changes ckView but the test expects Now to return. (evidence: .plans/20261211-175008-checklist-plan-peek-and-search.md:118, .plans/20261211-175008-checklist-plan-peek-and-search.md:153, apps/dashboard/page/app.js:3837)
2. Add explicit timed cleanup for the reduced-motion row outline and test repeated closes with reduced motion enabled. The reduced-motion rule disables the animation whose animationend event removes ck-blink. (evidence: .plans/20261211-175008-checklist-plan-peek-and-search.md:36, .plans/20261211-175008-checklist-plan-peek-and-search.md:119)
3. Check response.ok before reading and caching plan text; do not cache failed responses, and test an HTTP error followed by a successful retry. (evidence: .plans/20261211-175008-checklist-plan-peek-and-search.md:115)

SHOULD FIX:
1. Clarify with the owner whether returning whole matching ticket rows, including other plan links, satisfies the parent decision to filter plans. (evidence: .plans/20261211-172343-dashboard-navigation-parent.md:36, .plans/20261211-175008-checklist-plan-peek-and-search.md:37)
2. Exclude empty and inherited contenteditable regions from the slash shortcut, not only contenteditable="true". (evidence: .plans/20261211-175008-checklist-plan-peek-and-search.md:38, .plans/20261211-175008-checklist-plan-peek-and-search.md:117)

ADD THESE EDGE CASES:
- Invalidate pending plan-text requests on close so an old response cannot update a reopened peek.
- Cancel or invalidate a pending search repaint when Esc clears the field or the checklist changes.
- Define and test which row blinks when one plan appears in multiple ticket rows.

Do not change anything the validation did not flag.
```