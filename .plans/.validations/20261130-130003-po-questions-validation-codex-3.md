## Plan validation (codex): 20261130-130003-po-questions.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [State and events] A failed comment refresh prevents the watcher from applying trust-list changes to the saved states, even though the checklist applies them to the retained rows. If a login is removed while the read is failing, then restored before a successful read, the saved state can remain `answered:B` throughout and the restored answer produces no event. This conflicts with D19’s removal and re-addition behavior. — [.plans/20261130-130003-po-questions.md:54](/Users/gorantubic/Workspace/claude-config/.plans/20261130-130003-po-questions.md:54), [.plans/20261130-130003-po-questions.md:185](/Users/gorantubic/Workspace/claude-config/.plans/20261130-130003-po-questions.md:185) — Define how trust changes update the baseline using the last good rows without treating a failed GitHub read as a new comment read; add failure, removal and re-addition tests.

- [Input capacity] The field’s `maxlength="2000"` cannot hold every valid list allowed by the contract: 50 logins of 39 characters, joined by comma and space, need 2,048 characters. The page can therefore truncate a valid stored list and save an incomplete replacement. — [.plans/20261130-130003-po-questions.md:57](/Users/gorantubic/Workspace/claude-config/.plans/20261130-130003-po-questions.md:57), [.plans/20261130-130003-po-questions.md:187](/Users/gorantubic/Workspace/claude-config/.plans/20261130-130003-po-questions.md:187) — Raise or remove the limit and test editing and saving a maximum-length valid list.

### Non-blocking concerns

- [Editing] The focus guard applies only to the successful response’s normal paint path; a failed ledger request paints an error before reaching it. A refresh failure can therefore discard text being edited. Saving an invalid list also repaints from the stored value after the alert. — [app.js:6280](/Users/gorantubic/Workspace/claude-config/apps/dashboard/page/app.js:6280), [.plans/20261130-130003-po-questions.md:187](/Users/gorantubic/Workspace/claude-config/.plans/20261130-130003-po-questions.md:187) — Preserve the draft on refresh and save failures and test both paths.

- [Tests] The new route tests cover success, validation and 403, but do not specify a 404 case required by the skill’s endpoint checklist. The route uses 400 for an unknown group, so test an unknown route separately and document that distinction. — [.plans/20261130-130003-po-questions.md:241](/Users/gorantubic/Workspace/claude-config/.plans/20261130-130003-po-questions.md:241)

### Edge cases the plan should address

- Remove and restore a trusted login while comment reads fail, then recover the read — the display, persisted baseline and event must agree.
- Edit and save 50 valid 39-character logins — the form must preserve the complete list.
- A ledger refresh fails while the field has focus, or a save fails validation — the draft should remain available for correction.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile — this round focused on D19–D24; the full set was not independently revalidated.
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done) — full consumer search not independently repeated this round.
- [x] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [ ] Contracts respected — the field cannot represent the full accepted list.
- [x] "How to verify" commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261130-130003-po-questions.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Define how trust-list changes update the saved answer baseline from the last good comment rows when a GitHub refresh fails, without treating the failed refresh as a successful new comment read. Cover removal and restoration of a login during a failure, recovery, and the expected events. Update D19/D24, Steps, Contracts and Tests as needed. (evidence: .plans/20261130-130003-po-questions.md:54, .plans/20261130-130003-po-questions.md:185)
2. Raise or remove the trusted-logins field's 2000-character limit so it can hold 50 valid 39-character logins joined by comma and space (2048 characters). Test loading, editing and saving the maximum valid list without truncation. (evidence: .plans/20261130-130003-po-questions.md:57, .plans/20261130-130003-po-questions.md:187)

SHOULD FIX:
1. Preserve the unsaved field value when a ledger refresh fails or a save returns an error, and test both paths. The existing error paint occurs before the proposed focus guard. (evidence: apps/dashboard/page/app.js:6280, .plans/20261130-130003-po-questions.md:187)
2. Add a 404 test for an unknown route and document that an unknown group on the trusted route returns 400. (evidence: .plans/20261130-130003-po-questions.md:241)

ADD THESE EDGE CASES:
- Remove and restore a trusted login while comment reads fail, then recover the read; check the display, saved baseline and events.
- Edit and save 50 valid 39-character logins.
- A ledger refresh fails during editing, and a save fails validation; preserve the draft.

Do not change anything the validation did not flag.
```