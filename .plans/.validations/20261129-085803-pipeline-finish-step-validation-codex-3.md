## Plan validation (codex): 20261129-085803-pipeline-finish-step.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Recovery] A crash after the fix commit succeeds but before `finish part 1: committed` is recorded leaves a clean tree with no durable indication that the commit happened. The specified recovery only handles a recorded `committed` line, so it can repeat Part 1 or lose its completion state — `.plans/20261129-085803-pipeline-finish-step.md:57`, `.plans/20261129-085803-pipeline-finish-step.md:148` — record enough evidence before the commit to identify and verify the resulting commit on resume, and define recovery for that crash window.
- [Recovery] Part 2 records `done` even when comments or issues failed, while resume skips every completed part. The promised retry of failed duplicate checks therefore does not occur when Part 2 reached its done line — `.plans/20261129-085803-pipeline-finish-step.md:53`, `.plans/20261129-085803-pipeline-finish-step.md:149`, `.plans/20261129-085803-pipeline-finish-step.md:163` — define item-level retry states and make resume revisit failed actions without repeating successful writes.
- [Data safety] Unattended Part 1 reads the local sheet, while the predecessor makes the live PR body authoritative for owner ticks and unticks. An owner’s untick after the PR opened can be missed and a finding fixed against their choice — `.plans/20261129-085803-pipeline-finish-step.md:151`, `.plans/20261129-085801-hands-off-decision-policy.md:202` — read the live sheet before selecting actions and preserve the owner’s current choices.
- [Integration] Part 2 calls a second pass of Part 1 for small older defects, but Part 1 selects only `deferred finding` items and has already written its done line and potentially made its sole fix commit. The plan does not define how the second pass selects, records, resumes or commits those defects without violating its commit limit — `.plans/20261129-085803-pipeline-finish-step.md:55`, `.plans/20261129-085803-pipeline-finish-step.md:151`, `.plans/20261129-085803-pipeline-finish-step.md:161` — include these defects in the first pass or specify a consistent second-pass state and commit protocol.
- [Wiring] Part 4 rebuilds the decision sheet with `--out` and `--no-codex` but does not pass the finish run’s `--report`, `--plan` or `--base`. The sheet only reads a pipeline report when supplied, so it can omit `## Finish`, use the wrong base and fail to reflect completed actions or needs-you findings — `.plans/20261129-085803-pipeline-finish-step.md:170`, `skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/decision-sheet/SKILL.md:24` — pass the resolved report, plan and base explicitly and specify interactive fallback when a report is unavailable.
- [Recovery] A failed PR body edit is recorded as an open item, but Part 4 is still marked done and skipped on resume. The branch can be pushed while the PR permanently retains stale findings, pictures and decisions — `.plans/20261129-085803-pipeline-finish-step.md:175`, `.plans/20261129-085803-pipeline-finish-step.md:176` — make the body edit separately resumable and mark Part 4 complete only after it succeeds.
- [Recovery] PO question identity is initially stored as `q<n>: <item text>`, then that line is replaced by a URL or failure. Subsequent recovery is instructed to find the number by item text, which may no longer exist; this can assign a new marker and post a duplicate — `.plans/20261129-085803-pipeline-finish-step.md:48`, `.plans/20261129-085803-pipeline-finish-step.md:160` — retain a durable item-to-ID mapping alongside every result.

### Non-blocking concerns

- [Notification] The watcher compares snapshots, so a `RUNNING` transition between watcher ticks does not guarantee a second `PR OPEN` event. The notification claim needs a durable mechanism or a stated limitation — `.plans/20261129-085803-pipeline-finish-step.md:68`, `apps/dashboard/watch.mjs:82`.
- [Verification] The predecessor plans and their proposed interfaces are not yet implemented, and the harness checks skill behavior as rendered text. Integration and live recovery behavior cannot be verified by this read-only review; they need verification after the predecessors land and during a controlled run — `.plans/20261129-085803-pipeline-finish-step.md:33`, `.plans/20261129-085803-pipeline-finish-step.md:231`.

### Edge cases the plan should address

- A crash immediately after a successful commit, push, comment, issue creation or PR body edit — recovery must identify which side effect occurred before retrying.
- Multiple actions with identical or edited question text — stable IDs must remain distinguishable across rebuilds.
- An owner changes a sheet checkbox after PR creation but before the finish step reads it — the live choice must govern the action.
- A completed part contains a failed action — resume must retry that action without repeating its successful siblings.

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
1. Define durable recovery for a crash after the Part 1 fix commit succeeds but before its committed Timeline line is written. Record enough evidence before the commit to identify and verify the resulting commit on resume. (evidence: .plans/20261129-085803-pipeline-finish-step.md:57, .plans/20261129-085803-pipeline-finish-step.md:148)
2. Define item-level retry states so resume retries failed Part 2 comments and issues, including failed duplicate checks, without repeating successful writes even when Part 2 has a done line. (evidence: .plans/20261129-085803-pipeline-finish-step.md:53, .plans/20261129-085803-pipeline-finish-step.md:149, .plans/20261129-085803-pipeline-finish-step.md:163)
3. Select unattended actions from the live PR sheet so the owner's current ticks and unticks govern Part 1. (evidence: .plans/20261129-085803-pipeline-finish-step.md:151, .plans/20261129-085801-hands-off-decision-policy.md:202)
4. Include small older defects in the first fix pass, or define a consistent second-pass selection, resume and commit protocol that respects the commit limit. (evidence: .plans/20261129-085803-pipeline-finish-step.md:55, .plans/20261129-085803-pipeline-finish-step.md:151, .plans/20261129-085803-pipeline-finish-step.md:161)
5. Pass the resolved report, plan and base to the Part 4 decision-sheet rebuild, and define the interactive fallback when a report is unavailable. (evidence: .plans/20261129-085803-pipeline-finish-step.md:170, skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/decision-sheet/SKILL.md:24)
6. Make a failed PR body edit independently resumable, and mark Part 4 complete only after the edit succeeds. (evidence: .plans/20261129-085803-pipeline-finish-step.md:175, .plans/20261129-085803-pipeline-finish-step.md:176)
7. Retain a durable mapping from each PO question to its marker ID alongside its result, so a rebuild or resume cannot assign a new ID and post a duplicate. (evidence: .plans/20261129-085803-pipeline-finish-step.md:48, .plans/20261129-085803-pipeline-finish-step.md:160)

SHOULD FIX:
1. Correct the notification guarantee: watcher snapshots can miss a short RUNNING transition. Specify a durable mechanism or state the limitation. (evidence: .plans/20261129-085803-pipeline-finish-step.md:68, apps/dashboard/watch.mjs:82)
2. State that predecessor integration and live recovery behavior remain to be verified after the predecessors land and during a controlled run. (evidence: .plans/20261129-085803-pipeline-finish-step.md:33, .plans/20261129-085803-pipeline-finish-step.md:231)

ADD THESE EDGE CASES:
- A crash immediately after each successful external or Git side effect.
- Multiple actions with identical or edited question text.
- An owner changes a sheet checkbox after PR creation but before action selection.
- A completed part contains failed actions alongside successful actions.

Do not change anything the validation did not flag.
```