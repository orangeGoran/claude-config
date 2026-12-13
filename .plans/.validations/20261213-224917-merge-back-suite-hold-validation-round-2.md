# Validation round 2: 20261213-224917-merge-back-suite-hold.md

- Claude (plan-validator): ON — APPROVE WITH CHANGES (1 blocking, 13 non-blocking)
- Codex (validate-plan): ON — NEEDS REWORK (5 blocking, 2 non-blocking)
- Regressions from round 1 (diff pre-round-1 → pre-round-2): one, found by Claude B1 — the round 1 decision "busy, lock and leftover holds end at the next sprint-suite event of the group" described an event that does not come. Fixed this round (see below). The restart decision line had the same claim; fixed in the final edits check.

## Findings

| # | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| C-B1 / X-N2 | both | busy/lock/leftover holds get no ending event | VALID (REGRESSION of round 1) | Texts end with `try again`; the existing conductor rule "After a try again line…" covers them; decision rewritten |
| X-B1 | Codex | Marks match by branch only; two repos share sprint/<name> | VALID (branch-suite.mjs:544 matches project and branch) | "This branch" = project and branch in step 3; test with two projects |
| X-B2 | Codex | Tip can change between the verdict and the PR POST | RAISED BEFORE (round 1, X-B4) | No plan change beyond wording: "the tip that the walk read before it opened the PR" |
| X-B3 / C-N (step 5) | both | Early returns of runJob() (no project, failed claim write, failed final write) send no event | VALID (branch-suite.mjs:389, :393) | One `finally` sends the event at every end; fixed reasons; a missing project logs only; tests |
| X-B4 | Codex | Owner question open while A is implemented | RAISED BEFORE (round 1, X-B1) | No change; question stays for the owner |
| X-B5 | Codex | changelog-validate.mjs PASS missing from verification | VALID (changelog.d/AGENTS.md) | Step 17 and How to verify (allow rule `.claude/settings.json` `Bash(node .claude/scripts/changelog-validate.mjs*)`) |
| X-N1 / C-N | both | Step 11 `it.p` is not on the walk results | VALID (merge-back.mjs walk returns results) | `projects.find()` in mergeBack() |
| C-N | Claude | Step 8 `calls.suite` is the git list; backCtx() must destructure the option | VALID (routes-sprints.test.mjs:225, :424) | `suite` option, own `suiteCalls` array |
| C-N | Claude | Affected files line says the check is in checks() | VALID | Line fixed |
| C-N | Claude | forced on a failed open | VALID | Only an `opened` result gets `forced` |
| C-N | Claude | mergeBackRun() sync or async | VALID | Synchronous, with the race reasoning as a decision |
| C-N | Claude | startQueued() must set the sha before its first await | VALID (branch-suite.mjs:455) | Step 4; a pending no-sha job is marked too |
| C-N | Claude | mergeBack:true on unmarked rows | VALID | Only rows whose job or request carries mergeBack |
| C-N | Claude | drawer change has no test | VALID | dashboard-test-line.test.mjs case, Affected files, How to verify |
| C-N | Claude | Intro budget shared with plan 4 | VALID | Note in step 13 |
| C-N | Claude | sha D not in the helper list | VALID | `D` added to step 1 |
| C-N | Claude | E2E "Not run" wait not described | VALID | `until()` on the events |
| C-N | Claude | Plan 4 helper record shape | INVALID for this plan | Plan 4 is another plan's file; this plan states the shape |

Only Claude found: the regression, the test-harness details, forced on a failed open. Only Codex found: project+branch match, the changelog check.

## Validation response

Applied: C-B1, X-B1, X-B3, X-B5, X-N1, and the Claude non-blocking items above. Raised before: X-B2, X-B4. Rejected: the plan 4 shape item. Owner question still open: who may force.

## Final edits check

`diff -u pre-round-2 plan` read hunk by hunk.
- Problem: Decisions, the restart line still said the conductor reruns "at the next sprint-suite event of the group" (same false claim as C-B1). Fix: it now quotes the existing rule "After a held line, run it again when the owner says the cause is fixed" (verified in `apps/dashboard/features/conductor/conductor.mjs`, intro Sprints rule).
- Problem: Decisions, the first event line named only stopped and the busy root lock, but step 5 also sends on a failed state write. Fix: the line names the failed state write.
- Cross-references: steps 1–17 keep their numbers; Breaking changes still points at steps 6, 7, 8 correctly; Contracts lists seven texts and step 2 and the tests say seven.
- Unresolved: none.
