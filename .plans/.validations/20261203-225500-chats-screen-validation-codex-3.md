## Plan validation (codex): 20261203-225500-chats-screen.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Navigation] The plan treats every `renderDetail(true)` call as a request to open a plan. The PR refresh and local-push handlers call it after asynchronous work completes; if the owner switches to Chats while that work is pending, the proposed gate switches them back to Plans. — [app.js:2565](/Users/gorantubic/Workspace/claude-config/apps/dashboard/page/app.js:2565), [app.js:3208](/Users/gorantubic/Workspace/claude-config/apps/dashboard/page/app.js:3208), [plan:127](/Users/gorantubic/Workspace/claude-config/.plans/20261203-225500-chats-screen.md:127) — Distinguish an explicit navigation action from a completion redraw, and test switching screens while either operation is pending.

- [Routing] The proposed Chats branch of `setProjScope()` returns before `syncUrl()`. The existing function relies on its subsequent detail or checklist draw to sync the picker; the proposed branch redraws only the list, item and counts. Back, Forward and reload can therefore restore the wrong picker, and `scopePush` can remain set for a later unrelated navigation. — [app.js:6982](/Users/gorantubic/Workspace/claude-config/apps/dashboard/page/app.js:6982), [app.js:1125](/Users/gorantubic/Workspace/claude-config/apps/dashboard/page/app.js:1125), [plan:127](/Users/gorantubic/Workspace/claude-config/.plans/20261203-225500-chats-screen.md:127) — Sync the URL after the Chats picker change and test its history behavior.

- [Project rules] The plan adds a changelog entry but omits the required changelog validation command from its steps and verification. — [changelog.d/AGENTS.md:8](/Users/gorantubic/Workspace/claude-config/changelog.d/AGENTS.md:8), [plan:143](/Users/gorantubic/Workspace/claude-config/.plans/20261203-225500-chats-screen.md:143), [plan:189](/Users/gorantubic/Workspace/claude-config/.plans/20261203-225500-chats-screen.md:189) — Run `node .claude/scripts/changelog-validate.mjs --base origin/main` and require `PASS`.

### Non-blocking concerns

- [Contract] The example gives `chatsInfo` a `group` field, but the construction step lists only `conductor`, `leads` and `sprints`. Specify where `group` is added so the server and `chatGroups()` tests agree. — [plan:13](/Users/gorantubic/Workspace/claude-config/.plans/20261203-225500-chats-screen.md:13), [plan:120](/Users/gorantubic/Workspace/claude-config/.plans/20261203-225500-chats-screen.md:120)
- [Verification] The browser and performance checks are specified as manual work; their results cannot be verified by reading. Record their results in the run report. — [plan:139](/Users/gorantubic/Workspace/claude-config/.plans/20261203-225500-chats-screen.md:139), [plan:171](/Users/gorantubic/Workspace/claude-config/.plans/20261203-225500-chats-screen.md:171)

### Edge cases the plan should address

- A PR refresh or local push finishes after the owner has opened Chats — the completion must not navigate away or overwrite the open chat.
- A picker change on Chats followed by Back, Forward or reload — the URL, picker, list and open item must agree.
- A picker change followed by a chat selection — the earlier picker change must not leave a pending history push.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [ ] Contracts respected
- [x] "How to verify" commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261203-225500-chats-screen.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Distinguish explicit plan navigation from asynchronous completion redraws in the Chats gate. Guard the PR refresh and local-push completion paths so they cannot switch a user who has since opened Chats back to Plans; add a test for each pending operation. (evidence: apps/dashboard/page/app.js:2565, apps/dashboard/page/app.js:3208, .plans/20261203-225500-chats-screen.md:127)
2. Sync the URL after a project-picker change on Chats, consuming the pending picker history push, and test Back, Forward, reload and a subsequent chat selection. (evidence: apps/dashboard/page/app.js:1125, apps/dashboard/page/app.js:6982, .plans/20261203-225500-chats-screen.md:127)
3. Add `node .claude/scripts/changelog-validate.mjs --base origin/main` to verification and require PASS. (evidence: changelog.d/AGENTS.md:8, .plans/20261203-225500-chats-screen.md:189)

SHOULD FIX:
1. Specify where the `group` field in each `chatsInfo` object is constructed, and align the server and helper tests with that contract. (evidence: .plans/20261203-225500-chats-screen.md:13, .plans/20261203-225500-chats-screen.md:120)
2. Record the manual browser and performance check results in the run report. (evidence: .plans/20261203-225500-chats-screen.md:139, .plans/20261203-225500-chats-screen.md:171)

ADD THESE EDGE CASES:
- A PR refresh or local push finishes after the owner opens Chats.
- A Chats picker change is followed by Back, Forward or reload.
- A Chats picker change is followed by a chat selection.

Do not change anything the validation did not flag.
```