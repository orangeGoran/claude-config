## Plan validation (codex): 20261210-140356-lane-rules-and-check.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Validation flow] A fast plan that becomes full can finish without a full validation. Step 8 restores the original round limit but says only that the *next* rounds use Codex; the existing loop starts another round only for an accepted fix or open regression, and `--max-rounds 1` leaves no next round. Codex preflight was also skipped for the fast round. — `.plans/20261210-140356-lane-rules-and-check.md:126`; `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-validate-plan/SKILL.md:157` — Specify how promotion triggers full validation, including the one-round limit and deferred Codex preflight, without reporting the plan ready before that validation.
- [Reference implementation] The copied JSON version masking helper depends on `isDeepStrictEqual` from `node:util`, but the plan excludes that built-in module. — `.plans/20261210-140356-lane-rules-and-check.md:48`; `skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:50`; `skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:135` — Permit and import `node:util`, or specify an equivalent safe comparison; test a JSON version bump and a nested version key.
- [Safety guard] The diff guard treats a submodule as an ordinary path without checking its contents. A changed or dirty submodule can contain auth, contract, migration or dependency changes that its path does not reveal, yet pass R1–R6. The reference explicitly treats unknown submodule contents conservatively. — `.plans/20261210-140356-lane-rules-and-check.md:122`; `skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:109`; `skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:580` — Fail closed for changed or unknown submodule contents and add tests for committed, dirty and uninitialized submodules.
- [Owner decision] The proposed frontend defaults miss ordinary route files such as `src/routes/order.ts` only if routes directory? matches yes; `src/order.route.ts` and `src/route.ts` do not match. The owner’s decision explicitly includes route files. — `.plans/20261210-140356-lane-rules-and-check.md:124`; `.plans/20261210-111918-fast-lane-parent.md:31` — Cover route filenames as well as router and routes directories, with positive tests.
- [Owner questions] The plan says to mirror `ownerQuestions()`, but its test coverage does not include the existing parser’s numbered and `+` bullets. If implemented as the `-`/`*` parser specified alongside it, a real owner question can be missed and the plan marked fast. — `.plans/20261210-140356-lane-rules-and-check.md:121`; `apps/dashboard/conductor.mjs:427` — Specify all supported bullet markers and add tests for each, including numbered questions.
- [Release exception] Plan mode drops the version file before every rule, even when the affected-file description says it changes dependencies. A manifest dependency change can therefore receive a fast validation and a fast header; the later diff guard does not protect the earlier reduced plan validation. — `.plans/20261210-140356-lane-rules-and-check.md:39`; `.plans/20261210-140356-lane-rules-and-check.md:121` — Exclude the version file only when the plan establishes that it is version-only; otherwise fail closed under R2, with a test for a dependency edit in that file.

### Non-blocking concerns

- [Defaults] The interview row refers to a JavaScript constant by name, but the checklist is prose consumed by the bootstrap agent. Make the actual role patterns accessible in that workflow and test what the interview presents. — `.plans/20261210-140356-lane-rules-and-check.md:128`; `skills/bootstrap-project/references/checklist.md:71`.
- [Verification] Runtime behavior of the proposed commands and model-driven skill instructions is not verified by this read-only review. The specified self-tests and an upgraded-project exercise would provide that evidence. — `.plans/20261210-140356-lane-rules-and-check.md:183`.

### Edge cases the plan should address

- A fast plan becomes full with `--max-rounds 1`, or after a round with no accepted blocking fix.
- The version file is deleted, renamed, a symlink, or has an executable-mode change; a content-only comparison must not silently discard a material change.
- An untracked binary file or a text file without a final newline must have a defined line count.
- An affected-file item uses a numbered or `+` marker, or names a directory rather than an individual file; the checker should not silently classify an incomplete list as fast.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code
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
Update the plan at .plans/20261210-140356-lane-rules-and-check.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Specify how a fast-to-full promotion triggers full validation, including --max-rounds 1, a round with no accepted blocking fix, and the deferred Codex preflight; do not report READY before the required full validation. (evidence: .plans/20261210-140356-lane-rules-and-check.md:126; skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-validate-plan/SKILL.md:157)
2. Permit and import node:util for the copied JSON version masking helper, or specify an equivalent safe comparison; test a version bump and a nested version key. (evidence: .plans/20261210-140356-lane-rules-and-check.md:48; skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:50; skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:135)
3. Make the diff guard fail closed for changed or unknown submodule contents, and test committed, dirty and uninitialized submodules. (evidence: .plans/20261210-140356-lane-rules-and-check.md:122; skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:109; skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:580)
4. Extend frontend risky-path defaults to cover route filenames, and add positive tests such as src/order.route.ts and src/route.ts. (evidence: .plans/20261210-140356-lane-rules-and-check.md:124; .plans/20261210-111918-fast-lane-parent.md:31)
5. Specify every owner-question bullet marker supported by the reference parser and test numbered and + bullets as well as - and *. (evidence: .plans/20261210-140356-lane-rules-and-check.md:121; apps/dashboard/conductor.mjs:427)
6. Exclude the version file in plan mode only when the plan establishes that its change is version-only; otherwise fail closed under R2. Test a dependency edit in that file. (evidence: .plans/20261210-140356-lane-rules-and-check.md:39; .plans/20261210-140356-lane-rules-and-check.md:121)

SHOULD FIX:
1. Make the actual role patterns accessible to the bootstrap interview, and test what the interview presents to the owner. (evidence: .plans/20261210-140356-lane-rules-and-check.md:128; skills/bootstrap-project/references/checklist.md:71)

ADD THESE EDGE CASES:
- Fast-to-full promotion with --max-rounds 1 or no accepted blocking fix.
- A deleted, renamed, symlinked or mode-changed version file.
- An untracked binary file and a text file without a final newline.
- Numbered or + affected-file items and directory entries.

Do not change anything the validation did not flag.
```