## Plan validation (codex): 20261205-203446-chat-subagent-steps.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Integration] Prompt matching counts an Agent call as unresolved even when its file is already linked by `toolUseId` in metadata — [.plans/20261205-203446-chat-subagent-steps.md:94](/Users/gorantubic/Workspace/claude-config/.plans/20261205-203446-chat-subagent-steps.md:94) — If two running calls have the same prompt and one is linked by metadata, the other still sees two candidate calls and cannot show its steps until a result supplies an `agentId`. This breaks the live foreground-agent goal. Resolve metadata links for all calls before counting unresolved calls, and test that case.

- [Edge case] An opened Agent whose result arrives before its transcript file can be found returns `running: false` with no items, so the proposed timer stops retrying — [.plans/20261205-203446-chat-subagent-steps.md:94](/Users/gorantubic/Workspace/claude-config/.plans/20261205-203446-chat-subagent-steps.md:94), [.plans/20261205-203446-chat-subagent-steps.md:100](/Users/gorantubic/Workspace/claude-config/.plans/20261205-203446-chat-subagent-steps.md:100) — A delayed or temporarily unavailable file can leave the row empty even after it appears. Define a bounded retry or another refresh trigger for an unresolved completed call, and test the delayed-file case.

### Non-blocking concerns

- [Verification] The claims about Claude’s transcript and metadata formats were not verified in this review: the skill permits repository reads only. The planned real-subagent browser test can verify them. See [.plans/20261205-203446-chat-subagent-steps.md:17](/Users/gorantubic/Workspace/claude-config/.plans/20261205-203446-chat-subagent-steps.md:17) and [.plans/20261205-203446-chat-subagent-steps.md:152](/Users/gorantubic/Workspace/claude-config/.plans/20261205-203446-chat-subagent-steps.md:152).

- [References] The required Git listing could not complete in the read-only environment because Git attempted to create a temporary cache. A repository file search found the root, dashboard, Mac app and changelog rule files; the applicable root, dashboard and changelog rules were read.

### Edge cases the plan should address

- Two simultaneous calls share a prompt, one already linked by metadata — the other must be eligible for a unique prompt match.
- A completed call’s transcript appears after the first empty response — the open row needs a way to discover it.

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
- [x] "How to verify" commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261205-203446-chat-subagent-steps.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Resolve toolUseId metadata links for all Agent calls before counting unresolved calls for prompt matching. Add a test with two calls sharing a prompt where one file is linked by metadata and the other is found by prompt. (evidence: .plans/20261205-203446-chat-subagent-steps.md:94)
2. Define a bounded retry or another refresh trigger when an opened, completed Agent has no linked transcript yet. Add a test where its file appears after the first empty response. (evidence: .plans/20261205-203446-chat-subagent-steps.md:94, .plans/20261205-203446-chat-subagent-steps.md:100)

SHOULD FIX:
1. Record the real-subagent browser test results for the transcript and metadata format claims; those claims could not be verified by the read-only validation. (evidence: .plans/20261205-203446-chat-subagent-steps.md:17, .plans/20261205-203446-chat-subagent-steps.md:152)

ADD THESE EDGE CASES:
- Two simultaneous calls share a prompt and one is already linked by metadata.
- A completed call's transcript appears after the first empty response.

Do not change anything the validation did not flag.
```