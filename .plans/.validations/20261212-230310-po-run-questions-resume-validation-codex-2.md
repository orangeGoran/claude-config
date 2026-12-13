## Plan validation (codex): 20261212-230310-po-run-questions-resume.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Idempotency] The applied-answer check treats any line that contains the full ID as a match. An applied `…-run-q10` line also contains `…-run-q1`, so Q1 can be treated as answered without a PO decision and the run can resume without it — [.plans/20261212-230310-po-run-questions-resume.md:50](/Users/gorantubic/Workspace/claude-config/.plans/20261212-230310-po-run-questions-resume.md:50), [.plans/20261212-230310-po-run-questions-resume.md:143](/Users/gorantubic/Workspace/claude-config/.plans/20261212-230310-po-run-questions-resume.md:143) — Parse and compare complete IDs with a boundary, and test Q1 alongside Q10 in both orders.

- [Verification commands] The changelog validation command is not listed in the repository’s Commands table or package manifest, although the plan requires it in verification — [.plans/20261212-230310-po-run-questions-resume.md:205](/Users/gorantubic/Workspace/claude-config/.plans/20261212-230310-po-run-questions-resume.md:205), [AGENTS.md:131](/Users/gorantubic/Workspace/claude-config/AGENTS.md:131) — Use an authorized command or arrange for the command to be added to the Commands table and its run permission before this plan executes.

### Non-blocking concerns

- [Dependency] The `ask-po` module and its parser are supplied by the preceding plan and cannot yet be verified as implemented. Recheck their signatures and behavior after the `Waits for` plan merges — [.plans/20261212-230310-po-run-questions-resume.md:8](/Users/gorantubic/Workspace/claude-config/.plans/20261212-230310-po-run-questions-resume.md:8).
- [Consistency] The affected-files list says the intro budget becomes 13800, while the decision, step and test specify 13900 — [.plans/20261212-230310-po-run-questions-resume.md:108](/Users/gorantubic/Workspace/claude-config/.plans/20261212-230310-po-run-questions-resume.md:108), [.plans/20261212-230310-po-run-questions-resume.md:52](/Users/gorantubic/Workspace/claude-config/.plans/20261212-230310-po-run-questions-resume.md:52). Make the list consistent.

### Edge cases the plan should address

- A later stop after Q99: the plan retains answered questions and increments the highest number, but the dependency’s parser accepts only Q1–Q99. Define a safe owner-facing stop or a compatible numbering strategy — [.plans/20261212-230310-po-run-questions-resume.md:45](/Users/gorantubic/Workspace/claude-config/.plans/20261212-230310-po-run-questions-resume.md:45), [.plans/20261212-224014-po-blocking-questions.md:45](/Users/gorantubic/Workspace/claude-config/.plans/20261212-224014-po-blocking-questions.md:45).

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile — dependency interfaces await implementation.
- [ ] Reference implementation mirrored, deviations justified — dependency implementation awaits verification.
- [x] Breaking changes for changed symbols listed.
- [ ] Wiring & registration matches the code — dependency wiring awaits verification.
- [x] Restart after dashboard changes respected.
- [x] No npm dependencies respected.
- [x] Public repo: no private data respected.
- [x] Global rules affect every project respected.
- [x] Never stop processes by name respected.
- [x] Tests for logic changes respected.
- [x] Docs: current state only respected.
- [x] Contracts respected.
- [ ] “How to verify” commands are real and can fail, and each has an allow rule for a headless run — the changelog command is not in the command sources.
- [x] Release note step present.

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261212-230310-po-run-questions-resume.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Parse and compare complete applied question IDs with a boundary instead of testing whether a line contains the ID. Add tests for Q1 and Q10 in both orders, proving that neither answer applies to the other. (evidence: .plans/20261212-230310-po-run-questions-resume.md:50 and :143)
2. Replace the changelog validation command with an authorized command, or arrange for it to be added to the repository Commands table and its run permission before this plan executes. (evidence: .plans/20261212-230310-po-run-questions-resume.md:205; AGENTS.md:131)

SHOULD FIX:
1. Recheck the ask-po module, parser signatures and registration after the preceding plan merges; they cannot yet be verified as implemented. (evidence: .plans/20261212-230310-po-run-questions-resume.md:8)
2. Correct the affected-files intro budget to match the 13900 specified in the decision, step and test. (evidence: .plans/20261212-230310-po-run-questions-resume.md:108 and :52)

ADD THESE EDGE CASES:
- Define what happens when a later stop needs a question after Q99: answered bullets remain and numbering increases, but the dependency parser accepts only Q1–Q99. (evidence: .plans/20261212-230310-po-run-questions-resume.md:45; .plans/20261212-224014-po-blocking-questions.md:45)

Do not change anything the validation did not flag.
```