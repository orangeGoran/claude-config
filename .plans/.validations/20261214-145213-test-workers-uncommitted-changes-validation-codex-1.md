## Plan validation (codex): 20261214-145213-test-workers-uncommitted-changes.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Correctness] The plan permits an empty patch and says the worker applies nothing, but also unconditionally runs `git apply` on it. Git rejects an empty patch, so an otherwise valid job is refused — [.plans/20261214-145213-test-workers-uncommitted-changes.md:134](.plans/20261214-145213-test-workers-uncommitted-changes.md) and [.plans/20261214-145213-test-workers-uncommitted-changes.md:138](.plans/20261214-145213-test-workers-uncommitted-changes.md) — explicitly skip `git apply` for verified zero-byte patches and test that the suite runs.
- [Security and correctness] The claim that ignored files never enter the patch is false for files already tracked at `HEAD`: Git ignore rules do not exclude tracked files. Their changes can be sent to a worker despite the stated guarantee — [.plans/20261214-145213-test-workers-uncommitted-changes.md:38](.plans/20261214-145213-test-workers-uncommitted-changes.md:38), [.gitignore:6](.gitignore:6) — define and implement the intended handling of tracked files that match ignore rules, and test it without exposing data.
- [Resource limit] The upload limit is checked only after the server has accumulated and parsed the entire request. An oversized upload can consume unbounded memory before the 413 or the 64 MB store limit applies — [apps/dashboard/server.mjs:487](apps/dashboard/server.mjs:487), [apps/dashboard/server.mjs:699](apps/dashboard/server.mjs:699), [.plans/20261214-145213-test-workers-uncommitted-changes.md:137](.plans/20261214-145213-test-workers-uncommitted-changes.md:137) — bound the request while reading it, and test the real server path. Also enforce the stated 8 MiB limit on decoded bytes: 11,200,000 base64 characters can represent more than 8 MiB.

### Non-blocking concerns

- [Verification] The prerequisite coordinator and worker files do not exist in this checkout, so their signatures, consumers and wiring cannot yet be verified. Revalidate against the merged prerequisite before implementation; step 1 already calls for reading it.
- [Operational] The after-merge step should explicitly say to pull the main checkout before restarting its dashboard; the service runs that checkout — [.plans/20261214-145213-test-workers-uncommitted-changes.md:143](.plans/20261214-145213-test-workers-uncommitted-changes.md:143).

### Edge cases the plan should address

- A zero-byte patch after local commits cancel out, or changes disappear before patch construction — the worker should run the suite at the base.
- A tracked file that now matches an ignore rule — its treatment must match the documented privacy guarantee.
- An oversized or truncated upload through the real dashboard handler — the server must reject it without retaining an unbounded body.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile — prerequisite code is not merged.
- [ ] Reference implementation mirrored, deviations justified — prerequisite code is not yet available.
- [ ] Breaking changes for changed symbols listed (consumer search done) — the future consumer search remains pending.
- [ ] Wiring & registration matches the code — prerequisite code is not yet available.
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261214-145213-test-workers-uncommitted-changes.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Skip git apply for a verified zero-byte patch, and test that the worker runs the suite successfully for it. The plan currently permits an empty patch but unconditionally applies it (evidence: .plans/20261214-145213-test-workers-uncommitted-changes.md:134 and :138).
2. Define and implement the intended handling of tracked files that match ignore rules, and test it with made-up data. Git ignore rules do not exclude already tracked files, so the current claim that ignored files never enter the patch is incorrect (evidence: .plans/20261214-145213-test-workers-uncommitted-changes.md:38 and .gitignore:6).
3. Bound patch uploads while the real dashboard reads the request, before JSON parsing, and test that path. Enforce the stated 8 MiB limit on decoded bytes as well as an appropriate encoded-body limit; 11,200,000 base64 characters can decode to more than 8 MiB (evidence: apps/dashboard/server.mjs:487 and :699; .plans/20261214-145213-test-workers-uncommitted-changes.md:137).

SHOULD FIX:
1. State that the owner pulls the main checkout before restarting its dashboard after the merge (evidence: .plans/20261214-145213-test-workers-uncommitted-changes.md:143).
2. Revalidate signatures, consumers and wiring against the merged prerequisite before implementation; those future files cannot yet be verified (evidence: .plans/20261214-145213-test-workers-uncommitted-changes.md:28).

ADD THESE EDGE CASES:
- A zero-byte patch after local commits cancel out or changes disappear before patch construction.
- A tracked file that now matches an ignore rule.
- An oversized or truncated upload through the real dashboard handler.

Do not change anything the validation did not flag.
```