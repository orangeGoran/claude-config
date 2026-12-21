## Plan validation (codex): 20261220-182321-telegram-launch-and-allow.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Breaking change] The proposed synchronous `launchPlans(proj, items)` cannot preserve `/api/launch`’s `force: true` branch, which awaits the start lock and removes queued items before starting. The proposed handler also drops `b.force`. This breaks the dashboard’s **Start now** action. Preserve the force argument and asynchronous branch, and test it through the route and shared function. Evidence: `.plans/20261220-182321-telegram-launch-and-allow.md:129`, `apps/dashboard/features/launch/routes.mjs:662`, `apps/dashboard/features/launch/launch-bar.js:72`.
- [Safety] The origin PO check specifies a refusal when a successful read contains questions, but gives no refusal for a failed or timed-out `git show`. That can start a plan whose origin copy has unanswered PO questions. Fail closed on an unreadable origin copy, following the relevant `poCheck()` behavior, and test timeouts and read failures. Evidence: `.plans/20261220-182321-telegram-launch-and-allow.md:133`, `apps/dashboard/features/watcher/watcher.mjs:341`, `apps/dashboard/AGENTS.md:57`.
- [Wiring] The pure `askShown(request, id)` helper is required to measure the complete card, including the project title and link, but receives neither. It also needs the `ASK_BUTTONS` set, which is held in the server context and is absent from the specified imports and arguments. Pass the required values explicitly or move the complete-card check to a caller that has them. Evidence: `.plans/20261220-182321-telegram-launch-and-allow.md:136`, `apps/dashboard/features/watcher/watcher-notify.mjs:10`, `apps/dashboard/server.mjs:530`.
- [Security] The description is placed in ordinary card text, whose HTML renderer interprets backticks and `**…**` and whose spacing logic can add line breaks. Thus an allowed description can be displayed differently from the input even though the plan requires the whole input to be shown unchanged. Render it literally in both formats, and explicitly show `run_in_background: false` when present. Test formatting characters, multiline descriptions, and both boolean values. Evidence: `.plans/20261220-182321-telegram-launch-and-allow.md:41`, `apps/dashboard/features/telegram/telegram.mjs:85`, `apps/dashboard/features/telegram/telegram.mjs:89`.
- [Action identification] Launch candidates are found in the full conductor text, but conductor cards still use short mode and the existing text cut. A Launch button can therefore appear when the plan name is absent from the card the owner sees. Only offer a button when its plan is identifiable in the delivered card, including short mode and long messages. Evidence: `.plans/20261220-182321-telegram-launch-and-allow.md:133`, `apps/dashboard/features/telegram/routes.mjs:73`, `apps/dashboard/features/telegram/telegram.mjs:59`.
- [Action identification] Removing the date and time does not ensure unique Launch labels: two distinct plans can have the same suffix and produce identical buttons on one card. The owner could start the wrong plan. Disambiguate labels with the project and enough of the full slug, and test colliding suffixes. Evidence: `.plans/20261220-182321-telegram-launch-and-allow.md:131`, `.plans/20261220-182321-telegram-launch-and-allow.md:133`.

### Non-blocking concerns

- [Behavior] The plan refuses every failed watcher start, even after the plan changes. The existing conductor path permits a retry after `failedStartRetry()` verifies the change. State whether Telegram’s stricter behavior is intended and document it for the owner. Evidence: `.plans/20261220-182321-telegram-launch-and-allow.md:133`, `apps/dashboard/features/conductor/routes.mjs:737`.
- [Verification] The planned Telegram tests use recording fakes for both actions, and the chat hook test checks source text. They do not prove the real chat-session-to-Telegram-to-`chatAnswer()` integration. Add an integration test if the existing harness can exercise that path. Evidence: `.plans/20261220-182321-telegram-launch-and-allow.md:170`, `apps/dashboard/features/chat/chat-actions.mjs:144`.

### Edge cases the plan should address

- A `force: true` launch with a closed gate and an existing queue item — it must retain the current **Start now** behavior.
- An origin PO read that times out or cannot read a blob — an unknown answer must not permit a start.
- A description containing backticks, Markdown markers, or multiple lines; `run_in_background: false` — the owner must see the actual input.
- Short mode, a cut conductor message, and two plans with identical slug suffixes — every Launch action must identify its target.
- A long project title or dashboard link — the complete rendered ask card must fit before buttons are attached.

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
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

Phone rendering and the real permission-ask flow remain unverified; proving them requires the checks described in the plan’s harness constraints.

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261220-182321-telegram-launch-and-allow.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Preserve the asynchronous force: true branch of /api/launch when extracting launchPlans: pass the force option, keep the start lock and queue removal, await the result where needed, and test Start now through both the route and the shared function. (evidence: .plans/20261220-182321-telegram-launch-and-allow.md:129; apps/dashboard/features/launch/routes.mjs:662; apps/dashboard/features/launch/launch-bar.js:72)
2. Make an unreadable or timed-out origin PO copy refuse a launch, following the applicable poCheck behavior, and add tests for timeout and blob-read failure. (evidence: .plans/20261220-182321-telegram-launch-and-allow.md:133; apps/dashboard/features/watcher/watcher.mjs:341; apps/dashboard/AGENTS.md:57)
3. Give the pure askShown helper the complete card context needed to measure the rendered title and link, and the ASK_BUTTONS set, or put those checks in a caller with those values. Update its signature, wiring, and tests. (evidence: .plans/20261220-182321-telegram-launch-and-allow.md:136; apps/dashboard/features/watcher/watcher-notify.mjs:10; apps/dashboard/server.mjs:530)
4. Render the description literally in HTML and plain text, and show both true and false values of run_in_background when present. Test backticks, Markdown markers, multiline descriptions, and both boolean values before offering Allow or Deny. (evidence: .plans/20261220-182321-telegram-launch-and-allow.md:41; apps/dashboard/features/telegram/telegram.mjs:85; apps/dashboard/features/telegram/telegram.mjs:89)
5. Offer a Launch button only when its target is identifiable in the delivered conductor card, including when short mode or the text cut applies. Add tests for both cases. (evidence: .plans/20261220-182321-telegram-launch-and-allow.md:133; apps/dashboard/features/telegram/routes.mjs:73; apps/dashboard/features/telegram/telegram.mjs:59)
6. Disambiguate Launch labels for distinct plans with the same slug suffix, using the project and enough of the full slug, and test collisions on one card. (evidence: .plans/20261220-182321-telegram-launch-and-allow.md:131; .plans/20261220-182321-telegram-launch-and-allow.md:133)

SHOULD FIX:
1. State and document whether Telegram intentionally refuses a failed watcher start even after the plan changes, unlike conductorLaunch. (evidence: .plans/20261220-182321-telegram-launch-and-allow.md:133; apps/dashboard/features/conductor/routes.mjs:737)
2. Add a real chat-session-to-Telegram-to-chatAnswer integration test if the existing harness can exercise it; the current tests use recording fakes and a source cut. (evidence: .plans/20261220-182321-telegram-launch-and-allow.md:170; apps/dashboard/features/chat/chat-actions.mjs:144)

ADD THESE EDGE CASES:
- force: true with a closed gate and an existing queue item.
- An origin PO read that times out or cannot read a blob.
- A description with backticks, Markdown markers, or multiple lines, and run_in_background: false.
- Short mode, a cut conductor message, and distinct plans with identical slug suffixes.
- A long project title or dashboard link when measuring the complete ask card.

Do not change anything the validation did not flag.
```