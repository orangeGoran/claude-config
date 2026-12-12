## Plan validation (codex): 20261212-222017-run-usage-stats.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Correctness] The plan adds a `verify` subtotal to `steps`, then sums every merged row except `unattributed` for `sessionMin`. That counts the verify child rows twice. The reference calculates minutes from the original rows and adds the subtotal only for display — `.plans/20261212-222017-run-usage-stats.md:119`, `apps/dashboard/features/insights/ledger.mjs:145`, `.claude/scripts/run-usage.mjs:475` — calculate session time before inserting the subtotal, and test that verify children count once.

- [Correctness] `runStats()` returns null whenever the Claude log has no result line, before it can report Codex usage. The pipeline can run implement and test in Codex processes whose output is written separately, so a run with Codex work but no Claude result is reported as having no finished session — `.plans/20261212-222017-run-usage-stats.md:117`, `.claude/scripts/auto-pipeline.sh:1041`, `.claude/scripts/auto-pipeline.sh:1071` — calculate and show available Codex usage independently of Claude result lines, with a test for a Codex-only run.

- [Correctness] The cache stamp includes only the log and report, although the answer also depends on Codex session files and Claude subagent transcripts. Those files can appear or change without either stamp changing, leaving an incomplete answer cached indefinitely — `.plans/20261212-222017-run-usage-stats.md:123`, `.plans/20261212-222017-run-usage-stats.md:124`, `apps/dashboard/features/insights/ledger.mjs:134` — include those inputs in cache invalidation or use a bounded cache lifetime, and test a change to each input while the run files stay unchanged.

- [Correctness] The route must return `(no run log)` for a missing log, but its cache stamp requires the log’s size and modification time before `runStatsText()` handles the missing file. An ordinary `statSync` on that missing file throws and reaches the specified 500 handler — `.plans/20261212-222017-run-usage-stats.md:124` — define a missing-file stamp or check for the missing log before building the stamp; retain the route test for the 200 response.

### Non-blocking concerns

- [Privacy] The plan says every output path is repo-relative, but `shortPath()` only removes a particular worktree prefix or replaces the home directory with `~`; paths elsewhere can remain absolute — `.plans/20261212-222017-run-usage-stats.md:58`, `.claude/scripts/run-usage.mjs:501` — either normalize paths against the known worktree and define a fallback for external paths, or correct the stated guarantee.

- [Verification] Codex session file structure and the claimed `originator` value were not verified: the review permits repository reads only. Verify the match and token extraction with sanitized representative session fixtures during implementation — `.plans/20261212-222017-run-usage-stats.md:36`.

### Edge cases the plan should address

- A missing or invalid launch time with a present worktree — the Codex date walk needs an explicit unavailable result and must not construct an invalid or unbounded range.
- A session file with no usable `token_count`, or a partial final line — distinguish unavailable token data from a measured zero.
- A resumed run with a long pause — make clear that launch-to-last-write includes the pause.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [ ] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261212-222017-run-usage-stats.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Calculate sessionMin from the original phase rows before inserting the verify subtotal, and test that verify child walls count once. The existing ledger sums original rows; formatTables adds the subtotal only for display. (evidence: apps/dashboard/features/insights/ledger.mjs:145, .claude/scripts/run-usage.mjs:475)
2. Show available Codex usage even when the Claude log has no result line. Add a Codex-only run test; Codex steps run in separate processes with separate output. (evidence: .plans/20261212-222017-run-usage-stats.md:117, .claude/scripts/auto-pipeline.sh:1041, .claude/scripts/auto-pipeline.sh:1071)
3. Invalidate the cached summary when Codex session files or Claude subagent transcripts change, or give the cache a bounded lifetime. Test changes to those inputs while the log and report remain unchanged. (evidence: .plans/20261212-222017-run-usage-stats.md:123, .plans/20261212-222017-run-usage-stats.md:124, apps/dashboard/features/insights/ledger.mjs:134)
4. Define how the cache handles a missing log before obtaining its size and mtime, so the route returns the promised 200 text instead of entering its 500 handler. Keep the route test for this case. (evidence: .plans/20261212-222017-run-usage-stats.md:124)

SHOULD FIX:
1. Normalize displayed paths against the worktree and define a fallback for external paths, or correct the claim that shortPath always returns repo-relative paths. (evidence: .plans/20261212-222017-run-usage-stats.md:58, .claude/scripts/run-usage.mjs:501)
2. Verify the Codex session metadata and token extraction against sanitized representative fixtures during implementation; the review could not verify the session files. (evidence: .plans/20261212-222017-run-usage-stats.md:36)

ADD THESE EDGE CASES:
- A missing or invalid launch time with a present worktree: return an explicit unavailable Codex result without an invalid or unbounded date walk.
- A session with no usable token_count or a partial final line: distinguish unavailable data from zero.
- A resumed run with a long pause: explain that launch-to-last-write includes the pause.

Do not change anything the validation did not flag.
```