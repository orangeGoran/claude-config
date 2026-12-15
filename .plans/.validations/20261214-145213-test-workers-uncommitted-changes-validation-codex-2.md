## Plan validation (codex): 20261214-145213-test-workers-uncommitted-changes.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Project rules] The verification commands omit the required changelog validation — `changelog.d/AGENTS.md:7`, `.plans/20261214-145213-test-workers-uncommitted-changes.md:178` — the plan adds an entry but does not check the rule that its validation must print `PASS` — add `node .claude/scripts/changelog-validate.mjs --base origin/main` to verification.

### Non-blocking concerns

- [Error handling] A patch larger than `max + 1 MB` can exceed `execFile`’s `maxBuffer` before its length is checked, so it is reported as `patch build failed` rather than `changes too big for a worker` — `.plans/20261214-145213-test-workers-uncommitted-changes.md:132` — classify output-limit errors as `too big` and test a patch above that threshold.
- [Verification] The coordinator and worker implementations are not merged yet, so their proposed symbols, signatures, consumers and integration behavior cannot be verified against code — `.plans/20261214-145213-test-workers-uncommitted-changes.md:28` — repeat those checks against the merged prerequisite before implementation, as step 1 intends.
- [Integration test] The upload route is tested without the real dashboard request handler — `.plans/20261214-145213-test-workers-uncommitted-changes.md:168` — add a test through that handler for JSON parsing and the cross-site check if the merged prerequisite’s harness permits it.

### Edge cases the plan should address

- A patch exceeds the child process output buffer by more than 1 MB — it should take the documented oversized-patch path.
- A repository uses Git clean or smudge filters or line-ending conversion — confirm that the worker’s applied files match the working tree that a local test would read, or fall back locally when equivalence cannot be established.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile — prerequisite code is not merged.
- [ ] Reference implementation mirrored, deviations justified — prerequisite code is not merged.
- [ ] Breaking changes for changed symbols listed (consumer search done) — the plan defers the search until the prerequisite merges.
- [ ] Wiring & registration matches the code — prerequisite code is not merged.
- [x] Restart after dashboard changes respected.
- [x] No npm dependencies respected.
- [x] Public repo: no private data respected.
- [x] Global rules affect every project respected.
- [x] Never stop processes by name respected.
- [x] Tests for logic changes respected.
- [x] Docs: current state only respected.
- [x] Contracts respected.
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run.
- [x] Release note step present.

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261214-145213-test-workers-uncommitted-changes.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Add `node .claude/scripts/changelog-validate.mjs --base origin/main` to verification and require PASS for the new changelog entry. (evidence: changelog.d/AGENTS.md:7; .plans/20261214-145213-test-workers-uncommitted-changes.md:178)

SHOULD FIX:
1. Classify an execFile output-limit error from an oversized patch as `too big`, and test a patch larger than max plus 1 MB. (evidence: .plans/20261214-145213-test-workers-uncommitted-changes.md:132)
2. Recheck the prerequisite's symbols, consumers, signatures and wiring against its merged implementation before implementing this plan. (evidence: .plans/20261214-145213-test-workers-uncommitted-changes.md:28)
3. Add a test of the upload through the real dashboard request handler, including JSON parsing and the cross-site check, if the merged prerequisite's harness permits it. (evidence: .plans/20261214-145213-test-workers-uncommitted-changes.md:168)

ADD THESE EDGE CASES:
- A patch exceeds the child process output buffer by more than 1 MB.
- A repository uses Git clean or smudge filters or line-ending conversion; verify the worker sees the same file contents as a local test, or fall back locally when equivalence cannot be established.

Do not change anything the validation did not flag.
```