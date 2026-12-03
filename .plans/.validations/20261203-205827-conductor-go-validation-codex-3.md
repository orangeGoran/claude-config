## Plan validation (codex): 20261203-205827-conductor-go.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Data safety] The push stages every selected path before committing, including paths the owner already staged. If a staged file has newer working-tree changes, `git add` replaces the staged version. The failure recovery preserves only the path’s staged status, not its original content; the proposed test checks only `--name-only`. — `.plans/20261203-205827-conductor-go.md:50`, `.plans/20261203-205827-conductor-go.md:168` — The owner’s staged changes can be lost on success or failure. Refuse selected paths that are already staged, or preserve and restore their exact index entries; test their contents.
- [Guard ordering] The plan validates the local plan and validation logs before fetching and fast-forwarding the checkout. The fast-forward can replace those files, but the subsequent commit uses the changed checkout without repeating the guards. — `.plans/20261203-205827-conductor-go.md:48` — A plan with new owner questions or without the required validation can be pushed. Re-read and validate every selected plan and its logs after the fast-forward, under the lock, before selecting or committing files; test an upstream change to those guards.
- [Security] The plan returns a redacted first Git error line for fast-forward and commit failures, and logs redacted push stderr. The existing `redact()` recognizes specific patterns; it cannot guarantee removal of arbitrary hook output or secrets. — `.plans/20261203-205827-conductor-go.md:48`, `.plans/20261203-205827-conductor-go.md:50`, `apps/dashboard/watch.mjs:172` — A hook can put a secret in a response or log without matching those patterns. Use fixed, non-sensitive failure messages and avoid logging arbitrary hook output; cover an unlabelled secret in a hook failure.

### Non-blocking concerns

- [Verification] The changelog rules require `node .claude/scripts/changelog-validate.mjs --base origin/main`, but the plan’s verification commands omit it. — `changelog.d/AGENTS.md:9`, `.plans/20261203-205827-conductor-go.md:196` — Add the required check.
- [Durability] The plan acknowledges that a fresh session can miss recent go notes when the ledger exceeds its read limit. — `.plans/20261203-205827-conductor-go.md:41`, `apps/dashboard/server.mjs:1709` — Document the practical effect on resuming approved work and track the follow-up.

### Edge cases the plan should address

- A selected plan or validation file has both staged and unstaged changes — preserve the exact staged content on both commit success and failure.
- The fetched base changes a selected plan or its validation files during fast-forward — recheck the content that will actually be committed.
- A Git hook prints an unlabelled secret or URL with a query — neither the response nor logs should expose it.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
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
Update the plan at .plans/20261203-205827-conductor-go.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Preserve the exact existing index entries for selected paths, or refuse to push when any selected path is already staged. Add success and failure tests that compare staged content when a selected file also has unstaged changes; checking staged path names alone is insufficient. (evidence: .plans/20261203-205827-conductor-go.md:50, .plans/20261203-205827-conductor-go.md:168)
2. Re-read and revalidate every selected plan and its validation logs after the fetch and fast-forward, under the lock, before selecting or committing files. Test an upstream change that adds owner questions or removes the required validation. (evidence: .plans/20261203-205827-conductor-go.md:48)
3. Replace returned Git error lines and logged arbitrary hook output with fixed, non-sensitive failure messages. Add a test with an unlabelled secret in hook output; the current redact function only recognizes specific patterns. (evidence: .plans/20261203-205827-conductor-go.md:48, .plans/20261203-205827-conductor-go.md:50, apps/dashboard/watch.mjs:172)

SHOULD FIX:
1. Add the required changelog validation command to How to verify. (evidence: changelog.d/AGENTS.md:9, .plans/20261203-205827-conductor-go.md:196)
2. Document the effect of ledger truncation on resuming approved work and track its follow-up. (evidence: .plans/20261203-205827-conductor-go.md:41, apps/dashboard/server.mjs:1709)

ADD THESE EDGE CASES:
- A selected plan or validation file has both staged and unstaged changes.
- The fetched base changes a selected plan or its validation files during fast-forward.
- A Git hook prints an unlabelled secret or a URL with a query.

Do not change anything the validation did not flag.
```