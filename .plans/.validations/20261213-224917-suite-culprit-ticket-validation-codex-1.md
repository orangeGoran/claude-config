## Plan validation (codex): 20261213-224917-suite-culprit-ticket.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Recovery] The ticket recovery path is unreachable after a restart during ticket creation. The plan saves the red result before creating the ticket, but calls `suiteTicket()` only on a new transition to red. The saved entry is already noted red, so a later red run has no transition and does not recover the pending marker; a restart before the event also loses that event. — `.plans/20261213-224917-suite-culprit-ticket.md:139`, `apps/dashboard/features/test-line/branch-suite.mjs:425` — Persist and recover the unfinished ticket and event work independently of a new red transition, with tests for restart at each write boundary and duplicate prevention.
- [History] `merge-base --is-ancestor` does not prove that the green commit is on the tip’s first-parent chain. If it is on a merged side branch, the prescribed `green..tip` list does not have the stated passing boundary, so the bisect can attribute the failure to the wrong commit. — `.plans/20261213-224917-suite-culprit-ticket.md:134` — Verify that green occurs on the first-parent chain, or return an unknown reason; test a green commit reachable only through a second parent.
- [Wiring] `culpritSearch` needs the branch for its no-green reason and the project and repo for `prOf`, but its declared arguments contain none of them. Its `checkout(wt, C[mid])` call also omits the declared `out` and `child` arguments of `checkoutAt`. — `.plans/20261213-224917-suite-culprit-ticket.md:132`, `.plans/20261213-224917-suite-culprit-ticket.md:133` — Specify and pass the missing context and bind or pass every checkout argument; test the no-green and GitHub lookup paths through `runJob`.
- [Ticket destination and test harness] The plan describes the GitHub origin as the ticket destination, but implements it with `repoOf(proj.issuesUrl)`, which does not inspect origin. Its fake URL also lacks the trailing slash required by `repoOf`, so the planned successful ticket test instead gets `no GitHub repo`. — `.plans/20261213-224917-suite-culprit-ticket.md:140`, `.plans/20261213-224917-suite-culprit-ticket.md:147`, `apps/dashboard/core/groups.mjs:7` — Define how the project’s actual target repo is established and handle a missing or mismatched issues URL; use a valid fixture and test those cases.

### Non-blocking concerns

- [Bisect assumption] A passing green tip and failing red tip do not prove that every intervening result is monotonic. A failure that appears, disappears, and returns can produce a later likely culprit. — `.plans/20261213-224917-suite-culprit-ticket.md:40` — Document that limitation in the result or user documentation.
- [Fixture data] The PR-subject test includes a real account name despite the made-up-data rule. — `.plans/20261213-224917-suite-culprit-ticket.md:159` — Use a fictional account.

### Edge cases the plan should address

- A restart or lost state-write lock before the pending ticket record is saved, after issue creation, and before event delivery — each boundary needs a defined recovery result.
- A green commit reachable from the tip only through a merge’s second parent — it is not a valid first-parent bisect boundary.
- A configured issues URL that is absent or points to a different repository than origin — the ticket must not silently go to an unintended repo.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [ ] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261213-224917-suite-culprit-ticket.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Persist and recover unfinished ticket creation and event delivery independently of a new red transition. Define recovery and duplicate prevention for restarts at each state-write boundary, and add tests. The red result is saved before ticket creation, so a later red run has no new transition and cannot reach the planned recovery path. (evidence: .plans/20261213-224917-suite-culprit-ticket.md:139; apps/dashboard/features/test-line/branch-suite.mjs:425)
2. Verify that the last green commit is on the tip’s first-parent chain before bisecting; otherwise return an unknown reason. Add a test where green is reachable only through a second parent. Ordinary ancestor status is insufficient for the planned first-parent boundary. (evidence: .plans/20261213-224917-suite-culprit-ticket.md:134)
3. Add and pass the branch, project and repo context needed by culpritSearch and prOf. Bind or pass out and child to checkoutAt, and test the no-green and GitHub lookup paths through runJob. (evidence: .plans/20261213-224917-suite-culprit-ticket.md:132; .plans/20261213-224917-suite-culprit-ticket.md:133)
4. Define how the actual ticket target repo is established and handle an absent or mismatched issues URL. Fix the fake GitHub issues URL to match repoOf’s required trailing slash, and test these cases. (evidence: .plans/20261213-224917-suite-culprit-ticket.md:140; .plans/20261213-224917-suite-culprit-ticket.md:147; apps/dashboard/core/groups.mjs:7)

SHOULD FIX:
1. Document that a non-monotonic test failure can make a bisect identify a later likely culprit. (evidence: .plans/20261213-224917-suite-culprit-ticket.md:40)
2. Replace the real account name in the PR-subject test with a fictional one. (evidence: .plans/20261213-224917-suite-culprit-ticket.md:159)

ADD THESE EDGE CASES:
- Restart or loss of the state-write lock before the pending ticket record, after issue creation, and before event delivery.
- A green commit reachable only through a merge’s second parent.
- An absent issues URL or one that points to a different repository than origin.

Do not change anything the validation did not flag.
```