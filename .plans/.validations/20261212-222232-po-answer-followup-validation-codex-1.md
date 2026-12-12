## Plan validation (codex): 20261212-222232-po-answer-followup.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Reliability] The `asked lead` note is written before the send, but any matching note suppresses a repeated delivery. If the send fails or the conductor stops between the two commands, the answer can never create a ticket. A failed lead reply has no recovery path either. — `.plans/20261212-222232-po-answer-followup.md:45`; `apps/dashboard/features/conductor/routes.mjs:139` — Define recoverable pending, sent and completed states, including retry and owner escalation when a send or lead request fails.
- [Integration] The follow-up request requires the PO answer link, but the planned conductor line omits the event’s answer `url`; it includes only the question URL. The lead therefore cannot produce the requested body from the specified inputs. — `.plans/20261212-222232-po-answer-followup.md:45`; `apps/dashboard/features/checklist/questions.mjs:250`; `.plans/20261212-222232-po-answer-followup.md:104` — Carry the answer link into the conductor line and request, with tests for missing links.
- [Idempotency] A title search followed by issue creation is not atomic. Concurrent requests can both see no hit and create two tickets; the plan also treats any returned title containing the ID as a match without specifying failed or truncated searches. — `.plans/20261212-222232-po-answer-followup.md:18`; `.plans/20261212-222232-po-answer-followup.md:45` — Specify a single owner or serialized operation per question, exact matching, and fail-closed handling for incomplete or failed searches. Test repeated and concurrent requests.
- [Security] The plan places question text from GitHub into quoted shell commands for `dash send` and `gh issue create` without specifying safe handling of quotes, backticks, dollar signs or backslashes. That text is externally supplied and can alter the command or its meaning. — `.plans/20261212-222232-po-answer-followup.md:45`; `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/phase-ship-finish.md:36` — Treat question text as data, specify safe argument and body-file handling, and cover shell metacharacters in tests.

### Non-blocking concerns

- [Integration] Confirmation and unknown lines do not explicitly include the question ID, yet the confirmation rule needs it to write a note and find an earlier follow-up. The slug and number are present, but the plan should specify how to reconstruct or carry the exact ID. — `.plans/20261212-222232-po-answer-followup.md:44`; `apps/dashboard/features/conductor/conductor.mjs:145`.
- [Verification] The dependent 4b implementation is not yet available in this checkout, so its final integration and test expectations cannot be verified. Revalidate against the merged dependency before launch. — `.plans/20261212-222232-po-answer-followup.md:8`.

### Edge cases the plan should address

- A PO changes B to A while the lead request is pending, then changes back to B — the conductor needs a defined outcome for the pending request and existing ticket.
- The question or answer link is absent, or question text exceeds the event-line value limit — the lead still needs enough reliable context to make a useful ticket.
- A title search fails, returns a partial result, or finds a closed ticket with the same ID — creation and reuse need explicit outcomes.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile — the final 4b integration remains unverified
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code — the answer link is not wired to the lead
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
1. Define recoverable pending, sent and completed states for follow-up requests. Specify retries and owner escalation for a failed send, an interruption after the note, and a failed lead reply; do not suppress unfinished work merely because an “asked lead” note exists. (evidence: .plans/20261212-222232-po-answer-followup.md:45; apps/dashboard/features/conductor/routes.mjs:139)
2. Carry the PO answer URL from the event into the conductor line and lead request, and test present and missing answer links. (evidence: apps/dashboard/features/checklist/questions.mjs:250; .plans/20261212-222232-po-answer-followup.md:104)
3. Specify how requests for the same question are serialized or otherwise made idempotent, including exact title matching and fail-closed handling of failed or incomplete searches. Add repeated and concurrent request tests. (evidence: .plans/20261212-222232-po-answer-followup.md:18; .plans/20261212-222232-po-answer-followup.md:45)
4. Treat question text as untrusted data in dash and gh commands. Specify safe argument and body-file handling, and test quotes, backticks, dollar signs and backslashes. (evidence: .plans/20261212-222232-po-answer-followup.md:45; skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/phase-ship-finish.md:36)

SHOULD FIX:
1. Carry or explicitly reconstruct the exact question ID for confirmation and unknown lines so the conductor can find the matching follow-up note. (evidence: .plans/20261212-222232-po-answer-followup.md:44; apps/dashboard/features/conductor/conductor.mjs:145)
2. Revalidate the integration and test expectations against 4b after it merges and before this plan launches. (evidence: .plans/20261212-222232-po-answer-followup.md:8)

ADD THESE EDGE CASES:
- The PO changes B to A while a lead request is pending, then changes back to B.
- The question or answer link is absent, or question text exceeds the event-line value limit.
- A search fails, returns partial results, or finds a closed ticket with the same ID.

Do not change anything the validation did not flag.
```