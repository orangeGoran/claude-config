# Validation round 1: 20261213-224917-merge-back-suite-hold.md

- Claude (plan-validator): ON — APPROVE WITH CHANGES (3 blocking, 13 non-blocking)
- Codex (validate-plan): ON — NEEDS REWORK (5 blocking, 2 non-blocking)
- Regressions from the previous round: none (first round)

## Findings

| # | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| C-B1 | Claude | routes-sprints.test.mjs: fakeCtx() turns a missing SPRINTS_NEEDS key into a throwing function; merge-back cases that open a PR would throw | VALID (routes-sprints.test.mjs:80, :424-439) | Affected files, Breaking changes, step 8 (fake suiteNow in backCtx(), no feature import), unit cases, How to verify |
| C-B2 | Claude | routes-test-line.test.mjs checks contextProblems() against its fake ctx; new keys break it | VALID (routes-test-line.test.mjs:61, core/router.mjs:52) | Affected files, Breaking changes, step 7, How to verify |
| C-B3 | Claude | A merge-back run can end with no event (busy root lock, restart, lost queue, stopped) | VALID (branch-suite.mjs:411, :470-486) | Event on every end, also stopped and busy root, with a "tell the owner" line that does not ask for a new run; restart drop documented; tests |
| X-B1 | Codex | Owner question "who may force" is open, but A is implemented | PARTIALLY VALID | The force itself is owner decision 5A; A is only the rule text; no step depends on B. Question kept for the owner, reworded |
| X-B2 | Codex | An automatic job of the same branch and tip gives no completion event | VALID (branch-suite.mjs:512) | mergeBackRun() marks the running or queued job (job.mergeBack); runJob() reads the mark at the end |
| X-B3 | Codex | view() fallback lists every saved branch with no good tip read | VALID (branch-suite.mjs:557-560) | Fallback filtered by branchesOf(); test of the no-cache case |
| X-B4 | Codex | Push between the verdict and the PR POST opens a PR with an untested tip | PARTIALLY VALID | No head guard (the PR follows the branch, and pushes after the open are a larger window that 5A does not cover); decision recorded, docs say the hold proves only the tip at the open |
| X-B5 / C-N11 | both | Browser-test server command does not match the run allow rule | VALID (auto-pipeline.sh:81) | Command starts with DASH_PORT=, adds HOME after it and DASH_WATCH_MS=0 |
| X-N1 | Codex | Retry when a job ends with no result | VALID (merged with C-B3) | see C-B3 |
| X-N2 | Codex | grep suiteNow proves nothing | VALID | grep replaced by the routes-sprints test run |
| C-N1 | Claude | mergeBackText harness and the sprint-share import | VALID | Direct import of sprints.js in the test (it imports only icons.js); step 14 names the import |
| C-N2 | Claude | Step 1 misses readOrEmpty, red, by | VALID | Move list updated (also main(), aligned with plan 4) |
| C-N3 | Claude | Plan 4 creates the same helper file and adds addEvents | VALID | Same move list and calls.events shape; addEvents(proj) as plan 4; groupChatProj dropped |
| C-N4 | Claude | busy/lock/leftover holds have no end; queued older sha gives busy | VALID | Conductor rule at any sprint-suite event; a queued request of the same branch gets the new sha |
| C-N5 | Claude | Forced peek text says "it runs now" | VALID | New `wait: 'none'` text without "it runs now" |
| C-N6 | Claude | E2E force check passes after a wrong start | VALID | Assert unchanged entry, no worktree, no sprint-suite event |
| C-N7 | Claude | The owner question holds dash push | VALID (informational) | Named in the report |
| C-N8 | Claude | Wording: example line vs step 13; "four texts"; peek missing from step 3 | VALID | Fixed |
| C-N9 | Claude | Run now on a merge-back row answers 404 | VALID | Row field mergeBack; drawer.js shows no Run now there |
| C-N10 | Claude | Why restartMain and not tickServer | VALID | Reason added to the E2E section |
| C-N12 | Claude | Intro length not verified; ownsConductors vs holdsLock | PARTIALLY VALID | Length measured in the planning session (15275, node over introText()); ownsConductors() is ownsWatcher() (features/conductor/routes.mjs:26), so the same dashboard holds both |
| C-N13 | Claude | docs/roadmap.md line on plans 2–4 is stale | INVALID for this plan | Outside scope; the roadmap is the conductor's file |

Only Claude found: C-B1, C-B2, C-B3 (Codex found the retry gap only as non-blocking), the harness and coordination items. Only Codex found: the running automatic job (X-B2), the view fallback (X-B3), the head race (X-B4).

## Validation response

Accepted and applied: C-B1, C-B2, C-B3, X-B2, X-B3, X-B5, X-N2, C-N1–C-N6, C-N8–C-N10. Partially: X-B1 (question kept, wording), X-B4 (decision + docs line), C-N12 (facts checked). Rejected: C-N13 (outside scope). Owner question still open: who may force (A recommended).
