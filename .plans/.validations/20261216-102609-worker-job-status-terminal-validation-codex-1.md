## Plan validation (codex): 20261216-102609-worker-job-status-terminal.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Concurrency] A tick can remain in `await ps()` after the child exits, a phase changes, or `finally` clears the interval. It can then report a stale status after the summary or use a cleared or replaced `j.child` — [.plans/20261216-102609-worker-job-status-terminal.md:123](/Users/gorantubic/Workspace/claude-config/.plans/20261216-102609-worker-job-status-terminal.md:123), [apps/test-worker/worker.mjs:694](/Users/gorantubic/Workspace/claude-config/apps/test-worker/worker.mjs:694) — Clearing an interval does not cancel an in-flight call. Capture the child and phase before awaiting, discard stale results, and drain or cancel the tick before the final read and summary. Add a delayed-`ps` test.

- [Outcome] The plan sets `st.outcome` in `finish()` before the existing delivery and lost-job checks. A stop or coordinator 404/410 during `sendDone()` can therefore produce a `done` or `refused` summary after the worker logged `stopped` or `lost`; a failed delivery also loses the `not sent` outcome — [.plans/20261216-102609-worker-job-status-terminal.md:125](/Users/gorantubic/Workspace/claude-config/.plans/20261216-102609-worker-job-status-terminal.md:125), [apps/test-worker/worker.mjs:598](/Users/gorantubic/Workspace/claude-config/apps/test-worker/worker.mjs:598) — Assign the summary outcome from the actual final job-line decision, including lost, stopped, and delivery failure, and test those paths.

- [Counts] `countsOf()` switches all three values to totals as soon as only `pass` is present, leaving fail and skip undefined when their totals have not arrived. The specified TAP test itself supplies only `# pass 1` — [.plans/20261216-102609-worker-job-status-terminal.md:111](/Users/gorantubic/Workspace/claude-config/.plans/20261216-102609-worker-job-status-terminal.md:111), [.plans/20261216-102609-worker-job-status-terminal.md:141](/Users/gorantubic/Workspace/claude-config/.plans/20261216-102609-worker-job-status-terminal.md:141) — Resolve each total independently, retaining its counted value until that total exists, and test partial totals.

- [Counts] `readFrom()` discards all but the last 1 MB of growth and advances the offset to the file end; the parser permanently loses test lines. This can occur on a busy suite between ticks or before the final read, so the claimed exact final counts are not assured — [.plans/20261216-102609-worker-job-status-terminal.md:57](/Users/gorantubic/Workspace/claude-config/.plans/20261216-102609-worker-job-status-terminal.md:57), [.plans/20261216-102609-worker-job-status-terminal.md:112](/Users/gorantubic/Workspace/claude-config/.plans/20261216-102609-worker-job-status-terminal.md:112) — Read the output in bounded sequential chunks through the final offset, or explicitly represent counts as incomplete when bytes are dropped. Test growth beyond the limit and a final read.

### Non-blocking concerns

- [Logging] The plan says the command writes its lines after taking the lock to the file, but only replaces selected uses of `log`; token-file errors after the lock still use the original sink — [.plans/20261216-102609-worker-job-status-terminal.md:126](/Users/gorantubic/Workspace/claude-config/.plans/20261216-102609-worker-job-status-terminal.md:126), [apps/test-worker/worker.mjs:929](/Users/gorantubic/Workspace/claude-config/apps/test-worker/worker.mjs:929) — Route these lines through `out` too, or document the narrower behavior.

### Edge cases the plan should address

- A UTF-8 character split across file reads — decoding each byte range independently can corrupt the reporter’s `✔`, `✖`, or `﹣` marker and lose a count.
- A job that completes while a status tick is waiting on `ps` — its summary must remain the last progress line.
- A coordinator rejection or stop while the done request is in flight — the summary must reflect the actual job outcome.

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
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261216-102609-worker-job-status-terminal.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Specify how an in-flight status tick is invalidated or drained when the child or phase changes and before the summary. Capture the child and phase before awaiting ps, discard stale results, and add a delayed-ps completion test. (evidence: .plans/20261216-102609-worker-job-status-terminal.md:123; apps/test-worker/worker.mjs:694)
2. Set the summary outcome from the actual final job-line decision, including lost, stopped, and done-delivery failure, instead of setting it before sendDone completes. Add tests for these paths. (evidence: .plans/20261216-102609-worker-job-status-terminal.md:125; apps/test-worker/worker.mjs:598)
3. Resolve pass, fail, and skipped totals independently so a partial totals block does not make the other counts undefined; test partial totals. (evidence: .plans/20261216-102609-worker-job-status-terminal.md:111; .plans/20261216-102609-worker-job-status-terminal.md:141)
4. Preserve count accuracy when output grows beyond READ_MAX by reading bounded sequential chunks through the final offset, or explicitly mark counts incomplete when bytes are dropped. Test large growth and the final read. (evidence: .plans/20261216-102609-worker-job-status-terminal.md:57; .plans/20261216-102609-worker-job-status-terminal.md:112)

SHOULD FIX:
1. Route token-file error lines after the lock through the file sink, or document that those lines remain terminal-only. (evidence: .plans/20261216-102609-worker-job-status-terminal.md:126; apps/test-worker/worker.mjs:929)

ADD THESE EDGE CASES:
- Preserve UTF-8 reporter markers split across file reads.
- Finish a job while a status tick waits on ps and ensure the summary remains the last progress line.
- Reject or stop a job while its done request is in flight and report the actual outcome.

Do not change anything the validation did not flag.
```