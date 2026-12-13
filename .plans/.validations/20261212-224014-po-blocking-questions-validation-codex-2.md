## Plan validation (codex): 20261212-224014-po-blocking-questions.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Concurrency] The busy set is per plan, but all plans of a project share `ask-po.json`. Concurrent calls for different plans can read the same old object and overwrite each other’s pending records — `.plans/20261212-224014-po-blocking-questions.md:47`, `.plans/20261212-224014-po-blocking-questions.md:48`, `apps/dashboard/server.mjs:371` — losing a pending record can cause a retry to create a duplicate issue. Serialize pending-file updates per project, or use independently written records, and test concurrent calls for different plans.
- [Recovery] The prescribed recovery for a pending record with a URL tells the owner to delete the issue, but the next call neither checks whether that issue was deleted nor clears the record — `.plans/20261212-224014-po-blocking-questions.md:50` — deletion leaves the plan permanently stuck in the same refusal. Define and test a safe way to verify deletion and clear the record, or give the owner an explicit supported way to clear it.
- [Data safety] A missing **or bad** pending file is treated as empty — `.plans/20261212-224014-po-blocking-questions.md:160` — a corrupt or unreadable file can erase evidence of an uncertain create and permit a duplicate. Distinguish a missing file from a read or parse failure; fail closed on the latter and test it.
- [Idempotency] An unsuccessful search permits another create after ten minutes — `.plans/20261212-224014-po-blocking-questions.md:51` — the plan provides no guarantee that GitHub search has indexed the first issue by then, so this contradicts its promise that a question is never posted twice. Keep the uncertain record until the result is resolved through an authoritative check or an explicit owner action, and test delayed indexing.

### Non-blocking concerns

- [Dependencies] `listSubIssues()` and `poAnswerNote()` are planned by the prerequisite work and are absent from this checkout — `.plans/20261212-224014-po-blocking-questions.md:34` — their final signatures and integration cannot yet be verified. Revalidate against the merged prerequisite plans before implementation.

### Edge cases the plan should address

- Two different plans post questions in the same project at the same time — both pending records must survive.
- A created issue is deleted after the owner receives the recovery instruction — the next attempt must have a defined path forward.
- The pending-state file is unreadable or malformed — uncertainty about a prior create must not be discarded.
- Search indexing takes longer than ten minutes — a retry must not create another question.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code, subject to the prerequisite work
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
1. Serialize pending-state updates per project, or use independently written records, and test concurrent ask-po calls for different plans in the same project. Per-plan busy sets do not protect the shared ask-po.json from lost updates. (evidence: .plans/20261212-224014-po-blocking-questions.md:47, .plans/20261212-224014-po-blocking-questions.md:48, apps/dashboard/server.mjs:371)
2. Define and test a safe recovery after the owner deletes an issue named in a pending record with a URL. The current next attempt neither checks deletion nor clears the record. (evidence: .plans/20261212-224014-po-blocking-questions.md:50)
3. Distinguish a missing pending-state file from an unreadable or malformed one; fail closed on read or parse errors, and add tests. Treating a bad file as empty can discard evidence of an uncertain create. (evidence: .plans/20261212-224014-po-blocking-questions.md:160)
4. Do not retry an uncertain create solely because a search has no hit after ten minutes. Keep the record until an authoritative check or explicit owner action resolves it, and test delayed search indexing. (evidence: .plans/20261212-224014-po-blocking-questions.md:51)

SHOULD FIX:
1. Revalidate the listSubIssues and poAnswerNote signatures and integration against the merged prerequisite plans before implementation; they are not yet present in this checkout. (evidence: .plans/20261212-224014-po-blocking-questions.md:34)

ADD THESE EDGE CASES:
- Concurrent questions for different plans in one project preserve both pending records.
- Deletion of an issue named by a pending record has a defined recovery path.
- An unreadable or malformed pending-state file fails closed.
- Search indexing delayed beyond ten minutes does not produce a duplicate issue.

Do not change anything the validation did not flag.
```