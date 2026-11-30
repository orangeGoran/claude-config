## Plan validation (codex): 20261130-140001-global-skills-version-and-evidence.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Integration] The changelog failure comparison always uses `HEAD^1`, including the “Already up to date” path, where the skill may not have made a merge commit. Even after a merge, two checks can fail for different reasons; the plan treats any two failures as proof that the merge did not cause the current failure and permits a push. — `.plans/20261130-140001-global-skills-version-and-evidence.md:52`; `skills/merge-parent/SKILL.md:44` — A newly introduced changelog error can be pushed. Record whether this run created a merge and its pre-merge commit, compare the relevant failures, and stop when attribution cannot be established.

- [Data safety] Pass 1 takes the parent’s entire version-line hunk before applying the version rule. A Git conflict hunk can also contain adjacent changes, including changes in minified JSON. — `.plans/20261130-140001-global-skills-version-and-evidence.md:51`; `skills/merge-parent/SKILL.md:15` — This can discard unrelated branch changes. Resolve only the version value while preserving both sides’ other changes; stop when that cannot be done safely. Add a case with the version and another change in the same hunk.

### Non-blocking concerns

- [Verification] The manual merge fixture has no changelog validator, so it cannot verify the new check’s execution or failure handling. The text test checks only its placement. — `.plans/20261130-140001-global-skills-version-and-evidence.md:159` — Add isolated cases for a passing check, a merge-introduced failure, an existing failure and a retry without a new merge.

- [Verification] The profile schema and CLI tests may all skip when the skill’s packages are absent. — `.plans/20261130-140001-global-skills-version-and-evidence.md:154` — Ensure the implementation run executes those cases with the existing skill packages available, or report them as unverified.

- [Unverified] Plan 4’s version helpers are planned, not implemented, so their eventual behavior cannot yet be checked against this plan. — `.plans/20261130-140001-global-skills-version-and-evidence.md:34` — Compare the implementation when it lands.

### Edge cases the plan should address

- An already-up-to-date branch whose last commit is not a merge — there is no pre-merge commit for this run to compare.
- Different changelog failures before and after a merge — two nonzero exits alone do not establish a common cause.
- A version conflict sharing a hunk with another JSON change — taking a side for the hunk can lose that change.
- A failed comment lookup or an existing marker on retry — posting must remain stopped or reuse the existing comment as specified.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261130-140001-global-skills-version-and-evidence.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Record whether this run created a merge and its pre-merge commit. Compare the relevant changelog failures rather than treating any two nonzero exits as the same failure. Stop the push when attribution cannot be established, including on the already-up-to-date path. (evidence: .plans/20261130-140001-global-skills-version-and-evidence.md:52; skills/merge-parent/SKILL.md:44)
2. Resolve only the version value in a conflict while preserving both sides’ other changes, and stop when that cannot be done safely. Add a test case where the version and another change share a conflict hunk, including minified JSON. (evidence: .plans/20261130-140001-global-skills-version-and-evidence.md:51; skills/merge-parent/SKILL.md:15)

SHOULD FIX:
1. Add isolated verification of changelog-check execution and failure handling: passing, merge-introduced failure, existing failure and retry without a new merge. (evidence: .plans/20261130-140001-global-skills-version-and-evidence.md:159)
2. Ensure the implementation run executes the schema and CLI tests with the existing skill packages available, or reports those cases as unverified. (evidence: .plans/20261130-140001-global-skills-version-and-evidence.md:154)
3. Compare the version rule with plan 4’s implementation when it lands; its helpers are currently planned rather than implemented. (evidence: .plans/20261130-140001-global-skills-version-and-evidence.md:34)

ADD THESE EDGE CASES:
- An already-up-to-date branch whose last commit is not a merge.
- Different changelog failures before and after a merge.
- A version conflict that shares a hunk with another JSON change.
- A failed comment lookup or an existing evidence marker on retry.

Do not change anything the validation did not flag.
```