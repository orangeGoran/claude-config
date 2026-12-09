## Plan validation (codex): 20261209-104406-lessons-from-run-signals.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Security] The proposed shape and example rules can persist secrets. For example, `echo hunter2-test` retains the second word as a subcommand, and file-tool examples retain the full path; `redact()` does not remove arbitrary secret values or sensitive path components. The same risk applies to free-text question titles and stopped-run reasons. — [.plans/20261209-104406-lessons-from-run-signals.md:112](/Users/gorantubic/Workspace/claude-config/.plans/20261209-104406-lessons-from-run-signals.md:112), [watch.mjs:175](/Users/gorantubic/Workspace/claude-config/apps/dashboard/watch.mjs:175) — Private values can be copied into the persistent ledger and later printed or passed to the conductor. Use an allowlist or fixed categories for stored keys and examples, and add tests for arbitrary positional secrets, paths and question text.
- [Correctness] The shell parser says operators outside single quotes mark a compound command, but the tests require a pipe inside double quotes to remain literal. — [.plans/20261209-104406-lessons-from-run-signals.md:112](/Users/gorantubic/Workspace/claude-config/.plans/20261209-104406-lessons-from-run-signals.md:112), [.plans/20261209-104406-lessons-from-run-signals.md:137](/Users/gorantubic/Workspace/claude-config/.plans/20261209-104406-lessons-from-run-signals.md:137) — A literal implementation groups ordinary quoted text as compound and fails the specified tests. Detect shell operators only outside both quote types, while detecting executable substitutions inside double quotes.
- [Correctness] The JSON contract names the outer `lessonList()` fields but does not define the shape of an individual lesson, its run and project collections, or their serialization. — [.plans/20261209-104406-lessons-from-run-signals.md:124](/Users/gorantubic/Workspace/claude-config/.plans/20261209-104406-lessons-from-run-signals.md:124) — Plan 2 is expected to consume this output, but an implementation could serialize `Map` or `Set` values as empty objects or choose incompatible fields. Specify the JSON-safe lesson schema, ordering and complete example, and test its contents.
- [Correctness] The plan caps each run’s signals at 50 keys, but presents lesson counts and unread counts as complete. — [.plans/20261209-104406-lessons-from-run-signals.md:62](/Users/gorantubic/Workspace/claude-config/.plans/20261209-104406-lessons-from-run-signals.md:62), [.plans/20261209-104406-lessons-from-run-signals.md:124](/Users/gorantubic/Workspace/claude-config/.plans/20261209-104406-lessons-from-run-signals.md:124) — A key discarded from several runs can fall below the threshold even though it recurs, with no indication that evidence was lost. Record and expose truncation, or choose a representation that preserves the counts needed for cross-run aggregation.

### Non-blocking concerns

- [Discrepancy] The end-to-end examples retain words after a flag and after the first compound operator, while the tests require `git -C …` and `npm test …`. — [.plans/20261209-104406-lessons-from-run-signals.md:15](/Users/gorantubic/Workspace/claude-config/.plans/20261209-104406-lessons-from-run-signals.md:15), [.plans/20261209-104406-lessons-from-run-signals.md:139](/Users/gorantubic/Workspace/claude-config/.plans/20261209-104406-lessons-from-run-signals.md:139) — Align the examples with the final safe-output rule.
- [Discrepancy] A log already absent when the directory is listed is not visited, so it does not increment `changing`; that count applies when it disappears after listing or changes during processing. — [insights.mjs:573](/Users/gorantubic/Workspace/claude-config/apps/dashboard/insights.mjs:573), [insights.mjs:582](/Users/gorantubic/Workspace/claude-config/apps/dashboard/insights.mjs:582) — Correct the missing-log description.
- [Verification] The claim about the precise format and behavior of real `permission_denials` entries was not verified: the review’s limits prohibit reading potentially sensitive run logs. — [.plans/20261209-104406-lessons-from-run-signals.md:41](/Users/gorantubic/Workspace/claude-config/.plans/20261209-104406-lessons-from-run-signals.md:41) — Verify it during the plan run against an appropriately sanitized fixture or authoritative format documentation.

### Edge cases the plan should address

- A malformed `permission_denials` value or entry, including nulls and non-array values — one bad result line should not prevent the run’s other signals from being recorded.
- A report that exists but has no Timeline section — distinguish unavailable Timeline data from a Timeline that was read and contains no matching signals.
- Escaped operators and escaped substitutions in shell input — distinguish literal text from executable shell syntax.
- Multiple phase entries or malformed phase costs, and ties or invalid dates when selecting the newest example — make aggregation deterministic.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [ ] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261209-104406-lessons-from-run-signals.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Replace the rules that persist arbitrary command words, file paths, question titles and stopped-run reasons with an allowlist or fixed categories that cannot retain arbitrary secrets. Add tests for positional secrets, sensitive paths and free-text questions. The existing redact() only covers selected patterns. (evidence: .plans/20261209-104406-lessons-from-run-signals.md:112, apps/dashboard/watch.mjs:175)
2. Specify that shell operators count outside both single and double quotes, while executable substitutions inside double quotes still count. Align the parser steps and tests. (evidence: .plans/20261209-104406-lessons-from-run-signals.md:112, .plans/20261209-104406-lessons-from-run-signals.md:137)
3. Define the complete JSON-safe schema of each lesson, including run and project collections, ordering and an example. Test the serialized values that plan 2 will consume. (evidence: .plans/20261209-104406-lessons-from-run-signals.md:124)
4. Prevent the 50-key per-run cap from silently making cross-run counts incomplete: preserve the evidence needed for aggregation, or record and expose truncation so consumers can identify incomplete counts. Add tests. (evidence: .plans/20261209-104406-lessons-from-run-signals.md:62, .plans/20261209-104406-lessons-from-run-signals.md:124)

SHOULD FIX:
1. Align the end-to-end examples with the final safe-output rule and its tests. (evidence: .plans/20261209-104406-lessons-from-run-signals.md:15, .plans/20261209-104406-lessons-from-run-signals.md:139)
2. Correct the missing-log description: a log absent before directory enumeration is not counted as changing. (evidence: apps/dashboard/insights.mjs:573, apps/dashboard/insights.mjs:582)
3. Verify the permission_denials format and repetition behavior during the run using an appropriately sanitized fixture or authoritative format documentation; this review could not inspect private run logs. (evidence: .plans/20261209-104406-lessons-from-run-signals.md:41)

ADD THESE EDGE CASES:
- Malformed permission_denials values and entries do not prevent other valid signals from being recorded.
- A report without a Timeline section is distinguished from a Timeline with no matching signals.
- Escaped shell operators and substitutions are distinguished from executable syntax.
- Malformed phase costs and ties or invalid dates produce deterministic aggregation and example selection.

Do not change anything the validation did not flag.
```