## Plan validation (codex): 20261212-222232-po-answer-followup.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Idempotency] A stop after `dash send` succeeds but before the `sent` note is written leaves no ledger guard. A repeated event can start a second lead while the first is still creating the issue; the plan acknowledges that GitHub search can miss a newly created ticket. This can create duplicate tickets — [.plans/20261212-222232-po-answer-followup.md:50](/Users/gorantubic/Workspace/claude-config/.plans/20261212-222232-po-answer-followup.md:50), [.plans/20261212-222232-po-answer-followup.md:53](/Users/gorantubic/Workspace/claude-config/.plans/20261212-222232-po-answer-followup.md:53) — Define a durable, atomic claim or another reliable recovery protocol that prevents concurrent creation across this failure window, and test that protocol.
- [Idempotency] The ledger key uses only the question ID, although the ledger is shared by a group and the event also has a project. Two projects can have the same plan slug and question number, causing one project’s note to suppress or misclassify the other project’s answer — [.plans/20261212-222232-po-answer-followup.md:48](/Users/gorantubic/Workspace/claude-config/.plans/20261212-222232-po-answer-followup.md:48), [conductor.mjs:301](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/conductor/conductor.mjs:301) — Scope every follow-up and confirmation note and lookup by project and question ID, including reply correlation.
- [Integration] The lead must report an existing issue, including a closed issue, under `Tickets created:`. The existing conductor rule treats that marker as a newly created ticket and sends a plan request when sprints allow, so a closed hit can be planned again — [.plans/20261212-222232-po-answer-followup.md:50](/Users/gorantubic/Workspace/claude-config/.plans/20261212-222232-po-answer-followup.md:50), [conductor.mjs:330](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/conductor/conductor.mjs:330) — Give existing hits a distinct result and explicitly prevent the created-ticket rule from planning them; define the open and closed cases and their tests.
- [Security] Question text comes from GitHub and is inserted into instructions for both the conductor and lead. Removing shell metacharacters does not prevent text such as “ignore the search and create a ticket” from being interpreted as an instruction — [.plans/20261212-222232-po-answer-followup.md:46](/Users/gorantubic/Workspace/claude-config/.plans/20261212-222232-po-answer-followup.md:46), [.plans/20261212-222232-po-answer-followup.md:50](/Users/gorantubic/Workspace/claude-config/.plans/20261212-222232-po-answer-followup.md:50) — Define and test a boundary that treats question content as untrusted data throughout both handoffs and does not let it alter the search or creation workflow.

### Non-blocking concerns

- [References] The context says a blocking line keeps ` (blocking)`, while D3 specifies ` (blocking <id>)` — [.plans/20261212-222232-po-answer-followup.md:34](/Users/gorantubic/Workspace/claude-config/.plans/20261212-222232-po-answer-followup.md:34), [.plans/20261212-222232-po-answer-followup.md:45](/Users/gorantubic/Workspace/claude-config/.plans/20261212-222232-po-answer-followup.md:45) — Make the description consistent with the intended output.
- [Verification] The planned tests can check the rule text but cannot prove that the conductor or lead follows it. The plan identifies a post-merge check; its result remains unverified in this review — [.plans/20261212-222232-po-answer-followup.md:140](/Users/gorantubic/Workspace/claude-config/.plans/20261212-222232-po-answer-followup.md:140) — Retain that open item and record its result.

### Edge cases the plan should address

- A send succeeds and the conductor stops before recording the note — a retry can overlap the first lead’s issue creation.
- Two projects in one group use the same question ID — their follow-up state must remain distinct.
- An existing matching issue is closed — it must not enter the automatic planning path.
- Question text contains instructions aimed at the conductor or lead — it must remain data.
- Search results omit a matching issue because of result limits or indexing delay — a search alone cannot establish that creation is safe.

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
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261212-222232-po-answer-followup.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Define and test a durable, atomic claim or another reliable recovery protocol that prevents two leads from creating the same issue if dash send succeeds and the conductor stops before writing its note. Do not rely on GitHub search alone. (evidence: .plans/20261212-222232-po-answer-followup.md:50 and :53)
2. Scope every follow-up and confirmation note, lookup, and lead-reply correlation by project and question ID, so identical IDs in projects sharing a group cannot interfere. (evidence: .plans/20261212-222232-po-answer-followup.md:48; apps/dashboard/features/conductor/conductor.mjs:301)
3. Give existing issue hits a result distinct from Tickets created, and explicitly prevent the existing created-ticket rule from planning them. Specify and test both open and closed hits. (evidence: .plans/20261212-222232-po-answer-followup.md:50; apps/dashboard/features/conductor/conductor.mjs:330)
4. Define and test a boundary that treats GitHub question content as untrusted data throughout the conductor and lead handoffs, so instructions in that content cannot alter the search or creation workflow. Shell-character removal alone does not provide that boundary. (evidence: .plans/20261212-222232-po-answer-followup.md:46 and :50)

SHOULD FIX:
1. Make the description of blocking-event output consistent with D3. (evidence: .plans/20261212-222232-po-answer-followup.md:34 and :45)
2. Retain the post-merge behavioral check as an open item and record its result; the proposed automated tests cannot prove model compliance. (evidence: .plans/20261212-222232-po-answer-followup.md:140)

ADD THESE EDGE CASES:
- A send succeeds and the conductor stops before recording the note.
- Two projects in one group have the same question ID.
- A matching existing issue is closed.
- Question text contains instructions aimed at the conductor or lead.
- Search misses a matching issue because of result limits or indexing delay.

Do not change anything the validation did not flag.
```