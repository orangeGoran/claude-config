## Plan validation (codex): 20261220-182321-telegram-launch-and-allow.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Security] The proposed Allow card permits `timeout` in the input but does not show it. It also permits `description` while allowing the surrounding card text to be cut. The project requires the whole tool input to be shown unchanged before notification buttons are offered — [.plans/20261220-182321-telegram-launch-and-allow.md:43](.plans/20261220-182321-telegram-launch-and-allow.md#L43), [apps/dashboard/AGENTS.md:62](apps/dashboard/AGENTS.md#L62) — Show every permitted input field unchanged, or refuse buttons when an additional field is present. Add tests for each permitted field and for text truncation.

- [Security] Step 9 puts the request’s tool name and description into the card without a redaction step. `sendCard()` renders its input directly; callers currently redact card text before passing it — [.plans/20261220-182321-telegram-launch-and-allow.md:141](.plans/20261220-182321-telegram-launch-and-allow.md#L141), [apps/dashboard/features/telegram/routes.mjs:71](apps/dashboard/features/telegram/routes.mjs#L71), [apps/dashboard/features/telegram/routes.mjs:235](apps/dashboard/features/telegram/routes.mjs#L235) — Redact every request-derived text field before sending it. If redaction changes a field required for full-input approval, omit the buttons.

- [Message size] The 3,000-character command is added *after* card text that can already reach 3,500 characters, plus a link. The existing sender’s HTML fallback sends the supplied plain text without cutting it — [apps/dashboard/features/telegram/telegram.mjs:47](apps/dashboard/features/telegram/telegram.mjs#L47), [apps/dashboard/features/telegram/telegram.mjs:164](apps/dashboard/features/telegram/telegram.mjs#L164) — Long descriptions or links can make both sends exceed Telegram’s message limit, so an eligible ask gets no card. Budget the complete rendered message, including the plain fallback, while keeping the command unchanged; test the boundary and fallback.

- [Concurrency] Two different conductor cards can carry Launch buttons for the same plan. With the queue off, the first call starts a launcher and records an in-memory `starting` state before a report or worktree must exist; the proposed guards check only the latter — [apps/dashboard/features/launch/routes.mjs:59](apps/dashboard/features/launch/routes.mjs#L59), [apps/dashboard/features/launch/routes.mjs:66](apps/dashboard/features/launch/routes.mjs#L66), [apps/dashboard/features/launch/routes.mjs:660](apps/dashboard/features/launch/routes.mjs#L660) — A second card can start another launcher. Add a shared, atomic check for an already starting or queued plan and test taps on distinct cards with the queue both on and off.

- [Lock and setup] Step 6 adds asynchronous git checks before the conductor card is sent, but does not recheck the watcher lock and Telegram setup after those awaits. The existing bot rule requires both checks after every await — [.plans/20261220-182321-telegram-launch-and-allow.md:138](.plans/20261220-182321-telegram-launch-and-allow.md#L138), [apps/dashboard/AGENTS.md:59](apps/dashboard/AGENTS.md#L59) — A changed setup or lock can leave a stale card or state change. Specify fencing after each asynchronous check and before subsequent sends or state writes, with tests for both lock and setup changes.

- [Tests and project rules] The new chat-session hook is checked only by `grep`; the proposed fake-context tests call `onAsk()` directly, so they pass if the live hook never works. The listed logic tests also sit outside the test locations required by the root hard rule — [.plans/20261220-182321-telegram-launch-and-allow.md:174](.plans/20261220-182321-telegram-launch-and-allow.md#L174), [apps/dashboard/features/chat/chat-session.mjs:250](apps/dashboard/features/chat/chat-session.mjs#L250), [AGENTS.md:14](AGENTS.md#L14) — Add a behavioral test through `chatOnLine()` with a fake request and Telegram handler, and place or supplement logic tests in a required test folder included by the full suite.

- [Owner decisions] Q1 and Q2 remain open, while steps 3, 6, 7 and 9 prescribe the recommended options without requiring those decisions first — [.plans/20261220-182321-telegram-launch-and-allow.md:26](.plans/20261220-182321-telegram-launch-and-allow.md#L26), [AGENTS.md:55](AGENTS.md#L55) — State that dependent steps must wait for the owner’s answers and record the selected options before implementation.

### Non-blocking concerns

- [Verification] The browser comparison names the dashboard on port 4899, while the test account and data call for an isolated dashboard — [.plans/20261220-182321-telegram-launch-and-allow.md:188](.plans/20261220-182321-telegram-launch-and-allow.md#L188), [apps/dashboard/AGENTS.md:40](apps/dashboard/AGENTS.md#L40) — Specify isolated old and new test dashboards on verified free ports with made-up data.

- [Visibility] The Launch scan uses the full conductor text, but short mode or the card text limit can hide the mention that led to a button — [.plans/20261220-182321-telegram-launch-and-allow.md:138](.plans/20261220-182321-telegram-launch-and-allow.md#L138), [apps/dashboard/features/telegram/telegram.mjs:59](apps/dashboard/features/telegram/telegram.mjs#L59) — Make each offered plan unambiguous in the rendered card, including when labels share a truncated prefix.

- [Verification limits] Phone rendering and delivery cannot be verified by this read-only review. The plan correctly leaves a phone check for after merge and restart; that check is needed to establish the result — [.plans/20261220-182321-telegram-launch-and-allow.md:176](.plans/20261220-182321-telegram-launch-and-allow.md#L176).

### Edge cases the plan should address

- A description contains a fake secret or URL query while the command itself passes redaction — the description must not leak.
- A maximum-length command is combined with a long description and link, then HTML is refused — the plain fallback must fit and preserve the command.
- Two different cards target one plan while its launcher is starting — one tap per button does not prevent duplicate starts.
- The lock or Telegram configuration changes during a conductor-card git check — no stale action or state write should follow.
- A Bash request includes `timeout`, a long description, or other permitted input — buttons require the complete approved input to be visible.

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
- [ ] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261220-182321-telegram-launch-and-allow.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Require every permitted Bash input field, including timeout and description, to be shown unchanged before offering Allow / Deny, or suppress the buttons when extra fields are present. Add tests for each field and truncation. (evidence: .plans/20261220-182321-telegram-launch-and-allow.md:43; apps/dashboard/AGENTS.md:62)
2. Redact all request-derived card text, including tool name and description, before sending. If redaction changes a field required for full-input approval, omit the buttons. Test a fake secret and URL query in the description. (evidence: .plans/20261220-182321-telegram-launch-and-allow.md:141; apps/dashboard/features/telegram/routes.mjs:71; apps/dashboard/features/telegram/routes.mjs:235)
3. Budget the complete rendered ask message, including its text, command, link and plain fallback, within Telegram’s limit without cutting the command. Test maximum-length input and an HTML-refused fallback. (evidence: apps/dashboard/features/telegram/telegram.mjs:47; apps/dashboard/features/telegram/telegram.mjs:164)
4. Prevent two distinct Launch buttons from starting or queuing the same plan twice, including the interval before the first launcher creates a report or worktree. Specify a shared atomic check and tests with the queue on and off. (evidence: apps/dashboard/features/launch/routes.mjs:59; apps/dashboard/features/launch/routes.mjs:66; apps/dashboard/features/launch/routes.mjs:660)
5. Fence every new asynchronous conductor-card check against both watcher-lock and Telegram-setup changes before subsequent sends or state writes. Add tests for both changes during the git check. (evidence: .plans/20261220-182321-telegram-launch-and-allow.md:138; apps/dashboard/AGENTS.md:59)
6. Add a behavioral test that sends a fake permission request through chatOnLine() and proves the Telegram hook is called. Place or supplement the logic tests in a test folder required by the root hard rule and included by the full suite. (evidence: .plans/20261220-182321-telegram-launch-and-allow.md:174; apps/dashboard/features/chat/chat-session.mjs:250; AGENTS.md:14)
7. Require the owner’s answers to Q1 and Q2 before their dependent steps are implemented, and record the selected options in the plan. (evidence: .plans/20261220-182321-telegram-launch-and-allow.md:26; AGENTS.md:55)

SHOULD FIX:
1. Specify isolated old and new browser-test dashboards on verified free ports with made-up data. (evidence: .plans/20261220-182321-telegram-launch-and-allow.md:188; apps/dashboard/AGENTS.md:40)
2. Make each Launch target unambiguous in the rendered card when short mode, card text limits or truncated button labels hide its conductor-text mention. (evidence: .plans/20261220-182321-telegram-launch-and-allow.md:138; apps/dashboard/features/telegram/telegram.mjs:59)

ADD THESE EDGE CASES:
- A description contains a fake secret or URL query while the command passes redaction.
- A maximum-length command, long description and link reach the HTML-refused plain fallback.
- Two different cards target one plan while its first launcher is starting.
- The watcher lock or Telegram setup changes during a conductor-card git check.
- A Bash request includes timeout, a long description or another permitted input field.

Do not change anything the validation did not flag.
```