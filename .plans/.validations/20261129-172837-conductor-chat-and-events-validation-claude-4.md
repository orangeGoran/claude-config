**Validation round:** 4

## Plan validation: 20261129-172837-conductor-chat-and-events.md

**Verdict:** APPROVE WITH CHANGES

Scope of this round: the round 3 edits checked against `chatOnLine()`, `chatMessage()`, `chatAttach()` `done()`, `chatStop()`, `chatRestart()`, `chatKill()`, `chatContextRefresh()`, `ledgerOpen()`/`ledgerTemplate()`, `lockState()`/`holdsLock()` and the POST route block of `apps/dashboard/server.mjs`, and for consistency across the plan's sections.

Confirmed correct: `chatMessage()` has no `await` between `chatStart()`/`applyModeModel()` and `chatSend()` for a group chat (server.mjs:3541-3554; the `pipelineLive()` await is skipped because `no-plans/conductor.md` does not exist, the closing wait is excluded by `chatIdleNow()`), so `ch.carrying` set right before `chatSend()` holds. `chatKill()` keeps the key in `chats` (server.mjs:3277), so the 8 s kill after Stop reaches `done()` with `chats.get(key) === ch` and the ack pauses. `chatRestart()` and the step 12 fresh kill delete the key before `kill()` (server.mjs:3647), so `done()` returns early, and the step 14 ack placed before that return only drops `carrying`, as D5 says. `chatContextRefresh()` is awaitable and loads the chat state after its await (server.mjs:3312-3319). `ledgerTemplate()` has a `## Notes` heading (groups.mjs:144). `lockState()` gives `{ gone }`, `{ stale }` or `{ stale: false }` (server.mjs:2119-2133), so `ownsConductors()` is well formed. The six POST chat lines are after the `!proj || !safeName(b.slug)` guard (server.mjs:3994, 4022-4027), so step 9's early branch is needed and correctly placed.

### Blocking issues

- [Discrepancy / Tests] New chat and Fork cannot end a carried batch: `chatRestart()` refuses a busy chat — server.mjs:3646 `if (ch && ch.busy) return { ok: false, output: 'The agent is still working. Stop it or wait for the answer first.' }`, and `chatMessage()` sets `busy` at once after the send (server.mjs:3555), and `carrying` is cleared at the first `result` (step 14). So `carrying` is set only while `busy` is true — it breaks D5 ("New chat or Fork kills it" puts the batch back) and the test "New chat during a carried batch" (plan line 189), which expects `/api/chat/new` to kill the chat and put the batch back. As written, that test fails against correct code (the route answers `ok: false` and the batch stays in `sending`). Fix: take "New chat or Fork kills it" out of D5's list of ends that put a batch back, and say that New chat and Fork are refused during a carried turn (today's rule). Change the test so that `/api/chat/new` during a carried batch gives `ok: false` and `sending: 1` stays unchanged; then Stop (the batch goes back, `paused: true`); then `/api/chat/new` gives `ok: true` and `baseUsed: null`; then an owner message (it clears `paused`) and the next tick send the batch in a new session with the intro. Step 7: clear `baseUsed`/`notes`/`notesFails` only on the path after the busy refusal.

### Non-blocking concerns

- [Consistency] Endpoint access, line 56: "`send` is refused on a dashboard that does not own the conductors". D7 and step 9 refuse all six POST chat routes. Make the row say all six.
- [Consistency] Affected files, line 96: "`chatMessage()` … refuses a non-owner send for a group chat". Step 9 puts the refusal in the route branch, before the handler call. Name one place, the route of step 9, so the code has one check, not two.
- [Edge / trust] Steps 7 and 9 pass the HTTP body `b` straight into `chatMessage()` (server.mjs:4022), and `b.carry` and `b.fromConductor` are read from that same object. A local POST with `{ group, slug, text, carry: 'batch' }` or `fromConductor: true` sets a carrier or keeps a pause that only the server must set. In the group branch of step 9, delete `carry` and `fromConductor` from the body (or pass the internal flags as a separate argument of `chatMessage()`), and add one route test.
- [Consistency] D7 says a non-owner dashboard "never writes the shared chat state of a conductor", but step 10 says `POST /api/conductor` (allowed on any dashboard) also saves `paused: false, fails: 0` in `ask/conductor.json` on an off-to-on change. That is a read-modify-write that can race the owner's `saveChat()` of `current`/`own` (server.mjs:3383-3392). Either reset the pause on the owner side (the owner dashboard sees an off-to-on change at its next delivery), or say in D7 that this one flag write is allowed and why the race is harmless.
- [Accuracy] Step 13's `ok: false` path "count a failure": say that it loads the chat state again before the save of `fails` (the `a` of step 12 is older than `chatMessage()`'s own `saveChat()` calls in `chatStart()`).
- [Edge] Step 10 `ledgerNote()`: "before the next `## ` heading" should skip lines inside ``` fences, as `parseTickets()`'s header rule does (groups.mjs:20-30), so an example block in Notes does not move the insert point.

### Edge cases the plan should address

- New chat or Fork during a carried turn — refused by `chatRestart()` today; the plan must test the refusal, not a kill.
- A forged `carry`/`fromConductor` field in a POST body — must be ignored.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (for the round 3 scope)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [ ] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (the New chat test asserts behavior that the code refuses)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail

```
Update the plan at .plans/20261129-172837-conductor-chat-and-events.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. New chat and Fork cannot kill a carried batch: chatRestart() refuses a busy chat ("The agent is still working…"), and a carried batch is always busy (chatMessage() sets busy after the send; carrying is cleared at the first result). Remove "New chat or Fork kills it" from D5's list of ends that put a batch back, and say that New chat and Fork are refused during a carried turn. Rewrite the test "New chat during a carried batch": /api/chat/new during the held turn gives ok: false and sending stays 1; then Stop puts the batch back and pauses; then /api/chat/new gives ok: true and ask/conductor.json has baseUsed: null; then an owner message and the next tick send the batch in a new session with the intro. In step 7, clear baseUsed/notes/notesFails only after the busy refusal. (evidence: apps/dashboard/server.mjs:3646, 3555)

SHOULD FIX:
1. Endpoint access: make the POST chat row say that all six routes are refused on a non-owner dashboard (D7, step 9). (evidence: plan line 56)
2. Affected files: put the non-owner refusal in the route branch of step 9 only, not in chatMessage(). (evidence: plan line 96 vs line 140)
3. In step 9's group branch, drop carry and fromConductor from the HTTP body (or pass internal flags as a separate chatMessage() argument), and add a route test that a POST with carry: 'batch' sets no carrier. (evidence: apps/dashboard/server.mjs:4022)
4. Resolve D7 vs step 10: either the owner dashboard resets paused/fails when it sees an off-to-on change, or D7 names this one write by any dashboard and why the race with the owner's saveChat() is harmless. (evidence: apps/dashboard/server.mjs:3383-3392)
5. Step 13 ok: false path: load the chat state again before the save of fails. (evidence: plan step 13)
6. Step 10 ledgerNote(): skip lines inside ``` fences when it finds the next "## " heading. (evidence: apps/dashboard/groups.mjs:20-30)

ADD THESE EDGE CASES:
- New chat or Fork during a carried turn is refused, and the batch stays in sending.
- A POST /api/chat/send body with carry or fromConductor is ignored.

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.
