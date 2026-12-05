## Plan validation (codex): 20261205-203446-chat-subagent-steps.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Linking] Prompt matching checks whether exactly one file matches, but does not check whether another unresolved `Agent` call has the same prompt. If two calls have the same prompt and only one file has appeared, both routes can attach that file to different calls. — [.plans/20261205-203446-chat-subagent-steps.md:93](/Users/gorantubic/Workspace/claude-config/.plans/20261205-203446-chat-subagent-steps.md:93), [.plans/20261205-203446-chat-subagent-steps.md:115](/Users/gorantubic/Workspace/claude-config/.plans/20261205-203446-chat-subagent-steps.md:115) — Require an unambiguous match across both calls and files, and test the case where the second file appears later.

- [Missing input] The route scans the `subagents` folder when a prompt exists, but does not specify how to handle the folder being absent or disappearing during the scan. That is a normal state before a subagent file appears, yet the contract requires an empty 200 response. — [.plans/20261205-203446-chat-subagent-steps.md:93](/Users/gorantubic/Workspace/claude-config/.plans/20261205-203446-chat-subagent-steps.md:93), [server.mjs:5388](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:5388) — Handle missing folders and files and read races as the specified empty response; add route tests.

- [Rendering] The plan promises a step count in the outer summary, but `subPaint()` repaints only the inner `.csub` element. Loading or polling therefore cannot update that summary unless an unrelated chat repaint occurs. — [.plans/20261205-203446-chat-subagent-steps.md:97](/Users/gorantubic/Workspace/claude-config/.plans/20261205-203446-chat-subagent-steps.md:97), [.plans/20261205-203446-chat-subagent-steps.md:98](/Users/gorantubic/Workspace/claude-config/.plans/20261205-203446-chat-subagent-steps.md:98), [app.js:2113](/Users/gorantubic/Workspace/claude-config/apps/dashboard/page/app.js:2113) — Update the summary count when subagent data changes and test the initial load and subsequent growth.

### Non-blocking concerns

- [Performance] Every unresolved prompt can scan every subagent file and read up to 2 MB from each on each poll. The plan explicitly requires an unlimited scan, while the dashboard processes these reads synchronously. — [.plans/20261205-203446-chat-subagent-steps.md:92](/Users/gorantubic/Workspace/claude-config/.plans/20261205-203446-chat-subagent-steps.md:92), [.plans/20261205-203446-chat-subagent-steps.md:116](/Users/gorantubic/Workspace/claude-config/.plans/20261205-203446-chat-subagent-steps.md:116) — Specify a bounded or cached scan that still finds an older match.
- [Verification] The measured transcript format and real-browser behavior were not verified in this read-only review. — [.plans/20261205-203446-chat-subagent-steps.md:12](/Users/gorantubic/Workspace/claude-config/.plans/20261205-203446-chat-subagent-steps.md:12), [.plans/20261205-203446-chat-subagent-steps.md:144](/Users/gorantubic/Workspace/claude-config/.plans/20261205-203446-chat-subagent-steps.md:144) — The plan’s real subagent browser test must establish them during the run.
- [Reference discrepancy] The reference and affected-files sections name `SUB_KEPT`, but the implementation step says to use `TRANSCRIPTS_KEPT` for both caches. — [.plans/20261205-203446-chat-subagent-steps.md:52](/Users/gorantubic/Workspace/claude-config/.plans/20261205-203446-chat-subagent-steps.md:52), [.plans/20261205-203446-chat-subagent-steps.md:88](/Users/gorantubic/Workspace/claude-config/.plans/20261205-203446-chat-subagent-steps.md:88) — Make the sections agree.

### Edge cases the plan should address

- Two unresolved calls with the same prompt and only one matching file — neither call can safely claim it.
- A missing or removed subagent directory or file during a request — the route must return its documented empty response.
- A step count that changes after the first load — the outer summary must update along with the nested rows.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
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
- [x] "How to verify" commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261205-203446-chat-subagent-steps.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Require prompt matching to be unambiguous across unresolved Agent calls as well as matching files. Test two calls with the same prompt when only one file exists, then when the second appears. (evidence: .plans/20261205-203446-chat-subagent-steps.md:93, .plans/20261205-203446-chat-subagent-steps.md:115)
2. Handle an absent or removed subagents directory or file and read races as the documented empty 200 response; add route tests. (evidence: .plans/20261205-203446-chat-subagent-steps.md:93, apps/dashboard/server.mjs:5388)
3. Update the outer Agent summary's step count when the nested data first loads and grows; add a test. Repainting only .csub cannot update its parent summary. (evidence: .plans/20261205-203446-chat-subagent-steps.md:97, .plans/20261205-203446-chat-subagent-steps.md:98, apps/dashboard/page/app.js:2113)

SHOULD FIX:
1. Specify a bounded or cached prompt scan that still finds an older match, so repeated synchronous polling does not repeatedly read every file. (evidence: .plans/20261205-203446-chat-subagent-steps.md:92, .plans/20261205-203446-chat-subagent-steps.md:116)
2. Make the cache-limit references consistent: SUB_KEPT or TRANSCRIPTS_KEPT. (evidence: .plans/20261205-203446-chat-subagent-steps.md:52, .plans/20261205-203446-chat-subagent-steps.md:88)
3. Keep the real subagent browser test as the verification of the measured transcript format and browser behavior, which the read-only review could not verify. (evidence: .plans/20261205-203446-chat-subagent-steps.md:12, .plans/20261205-203446-chat-subagent-steps.md:144)

ADD THESE EDGE CASES:
- Two unresolved calls with the same prompt and only one matching file.
- A subagent directory or file missing or removed during a request.
- A step count that changes after the first load.

Do not change anything the validation did not flag.
```