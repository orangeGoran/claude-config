## Plan validation (codex): 20261129-085803-pipeline-finish-step.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Recovery] Part 1 records `finish part 1: done` only after committing, but Step 0 recognizes an interrupted Part 1 only when uncommitted files exist. A crash after the commit and before the done line leaves a clean tree, so the skill can repeat the fix round or lose the results needed for the sheet. — `.plans/20261129-085803-pipeline-finish-step.md:55`, `.plans/20261129-085803-pipeline-finish-step.md:152` — Record enough information to recognize and reconstruct the committed round before repeating it; cover the crash between commit and done.
- [Duplicate side effects] A failed duplicate search explicitly proceeds to create an issue. A transient read or permission failure can therefore create an issue that already exists. — `.plans/20261129-085803-pipeline-finish-step.md:181` — Treat a failed or incomplete search as an unresolved action and create nothing until the duplicate check succeeds.
- [Recovery] Evidence comment IDs contain the plan slug and ticket but no merged revision. An interactive rerun after a later base merge finds the earlier comment and skips posting the new evidence, even though the pictures have changed. — `.plans/20261129-085803-pipeline-finish-step.md:48`, `.plans/20261129-085803-pipeline-finish-step.md:162` — Include a stable identifier for the tested merged revision in the marker and recovery rules.
- [Data safety] Step 0 treats every shippable uncommitted file as earlier Part 1 work when it finds the started line without the done line. The later stage-by-path step has no durable list that distinguishes the skill’s edits from unrelated edits made after the interruption. — `.plans/20261129-085803-pipeline-finish-step.md:55`, `.plans/20261129-085803-pipeline-finish-step.md:152` — Persist the paths and pre-edit state owned by the round, and stop on unrelated or ambiguous changes before testing or staging.

### Non-blocking concerns

- [Verification] The dependent plans have not yet landed in the inspected templates, so the exact item 7.5 wiring and policy fields cannot be verified against their eventual implementation. Recheck the merged dependencies before implementation. — `.plans/20261129-085803-pipeline-finish-step.md:29`
- [Tests] The planned tests inspect rendered text and cannot prove that the model follows recovery and GitHub-write instructions. Add a behavioral harness when one is available and retain the stated first-run check. — `.plans/20261129-085803-pipeline-finish-step.md:222`

### Edge cases the plan should address

- A crash after a fix commit but before its Timeline completion line — the resume must recover the commit and its finding results.
- A second base merge on the same PR — new evidence must get a distinct marker while a retry of the same merge remains idempotent.
- Unrelated files changed during an interrupted finish round — they must not enter its commit.
- A duplicate search that fails or returns an incomplete result — no issue should be created until the check is reliable.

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
Update the plan at .plans/20261129-085803-pipeline-finish-step.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Define durable recovery for a crash after the Part 1 fix commit but before its done line. Recognize the existing commit and reconstruct its finding results without repeating the fix round. (evidence: .plans/20261129-085803-pipeline-finish-step.md:55, .plans/20261129-085803-pipeline-finish-step.md:152)
2. Do not create an issue when the duplicate search fails or its result is incomplete. Record an unresolved action and retry only after a reliable check. (evidence: .plans/20261129-085803-pipeline-finish-step.md:181)
3. Include a stable identifier for the tested merged revision in each evidence-comment marker and its recovery rule, so a later merge gets new evidence while a retry remains idempotent. (evidence: .plans/20261129-085803-pipeline-finish-step.md:48, .plans/20261129-085803-pipeline-finish-step.md:162)
4. Persist the paths and pre-edit state owned by Part 1, and stop on unrelated or ambiguous changes during resume before testing or staging. (evidence: .plans/20261129-085803-pipeline-finish-step.md:55, .plans/20261129-085803-pipeline-finish-step.md:152)

SHOULD FIX:
1. Require the implementer to recheck item 7.5 and policy wiring against the merged dependency plans before implementation. (evidence: .plans/20261129-085803-pipeline-finish-step.md:29)
2. Retain the first-run behavioral check and add a behavioral harness for recovery and GitHub writes when one is available. (evidence: .plans/20261129-085803-pipeline-finish-step.md:222)

ADD THESE EDGE CASES:
- Crash after the fix commit and before the Part 1 done line.
- A second base merge on the same PR, and a retry of that same merge.
- Unrelated files changed during an interrupted finish round.
- A failed or incomplete duplicate search.

Do not change anything the validation did not flag.
```