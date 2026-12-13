## Plan validation (codex): 20261212-224014-po-blocking-questions.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Duplicate side effects] A failed or interrupted create can leave an issue created but not linked to the parent. The plan retries whenever the parent’s sub-issue list has no marker, so it can create a duplicate. The preceding 4b plan explicitly handles an unknown create result and an unlinked issue. — `.plans/20261212-224014-po-blocking-questions.md:47`, `.plans/20261207-210433-po-questions-sub-issues.md:44` — Add durable create-attempt and recovery handling; do not retry an uncertain create until the result is resolved. Test a lost response and an issue created without a parent link.

- [Answer delivery] The first successful read of a ticket is a baseline and emits no answer event. If the PO answers before that read, the answer is stored without the event needed to send it to a lead, leaving the plan held. — `apps/dashboard/features/checklist/questions.mjs:231`, `apps/dashboard/features/checklist/questions.mjs:248`, `.plans/20261212-224014-po-blocking-questions.md:19` — Specify a durable way to deliver an already-answered blocking question on the first read without replaying old answers, and test that timing.

- [Data loss] `poQuestions()` reuses `sectionBullets()`, which silently truncates each bullet to 300 characters and ignores bullets after the first 50. A longer valid question can therefore be posted with a truncated option, or an omitted question can cease to hold the plan after earlier bullets are removed. — `apps/dashboard/features/conductor/conductor.mjs:44`, `apps/dashboard/features/conductor/conductor.mjs:453`, `.plans/20261212-224014-po-blocking-questions.md:131` — Preserve complete PO bullets or explicitly reject over-limit sections before posting and holding; test both limits.

- [Parent-plan discrepancy] The child permits other plans of the same ticket to run and permits `dash push`, while the parent says the hold covers plans of the same ticket and includes `dash push`. — `.plans/20261212-224014-po-blocking-questions.md:49`, `.plans/20261123-100855-orchestrator-parent.md:105` — Resolve the conflicting scope with the owner and make the parent and child consistent before implementation.

### Non-blocking concerns

- [References] `listSubIssues()` and `poAnswerNote()` are dependencies proposed by the plans this plan waits for; they are not yet present in this checkout. Their final signatures and wiring need rechecking after those plans merge. — `.plans/20261212-224014-po-blocking-questions.md:34`, `.plans/20261212-224014-po-blocking-questions.md:120`.

- [Question options] The parser permits options beyond B, but the issue body tells the PO only how to select A or B. State all available choices in the reply instruction and test an answer selecting C. — `.plans/20261212-224014-po-blocking-questions.md:45`, `.plans/20261212-224014-po-blocking-questions.md:46`.

### Edge cases the plan should address

- A PO answers before the watcher’s first successful ticket read.
- GitHub creates an issue but the create response is lost, or the issue is not linked to its parent.
- A question exceeds 300 characters or the section contains more than 50 bullets.
- A question has three or more options and the PO selects an option beyond B.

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
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261212-224014-po-blocking-questions.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Add durable create-attempt and recovery handling so a lost create response or an issue created without a parent link cannot cause a duplicate on retry. Test both cases. (evidence: .plans/20261212-224014-po-blocking-questions.md:47; .plans/20261207-210433-po-questions-sub-issues.md:44)
2. Specify durable delivery of an already-answered blocking question on a ticket's first successful read, without replaying old answers, and test that timing. (evidence: apps/dashboard/features/checklist/questions.mjs:231; apps/dashboard/features/checklist/questions.mjs:248; .plans/20261212-224014-po-blocking-questions.md:19)
3. Preserve complete PO question bullets or reject sections that exceed the existing 300-character and 50-bullet limits before posting or deciding whether to hold. Test both limits. (evidence: apps/dashboard/features/conductor/conductor.mjs:44; apps/dashboard/features/conductor/conductor.mjs:453; .plans/20261212-224014-po-blocking-questions.md:131)
4. Resolve with the owner whether the hold covers other plans of the same ticket and whether it blocks dash push; make the parent and child plans consistent with that decision. (evidence: .plans/20261212-224014-po-blocking-questions.md:49; .plans/20261123-100855-orchestrator-parent.md:105)

SHOULD FIX:
1. Recheck the final signatures and wiring of listSubIssues() and poAnswerNote() after their prerequisite plans merge. (evidence: .plans/20261212-224014-po-blocking-questions.md:34; .plans/20261212-224014-po-blocking-questions.md:120)
2. Tell the PO how to select every available option, including C and later options, and test an answer selecting C. (evidence: .plans/20261212-224014-po-blocking-questions.md:45; .plans/20261212-224014-po-blocking-questions.md:46)

ADD THESE EDGE CASES:
- An answer arrives before the watcher's first successful ticket read.
- A create response is lost or the created issue is not linked to its parent.
- A question exceeds 300 characters or the section has more than 50 bullets.
- A PO selects an option beyond B.

Do not change anything the validation did not flag.
```