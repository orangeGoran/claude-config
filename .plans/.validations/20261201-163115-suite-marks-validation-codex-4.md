## Plan validation (codex): 20261201-163115-suite-marks.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Contract] The suite-name expression is truncated by a duplicated copy of the plan header and opening sections — `.plans/20261201-163115-suite-marks.md:36` and `.plans/20261201-163115-suite-marks.md:69` — the CLI’s accepted names are ambiguous, including the validation needed before using a name in a file path. Remove the duplicate text and restore the complete expression.
- [Data safety] The cleanup glob can delete marks belonging to another run whose slug starts with `<slug>-suite-` — `.plans/20261201-163115-suite-marks.md:151` — for example, cleanup of `demo` can match a mark for `demo-suite-other`. Use a representation or matching rule that identifies the exact report slug, and test overlapping slugs.
- [Integration] An untracked nested Git repository is treated as a directory; if its own Git root matches that directory and it is clean, the proposed `entryOf` returns its commit as a clean `160000` entry — `.plans/20261201-163115-suite-marks.md:137` and `.plans/20261201-163115-suite-marks.md:143` — contrary to the plan’s claim that it cannot be reused. Distinguish registered submodules from nested repositories and fail closed for the latter.
- [Contract] The pending mark omits `recordedAt`, but the stated bad-mark rules require a date and `record` must reject a bad pending mark — `.plans/20261201-163115-suite-marks.md:73` and `.plans/20261201-163115-suite-marks.md:76` — a literal implementation cannot record a successful run. Specify separate validation for pending and completed marks.

### Non-blocking concerns

- [Verification] The plan’s rendered-skill assertions cannot establish that a real model follows the new gates — `.plans/20261201-163115-suite-marks.md:232` — retain the stated first-run check and record its outcome as an open item.
- [Not verified] The review was limited to reading; the proposed commands and behavior were not run. The planned self-tests and first upgraded-project run would provide execution evidence.

### Edge cases the plan should address

- Two run slugs where one begins with the other plus `-suite-` — cleanup must preserve the other run’s marks.
- A clean untracked nested repository, followed by a change inside it — it must never produce reusable evidence.
- A valid pending mark without `recordedAt` and a completed mark without it — the former must be accepted by `record`; the latter must be rejected by `check`.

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
- [ ] Contracts respected
- [x] "How to verify" commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261201-163115-suite-marks.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Remove the duplicated opening sections from the CLI contract and restore the complete suite-name validation expression. (evidence: .plans/20261201-163115-suite-marks.md:36 and :69)
2. Replace the cleanup glob with a rule that deletes marks only for the exact report slug, and test slugs that overlap at “-suite-”. (evidence: .plans/20261201-163115-suite-marks.md:151)
3. Distinguish registered submodules from untracked nested Git repositories, and fail closed for nested repositories instead of recording a clean 160000 entry. (evidence: .plans/20261201-163115-suite-marks.md:137 and :143)
4. Specify separate validation for pending marks, which omit recordedAt, and completed marks, which require it. (evidence: .plans/20261201-163115-suite-marks.md:73 and :76)

SHOULD FIX:
1. Keep the first upgraded-project pipeline run as an open item and record its outcome, since text assertions cannot prove that a model follows the gates. (evidence: .plans/20261201-163115-suite-marks.md:232)

ADD THESE EDGE CASES:
- Cleanup of one slug preserves marks for a slug beginning with that slug plus “-suite-”.
- A clean untracked nested Git repository, including a later internal change, never yields reusable evidence.
- Record accepts a valid pending mark without recordedAt; check rejects a completed mark without it.

Do not change anything the validation did not flag.
```