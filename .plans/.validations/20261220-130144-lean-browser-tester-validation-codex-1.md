## Plan validation (codex): 20261220-130144-lean-browser-tester.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Coverage] The budget can end a round with required routes, widths or checks untested, but the plan gives the caller no incomplete result to stop or resume the gate. A report page alone lets the pipeline proceed. See [plan:64](/Users/gorantubic/Workspace/claude-config/.plans/20261220-130144-lean-browser-tester.md:64) and [phase-implement-test.md:15](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/phase-implement-test.md:15). Define a completion status and caller action that preserves the required coverage; test the budget-exhausted case.
- [Evidence] The screenshot restriction conflicts with required evidence for visible findings and old/new views, including ticket evidence. See [plan:63](/Users/gorantubic/Workspace/claude-config/.plans/20261220-130144-lean-browser-tester.md:63), [browser-usability-test/SKILL.md:88](/Users/gorantubic/Workspace/claude-config/skills/browser-usability-test/SKILL.md:88) and [skill-3-test/SKILL.md:138](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:138). Reconcile the evidence requirements with the parent plan’s screenshot decision; ask the owner if an exception is needed.
- [Integration] The agent’s “files only in the scratchpad and `QA_DIR`” limit forbids saving reusable scripts in `flows/`, while Step 2.5 explicitly requires the caller to retain that instruction. See [plan:65](/Users/gorantubic/Workspace/claude-config/.plans/20261220-130144-lean-browser-tester.md:65) and [skill-3-test/SKILL.md:151](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:151). Permit the existing flow-library and report-page writes while keeping repository files protected.
- [Integration] The proposed brief always supplies the plan’s Browser test section and old/new URLs, but other callers override that scope: follow-ups can test screens absent from the plan, and fast runs use the new code only. See [plan:62](/Users/gorantubic/Workspace/claude-config/.plans/20261220-130144-lean-browser-tester.md:62), [follow-ups.md:10](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/follow-ups.md:10) and [phase-fast.md:18](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/phase-fast.md:18). Pass the effective caller-specific scope and overrides to the agent, and cover both callers in tests.
- [Retry] The instruction that every blocked round is followed by a full round 1 conflicts with both the existing stop-on-block rule and the refused-command fallback; it can also discard a completed round 1 when round 2 is blocked. See [plan:68](/Users/gorantubic/Workspace/claude-config/.plans/20261220-130144-lean-browser-tester.md:68) and [skill-3-test/SKILL.md:123](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:123). Define the fallback, stop and resume paths so a blocked attempt does not count and completed rounds and findings survive.
- [Verification command] `grep -c` is allowed by the headless permission list, but is not a command in the project’s Commands table or manifest. The test skill permits only those commands. See [plan:102](/Users/gorantubic/Workspace/claude-config/.plans/20261220-130144-lean-browser-tester.md:102) and [skill-3-test/SKILL.md:13](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:13). Remove it and rely on the planned failing assertion, or add an authorized verification command through the project’s command process.

### Non-blocking concerns

- [Measurement] The post-merge instructions ask for tokens and turns per browser-tester agent, while `run-usage.mjs` reports phase totals that include subagents. Specify how to identify each agent transcript and calculate comparable per-round figures. See [plan:108](/Users/gorantubic/Workspace/claude-config/.plans/20261220-130144-lean-browser-tester.md:108) and [run-usage.mjs:15](/Users/gorantubic/Workspace/claude-config/.claude/scripts/run-usage.mjs:15).
- [Reference] The project does have an HTTP API; the lack of new or changed endpoints is the relevant reason endpoint tests are unnecessary. See [plan:83](/Users/gorantubic/Workspace/claude-config/.plans/20261220-130144-lean-browser-tester.md:83) and [docs/roadmap.md:13](/Users/gorantubic/Workspace/claude-config/docs/roadmap.md:13).
- [Scope] The changed-files command assumes `--base` is present, although `/skill-3-test` also runs without it. Specify the existing default-base behavior. See [plan:67](/Users/gorantubic/Workspace/claude-config/.plans/20261220-130144-lean-browser-tester.md:67) and [skill-3-test/SKILL.md:27](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:27).

### Edge cases the plan should address

- Budget reached before any route finishes, or after only one width — distinguish incomplete coverage from a passed browser test.
- A refused command in round 2 after findings were fixed — retain round 1’s report and retry the appropriate round without counting the refused attempt.
- A follow-up whose original plan says `Browser test: None` — pass the changed screens selected by the follow-up caller.
- A visible non-layout finding or feature view requiring evidence — preserve the required pictures and report links.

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
- [ ] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261220-130144-lean-browser-tester.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Define an incomplete result and caller action for a budget-exhausted browser round so untested required routes, widths and checks cannot pass the pipeline gate; add a test for this path. (evidence: .plans/20261220-130144-lean-browser-tester.md:64; skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/phase-implement-test.md:15)
2. Reconcile the screenshot restriction with visible-finding and old/new ticket evidence. Ask the owner if preserving that evidence requires an exception to the parent plan’s screenshot decision. (evidence: .plans/20261220-130144-lean-browser-tester.md:63; skills/browser-usability-test/SKILL.md:88; skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:138; .plans/20261220-130143-browser-test-diet-parent.md:34)
3. Permit the existing reusable flow-library and report-page writes while keeping repository files protected; reconcile the agent limit with the retained Step 2.5 flow instruction. (evidence: .plans/20261220-130144-lean-browser-tester.md:65; skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:151; skills/browser-usability-test/SKILL.md:136)
4. Pass the effective caller-specific routes, comparison mode and overrides to the agent, and add tests for follow-ups and fast runs. (evidence: .plans/20261220-130144-lean-browser-tester.md:62; skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/follow-ups.md:10; skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/phase-fast.md:18)
5. Define refused-command fallback, blocked stop and resume behavior without counting blocked attempts or discarding completed rounds and findings. Do not unconditionally reset a blocked round 2 to round 1. (evidence: .plans/20261220-130144-lean-browser-tester.md:68; skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:123; skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:151)
6. Remove the unlisted grep verification command and use the planned failing test assertion, or add an authorized verification command through the project’s command process. (evidence: .plans/20261220-130144-lean-browser-tester.md:102; skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:13; AGENTS.md:158)

SHOULD FIX:
1. Specify how the post-merge measurement identifies each tester transcript and calculates per-round tokens and turns comparable to the baseline. (evidence: .plans/20261220-130144-lean-browser-tester.md:108; .claude/scripts/run-usage.mjs:15)
2. Correct the end-to-end rationale: the project has an HTTP API, but this change adds or changes no endpoint. (evidence: .plans/20261220-130144-lean-browser-tester.md:83; docs/roadmap.md:13)
3. Specify the default base for the changed-files brief when --base is absent. (evidence: .plans/20261220-130144-lean-browser-tester.md:67; skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:27)

ADD THESE EDGE CASES:
- The budget is reached before any route finishes or after only one width.
- A command is refused in round 2 after round 1 findings were fixed.
- A follow-up tests changed screens when the original plan says Browser test: None.
- A visible non-layout finding or feature view needs screenshot evidence.

Do not change anything the validation did not flag.
```