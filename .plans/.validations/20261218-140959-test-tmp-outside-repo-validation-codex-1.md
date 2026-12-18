## Plan validation (codex): 20261218-140959-test-tmp-outside-repo.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Execution constraints] Steps 8 and 9 require edits under `.codex/`, but the Codex implement skill forbids those edits and the launcher rejects them if made — `.codex/skills/pipeline-implement/SKILL.md:47`, `.claude/scripts/codex-step.mjs:65`, `.claude/scripts/codex-step.mjs:377` — a Codex implement run cannot complete the plan as written. Specify an execution path that can make those edits, or mark them for the owner and account for their effect on the checks.
- [Conflicting instructions] The proposed sentence says tests use the system temp folder, but leaves the existing rule that forbids writes outside the worktree and explicitly lists only one or two exceptions — `.plans/20261218-140959-test-tmp-outside-repo.md:118`, `.codex/skills/pipeline-implement/SKILL.md:51`, `.codex/skills/pipeline-test/SKILL.md:52` — the ambiguity that caused the reported `TMPDIR` override remains. Explicitly allow test-row processes to create and remove their temporary test folders, update the exception counts and related assertions, and keep direct agent writes restricted.
- [Failure handling] The new guard can throw before `home` is assigned, but watcher teardown unconditionally passes `home` to `path.join()` — `.plans/20261218-140959-test-tmp-outside-repo.md:113`, `apps/dashboard/features/watcher/watcher-helpers.mjs:224`, `apps/dashboard/features/watcher/watcher-helpers.mjs:245` — the intended clear refusal also produces a teardown `TypeError`. Guard cleanup for partial setup and add a regression check for this path.
- [Tests for logic changes] The plan changes startup to retry until the watcher lock is held and adds a `ran: false` diagnostic, but only tests the existing successful-lock path and a `ran: true` timeout — `.plans/20261218-140959-test-tmp-outside-repo.md:113`, `.plans/20261218-140959-test-tmp-outside-repo.md:132`, `apps/dashboard/features/conductor/conductor-helpers.mjs:239` — neither the retry/failure behavior nor the false diagnostic is proved. Add focused tests for both helpers that cover a refused tick, eventual lock acquisition, and timeout without acquisition.

### Non-blocking concerns

- [Cleanup] The reproduction creates a separate `testTmpDir('fake-')` folder in the system temp folder, while the stated `finally` removes only the outer case folder — `.plans/20261218-140959-test-tmp-outside-repo.md:112`, `.plans/20261218-140959-test-tmp-outside-repo.md:131`. Remove that separate folder too.
- [Verification limit] The plan’s historical run, ticket and live reproduction claims were not independently verified in this read-only review. The cited run log exists; checking its relevant excerpts and reproducing the behavior in the plan’s test run would establish those claims.

### Edge cases the plan should address

- A guard failure before watcher setup assigns `home` — teardown must preserve the original refusal and not raise a second error.
- A main server initially receives `ran: false`, then obtains the lock; a server that never obtains it must time out with a useful reason.
- A `settle()` timeout against a server that does not own the lock must report `last tick ran: false`.
- A system-provided `TMPDIR` is already set — the instruction should distinguish retaining that default from overriding it to a project folder.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [ ] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261218-140959-test-tmp-outside-repo.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Specify an execution path for the two .codex skill edits that respects the Codex implement restriction, or mark those edits for the owner and account for their effect on the checks. The Codex launcher rejects protected-path changes. (evidence: .codex/skills/pipeline-implement/SKILL.md:47; .claude/scripts/codex-step.mjs:65; .claude/scripts/codex-step.mjs:377)

2. Rewrite the Limits changes to explicitly allow test-row processes to create and remove their own system-temp test folders. Update the exception counts, related descriptions and rendering assertions while retaining the restriction on direct agent writes. (evidence: .plans/20261218-140959-test-tmp-outside-repo.md:118; .codex/skills/pipeline-implement/SKILL.md:51; .codex/skills/pipeline-test/SKILL.md:52; test/bootstrap-project-codex-steps.test.mjs:369)

3. Make watcher teardown safe when testTmpDir throws before home is assigned, and add a regression check that the original refusal is preserved without a teardown error. (evidence: .plans/20261218-140959-test-tmp-outside-repo.md:113; apps/dashboard/features/watcher/watcher-helpers.mjs:224; apps/dashboard/features/watcher/watcher-helpers.mjs:245)

4. Add focused tests for the changed startup wait and settle diagnostics in both watcher and conductor helpers. Cover an initial ran:false followed by lock acquisition, failure to acquire the lock, and a settle timeout that reports ran:false. (evidence: .plans/20261218-140959-test-tmp-outside-repo.md:113; .plans/20261218-140959-test-tmp-outside-repo.md:132; apps/dashboard/features/conductor/conductor-helpers.mjs:239)

SHOULD FIX:
1. Remove the separate testTmpDir('fake-') folder in the reproduction test's cleanup, including on failure. (evidence: .plans/20261218-140959-test-tmp-outside-repo.md:112; .plans/20261218-140959-test-tmp-outside-repo.md:131)

ADD THESE EDGE CASES:
- A guard failure before watcher setup assigns home must not cause a second teardown error.
- The main server first answers ran:false and later acquires the lock, or never acquires it.
- A settle timeout on a non-owner server reports last tick ran:false.
- A system-provided TMPDIR is already set; retain it without overriding it to a project folder.

Do not change anything the validation did not flag.
```