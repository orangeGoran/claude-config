## Plan validation (codex): 20261208-162759-bookkeeping-by-script.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Data safety] The path check resolves the path lexically and refuses a symlink only at the report file, leaving symlinked ancestor directories unchecked — [.plans/20261208-162759-bookkeeping-by-script.md:34](/Users/gorantubic/Workspace/claude-config/.plans/20261208-162759-bookkeeping-by-script.md:34), [line 55](/Users/gorantubic/Workspace/claude-config/.plans/20261208-162759-bookkeeping-by-script.md:55) — a `.plans/auto-runs` symlink can direct the permitted writer outside the intended run directory. Specify a real-path containment check for the report and output parent directories, reject unsafe symlinks, and test that escape.
- [PR body] The rebuilt sheet keeps its newly generated `Status:` and path-to-merge steps even after live ticks and unticks are restored — [.plans/20261208-162759-bookkeeping-by-script.md:63](/Users/gorantubic/Workspace/claude-config/.plans/20261208-162759-bookkeeping-by-script.md:63), [line 64](/Users/gorantubic/Workspace/claude-config/.plans/20261208-162759-bookkeeping-by-script.md:64), [decision-sheet/SKILL.md:120](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/decision-sheet/SKILL.md:120) — an owner’s unticked policy box can coexist with a green “ready to merge” status, or answered questions can remain counted as open. Recalculate the status and numbered path from the merged checkbox states, preserving the real final merge step; test both tick and untick cases.
- [PR body] The plan replaces `### Changes` with every commit in `<base>..HEAD` — [.plans/20261208-162759-bookkeeping-by-script.md:67](/Users/gorantubic/Workspace/claude-config/.plans/20261208-162759-bookkeeping-by-script.md:67) — after a base merge, that range can include commits brought from the base, so the PR body can attribute unrelated changes to the branch. Define and test branch-owned commit selection for a history containing a base merge.
- [Tests] The `--row` test uses `=` as the separator, while the CLI contract requires `|` — [.plans/20261208-162759-bookkeeping-by-script.md:70](/Users/gorantubic/Workspace/claude-config/.plans/20261208-162759-bookkeeping-by-script.md:70), [line 167](/Users/gorantubic/Workspace/claude-config/.plans/20261208-162759-bookkeeping-by-script.md:167) — an implementation cannot satisfy both as written. Correct the test to use the contract’s separator.

### Non-blocking concerns

- [Verification] The plan claims the pipeline tickets were read, but this review cannot verify their live state without an authenticated request — [.plans/20261208-162759-bookkeeping-by-script.md:26](/Users/gorantubic/Workspace/claude-config/.plans/20261208-162759-bookkeeping-by-script.md:26). A permitted issue-list read in the plan run would verify that claim.
- [Consistency] The defects-block contract says to append a missing block at the end, while its test expects it before `Checks:` — [.plans/20261208-162759-bookkeeping-by-script.md:66](/Users/gorantubic/Workspace/claude-config/.plans/20261208-162759-bookkeeping-by-script.md:66), [line 166](/Users/gorantubic/Workspace/claude-config/.plans/20261208-162759-bookkeeping-by-script.md:166). Choose one placement and make the contract and test agree.

### Edge cases the plan should address

- Duplicate keys in the **new** sheet, or malformed and repeated marker pairs — avoid applying one owner decision to multiple boxes or replacing the wrong body region.
- A live final path step whose number differs from the rebuilt list — preserve its text while renumbering it to match the new list.
- A renamed or deleted file during `edit --changed` — verify that recovery and staging handle both paths without treating a deleted tracked file as a newly created file.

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
Update the plan at .plans/20261208-162759-bookkeeping-by-script.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Require real-path containment checks for the report and output parent directories, reject unsafe ancestor symlinks, and test a symlink escape. The lexical path check and report-file symlink check do not confine writes (evidence: .plans/20261208-162759-bookkeeping-by-script.md:34, .plans/20261208-162759-bookkeeping-by-script.md:55).
2. Recalculate the decision-sheet Status and numbered path-to-merge steps after restoring live ticks and unticks, while preserving the real final merge step. Test an owner-ticked question and an owner-unticked policy box (evidence: .plans/20261208-162759-bookkeeping-by-script.md:63, .plans/20261208-162759-bookkeeping-by-script.md:64, skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/decision-sheet/SKILL.md:120).
3. Define and test how the Changes list selects branch-owned commits after a base merge, so commits brought in from the base are not attributed to the branch (evidence: .plans/20261208-162759-bookkeeping-by-script.md:67).
4. Correct the --row test to use the | separator required by the CLI contract (evidence: .plans/20261208-162759-bookkeeping-by-script.md:70, .plans/20261208-162759-bookkeeping-by-script.md:167).

SHOULD FIX:
1. Verify the claim about open pipeline tickets during the plan run with a permitted issue-list read; the read-only validation could not verify the live state (evidence: .plans/20261208-162759-bookkeeping-by-script.md:26).
2. Make the missing defects-block placement agree between the contract and the test (evidence: .plans/20261208-162759-bookkeeping-by-script.md:66, .plans/20261208-162759-bookkeeping-by-script.md:166).

ADD THESE EDGE CASES:
- Duplicate keys in the new sheet and malformed or repeated marker pairs.
- A preserved final path step whose number differs from the rebuilt list.
- Renamed and deleted tracked files during edit --changed, including recovery and staging.

Do not change anything the validation did not flag.
```