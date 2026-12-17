## Plan validation (codex): 20261216-235202-chat-find-text-search.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Correctness] The cache reads sessions oldest first, skips a UUID seen in an earlier session, and retains only the newest 400 KB. A copied record can be evicted while reading the older session and then skipped in the newer session, so text that belongs in the newest window is lost — [.plans/20261216-235202-chat-find-text-search.md:18](/Users/gorantubic/Workspace/claude-config/.plans/20261216-235202-chat-find-text-search.md:18), [.plans/20261216-235202-chat-find-text-search.md:28](/Users/gorantubic/Workspace/claude-config/.plans/20261216-235202-chat-find-text-search.md:28) — define how deduplication and eviction retain the newest occurrence, and test a fork whose copied record was evicted before the fork is read.
- [Correctness] `chatRecordHit(text, words)` receives only the split and filtered words, but must rank the *whole search text* as a phrase. It cannot distinguish `did not start` from `did  not start`, or reconstruct dropped punctuation-only terms, so it cannot reliably apply the stated phrase rule — [.plans/20261216-235202-chat-find-text-search.md:26](/Users/gorantubic/Workspace/claude-config/.plans/20261216-235202-chat-find-text-search.md:26), [.plans/20261216-235202-chat-find-text-search.md:103](/Users/gorantubic/Workspace/claude-config/.plans/20261216-235202-chat-find-text-search.md:103) — pass the normalized original query alongside the compiled words and test phrase ranking with repeated spaces and dropped terms.
- [Project rules] The browser test refers to the fixed-port hand-run command but omits the required free-port and ownership checks before browser interaction — [.plans/20261216-235202-chat-find-text-search.md:150](/Users/gorantubic/Workspace/claude-config/.plans/20261216-235202-chat-find-text-search.md:150), [apps/dashboard/AGENTS.md:39](/Users/gorantubic/Workspace/claude-config/apps/dashboard/AGENTS.md:39) — require a free port and verify that every project root in `/api/state` belongs to the test folder before interacting.
- [Project rules] The plan adds a changelog entry but does not require the changelog validation that the touched folder’s rules mandate — [.plans/20261216-235202-chat-find-text-search.md:110](/Users/gorantubic/Workspace/claude-config/.plans/20261216-235202-chat-find-text-search.md:110), [changelog.d/AGENTS.md:8](/Users/gorantubic/Workspace/claude-config/changelog.d/AGENTS.md:8) — add `node .claude/scripts/changelog-validate.mjs --base origin/main` and require `PASS`.

### Non-blocking concerns

- [Test seam] The planned route error test injects a throwing search, but the route creates its own search object and no replacement seam is specified — [.plans/20261216-235202-chat-find-text-search.md:105](/Users/gorantubic/Workspace/claude-config/.plans/20261216-235202-chat-find-text-search.md:105), [.plans/20261216-235202-chat-find-text-search.md:131](/Users/gorantubic/Workspace/claude-config/.plans/20261216-235202-chat-find-text-search.md:131) — specify an injectable factory or another deterministic way to cause the error.
- [Dependency] The prerequisite changes are present in this checkout, but their presence on `origin/main` at launch was not verified. The plan requires them before launch — [.plans/20261216-235202-chat-find-text-search.md:16](/Users/gorantubic/Workspace/claude-config/.plans/20261216-235202-chat-find-text-search.md:16) — confirm the prerequisite is merged and pushed before starting the run.

### Edge cases the plan should address

- A hit inside a word longer than 160 characters: the snippet cannot both stay within 160 characters and never cut inside a word. Define which requirement wins and test it.
- A search is cleared or the pick becomes empty while a request is in flight: invalidate that request immediately and test that its answer cannot restore stale hits.
- Two searches overlap while a chat’s session list changes: specify whether the second search may share the old build, and ensure it cannot retain or show an entry under the wrong signature.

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
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261216-235202-chat-find-text-search.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Define how deduplication and the 400 KB rolling limit retain the newest occurrence of a copied record. Add a test where an older occurrence is evicted before its fork is read. (evidence: .plans/20261216-235202-chat-find-text-search.md:18 and :28)
2. Pass the normalized original query alongside the compiled words for phrase ranking. Test repeated spaces and punctuation-only terms that are dropped from the word list. (evidence: .plans/20261216-235202-chat-find-text-search.md:26 and :103)
3. Require the browser test to use a free port and check that every project root in /api/state belongs to its test folder before browser interaction. (evidence: .plans/20261216-235202-chat-find-text-search.md:150; apps/dashboard/AGENTS.md:39)
4. Add node .claude/scripts/changelog-validate.mjs --base origin/main and require PASS for the new entry. (evidence: .plans/20261216-235202-chat-find-text-search.md:110; changelog.d/AGENTS.md:8)

SHOULD FIX:
1. Specify an injectable search factory or another deterministic way for the route test to produce the planned search error. (evidence: .plans/20261216-235202-chat-find-text-search.md:105 and :131)
2. Confirm that the prerequisite title changes are merged and pushed to origin/main before launch. (evidence: .plans/20261216-235202-chat-find-text-search.md:16)

ADD THESE EDGE CASES:
- Define and test the snippet behavior when the matching word is longer than 160 characters.
- Invalidate an in-flight request immediately when the search is cleared or the pick becomes empty; test its late answer.
- Define and test overlapping searches when a chat’s session list changes during a shared build.

Do not change anything the validation did not flag.
```