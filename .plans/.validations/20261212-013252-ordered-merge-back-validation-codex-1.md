## Plan validation (codex): 20261212-013252-ordered-merge-back.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Owner decision] Q1 is explicitly open, but the plan says to build option A. That takes the owner’s decision and determines how an ended sprint reaches completion. — `.plans/20261212-013252-ordered-merge-back.md:45`; `.plans/20261129-172836-conductor-parent.md:53` — Record the owner’s answer before implementing the dependent behavior; keep independent steps separate.
- [Plan-file integrity] D4 does not prove that the merge deletes the base plan. If `.plans/<f>` was already absent at the merge base but was added on the base afterward, the blob comparison holds it; however, if it was absent on the base, the plan accepts the move even when `.plans/done/<f>` is an old, unrelated file. More seriously, it checks only files present in sprint `done`, so a completed plan missing from that directory is never checked. — `.plans/20261212-013252-ordered-merge-back.md:36` — Define how to identify the sprint’s completed plans and verify the resulting merge tree for each, including missing and conflicting done files.
- [PR completeness] The plan uses `allByBranch` to prove that no open PR targets the sprint branch and to find an existing merge-back PR. The list reads only the newest 200 PRs and keeps only the newest PR per head branch. An older open PR can therefore be hidden, allowing the merge-back to proceed while work remains open; an older merge-back PR can also be missed. — `.plans/20261212-013252-ordered-merge-back.md:113`; `apps/dashboard/routes/gh-lists.mjs:30`, `apps/dashboard/routes/gh-lists.mjs:34`, `apps/dashboard/routes/gh-lists.mjs:69` — Use complete, appropriately filtered PR reads that fail closed on pagination or read errors, and test hidden and older PRs.
- [Merge ordering] A merged PR is treated as complete before checking whether the sprint branch has received commits since that PR merged. A late commit can be omitted while the command opens the next repo’s PR or reports `done`. — `.plans/20261212-013252-ordered-merge-back.md:35`, `.plans/20261212-013252-ordered-merge-back.md:113` — Verify that the current sprint head is covered by the merged PR, and hold or define a recovery path when it is not.
- [Concurrency] The per-repo lock does not serialize the whole ordered walk. Two requests can overlap after one releases an earlier repo’s lock, and the second can act on a different snapshot while the first continues. The plan also relies on a refresh that can join an already-running read begun before the lock was acquired. — `.plans/20261212-013252-ordered-merge-back.md:40`, `.plans/20261212-013252-ordered-merge-back.md:113`; `apps/dashboard/routes/gh-lists.mjs:65` — Serialize merge-back for the group across the complete walk and require a PR read started after acquiring that serialization; test concurrent calls and an in-flight refresh.
- [Error handling] A failed or malformed POST response is treated as a failed creation, although GitHub may have created the PR before the response was lost. A retry based on the bounded list can miss it and attempt another creation. — `.plans/20261212-013252-ordered-merge-back.md:113`; `apps/dashboard/routes/gh-lists.mjs:34` — Reconcile an uncertain POST with a complete fresh head-and-base PR lookup before retrying or reporting a definitive outcome.
- [Endpoint tests] The new endpoint’s end-to-end coverage does not exercise its validation errors or missing sprint through the server. — `.plans/20261212-013252-ordered-merge-back.md:63`, `.plans/20261212-013252-ordered-merge-back.md:145` — Add server-level 400 and 404 cases and assert that they perform no Git or GitHub work. The endpoint has no sign-in, so 401/403 cases do not apply to its stated access model.

### Non-blocking concerns

- [Unverified dependency] `sprint-branch.mjs` and its planned interfaces are not yet merged, so their signatures and the proposed shared bootstrap reader cannot be verified against implementation. — `.plans/20261212-013252-ordered-merge-back.md:25` — Revalidate the integration after 3d-2 merges.
- [Recovery] The conductor is instructed to retry on a PR merge, but a contracts pin becoming eligible after CI publishes it has no named retry trigger. — `.plans/20261212-013252-ordered-merge-back.md:37`, `.plans/20261212-013252-ordered-merge-back.md:116` — Specify how the owner or conductor retries after the pin is corrected.

### Edge cases the plan should address

- A sprint branch changes after its merge-back PR merges — do not report the repository complete while those changes remain outside the base.
- More than 200 PRs, or multiple PRs sharing a head branch — an open sprint-targeted PR must still hold the merge-back.
- GitHub creates a PR but the response is lost — retry without opening a duplicate or losing the existing PR.
- A completed sprint plan is missing from sprint `done`, or its destination conflicts with the base — do not claim that its move is guaranteed.
- Two merge-back requests overlap, including an already-running PR-list refresh — preserve ordering and use current facts.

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
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261212-013252-ordered-merge-back.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Leave Q1’s dependent implementation open until the owner decides; separate work that can proceed independently. (evidence: .plans/20261212-013252-ordered-merge-back.md:45; .plans/20261129-172836-conductor-parent.md:53)
2. Define how completed sprint plans are identified and verify that the resulting merge tree removes each source and contains the correct done file, including missing and conflicting destinations. (evidence: .plans/20261212-013252-ordered-merge-back.md:36)
3. Replace the bounded, head-deduplicated PR cache as proof of merge-back and open sprint-targeted PR state with complete filtered reads that fail closed on incomplete pagination or errors; add tests for older and hidden PRs. (evidence: .plans/20261212-013252-ordered-merge-back.md:113; apps/dashboard/routes/gh-lists.mjs:30; apps/dashboard/routes/gh-lists.mjs:69)
4. Verify that the current sprint head is covered by a merged merge-back PR before advancing or reporting done; define a hold or recovery path for later commits. (evidence: .plans/20261212-013252-ordered-merge-back.md:35; .plans/20261212-013252-ordered-merge-back.md:113)
5. Serialize the complete group walk and require a PR read started after acquiring that serialization; test concurrent calls and an in-flight refresh. (evidence: .plans/20261212-013252-ordered-merge-back.md:40; apps/dashboard/routes/gh-lists.mjs:65)
6. Reconcile an uncertain PR creation response with a complete fresh head-and-base lookup before retrying or declaring the outcome. (evidence: .plans/20261212-013252-ordered-merge-back.md:113; apps/dashboard/routes/gh-lists.mjs:34)
7. Add server-level 400 and 404 endpoint tests that assert no Git or GitHub work occurs. (evidence: .plans/20261212-013252-ordered-merge-back.md:63; .plans/20261212-013252-ordered-merge-back.md:145)

SHOULD FIX:
1. Revalidate the predecessor’s actual interfaces after 3d-2 merges. (evidence: .plans/20261212-013252-ordered-merge-back.md:25)
2. Specify how merge-back is retried after the contracts pin becomes eligible. (evidence: .plans/20261212-013252-ordered-merge-back.md:37; .plans/20261212-013252-ordered-merge-back.md:116)

ADD THESE EDGE CASES:
- A sprint branch changes after its merge-back PR merges.
- More than 200 PRs exist, or multiple PRs share a head branch.
- GitHub creates a PR but its response is lost.
- A completed sprint plan is missing from sprint done, or its destination conflicts with the base.
- Two merge-back requests overlap, including an already-running PR-list refresh.

Do not change anything the validation did not flag.
```