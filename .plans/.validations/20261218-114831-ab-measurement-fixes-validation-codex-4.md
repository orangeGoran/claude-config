## Plan validation (codex): 20261218-114831-ab-measurement-fixes.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Measurement] The plan says overlapping planning windows count once, but step 8 sums each window’s full duration for A’s `wallMin`. It also calls `activeMinutes()` on the union of all window points without excluding gaps between disjoint windows; that adds up to 10 minutes for time outside every window. Both values can therefore be wrong. — [.plans/20261218-114831-ab-measurement-fixes.md:38](/Users/gorantubic/Workspace/claude-config/.plans/20261218-114831-ab-measurement-fixes.md:38), [.plans/20261218-114831-ab-measurement-fixes.md:119](/Users/gorantubic/Workspace/claude-config/.plans/20261218-114831-ab-measurement-fixes.md:119) — Merge overlapping windows, calculate wall and active time within each resulting interval, and sum those intervals. Add overlap and separated-window tests.

- [Measurement] A shared message-ID set needs a rule for assistant messages without `message.id` or `requestId`. The existing `windowUsage()` generates anonymous IDs starting at `#0` for each file; sharing those IDs across transcripts would discard unrelated messages from different files. — [side-a.mjs:186](/Users/gorantubic/Workspace/claude-config/apps/ab-test/side-a.mjs:186), [.plans/20261218-114831-ab-measurement-fixes.md:118](/Users/gorantubic/Workspace/claude-config/.plans/20261218-114831-ab-measurement-fixes.md:118) — Deduplicate real IDs across windows while giving anonymous messages file-specific identities, and test two files with anonymous messages.

- [Leak scan] Resolving a `..` path lexically against the tree does not account for a symlink inside the tree. For example, `link/../ticket.json` can resolve outside the tree when `link` points outside, even though its lexical path remains inside. Replacing the existing needle with that rule can mark an escape clean. The tree at rescan time also may differ from the tree at the time of the call. — [.plans/20261218-114831-ab-measurement-fixes.md:41](/Users/gorantubic/Workspace/claude-config/.plans/20261218-114831-ab-measurement-fixes.md:41), [metrics.mjs:133](/Users/gorantubic/Workspace/claude-config/apps/ab-test/metrics.mjs:133) — Specify symlink-aware handling and a conservative result when the historical path cannot be established; test both cases.

- [Report] Step 12 makes a variant cost null when planning cost is unavailable, but the existing `summaryOf()` uses `sumOf()`, which turns null values into zero. Updating only its `costB` inputs would produce a misleading partial sum or `$0` instead of indicating missing cost. — [.plans/20261218-114831-ab-measurement-fixes.md:124](/Users/gorantubic/Workspace/claude-config/.plans/20261218-114831-ab-measurement-fixes.md:124), [report.mjs:111](/Users/gorantubic/Workspace/claude-config/apps/ab-test/report.mjs:111) — Define how incomplete costs propagate through per-target and overall summaries, render that state, and test a null planning cost in both summaries.

- [Command behavior] The default rescan selection says to enumerate only B runs with `log.jsonl`, while the same step requires a skipped message for a B run without that file. Such a run is never visited under the stated selection rule, so the owner can believe all runs were checked. — [.plans/20261218-114831-ab-measurement-fixes.md:122](/Users/gorantubic/Workspace/claude-config/.plans/20261218-114831-ab-measurement-fixes.md:122), [ab.mjs:110](/Users/gorantubic/Workspace/claude-config/apps/ab-test/ab.mjs:110) — Enumerate all B run directories, then check each for its log and metrics; test a missing log alongside a successfully rescanned run.

### Non-blocking concerns

- [Rules] The changelog rules require `node .claude/scripts/changelog-validate.mjs --base origin/main` to print `PASS`, but the plan’s verification section omits it. The command has an allow rule. — [changelog.d/AGENTS.md:8](/Users/gorantubic/Workspace/claude-config/changelog.d/AGENTS.md:8), [.claude/settings.json:49](/Users/gorantubic/Workspace/claude-config/.claude/settings.json:49) — Include the required validation.
- [Reference] The plan says `side-a` and `rescan` start no process, but the specified `rescan` calls `otherWorktrees()`, whose default runner starts Git. — [.plans/20261218-114831-ab-measurement-fixes.md:54](/Users/gorantubic/Workspace/claude-config/.plans/20261218-114831-ab-measurement-fixes.md:54), [sandbox.mjs:87](/Users/gorantubic/Workspace/claude-config/apps/ab-test/sandbox.mjs:87) — Correct the claim; the command does not start a model session.
- [Verification limit] The plan’s measurements of the existing private logs and transcripts were not verified in this reading-only review. The owner’s post-merge hand check would verify those outcomes.

### Edge cases the plan should address

- Overlapping and disjoint planning windows, including windows with few timestamped events.
- Anonymous usage messages in more than one transcript.
- An in-tree symlink that changes or disappears before a rescan.
- A target report with a mixture of measured and missing planning costs.
- A default rescan with one missing log and another valid run.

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
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261218-114831-ab-measurement-fixes.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Merge overlapping planning windows and calculate wall and active minutes within each resulting interval, excluding gaps between disjoint intervals. Add tests for overlapping and separated windows. (evidence: .plans/20261218-114831-ab-measurement-fixes.md:38, .plans/20261218-114831-ab-measurement-fixes.md:119)
2. Deduplicate real message IDs across planning transcripts while giving messages without IDs file-specific identities. Test anonymous messages in two files. (evidence: apps/ab-test/side-a.mjs:186, .plans/20261218-114831-ab-measurement-fixes.md:118)
3. Specify symlink-aware leak checks and a conservative result when the historical path cannot be established during rescan. Test an in-tree symlink that leads outside and a symlink changed or removed before rescan. (evidence: .plans/20261218-114831-ab-measurement-fixes.md:41, apps/ab-test/metrics.mjs:133)
4. Define and render incomplete cost in per-target and overall summaries instead of letting sumOf() treat null as zero. Test a null planning cost in both summaries. (evidence: .plans/20261218-114831-ab-measurement-fixes.md:124, apps/ab-test/report.mjs:111)
5. Enumerate every B run directory for default rescan, then check each for its log and metrics. Test a missing log alongside a successfully rescanned run. (evidence: .plans/20261218-114831-ab-measurement-fixes.md:122, apps/ab-test/ab.mjs:110)

SHOULD FIX:
1. Add the required changelog validation command to verification. (evidence: changelog.d/AGENTS.md:8, .claude/settings.json:49)
2. Correct the claim that rescan starts no process: otherWorktrees() uses a Git subprocess. It starts no model session. (evidence: .plans/20261218-114831-ab-measurement-fixes.md:54, apps/ab-test/sandbox.mjs:87)

ADD THESE EDGE CASES:
- Overlapping and disjoint planning windows, including windows with few timestamped events.
- Anonymous usage messages in more than one transcript.
- An in-tree symlink that changes or disappears before rescan.
- A target report with measured and missing planning costs.
- A default rescan with one missing log and another valid run.

Do not change anything the validation did not flag.
```