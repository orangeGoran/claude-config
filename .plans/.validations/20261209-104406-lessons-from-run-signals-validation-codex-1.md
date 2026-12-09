## Plan validation (codex): 20261209-104406-lessons-from-run-signals.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Breaking change] Raising `LINE_V` to 3 makes `insightsRuns()` reject every remaining v2 line, contrary to the plan’s consumer claim — [insights.mjs:438](/Users/gorantubic/Workspace/claude-config/apps/dashboard/insights.mjs:438), [plan:59](/Users/gorantubic/Workspace/claude-config/.plans/20261209-104406-lessons-from-run-signals.md:59) — runs disappear from Insights during migration, and runs whose logs are gone disappear permanently. Accept v1, v2 and v3 explicitly, and test the mixed-version and missing-log cases.
- [Error handling] The command cannot report ledger read errors as specified because `readLedger()` catches every error and returns an empty Map — [insights.mjs:209](/Users/gorantubic/Workspace/claude-config/apps/dashboard/insights.mjs:209), [plan:119](/Users/gorantubic/Workspace/claude-config/.plans/20261209-104406-lessons-from-run-signals.md:119) — an unreadable ledger is reported as empty and exits 0. Add a strict read path that treats only a missing file as empty, while preserving existing consumers’ behavior; test an unreadable ledger.
- [Data completeness] A report-only update passes `logText: null` when the log is unchanged, and the proposed 30-entry cap has already discarded lower-count refusal keys — [insights.mjs:594](/Users/gorantubic/Workspace/claude-config/apps/dashboard/insights.mjs:594), [plan:109](/Users/gorantubic/Workspace/claude-config/.plans/20261209-104406-lessons-from-run-signals.md:109) — rebuilding the combined top 30 from the truncated previous array can permanently lose signals, even when report changes would make room for them. Define a storage or reread strategy that preserves complete candidates across updates, and test a report-only update after truncation.
- [Security] The plan stores full command examples after `redact()`, but that helper only recognizes specific secret patterns; for example, `Authorization: Basic …` or `--password value` survives — [watch.mjs:175](/Users/gorantubic/Workspace/claude-config/apps/dashboard/watch.mjs:175), [plan:107](/Users/gorantubic/Workspace/claude-config/.plans/20261209-104406-lessons-from-run-signals.md:107) — the plan’s promise that secrets are removed is not supported. Specify a conservative example policy that does not persist arbitrary command arguments or titles unless safely sanitized, and cover representative secret forms in tests.
- [Project rules] The verification section runs only individual test files and omits the required full test and changelog validation — [AGENTS.md:14](/Users/gorantubic/Workspace/claude-config/AGENTS.md:14), [changelog.d/AGENTS.md:8](/Users/gorantubic/Workspace/claude-config/changelog.d/AGENTS.md:8), [plan:160](/Users/gorantubic/Workspace/claude-config/.plans/20261209-104406-lessons-from-run-signals.md:160) — add the documented full test command and `node .claude/scripts/changelog-validate.mjs --base origin/main`.

### Non-blocking concerns

- [Partial data] The plan counts only missing `signals` as unread, although `signals` can be `null` or contain only one available source — [plan:58](/Users/gorantubic/Workspace/claude-config/.plans/20261209-104406-lessons-from-run-signals.md:58), [plan:117](/Users/gorantubic/Workspace/claude-config/.plans/20261209-104406-lessons-from-run-signals.md:117) — define and display incomplete-source counts so absence of evidence is clear.
- [JSON contract] The plan does not define whether `--limit` applies to JSON, and its empty-ledger text conflicts with the promise of JSON output — [plan:118](/Users/gorantubic/Workspace/claude-config/.plans/20261209-104406-lessons-from-run-signals.md:118) — specify a stable JSON shape for empty and limited results.
- [Reference claim] The plan says no consumer reads the version as exactly 2, but `insightsRuns()` compares it with `LINE_V` — [insights.mjs:438](/Users/gorantubic/Workspace/claude-config/apps/dashboard/insights.mjs:438) — correct the consumer description along with the compatibility fix.

### Edge cases the plan should address

- A denial lacks `tool_use_id` — deduplicating all missing IDs as one would undercount distinct calls.
- A phase has `cost: null` — exclude unknown costs from the median rather than treating them as zero.
- Shell quoting contains escaped quotes or substitutions inside double quotes — the proposed quote replacement can misclassify command shapes.
- A log or report is missing after an earlier partial update — preserve known signals and distinguish missing evidence from an empty source.
- A ledger has no dated runs or a malformed `ended` value — define filtering and date-range output.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261209-104406-lessons-from-run-signals.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Preserve v1, v2 and v3 records in insightsRuns() after raising LINE_V, and add mixed-version and missing-log tests. Correct the consumer claim. (evidence: apps/dashboard/insights.mjs:438; .plans/20261209-104406-lessons-from-run-signals.md:59)
2. Add a strict ledger read path for lessons that treats only a missing file as empty and reports other read errors, without changing existing consumers’ behavior; test the error path. (evidence: apps/dashboard/insights.mjs:209; .plans/20261209-104406-lessons-from-run-signals.md:119)
3. Preserve complete signal candidates across report-only updates despite the 30-entry cap, and test an update after truncation. (evidence: apps/dashboard/insights.mjs:594; .plans/20261209-104406-lessons-from-run-signals.md:109)
4. Replace the assumption that redact() removes all secrets with a conservative policy for persisted command examples and titles; test representative secret forms. (evidence: apps/dashboard/watch.mjs:175; .plans/20261209-104406-lessons-from-run-signals.md:107)
5. Add the documented full test command and the required changelog validation command to verification. (evidence: AGENTS.md:14; AGENTS.md:98; changelog.d/AGENTS.md:8)

SHOULD FIX:
1. Define and display incomplete-source counts for null or partially available signals. (evidence: .plans/20261209-104406-lessons-from-run-signals.md:58; .plans/20261209-104406-lessons-from-run-signals.md:117)
2. Define whether --limit applies to JSON and ensure empty results have a stable JSON shape. (evidence: .plans/20261209-104406-lessons-from-run-signals.md:118)

ADD THESE EDGE CASES:
- Distinct denials without tool_use_id.
- Null phase costs in median calculations.
- Escaped shell quotes and substitutions inside double quotes.
- Missing log or report after a partial update.
- Missing or malformed ended dates.

Do not change anything the validation did not flag.
```