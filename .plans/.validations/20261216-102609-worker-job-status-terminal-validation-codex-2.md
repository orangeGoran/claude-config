## Plan validation (codex): 20261216-102609-worker-job-status-terminal.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Correctness] The parser adds totals across parts but uses any available total in place of the counts for *all* parts. If one part prints a pass total and another does not, the second part’s counted passes disappear from the summary. It also clears `inSummary` for every `[check-slot]` line, including the wrapper’s `failing in part` line, so repeated TAP failures can be counted again when no fail total is present. — [.plans/20261216-102609-worker-job-status-terminal.md:115](/Users/gorantubic/Workspace/claude-config/.plans/20261216-102609-worker-job-status-terminal.md:115), [check-slot.mjs:1008](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:1008) — Track counts and totals per part, distinguish part headers from failure summaries, and add tests with mixed missing totals and repeated TAP failures.
- [Correctness] The final drain is placed after the child ends but the existing stopped-job branch removes the output file and returns before `tailOf()`. A stopped or lost job can therefore omit output written since the last tick from its summary. — [.plans/20261216-102609-worker-job-status-terminal.md:129](/Users/gorantubic/Workspace/claude-config/.plans/20261216-102609-worker-job-status-terminal.md:129), [worker.mjs:695](/Users/gorantubic/Workspace/claude-config/apps/test-worker/worker.mjs:695) — Drain before the stopped-job removal and test a stopped job with output written after its last tick.
- [Reliability] `drain()` repeats until `next >= size`, but the proposed `readFrom()` never throws and does not specify progress on a read error after a successful size lookup. An empty read with `next < size` can leave the synchronous loop running forever, blocking beats and all other jobs. — [.plans/20261216-102609-worker-job-status-terminal.md:117](/Users/gorantubic/Workspace/claude-config/.plans/20261216-102609-worker-job-status-terminal.md:117), [.plans/20261216-102609-worker-job-status-terminal.md:128](/Users/gorantubic/Workspace/claude-config/.plans/20261216-102609-worker-job-status-terminal.md:128) — Stop draining when a read makes no progress, preserve the offset for a later retry, and test that case.
- [Verification] The changelog validation command is allowed by the headless settings, but it is not a command in the project’s Commands table or package manifest. The skill requires verification commands to be registered there. — [.plans/20261216-102609-worker-job-status-terminal.md:196](/Users/gorantubic/Workspace/claude-config/.plans/20261216-102609-worker-job-status-terminal.md:196), [AGENTS.md](/Users/gorantubic/Workspace/claude-config/AGENTS.md), [package.json](/Users/gorantubic/Workspace/claude-config/package.json) — Use an existing registered command or add the command to the Commands table with the required authorization.

### Non-blocking concerns

- [Process names] Splitting `ps` arguments on spaces cannot reliably recover a test path containing spaces, even with `-ww`. — [.plans/20261216-102609-worker-job-status-terminal.md:118](/Users/gorantubic/Workspace/claude-config/.plans/20261216-102609-worker-job-status-terminal.md:118) — State the limitation or define and test a supported way to recover such paths.

### Edge cases the plan should address

- A part supplies only some final totals while another supplies none; preserve the counts for each part independently.
- A stopped or lost job writes output immediately before its child exits; include it in the final summary.
- An output file becomes unreadable or is truncated between size lookup and read; the worker must remain responsive.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261216-102609-worker-job-status-terminal.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Track counts and final totals per part, so a total from one part does not discard counted results from another. Distinguish a part header from the wrapper’s repeated failure summary, and test mixed missing totals and repeated TAP failures. (evidence: .plans/20261216-102609-worker-job-status-terminal.md:115; skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:1008)
2. Drain the test output before the stopped-job branch removes the file and returns, and test output written after the last tick on a stopped or lost job. (evidence: .plans/20261216-102609-worker-job-status-terminal.md:129; apps/test-worker/worker.mjs:695)
3. Stop the drain loop when a read makes no progress, retain the offset for a later retry, and test a read error or empty read with bytes still reported available. (evidence: .plans/20261216-102609-worker-job-status-terminal.md:117 and :128)
4. Replace the changelog validation command with a registered verification command, or add it to the project Commands table with the required authorization. (evidence: .plans/20261216-102609-worker-job-status-terminal.md:196; AGENTS.md Commands; package.json)

SHOULD FIX:
1. State the limitation of splitting ps arguments on spaces, or define and test how test paths containing spaces are recovered. (evidence: .plans/20261216-102609-worker-job-status-terminal.md:118)

ADD THESE EDGE CASES:
- One part has only some final totals and another has none.
- A stopped or lost job writes output immediately before its child exits.
- An output file becomes unreadable or is truncated between size lookup and read.

Do not change anything the validation did not flag.
```