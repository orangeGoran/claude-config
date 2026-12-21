## Plan validation (codex): 20261220-182321-telegram-launch-and-allow.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Security] `redactFull()` leaving a command unchanged does not prove that the command contains no secret. Its patterns do not cover every credential form, such as a Basic authorization header, so the proposed card can send credentials to Telegram — [plan:41](/Users/gorantubic/Workspace/claude-config/.plans/20261220-182321-telegram-launch-and-allow.md:41), [watch.mjs:361](/Users/gorantubic/Workspace/claude-config/apps/dashboard/core/watch.mjs:361) — Define a fail-closed policy for displaying command inputs and add tests for credential forms the current redactor misses. If full command disclosure remains required for inputs that cannot be classified safely, resolve that tradeoff with the owner.
- [Launch correctness] The proposed push check proves only that a plan file exists on origin. The guards inspect the local text, while the pipeline builds its worktree from origin; an older, different origin copy can therefore run after the owner approves the local plan — [plan:134](/Users/gorantubic/Workspace/claude-config/.plans/20261220-182321-telegram-launch-and-allow.md:134), [auto-pipeline.sh:1821](/Users/gorantubic/Workspace/claude-config/.claude/scripts/auto-pipeline.sh:1821) — Require the local and actual run-base plan copies to match, fail closed when they cannot be compared, and test a different origin copy.
- [Start guards] The plan checks sprint, merge, PO and other eligibility guards before enqueueing, but an item can wait in the launch line while those facts change. The queue’s final checks do not repeat all those guards, so it can start a plan after a new hold or question appears — [plan:135](/Users/gorantubic/Workspace/claude-config/.plans/20261220-182321-telegram-launch-and-allow.md:135), [routes.mjs:531](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/launch/routes.mjs:531), [routes.mjs:544](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/launch/routes.mjs:544) — Recheck the applicable guards at the actual queued start, under the start lock, with no await between the final synchronous checks and launch. Test changes made while an item waits.
- [Eligibility] The proposed `launchBlock()` has no validation-log or trusted-jump check. A conductor message naming an otherwise eligible but unvalidated plan can therefore get a Launch button, although the conductor’s existing launch path refuses it — [plan:134](/Users/gorantubic/Workspace/claude-config/.plans/20261220-182321-telegram-launch-and-allow.md:134), [conductor/routes.mjs:748](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/conductor/routes.mjs:748) — Add the validation eligibility check, its required wiring and tests for unvalidated plans and trusted jump plans.
- [Concurrency] The plan inserts asynchronous slug checks before claiming held run cards but says the existing claim proceeds as today. The existing claim relies on loading and saving the rules state with no await between them; carrying that state across the new scan can overwrite concurrent rule or held-card changes and let overlapping conductor calls claim the same entries — [plan:134](/Users/gorantubic/Workspace/claude-config/.plans/20261220-182321-telegram-launch-and-allow.md:134), [telegram/routes.mjs:220](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/telegram/routes.mjs:220) — After scanning, reload the rules and held state and perform the claim without an intervening await. Test overlapping calls and a rule or held-card change during the scan.

### Non-blocking concerns

- [Verification] The planned Telegram tests use recording fakes for both launch and chat answers, and the chat hook test reads source text. They do not prove that a real chat request reaches the card and that its answer reaches the waiting chat — [plan:173](/Users/gorantubic/Workspace/claude-config/.plans/20261220-182321-telegram-launch-and-allow.md:173) — Add an integration test across those boundaries if the existing harness can support it.
- [Latency] Each candidate slug can trigger multiple git operations with 15-second timeouts before the conductor card is sent — [plan:134](/Users/gorantubic/Workspace/claude-config/.plans/20261220-182321-telegram-launch-and-allow.md:134) — Bound the scan work so a message with many candidates or a slow git operation does not delay the card indefinitely.

### Edge cases the plan should address

- A credential in a form that `redactFull()` does not recognize — it must not be sent as command text.
- The local plan differs from the origin copy, or origin changes while the plan waits in line — the owner’s approval must apply to the plan that runs.
- A sprint is paused, a merge hold appears, or a PO question is added after enqueueing — the queued start must honor the new condition.
- Two conductor messages scan concurrently while a held card or Telegram rule changes — claims and rule updates must not be lost or duplicated.
- A named plan has no validation log, and a trusted jump plan has no validation log — the two cases need their respective existing eligibility behavior.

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
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261220-182321-telegram-launch-and-allow.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Define a fail-closed policy for showing command inputs: redactFull() leaving text unchanged does not prove it contains no credential. Add tests for credential forms it misses, including a Basic authorization header. If the full-command requirement conflicts with safe disclosure, ask the owner to resolve the tradeoff. (evidence: .plans/20261220-182321-telegram-launch-and-allow.md:41; apps/dashboard/core/watch.mjs:361)
2. Require the local plan and the actual origin run-base copy to match before Launch, and fail closed when that cannot be established. Test an older or different origin copy. The pipeline builds the worktree from origin. (evidence: .plans/20261220-182321-telegram-launch-and-allow.md:134; .claude/scripts/auto-pipeline.sh:1821)
3. Recheck the applicable sprint, merge, PO, plan-content and other start guards at the actual queued start under the start lock, with no await between final synchronous checks and launch. Add tests where those conditions change while the item waits. (evidence: .plans/20261220-182321-telegram-launch-and-allow.md:135; apps/dashboard/features/launch/routes.mjs:531; apps/dashboard/features/launch/routes.mjs:544)
4. Add the existing validation-log or trusted-jump eligibility check to Telegram Launch, including its wiring and tests for an unvalidated plan and a trusted jump plan. (evidence: .plans/20261220-182321-telegram-launch-and-allow.md:134; apps/dashboard/features/conductor/routes.mjs:748)
5. After asynchronous slug scanning, reload the rules and held-card state and claim entries without an await between the fresh load and save. Test overlapping conductor calls and a rule or held-card change during the scan. (evidence: .plans/20261220-182321-telegram-launch-and-allow.md:134; apps/dashboard/features/telegram/routes.mjs:220)

SHOULD FIX:
1. Add an integration test from a chat permission request through the Telegram card and back to the waiting chat if the existing harness can support it; the planned tests use recording fakes and a source-cut check. (evidence: .plans/20261220-182321-telegram-launch-and-allow.md:173)
2. Bound the total slug-scan work so many candidates or slow git operations do not delay a conductor card indefinitely. (evidence: .plans/20261220-182321-telegram-launch-and-allow.md:134)

ADD THESE EDGE CASES:
- A command contains a credential that redactFull() does not recognize.
- The origin plan differs from the local plan or changes while the plan waits in the launch line.
- A sprint hold, merge hold or PO question appears after enqueueing.
- Concurrent conductor scans overlap a held-card or rule update.
- An unvalidated plan and a trusted jump plan are each named on a conductor card.

Do not change anything the validation did not flag.
```