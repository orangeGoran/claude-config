## Plan validation (codex): 20261219-162943-ab-judge3-leak-start-folders.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Blindness] The wording stage copies result trees while excluding only `.git` and `node_modules`. The existing blind-review exclusions also remove `.plans` and `changelog.d` because they can identify the pipeline. Failure lines and comments can likewise contain paths such as `B-copy` or `C3-copy` — `.plans/20261219-162943-ab-judge3-leak-start-folders.md:145`, `.plans/20261219-162943-ab-judge3-leak-start-folders.md:146`, `apps/ab-test/metrics.mjs:558`, `apps/ab-test/judge3.mjs:803` — the new judge can learn which result it is judging, biasing a decision that changes every score. Apply the blind exclusions to wording copies and anonymize result-copy paths in failure text before the session; test both.
- [Reuse] The wording stage reuses an answer based on the merge, suite hash and failure-list hash, but it also judges result-file contents. A later result can have the same failure text and a changed implementation; even a quote that still exists does not prove the old semantic verdict remains valid — `.plans/20261219-162943-ab-judge3-leak-start-folders.md:145`, `apps/ab-test/judge3.mjs:436`, `apps/ab-test/judge2.mjs:323` — stale verdicts can drop a valid test and distort all results. Include the identities or content hashes of all result snapshots supplied to the session in the reuse key, and recheck evidence on reuse. Test a changed result with identical failure text.
- [Security] The wording evidence procedure reads the answer’s `file` from `results/r<k>/`, but requires only that it is not a suite file; it does not require a safe relative path or prevent a symlink from resolving outside that result — `.plans/20261219-162943-ab-judge3-leak-start-folders.md:52`, `.plans/20261219-162943-ab-judge3-leak-start-folders.md:145` — a model-supplied path or a symlink in a result can make the harness read outside the intended snapshot and use that text as evidence. Require normalized relative paths and verify the resolved file stays inside the correct result root before reading; reject traversal, absolute paths and escaping symlinks. Add tests for each.

### Non-blocking concerns

- [Verification] The ticket #290 rollout and old metrics claims were not verified in this read-only repository review. The plan identifies the owner’s post-merge rescan and rerun as the real checks — `.plans/20261219-162943-ab-judge3-leak-start-folders.md:20`, `.plans/20261219-162943-ab-judge3-leak-start-folders.md:193`.

### Edge cases the plan should address

- A result snapshot changes while its test failure text and an old quoted line remain identical — the wording stage must not reuse a semantic verdict for the old snapshot.
- Failure output includes an absolute result-copy path, or a copied result includes a plan or changelog entry — the wording judge must remain blind.
- A wording answer names an absolute path, a `..` path, or a symlink out of its result — evidence validation must refuse it without reading the target.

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
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261219-162943-ab-judge3-leak-start-folders.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Keep the wording judge blind: apply the existing blind exclusions to the copied result trees, and anonymize result-copy paths in failure lines and comments before the session. Add tests for excluded plan and changelog files and variant-identifying paths in failure output. (Evidence: .plans/20261219-162943-ab-judge3-leak-start-folders.md:145, .plans/20261219-162943-ab-judge3-leak-start-folders.md:146, apps/ab-test/metrics.mjs:558, apps/ab-test/judge3.mjs:803)
2. Include the identities or content hashes of every result snapshot supplied to the wording session in its reuse key, and recheck evidence on reuse. Add a test where result content changes but failure text and an old quote remain the same. (Evidence: .plans/20261219-162943-ab-judge3-leak-start-folders.md:145, apps/ab-test/judge3.mjs:436, apps/ab-test/judge2.mjs:323)
3. Before reading a wording answer's result file, require a normalized relative path and verify that the resolved file stays inside the correct result root. Reject absolute paths, traversal and escaping symlinks; add tests proving no outside file is read. (Evidence: .plans/20261219-162943-ab-judge3-leak-start-folders.md:52, .plans/20261219-162943-ab-judge3-leak-start-folders.md:145)

SHOULD FIX:
1. Keep the post-merge rescan and rerun as the real verification of the ticket #290 rollout and metrics claims; they were not verified in the repository-only review. (Evidence: .plans/20261219-162943-ab-judge3-leak-start-folders.md:20, .plans/20261219-162943-ab-judge3-leak-start-folders.md:193)

ADD THESE EDGE CASES:
- A result snapshot changes while its failure text and an old quoted line remain identical.
- Failure output includes an absolute result-copy path, or a copied result includes a plan or changelog entry.
- A wording answer names an absolute path, a traversal path, or a symlink outside its result.

Do not change anything the validation did not flag.
```