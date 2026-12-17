## Plan validation (codex): 20261217-090858-stacked-pr-final-base.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Signatures and wiring] The planned `stackHold(proj, n)` reads `b.head`, but `b` is local to `runPrAction(proj, b)` and is not in the helper’s scope. The merged-parent path would fail before the compare request. Pass the validated reviewed head as an explicit argument and test that the compare request uses it. — [.plans/20261217-090858-stacked-pr-final-base.md:105](/Users/gorantubic/Workspace/claude-config/.plans/20261217-090858-stacked-pr-final-base.md:105), [routes.mjs:315](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/pr/routes.mjs:315)
- [Verification commands] The changelog validation command is allowed in `.claude/settings.json`, but it is not a command in the root Commands table or `package.json`, as required by the validation process. Add it to the Commands table and the applicable bootstrap command configuration, or specify an existing permitted command that validates the entry. — [.plans/20261217-090858-stacked-pr-final-base.md:151](/Users/gorantubic/Workspace/claude-config/.plans/20261217-090858-stacked-pr-final-base.md:151), [AGENTS.md:135](/Users/gorantubic/Workspace/claude-config/AGENTS.md:135)
- [Tests for logic changes] The plan specifies only individual test files, while the root hard rule requires tests for logic changes to run with `npm test`. Add the full test-line command, `node .claude/scripts/check-slot.mjs full`, to verification. — [.plans/20261217-090858-stacked-pr-final-base.md:144](/Users/gorantubic/Workspace/claude-config/.plans/20261217-090858-stacked-pr-final-base.md:144), [AGENTS.md:92](/Users/gorantubic/Workspace/claude-config/AGENTS.md:92)

### Non-blocking concerns

- [Verification] The rendered-text tests cannot prove that an unattended agent actually selects the final base when creating a PR. The plan identifies the first real stacked run as the evidence; retain that limitation in the run’s open items. — [.plans/20261217-090858-stacked-pr-final-base.md:136](/Users/gorantubic/Workspace/claude-config/.plans/20261217-090858-stacked-pr-final-base.md:136)

### Edge cases the plan should address

- A readable report without a `Stacked on` line alongside a PR body that has the paragraph: the planned lookup skips the body in this case, so clarify whether the report is authoritative and test that decision.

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
- [ ] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261217-090858-stacked-pr-final-base.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Pass the validated reviewed head explicitly to stackHold and use that argument in the compare request. Add a test that checks the requested compare uses that head. The planned helper cannot access runPrAction's local b. (evidence: .plans/20261217-090858-stacked-pr-final-base.md:105; apps/dashboard/features/pr/routes.mjs:315)
2. Add the changelog validation command to the root Commands table and applicable bootstrap command configuration, or use an existing permitted command that validates the entry. The current command is allowed but is not in the Commands table or package manifest. (evidence: .plans/20261217-090858-stacked-pr-final-base.md:151; AGENTS.md:135)
3. Add `node .claude/scripts/check-slot.mjs full` to verification so the logic-change tests also run with npm test through the test line. (evidence: .plans/20261217-090858-stacked-pr-final-base.md:144; AGENTS.md:92)

SHOULD FIX:
1. Keep the first real stacked run as an open verification item, since rendered-text tests do not prove which base the unattended agent uses to create a PR. (evidence: .plans/20261217-090858-stacked-pr-final-base.md:136)

ADD THESE EDGE CASES:
- A readable report has no Stacked on line while the PR body has the paragraph: clarify whether the report is authoritative and test that decision. (evidence: .plans/20261217-090858-stacked-pr-final-base.md:108)

Do not change anything the validation did not flag.
```