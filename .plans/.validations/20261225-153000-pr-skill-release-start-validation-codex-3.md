## Plan validation (codex): 20261225-153000-pr-skill-release-start.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Data integrity] An existing version PR is accepted when its diff has one addition and one deletion and its head has the desired version. Those facts do not prove that the changed line is the version line: a PR can already have that version and change a different field in `package.json`. The script would return it as the version PR. — `.plans/20261225-153000-pr-skill-release-start.md:96`, `apps/dashboard/core/pr-update.mjs:173` — Compare the actual PR tree and package content with the checked source and the expected version-only edit before accepting or updating it; test a one-line change to another field.

- [Security] The plan prints command output but redacts only URL user-and-password pairs. Tokens in query strings, bearer headers, token assignments, standalone credentials, or URL userinfo without a password can reach the output. — `.plans/20261225-153000-pr-skill-release-start.md:88`, `.plans/20261225-153000-pr-skill-release-start.md:100`, `apps/dashboard/core/watch.mjs:363` — Apply a central redaction step to every printed child-process output and error, using at least the existing `redactFull()` coverage; add tests for those forms.

- [Integration] The existing-PR update can push after the PR has been closed or merged and its branch deleted. A normal push can recreate that branch. The reference implementation checks the PR state before pushing specifically to avoid this. — `.plans/20261225-153000-pr-skill-release-start.md:96`, `skills/merge-parent/merge-parent.mjs:170` — Recheck the PR state and remote branch immediately before updating; stop if the PR is no longer open or the branch disappeared or changed. Test closure and deletion between discovery and push.

- [Pagination] The plan searches at most 1,000 open PRs and filters for version branches afterward. A matching PR beyond that limit can be missed, so the script can create another version PR despite the rule to stop when more than one exists. — `.plans/20261225-153000-pr-skill-release-start.md:94` — Retrieve all matching candidates or stop when the result may be truncated; test the limit.

### Non-blocking concerns

- [Clarity] The goal and context say projects without `changelog:release` work as today, but the breaking-changes section correctly says an unreachable origin or invalid root `package.json` now stops them. — `.plans/20261225-153000-pr-skill-release-start.md:9`, `.plans/20261225-153000-pr-skill-release-start.md:76` — Make the compatibility statements consistent.
- [Verification] The review cannot verify the real `gh pr list` response shape or GitHub’s mergeability behavior by reading this repository. The planned fake `gh` alone cannot establish that its responses match GitHub. — `.plans/20261225-153000-pr-skill-release-start.md:94`, `.plans/20261225-153000-pr-skill-release-start.md:117` — Verify the fields and mergeability states during implementation, and make the fake reflect the verified response.

### Edge cases the plan should address

- A PR reports mergeability as unknown — treating every value other than `CONFLICTING` as safe can leave a conflicting version PR unchanged.
- The second `--check` changes a tracked file despite its contract — the status and byte checks occur before that call, so recheck the final tree before committing.
- `git ls-tree` fails instead of successfully returning no file — a failed lookup must stop, rather than classify an active project as inactive.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [ ] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [ ] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261225-153000-pr-skill-release-start.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Validate an existing version PR against the checked source and the exact expected version-only package content before accepting or updating it. Add a test where the PR has the desired version but its one-line change is another field. (evidence: .plans/20261225-153000-pr-skill-release-start.md:96; apps/dashboard/core/pr-update.mjs:173)
2. Apply central redaction to every printed child-process output and error, covering at least the forms handled by redactFull(), including URL query strings, bearer tokens, token assignments, standalone token patterns and URL userinfo. Add tests for these forms. (evidence: .plans/20261225-153000-pr-skill-release-start.md:88; .plans/20261225-153000-pr-skill-release-start.md:100; apps/dashboard/core/watch.mjs:363)
3. Recheck that an existing PR is still open and its remote branch still exists and has not changed immediately before an update push. Stop otherwise; test a PR closed and branch deleted between discovery and push. (evidence: .plans/20261225-153000-pr-skill-release-start.md:96; skills/merge-parent/merge-parent.mjs:170)
4. Retrieve all matching open version PR candidates, or stop when the search may be truncated, and test the result limit. (evidence: .plans/20261225-153000-pr-skill-release-start.md:94)

SHOULD FIX:
1. Align the compatibility claims with the documented stops for unreachable origins and invalid package.json files. (evidence: .plans/20261225-153000-pr-skill-release-start.md:9; .plans/20261225-153000-pr-skill-release-start.md:76)
2. Verify the real gh response fields and mergeability states during implementation, and make the fake gh use the verified shape. (evidence: .plans/20261225-153000-pr-skill-release-start.md:94; .plans/20261225-153000-pr-skill-release-start.md:117)

ADD THESE EDGE CASES:
- An existing PR reports unknown mergeability.
- The second --check changes a tracked file despite its contract; verify the final tree before committing.
- git ls-tree fails rather than successfully returning no package.json.

Do not change anything the validation did not flag.
```