## Plan validation (codex): 20261203-205827-conductor-go.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Data safety] The push lock excludes the watcher’s `pullRoot()`, and the plan assumes Git’s index lock prevents a conflicting operation. The watcher can pull between the push route’s equality check, commit and push; those are separate Git commands, so an index lock does not protect the whole sequence. The resulting push can include a concurrent commit or the route can operate on a changed checkout. — `.plans/20261203-205827-conductor-go.md:53`, `apps/dashboard/server.mjs:2778` — Coordinate all checkout-changing operations for the same root across the full fetch-to-push sequence, recheck the expected HEAD before committing and pushing, and test the interleaving.
- [Data safety] On `git add` or commit failure, `git reset -q -- <paths>` removes any changes to those plan paths that the owner had already staged. The plan protects unrelated staged paths but does not preserve the original index entries of selected paths. — `.plans/20261203-205827-conductor-go.md:49` — Preserve and restore the selected paths’ original index state, or refuse before modifying it when those paths are staged; add failure tests.
- [Git correctness] `git push origin <base>` does not explicitly identify the destination ref and can be affected by remote push configuration; similarly, fetching a branch by name does not guarantee that the intended tracking ref was updated under every fetch configuration. The subsequent checks depend on `origin/<base>` being the fetched branch and on the push targeting that same branch. — `.plans/20261203-205827-conductor-go.md:48`, `.plans/20261203-205827-conductor-go.md:52` — Specify and test explicit source and destination refspecs, verify fetch success, and bind the push to the verified commit.
- [Security] The plan sends a Git error line through `redact()` and returns it to the caller. That function masks known patterns, but does not remove arbitrary internal messages or every possible secret in hook output. The new route’s error handling therefore can expose internal data or credentials. — `.plans/20261203-205827-conductor-go.md:52`, `apps/dashboard/watch.mjs:172` — Return a fixed, safe failure message and the commit SHA; keep diagnostics subject to an explicit safe logging policy rather than echoing arbitrary Git or hook output.
- [Correctness] The saved go relies on appended ledger notes surviving a fresh session, but `ledgerState()` reads only the first 256 KiB. Once a ledger reaches that limit, new notes can be written beyond the returned text and the fresh conductor cannot recover the approval or progress. — `.plans/20261203-205827-conductor-go.md:46`, `apps/dashboard/server.mjs:1634`, `apps/dashboard/server.mjs:1709` — Define durable, bounded recovery of the current go and step state, including truncation and failed note writes, and test it.
- [Failure handling] `jumpConfirm()` currently writes the plan before returning success. The plan adds a separate hash-record write after that file write but does not define recovery when the second write fails. A plan can remain on disk and block the card without a trust record, while the caller receives no usable success. — `.plans/20261203-205827-conductor-go.md:134`, `apps/dashboard/server.mjs:2247` — Define an atomic or recoverable two-file protocol and test write and rename failures and retries.

### Non-blocking concerns

- [Verification] The plan claims the intro unit test fails without step 7, but step 7 changes ledger fields; the intro changes in step 10. Correct the test reference. — `.plans/20261203-205827-conductor-go.md:139`, `.plans/20261203-205827-conductor-go.md:142`, `.plans/20261203-205827-conductor-go.md:155`.
- [Verification] The real model’s interpretation of a go and real GitHub branch protection remain unverified under this review’s read-only limits. The plan identifies a model check and a local rejection fixture; an actual owner-led go and a real push would prove those integrations. — `.plans/20261203-205827-conductor-go.md:176`.

### Edge cases the plan should address

- A selected plan or validation file changes between validation, staging and commit — ensure the committed content is the content whose guards passed.
- A push succeeds remotely but the client reports a connection failure — reconcile the remote ref before telling the owner the commit remains only local.
- A hook changes selected paths or adds another `.plans/` path — verify the committed paths and content against the approved selection, not only the `.plans/` prefix.
- Duplicate slugs and overlapping validation-file prefixes — ensure each selected file is counted and committed once.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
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
Update the plan at .plans/20261203-205827-conductor-go.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Coordinate all checkout-changing operations for the same repo across the full fetch-to-push sequence, recheck the expected HEAD before committing and pushing, and test an interleaving with the watcher’s pull. Git’s index lock does not cover the whole sequence. (evidence: .plans/20261203-205827-conductor-go.md:53; apps/dashboard/server.mjs:2778)
2. Preserve and restore the selected paths’ original staged state on add or commit failure, or refuse before modifying selected paths that are already staged. Add failure tests. (evidence: .plans/20261203-205827-conductor-go.md:49)
3. Specify and test explicit fetch and push source/destination refspecs, verify fetch success, and bind the push to the verified commit. (evidence: .plans/20261203-205827-conductor-go.md:48; .plans/20261203-205827-conductor-go.md:52)
4. Return a fixed safe Git failure message and commit SHA instead of returning arbitrary Git or hook output through pattern-based redaction. Define a safe diagnostic logging policy. (evidence: .plans/20261203-205827-conductor-go.md:52; apps/dashboard/watch.mjs:172)
5. Define durable, bounded recovery of the current go and step state for fresh sessions, including ledger truncation and failed note writes, and test it. (evidence: .plans/20261203-205827-conductor-go.md:46; apps/dashboard/server.mjs:1634; apps/dashboard/server.mjs:1709)
6. Define an atomic or recoverable protocol for writing a jump plan and its hash record. Cover record write and rename failures and retries. (evidence: .plans/20261203-205827-conductor-go.md:134; apps/dashboard/server.mjs:2247)

SHOULD FIX:
1. Correct the intro unit test’s reference from step 7 to the step that changes the intro. (evidence: .plans/20261203-205827-conductor-go.md:139; .plans/20261203-205827-conductor-go.md:142; .plans/20261203-205827-conductor-go.md:155)

ADD THESE EDGE CASES:
- A selected plan or validation file changes between validation, staging and commit.
- A push succeeds remotely but the client reports a connection failure.
- A hook changes selected paths or adds another .plans/ path.
- Duplicate slugs and overlapping validation-file prefixes.

Do not change anything the validation did not flag.
```