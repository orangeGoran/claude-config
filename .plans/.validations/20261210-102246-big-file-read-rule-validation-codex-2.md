## Plan validation (codex): 20261210-102246-big-file-read-rule.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Data safety] The plan assumes concurrent appenders are safe while `map` rewrites the report. `writeAtomic()` reads the old report and replaces it by rename; a launcher or compaction-hook append between that read and rename can be lost. Adding a section after Timeline also means later direct appends to the end of the report can land under File map rather than Timeline — `.plans/20261210-102246-big-file-read-rule.md:43`, `.plans/20261210-102246-big-file-read-rule.md:135`, `skills/bootstrap-project/templates/core/dot-claude/scripts/run-report.mjs:764`, `skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:824` — Give report mutations a shared concurrency and section-placement strategy, and test an append racing with `map`.
- [Wiring] Step 5 checks `$4` directly even though the preflight calls `write_run_settings` with only two arguments and the script uses `set -u` — `.plans/20261210-102246-big-file-read-rule.md:137`, `skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:293`, `skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:1142` — Use `${4:-}` for the guard check and cover the actual two-argument preflight call.
- [Termination] `logLine()` cuts only `file` until the entire JSON line fits. The contract preserves other input values, including `session`, `offset` and `limit`, without a size bound; if those fields alone exceed 2,000 bytes, cutting `file` cannot make the loop terminate. The hook can then hang a Read call instead of failing open — `.plans/20261210-102246-big-file-read-rule.md:57`, `.plans/20261210-102246-big-file-read-rule.md:67`, `.plans/20261210-102246-big-file-read-rule.md:133` — Bound or normalize every variable field, define a finite fallback when the line still cannot fit, and test oversized non-file fields.

### Non-blocking concerns

- [Consistency] The context and log contract describe every offset-only read as `no-range`, while the decision rule allows an offset-only read near the end and otherwise calls it `range-over-200` — `.plans/20261210-102246-big-file-read-rule.md:26`, `.plans/20261210-102246-big-file-read-rule.md:42`, `.plans/20261210-102246-big-file-read-rule.md:65` — Align the descriptions and examples with the chosen decision rule.
- [Verification] Whether Claude Code invokes the merged hook, shows its refusal, and permits an edit after a ranged read remains unverified by the specified harness — `.plans/20261210-102246-big-file-read-rule.md:170` — Keep the first upgraded-run check in the open items.

### Edge cases the plan should address

- A compaction or launcher Timeline append occurs while `map` reads and replaces the report — the append must survive and remain in Timeline.
- Hook input has an oversized session ID or invalid oversized range value — logging must terminate without preventing the Read decision.
- Preflight invokes `write_run_settings` without a slug under `set -u` — settings generation must succeed without installing the hook.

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
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261210-102246-big-file-read-rule.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Give report mutations a shared concurrency and section-placement strategy. Ensure a Timeline append concurrent with map cannot be lost and that direct appends remain in Timeline after File map is added; add tests for both cases. (evidence: .plans/20261210-102246-big-file-read-rule.md:43, .plans/20261210-102246-big-file-read-rule.md:135, skills/bootstrap-project/templates/core/dot-claude/scripts/run-report.mjs:764, skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:824)
2. Use ${4:-} when checking the optional slug in write_run_settings, and test the actual two-argument preflight call under set -u. (evidence: .plans/20261210-102246-big-file-read-rule.md:137, skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:293, skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:1142)
3. Bound or normalize every variable log field and define a finite fallback if the JSON line still exceeds 2,000 bytes. Add tests for oversized session and range values so logLine cannot loop indefinitely. (evidence: .plans/20261210-102246-big-file-read-rule.md:57, .plans/20261210-102246-big-file-read-rule.md:67, .plans/20261210-102246-big-file-read-rule.md:133)

SHOULD FIX:
1. Align the context and log contract's description of offset-only reads with the decision rule and its tests. (evidence: .plans/20261210-102246-big-file-read-rule.md:26, .plans/20261210-102246-big-file-read-rule.md:42, .plans/20261210-102246-big-file-read-rule.md:65)
2. Retain the first upgraded-run check for real Claude hook invocation, refusal display, and editing after a ranged read; the proposed harness cannot prove those behaviors. (evidence: .plans/20261210-102246-big-file-read-rule.md:170)

ADD THESE EDGE CASES:
- A launcher or compaction hook appends to Timeline while map updates the report.
- Oversized session IDs and invalid oversized range values cannot hang logging.
- Preflight calls write_run_settings with no slug under set -u.

Do not change anything the validation did not flag.
```