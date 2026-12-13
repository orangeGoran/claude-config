## Plan validation (codex): 20261212-230310-po-run-questions-resume.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Idempotency] The proposed duplicate check identifies a decision by `Q<n>` alone. A pre-run PO question and a run question can both be Q1, so the existing pre-run decision can cause the run answer to be skipped, while the run resumes without the decision it needs. — `.plans/20261212-230310-po-run-questions-resume.md:50`; `.plans/20261212-224014-po-blocking-questions.md:161` — Use the full run-question ID, or another unambiguous marker, in the decision line and duplicate check. Test a plan that already has a pre-run Q1 decision.

- [State and retries] Answered report bullets remain in the section, but both `ask-po` and `resume` process every bullet. On a later stop they reprocess earlier questions and require their cached answers again; the inherited 20-question limit can eventually prevent posting a new question. A changed answer can also affect a later resume despite D7 saying the first answer is retained. — `.plans/20261212-230310-po-run-questions-resume.md:45`; `.plans/20261212-230310-po-run-questions-resume.md:49`; `.plans/20261212-224014-po-blocking-questions.md:161` — Define durable identification of the current stop and already-applied answers, process only outstanding questions, and test multiple stops, cache loss, changed answers and the limit.

- [Concurrency] The shared busy set covers `ask-po` and the new conductor resume, but the existing owner resume route does not use it. An owner can resume while the conductor is checking answers or writing the worktree plan; the conductor can then write into a live worktree or launch a second resume. — `.plans/20261212-230310-po-run-questions-resume.md:48`; `.plans/20261212-230310-po-run-questions-resume.md:88`; `apps/dashboard/features/launch/routes.mjs:653` — Coordinate both resume paths and recheck the live state and hold within the protected start operation. Add a concurrent owner/conductor resume test.

- [Owner questions] The new template rule is appended after the existing paragraph that already tells the run to put each question under `## Questions` and end the session. The plan does not revise that instruction to separate PO and owner questions. Following both can leave a PO question in the owner section, making `dash resume` refuse it. — `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/needs-decision.md:16`; `.plans/20261212-230310-po-run-questions-resume.md:117` — Rewrite the existing instruction into one consistent split, including how an empty owner section is represented, and test the rendered instructions.

### Non-blocking concerns

- [Dependency] The `ask-po.mjs` implementation and its tests are planned by 4c-2 and do not yet exist in this checkout. Their final signatures and behavior cannot be verified until that dependency lands. — `.plans/20261212-230310-po-run-questions-resume.md:8`; `.plans/20261212-224014-po-blocking-questions.md:160` — Revalidate the integration after the dependency merges.

- [Cache errors] `questionsFor()` can return old rows together with a read error; the plan does not say whether those answers may authorize a resume. — `apps/dashboard/routes/gh-lists.mjs:173`; `apps/dashboard/routes/gh-lists.mjs:185` — Define and test the behavior for an error or stale cache.

### Edge cases the plan should address

- A pre-run Q1 and a run Q1 have different answers.
- A run stops for PO questions more than once, including after a prior answer changes or disappears from the cache.
- The owner presses Resume while the conductor is processing the same stopped run.
- A stop contains both owner and PO questions, or only PO questions.
- A PR update becomes busy after checks but before launch; the answer write and retry must remain consistent.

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
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261212-230310-po-run-questions-resume.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Identify applied decisions by the full run-question ID or another unambiguous marker, rather than Q<n> alone. Add a test with an existing pre-run Q1 decision and a different run Q1 answer. (evidence: .plans/20261212-230310-po-run-questions-resume.md:50; .plans/20261212-224014-po-blocking-questions.md:161)
2. Define durable identification of the current stop and already-applied answers. Process only outstanding questions, preserve the first applied answer, and account for the inherited question limit. Test multiple stops, cache loss, changed answers and the limit. (evidence: .plans/20261212-230310-po-run-questions-resume.md:45; .plans/20261212-230310-po-run-questions-resume.md:49; .plans/20261212-224014-po-blocking-questions.md:161)
3. Coordinate the owner and conductor resume paths so checks, worktree writes and launch cannot race. Recheck live state and hold within the protected start operation, and test concurrent owner and conductor resumes. (evidence: .plans/20261212-230310-po-run-questions-resume.md:48; .plans/20261212-230310-po-run-questions-resume.md:88; apps/dashboard/features/launch/routes.mjs:653)
4. Rewrite the existing needs-decision instruction into one consistent split between owner and PO questions, including the empty owner section, rather than appending a conflicting rule. Test the rendered instructions. (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/needs-decision.md:16; .plans/20261212-230310-po-run-questions-resume.md:117)

SHOULD FIX:
1. Revalidate the 4c-2 interfaces after that dependency merges; its ask-po implementation is not present in the current checkout. (evidence: .plans/20261212-230310-po-run-questions-resume.md:8; .plans/20261212-224014-po-blocking-questions.md:160)
2. Define and test whether a question-cache error or stale cached answer may authorize resume. (evidence: apps/dashboard/routes/gh-lists.mjs:173; apps/dashboard/routes/gh-lists.mjs:185)

ADD THESE EDGE CASES:
- A pre-run Q1 and a run Q1 have different answers.
- A run stops for PO questions more than once, including after a prior answer changes or disappears from the cache.
- The owner presses Resume while the conductor processes the same stopped run.
- A stop contains both owner and PO questions, or only PO questions.
- A PR update becomes busy after checks but before launch; the answer write and retry remain consistent.

Do not change anything the validation did not flag.
```