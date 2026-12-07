## Plan validation (codex): 20261207-210433-po-questions-sub-issues.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Duplicate side effects] The fallback treats a failed create without an issue URL as proof that no issue exists. A timeout or lost response can occur after GitHub creates the issue, so posting a fallback comment can duplicate the question. The recovery search runs only on a later resume, after the fallback may already have posted. — `.plans/20261207-210433-po-questions-sub-issues.md:44` and `.plans/20261207-210433-po-questions-sub-issues.md:45` — Fall back only after a failure that proves creation did not start; treat ambiguous failures as recovery cases and search before any further write.
- [Parsing] Keeping the first result of `ticketQuestions([row, ...replies])` does not prove that the result came from the sub-issue body. If the body is from a non-member or has no valid marker, a later member reply with a marker can become the first question and be attributed to that sub-issue. — `.plans/20261207-210433-po-questions-sub-issues.md:126`; `apps/dashboard/questions.mjs:149` — Validate the body as an eligible question independently, and ensure the returned item has the body’s marker ID before processing replies. Add a test with an ineligible body and a marked member reply.
- [Headless verification] `node --check apps/dashboard/server.mjs` has no matching allow rule in the checked run settings; it appears in both implementation steps and How to verify. The implementation’s `node -e` command is also unallowed. — `.plans/20261207-210433-po-questions-sub-issues.md:128`, `.plans/20261207-210433-po-questions-sub-issues.md:130`, `.plans/20261207-210433-po-questions-sub-issues.md:180`; `.claude/settings.json:3`; `.claude/scripts/auto-pipeline.sh:288` — Replace them with allowed, meaningful checks or add appropriately scoped run permissions.
- [Project rules] The changelog rules require `node .claude/scripts/changelog-validate.mjs --base origin/main` to pass, but the plan does not run it. — `changelog.d/AGENTS.md:7`; `.plans/20261207-210433-po-questions-sub-issues.md:142` — Add the required check to How to verify.

### Non-blocking concerns

- [References] The finish template’s description, introduction and final report still describe PO comments, and the bootstrap core rules describe the finish action the same way. — `skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/skill-6-finish/SKILL.md:3`; `skills/bootstrap-project/templates/core/AGENTS.md.tmpl:72` — Update the affected current-state descriptions as part of the transport change.
- [Verification limits] The real GitHub response shape, create-and-link behavior and CLI flag were not verified in this read-only review. — `.plans/20261207-210433-po-questions-sub-issues.md:165` — Keep the stated real-run check and record its result.

### Edge cases the plan should address

- A create request succeeds remotely but the client loses its response — recovery must prevent a second question before posting a comment or retrying.
- A sub-issue body is ineligible while a later reply contains a valid marker — the reply must not become the sub-issue’s question.
- A sub-issue comment read fails after a good baseline — confirm that both cached transports remain unchanged and no answer event is emitted.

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
- [ ] Docs: current state only respected
- [x] Contracts respected
- [ ] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261207-210433-po-questions-sub-issues.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Restrict comment fallback to failures that prove issue creation did not start. Treat a timeout or other ambiguous create failure as recovery, and search for the issue before any retry or fallback write. Add a test or concrete recovery scenario for a lost create response. (evidence: .plans/20261207-210433-po-questions-sub-issues.md:44 and .plans/20261207-210433-po-questions-sub-issues.md:45)
2. Validate the sub-issue body as an eligible question independently, and require the parsed item to match its marker ID before processing replies. Add a test where an ineligible body is followed by a member reply containing a valid marker. (evidence: .plans/20261207-210433-po-questions-sub-issues.md:126 and apps/dashboard/questions.mjs:149)
3. Replace the unallowed node -e and node --check commands with allowed meaningful checks, or add appropriately scoped headless run permissions. (evidence: .plans/20261207-210433-po-questions-sub-issues.md:128, .plans/20261207-210433-po-questions-sub-issues.md:130, .plans/20261207-210433-po-questions-sub-issues.md:180, .claude/settings.json:3 and .claude/scripts/auto-pipeline.sh:288)
4. Add node .claude/scripts/changelog-validate.mjs --base origin/main to How to verify. (evidence: changelog.d/AGENTS.md:7 and .plans/20261207-210433-po-questions-sub-issues.md:142)

SHOULD FIX:
1. Update the finish template’s description, introduction and final report, and the bootstrap core rules, where they describe PO questions only as comments. (evidence: skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/skill-6-finish/SKILL.md:3 and skills/bootstrap-project/templates/core/AGENTS.md.tmpl:72)
2. Keep the real GitHub integration check and record its result; the fake harness cannot establish the API response shape or create-and-link behavior. (evidence: .plans/20261207-210433-po-questions-sub-issues.md:165)

ADD THESE EDGE CASES:
- A create succeeds remotely but its response is lost; recovery prevents a duplicate question.
- An ineligible sub-issue body is followed by a marked member reply; the reply does not become the question.
- A sub-issue comment read fails after a good baseline; both cached transports remain unchanged and no answer event is emitted.

Do not change anything the validation did not flag.
```