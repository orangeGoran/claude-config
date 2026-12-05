## Plan validation (codex): 20261205-203446-chat-subagent-steps.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Integration] The proposed `chatItemBody()` reads `c.subs[it.tid]`, but the run log also renders items through `chatItemHtml()` with a log state that has no `subs`. `assistantItems()` will add `tid` to its Agent and Skill items too. The nested context proposed for `subRowsHtml()` also has no `subs`. Either case can throw while rendering. — `apps/dashboard/page/app.js:2101`, `apps/dashboard/page/app.js:4249`, `.plans/20261205-203446-chat-subagent-steps.md:88` — Define which contexts support nested agents and make rendering safe in all consumers; test the run log and a nested Agent row.
- [Correctness] The background-running check looks for `async_launched` in `it.out`, but `userItems()` puts the result’s **content** in `it.out`; the measured `status` is in the separate `toolUseResult` object. The plan’s browser expectation instead describes output as “Async agent launched…”. A background call can therefore be marked done immediately and stop polling. The no-file branch also uses `!it.done`, which has the same problem after an asynchronous result. — `apps/dashboard/server.mjs:5300`, `.plans/20261205-203446-chat-subagent-steps.md:85`, `.plans/20261205-203446-chat-subagent-steps.md:138` — Preserve an explicit async state from `toolUseResult`, use it in both branches, and test the actual result-content shape.
- [Correctness] Prompt matching selects the newest matching file without resolving duplicate prompts. Two simultaneous or repeated Agent calls with the same prompt can show each other’s steps; scanning only the newest 50 can also miss the correct file. — `.plans/20261205-203446-chat-subagent-steps.md:85` — Specify a reliable association, or return an unresolved state when the match is ambiguous; cover duplicate prompts and the scan limit.
- [Integration] Nested agent messages reuse `chatItemBody()`, whose Copy button carries the nested item index. The existing click handler resolves that index against the **main** chat’s `c.items`, so Copy can copy a different message or fail. Nested image URLs likewise use the main transcript’s image route, which reads only `tr.file`. — `apps/dashboard/page/app.js:1785`, `apps/dashboard/page/app.js:2110`, `apps/dashboard/server.mjs:5440` — Wire nested actions to their own transcript and cache, or explicitly suppress unsupported actions; add tests.
- [Project rules] The browser test starts a dashboard and sends real chat requests without specifying an isolated test project or the required ownership check before clicking or posting. — `apps/dashboard/AGENTS.md:9`, `.plans/20261205-203446-chat-subagent-steps.md:133` — Specify a throwaway test environment, free port, and verification that every `/api/state` project root belongs to that environment before writes.
- [Project rules] The plan itself records a real session identifier and a worktree name, despite the public-repository rule. Its exclusion applies only to tests, docs and the changelog, leaving the plan committed under `.plans/`. — `AGENTS.md:11`, `.plans/20261205-203446-chat-subagent-steps.md:15` — Replace the identifying details throughout the plan with generic descriptions.
- [Release note] The plan mandates no customer note for a visible screen and new endpoint, while the changelog guidance says visible changes normally use `both` and that uncertainty defaults to `both`. It also omits the required changelog validation command. — `changelog.d/README.md:38`, `changelog.d/AGENTS.md:8`, `.plans/20261205-203446-chat-subagent-steps.md:95` — Apply the documented audience rule and add the validation command.

### Non-blocking concerns

- [Verification] The measured external transcript format and lifecycle cannot be verified from repository files under this review’s limits. A controlled real subagent run during implementation would verify them. — `.plans/20261205-203446-chat-subagent-steps.md:15`
- [Reliability] The proposed reload must handle an in-flight response arriving after a chat or session switch, and a subagent transcript shrinking or being replaced. The existing chat and log loaders contain guards for these cases. — `apps/dashboard/page/app.js:1983`, `apps/dashboard/page/app.js:4306`
- [Coverage] The route tests do not explicitly exercise its access guard, and the browser test does not specify the keychain setup needed if its isolated dashboard uses a real Claude session. — `.plans/20261205-203446-chat-subagent-steps.md:120`, `apps/dashboard/AGENTS.md:10`

### Edge cases the plan should address

- Two Agent calls with identical prompts, including concurrent calls and more than 50 candidate files — avoid attributing one agent’s transcript to another.
- A background result arrives before its transcript file, followed by completion — keep polling until the correct terminal state.
- A nested Agent or Skill row appears inside a subagent transcript or the run log — avoid a rendering exception.
- A chat switches sessions while a nested request is in flight, or a transcript is truncated — avoid applying stale rows.
- A nested message is copied or contains an image — actions must target the nested transcript.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [ ] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail
- [ ] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261205-203446-chat-subagent-steps.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make nested rendering safe for the run log and nested Agent or Skill rows. Define which contexts support subagent caches and test both consumers. (evidence: apps/dashboard/page/app.js:2101, apps/dashboard/page/app.js:4249, .plans/20261205-203446-chat-subagent-steps.md:88)
2. Preserve asynchronous state from toolUseResult and use it to calculate running status even when the subagent file is missing. Test the actual result-content shape and completion notification. (evidence: apps/dashboard/server.mjs:5300, .plans/20261205-203446-chat-subagent-steps.md:85, .plans/20261205-203446-chat-subagent-steps.md:138)
3. Replace first-match prompt association with a reliable association or an unresolved result for ambiguous matches. Cover duplicate prompts and candidates beyond the scan limit. (evidence: .plans/20261205-203446-chat-subagent-steps.md:85)
4. Wire nested Copy and image actions to the nested cache and transcript, or suppress unsupported actions explicitly; add tests. (evidence: apps/dashboard/page/app.js:1785, apps/dashboard/page/app.js:2110, apps/dashboard/server.mjs:5440)
5. Specify an isolated browser-test environment, a free port, and an /api/state project-root ownership check before any click or POST. (evidence: apps/dashboard/AGENTS.md:9, .plans/20261205-203446-chat-subagent-steps.md:133)
6. Replace the real session identifier and worktree name in the plan with generic descriptions. (evidence: AGENTS.md:11, .plans/20261205-203446-chat-subagent-steps.md:15)
7. Apply the documented changelog audience rule to this visible feature and add the required changelog validation command. (evidence: changelog.d/README.md:38, changelog.d/AGENTS.md:8, .plans/20261205-203446-chat-subagent-steps.md:95)

SHOULD FIX:
1. State that the measured transcript format needs verification in a controlled real subagent run. (evidence: .plans/20261205-203446-chat-subagent-steps.md:15)
2. Specify guards for stale responses after a chat or session switch and for a replaced or shortened transcript. (evidence: apps/dashboard/page/app.js:1983, apps/dashboard/page/app.js:4306)
3. Add route access-guard coverage and specify keychain setup for a real Claude session under an isolated HOME. (evidence: .plans/20261205-203446-chat-subagent-steps.md:120, apps/dashboard/AGENTS.md:10)

ADD THESE EDGE CASES:
- Concurrent and repeated Agent calls with identical prompts, including more than 50 candidate files.
- An asynchronous result before the subagent file exists, followed by completion.
- Nested Agent and Skill rows in a subagent transcript and the run log.
- Session switches during nested requests and transcript truncation.
- Copy and image actions within nested messages.

Do not change anything the validation did not flag.
```