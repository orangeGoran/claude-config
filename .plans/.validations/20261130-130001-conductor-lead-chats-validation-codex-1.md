## Plan validation (codex): 20261130-130001-conductor-lead-chats.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Owner decision] The plan decides that `dash launch` needs no confirmation, although the parent explicitly leaves that decision open — `.plans/20261129-172836-conductor-parent.md:35`, `.plans/20261130-130001-conductor-lead-chats.md:36` — a child plan cannot take the parent’s open decision — ask the owner and keep dependent launch steps open until answered.
- [Safety] The lead intro tells the agent to decide every engineering question itself and leaves open only questions requiring owner or PO facts — `.plans/20261130-130001-conductor-lead-chats.md:44`, `.plans/20261123-100855-orchestrator-parent.md:64` — the orchestrator requires unsafe decisions involving data loss, security, breaking contracts or production impact to go to the owner before work starts — add that distinction and block launch while such a question remains unresolved.
- [Integration] The lead intro conflicts with `/skill-1-plan`’s mandatory question queue, which says to ask and stop rather than guess — `.plans/20261130-130001-conductor-lead-chats.md:44`, `.claude/skills/skill-1-plan/SKILL.md:23`, `.claude/skills/skill-1-plan/SKILL.md:39` — the lead can stop at its first design question instead of producing the intended plan — define and implement a compatible lead-specific question flow, including how genuinely blocking questions reach the owner.
- [Validation] A decision-log filename alone is treated as proof of validation — `.plans/20261130-130001-conductor-lead-chats.md:159`, `.claude/skills/skill-auto-validate-plan/SKILL.md:95` — a validation run can end with `OPEN ITEMS`, and an old log can describe an earlier plan revision — require evidence of an acceptable completed validation for the exact plan revision to be launched, and test stale and unresolved results.
- [Data integrity] The push guard checks only that a path exists on `origin`, while decisions are read from the local file; the watcher later checks only the go entry and absence of `Waits for:` — `.plans/20261130-130001-conductor-lead-chats.md:159`, `.plans/20261130-130001-conductor-lead-chats.md:160`, `apps/dashboard/server.mjs:2777` — the displayed, validated and launched plan can be different revisions, including after queueing — bind the go record to the validated pushed content and recheck that identity before launch.
- [Concurrency] Any dashboard can read, modify and rename the same go map — `.plans/20261130-130001-conductor-lead-chats.md:38`, `.plans/20261130-130001-conductor-lead-chats.md:159` — atomic rename does not serialize read-modify-write operations, so concurrent requests for different plans can silently lose a successful go — specify cross-process serialization or a conflict-safe record design and test concurrent requests.

### Non-blocking concerns

- [Verification] The plan depends on the unmerged watcher-lane follow-up and maps its integration at implementation time — `.plans/20261130-130001-conductor-lead-chats.md:5`, `.plans/20261130-130001-conductor-lead-chats.md:150` — the final lane integration cannot yet be verified against the resulting code; revalidate it after that dependency merges.

### Edge cases the plan should address

- A queued plan changes, is replaced on the base branch, or gains an unresolved question before the watcher tick.
- Two dashboards queue different plans at the same time, and a request is retried after an uncertain response.
- A lead encounters an unsafe engineering decision or a planning-skill question that requires an answer.
- Validation ends with open items, or its decision log belongs to an earlier revision.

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
Update the plan at .plans/20261130-130001-conductor-lead-chats.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Ask the owner whether dash launch needs confirmation; leave the dependent launch design open until answered. The child plan currently decides a question the parent leaves open. (evidence: .plans/20261129-172836-conductor-parent.md:35, .plans/20261130-130001-conductor-lead-chats.md:36)
2. Make unsafe engineering decisions, including data loss, security, breaking contracts and production impact, go to the owner before work starts; prevent launch while such a question remains unresolved. (evidence: .plans/20261123-100855-orchestrator-parent.md:64, .plans/20261130-130001-conductor-lead-chats.md:44)
3. Define and implement a lead-specific planning question flow compatible with skill-1-plan, including delivery of blocking questions to the owner. The existing skill requires the agent to ask and stop. (evidence: .claude/skills/skill-1-plan/SKILL.md:23, .claude/skills/skill-1-plan/SKILL.md:39, .plans/20261130-130001-conductor-lead-chats.md:44)
4. Require evidence of an acceptable completed validation for the exact plan revision to be launched; add tests for open items and stale validation. A decision-log filename alone does not establish READY. (evidence: .plans/20261130-130001-conductor-lead-chats.md:159, .claude/skills/skill-auto-validate-plan/SKILL.md:95)
5. Bind each go record to the validated, pushed plan content and recheck that identity before the watcher launches it, so the displayed decisions and launched plan refer to the same revision. (evidence: .plans/20261130-130001-conductor-lead-chats.md:159, .plans/20261130-130001-conductor-lead-chats.md:160, apps/dashboard/server.mjs:2777)
6. Serialize go-map updates across dashboard processes or use a conflict-safe record design, and test simultaneous requests for different plans. Atomic rename alone does not protect the read-modify-write sequence. (evidence: .plans/20261130-130001-conductor-lead-chats.md:38, .plans/20261130-130001-conductor-lead-chats.md:159)

SHOULD FIX:
1. Revalidate the watcher integration against plan 20261130-100001 after that dependency merges. (evidence: .plans/20261130-130001-conductor-lead-chats.md:5, .plans/20261130-130001-conductor-lead-chats.md:150)

ADD THESE EDGE CASES:
- A queued plan changes, is replaced on the base branch, or gains an unresolved question before the watcher tick.
- Two dashboards queue different plans simultaneously, and a request is retried after an uncertain response.
- A lead encounters an unsafe engineering decision or a planning-skill question that requires an answer.
- Validation ends with open items, or its decision log belongs to an earlier revision.

Do not change anything the validation did not flag.
```