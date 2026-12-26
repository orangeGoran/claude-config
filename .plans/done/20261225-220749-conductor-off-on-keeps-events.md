# Plan: a short off and on of the conductor switch keeps the waiting events

- **Base**: main
- **Tickets**: #505
- **Sprint**: fast-dashboard
- **Waits for**: claude-config plan 20261224-074255-global-conductor-messages merged
- **Lane**: fast

## Goal

Ticket #505 names two conductor delivery tests that timed out in a large test run. The first one shows a real defect: when the owner turns the conductor switch off and on again, the waiting events can be lost for good. This plan fixes that loss in the server: the events that already wait are kept. An event that comes while the switch is off goes only to `events.jsonl`, as today. The second one is a race in the test itself: this plan removes it.

## Context

- Parent plan sections: `docs/roadmap.md`, "Orchestrator" (plan 3a, the conductor chat and the event delivery, is built). The rules are in `.plans/done/20261129-172837-conductor-chat-and-events.md`: D5 (at least once from the moment the event is in the queue), D7 (off deletes the queue and the sending file), D11 (off and on ends a pause).
- Open decisions this plan does not take: None.

### Cause 1: a real loss (test `delivery-a`, "the switch off and on during a carried batch")

- `apps/dashboard/features/conductor/routes.mjs` → `conductorDeliverOnce()`: when the switch is off, each delivery try deletes `conductor-queue.jsonl` and `conductor-sending.jsonl` at once and clears `ch.carrying`. A try comes from each watcher tick and from the 3.5 s timer of `conductorSoon()`.
- `POST /api/conductor` only writes `conductor.json`. So the result of a quick off and on depends on the clock: no try in between → all events stay; one try in between → all waiting events and the carried batch are gone, and nothing sends them again.
- The guide tells the owner to use exactly this step: "Send the conductor a message, or turn the switch off and on, to go on" (`docs/plans-dashboard.md`, "The pause"). A paused conductor has waiting events, so this is the case with the most to lose. PR #509 adds the owner's own messages to the same queue.
- **Proof (run on 2026-12-25 against the real `conductorRoutes()` and `ledgerRoutes()` with a fake chat, one event in each file)**: off and on with no try in between → 1 message with both events. Off, the 3.5 s timer fires, on → 0 messages, both events gone.
- Chain in the test: the turn of `warm` starts the 3.5 s timer. The batch can go out from 3.0 s after that turn (the quiet time of `chatIdleNow()`). On a busy machine the ticks are slower, so the test turns the switch off close to 3.5 s. The timer then fires while the switch is off, deletes the batch, and the wait for the second copy never ends. The failed run took 64.8 s with a wait of 60 s, so the wait started 4.8 s after the start of the test, which fits. The server log of that run is not kept, so the exact order in that run is not proven; the loss itself is.

### Cause 2: a test race, no loss (test `delivery-b`, "a notes turn that fails twice")

- The test waits until the fake claude logged batch 26, then writes the marker `fail-next` for the notes turn. The fake logs the message and ends the turn in one handler, and it reads the marker at that end. So the time window is very short, and it needs a process that the busy computer stops in between. When the marker comes in this window, batch 26 fails in place of the notes turn. The later notes turn then works, so `notesFails` never becomes 1 and the wait runs to its 60 s.
- The test has a second time window: it must see `notesFails === 1` and write the marker again within 3.5 s.
- This cause comes from reading the code. It was not reproduced. It fits the failed runs of 2026-12-12 (67.8 s) and 2026-12-25 (70.6 s): 7.8 s and 10.6 s before the wait is about the normal length of these steps, so the machine did not stop for long. No code path was found that loses an event here.

### Checked and not a loss

- A `conductorSoon()` try that finds the chat busy, or another delivery running, does nothing. The events stay in the queue, and the next watcher tick (each 60 s, `WATCH_MS`) tries again. This is a delay, not a loss; it is not changed.
- An event that comes while the switch is off is not queued (`watcher-notify.mjs` → `addEvents()`), and nothing sends it later. This is how the switch is meant to work; it is not changed.
- #476, #499, #503 and #508 are other flaky tests. Nothing found here gives them the same cause; they are not part of this plan.

## Decisions taken for the owner

- An off of less than 60 seconds keeps the waiting events; a longer off deletes them at the next check, as today. The limit is measured at a check, not at the "on": when the switch is on again before a check found the limit passed, the events are kept, also after more than 60 seconds. Reason: off and on is the written way to end a pause, and an owner who leaves the conductor off must not get old events hours later.
- The time of the off is saved in `conductor.json` (`offAt`), not in memory. Reason: any dashboard can change the switch, and a restart must not lose the time.
- An off with no saved time (a file of an older version) deletes at once, as today. Reason: this is the safe old behavior, and the next off writes the time.
- 60 seconds is a constant, not an environment value. Reason: nobody needs to tune it, and the tests can write an older `offAt`.
- The plan waits for PR #509 (merged on 2026-12-25 at 21:08 UTC, so the condition is true). Reason: both change `conductor.mjs`, its pure test and the conductor section of the guide, and #509 puts owner messages into this queue.

## Hard rules

- **Restart after dashboard changes**: the change touches `apps/dashboard/features/`. The run report lists `npm run restart` in the main checkout under Open items (after merge). It also names there the split of `features/conductor/routes.mjs` (854 lines, `wc -l`; the limit in `apps/dashboard/AGENTS.md` is about 800).
- **No npm dependencies**: no package is added.
- **Public repo: no private data**: the tests use the made-up groups `cd-*` and `demo`.
- **Global rules affect every project**: not touched (no root `CLAUDE.md`, no `skills/`).
- **Never stop processes by name**: the tests use the existing `stop()` and relay sockets of the helpers.
- **Tests for logic changes**: each server change has a unit test and an end-to-end test next to the feature, where the conductor tests are.
- **Docs: current state only**: `docs/plans-dashboard.md` gets the new rule in its place, with no history.

## Endpoint access

No endpoint is added. `POST /api/conductor` keeps its path, body, answer and access.

## Contracts

- `conductor.json` and `conductorSettings()`: a new field `offAt` (ms since 1970, or null). `on: true` always has `offAt: null`.
- `GET /api/ledger` → `conductor` spreads `loadConductor()`, so it also shows `offAt`. The page does not read it.
- The answer of `POST /api/conductor` lists its fields by name and does not change.

## Reference implementation

- Closest existing pattern: the pure time rule `heldDue()` in `apps/dashboard/features/conductor/conductor.mjs`, called with `now` by `leadFlushOne()` in `apps/dashboard/features/conductor/routes.mjs`.
- Files read for it: `apps/dashboard/features/conductor/routes.mjs` (the delivery part and the routes), `conductor-conductor-delivery-a.test.mjs`, `conductor-conductor-delivery-b.test.mjs`, `apps/dashboard/features/chat/chat-session.mjs`.
- Mirror: `heldDue(h, ch, now, …)` → `offKeeps(s, now)`; the `gen` field of `conductorSettings()` → `offAt`.
- Deviations: None.

## Affected files

- `apps/dashboard/features/conductor/conductor.mjs` — modified: the constant OFF_KEEP_MS, the field offAt in conductorSettings, the new helper offKeeps
- `apps/dashboard/features/conductor/routes.mjs` — modified: the switch route saves offAt, the off branch of the delivery keeps the files for a short off
- `apps/dashboard/features/conductor/conductor-pure-conductor.test.mjs` — modified: unit tests of offAt and offKeeps
- `apps/dashboard/features/conductor/routes-conductor.test.mjs` — modified: unit tests of the delivery with the switch off
- `apps/dashboard/features/conductor/conductor-helpers.mjs` — modified: the fail-next marker of the fake claude can hold a count
- `apps/dashboard/features/conductor/conductor-conductor-delivery-a.test.mjs` — modified: a tick during the off, and an old offAt in the stop test
- `apps/dashboard/features/conductor/conductor-conductor-delivery-b.test.mjs` — modified: the notes test has no time window
- `apps/dashboard/features/conductor/conductor-conductor-restarts.test.mjs` — modified: the end of a pause delivers the events that waited
- `docs/plans-dashboard.md` — modified: the conductor section and the ledger field list
- `changelog.d/20261225-conductor-off-on-keeps-events.yaml` — new: the release note

## Wiring & registration

No new wiring — no route, module or context key. `offKeeps` is a new export of `conductor.mjs`; `routes.mjs` already imports from that file, so the name is added to that import. The pure test imports it from `./conductor.mjs`, as it does for `heldDue`.

## Breaking changes

None. Consumers of `conductorSettings()` (through `loadConductor()`) read single fields: `server.mjs`, `watcher-notify.mjs`, `pr/routes.mjs`, `shadow-run.mjs`, `checklist/routes.mjs` and, after PR #509, `global-chat/routes.mjs`. Two exact comparisons in `conductor-pure-conductor.test.mjs` ("conductorSettings: defaults, kept values and bad values") need `offAt: null`.

## Steps

1. In `apps/dashboard/features/conductor/conductor.mjs`, add `export const OFF_KEEP_MS = 60000;` with a doc comment next to `FAILS_TO_PAUSE`. In `conductorSettings()`, add `offAt: r.on !== true && Number.isFinite(r.offAt) ? r.offAt : null` and name it in the doc comment.
2. In the same file, after `conductorSettings()`, add `export function offKeeps(s, now)`: true when `s.on` is false, `s.offAt` is a finite number and `now - s.offAt` is from 0 to below `OFF_KEEP_MS`. The doc comment says why (a short off and on ends a pause and must not lose events) and gives one example.
3. In `conductor-pure-conductor.test.mjs`, add `offAt: null` to the two exact comparisons and add the unit tests of `offAt` and `offKeeps()` (see Tests).
4. In `apps/dashboard/features/conductor/routes.mjs`, `POST /api/conductor`: where `on` changes, also set `s.offAt = b.on ? null : Date.now()`. A post that does not change `on` keeps `offAt`.
5. In `conductorDeliverOnce()`, as the first line of the `if (!s.on)` branch, before `fence()`: `if (offKeeps(s, Date.now())) return;`. Nothing is sent, deleted or cleared then: `ch.carrying` stays, and its result acks nothing because the `gen` changed (`conductorAck()`), so the batch stays in the sending file and goes out again after the switch is on. This is also so when that turn ended well: the conductor then gets the batch a second time, which D5 (at least once) allows. Update the comment of the branch and the doc comment of `conductorDeliver()`. Import `offKeeps`.
6. In `routes-conductor.test.mjs`, let `fakeCtx()` take the projects (default none) for both `allProjects` functions. The delivery tests also set, before `conductorRoutes(ctx)`, stubs for `json`, `chatContextRefresh`, `savedModeModel` and `chatMessage` (every other key of `fakeCtx()` throws), a `loadChat` and `saveChat` that keep the state, and a fake chat with `key`, `proj`, `busy`, `closing`, `waits`, `bg`, `lastLineAt` and `carrying`. Then add the delivery tests (see Tests).
7. In `conductor-helpers.mjs`, `FAKE_CLAUDE` → `endTurn()`: read the text of `fail-next` as a count (empty text → 1). Above 1, write the count minus 1; else remove the file. Update the marker list in the comment.
8. In `conductor-conductor-delivery-a.test.mjs`, "the switch off and on during a carried batch": ask for one `tick()` between `w.on(false)` and `w.on(true)`. This makes the failed order happen in each run.
9. In the same file, "a Stop of a batch that the switch off dropped": after `w.on(false)`, write `conductor.json` again with an `offAt` of 2 × `OFF_KEEP_MS` ago (a temporary file and a rename, as the other tests do), so the off tick drops the batch. Get `OFF_KEEP_MS` from `./conductor.mjs`.
10. In `conductor-conductor-restarts.test.mjs`, "turning the switch off and on ends a pause": ask for one `tick()` between off and on, and wait until batch 29 (the event that waited during the pause) is delivered, before the merge of 30.
11. In `conductor-conductor-delivery-b.test.mjs`, "a notes turn that fails twice": after the first measure, wait with `until()` for `queued === 0 && sending === 0` (the result of batch 26 came, so it can no longer take the marker). Then write `ctx.txt` and `fail-next` with the text `2`. Remove the wait for `notesFails === 1` and the second marker. Keep all later checks. Update the comments.
12. Look for the same marker race in the other uses of `fail-next` and `limit-next` in `apps/dashboard/features/conductor/`: each must be written while no turn runs. At the time of this plan the others wait for `idle()` or for the counted failure first, so no change is expected; report the result.
13. In `docs/plans-dashboard.md`, "The conductor": add `offAt` to the Settings text (the time of the last off, written by the dashboard, null while on); change the last sentence of "The queue" to say that a switch that is off for less than 60 seconds keeps the queue and the sent batch, that a longer off deletes them at the next check (when the switch is on again before that check, they are kept), and that an event that comes while the switch is off goes only to `events.jsonl`; add to "The pause" that the waiting events are kept when the switch is off for less than 60 seconds. Add `offAt` to the `conductor` fields of `GET /api/ledger`.
14. Run `/changelog-entry` for `changelog.d/20261225-conductor-off-on-keeps-events.yaml` (kind `fixed`, audience `both`, scope `dashboard`). It says that the waiting events are kept, not the events that come during the off.

## Tests

### Unit tests

- `conductorSettings()`: `{ on: false, offAt: 5 }` keeps 5; `{ on: true, offAt: 5 }`, a string and a missing value give null.
- `offKeeps()`: true at 0 ms and at `OFF_KEEP_MS - 1`; false at `OFF_KEEP_MS`, with `on: true`, with `offAt: null` and with an `offAt` in the future.
- Delivery, short off (`routes-conductor.test.mjs`): one event in the queue and one in the sending file, a chat that carries the batch; off through the route handler, `conductorDeliver()`, on through the route handler. Both files are unchanged and `carrying` is still set. After the ack of the old result, the next `conductorDeliver()` sends one message with both events. With `stoppedByOwner: true` on the chat, the ack of the old result does not pause the next batch. Fails without step 5.
- Delivery, long off: `offAt` is `OFF_KEEP_MS` ago → both files are gone, `carrying` is null and `stoppedByOwner` is false. Fails when the off never deletes.
- Delivery, off with no `offAt` (an old file): both files are gone at once.
- The route: off writes `offAt`, a later post with only `maxRounds` keeps it, on writes null, and the answer has no `offAt`.

### End-to-end tests

- "the switch off and on during a carried batch", with the tick during the off: the batch goes out a second time. Fails in each run without step 5.
- "turning the switch off and on ends a pause", with the tick during the off: the event that waited during the pause is delivered. Fails in each run without step 5.
- "a Stop of a batch that the switch off dropped": the drop after a long off still works.
- "a notes turn that fails twice": the same end as before (a new session, one log line), with no time window.
- `POST /api/conductor` keeps its existing end-to-end tests for a bad group, bad values and another site (`conductor-conductor-restarts.test.mjs`, `conductor-board.test.mjs`).

### Harness constraints

The end-to-end tests cannot wait 60 seconds for a long off; they write an old `offAt`. The exact limit is in the unit tests of `offKeeps()`.

### AI output

None.

## Browser test

None — no page file changes, and the switch looks and works as before.

## How to verify

Run each test row in the background and wait for it with `node .claude/scripts/check-slot.mjs wait <its output file>`.

```bash
node .claude/scripts/check-slot.mjs one apps/dashboard/features/conductor/conductor-pure-conductor.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/conductor/routes-conductor.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/conductor/conductor-conductor-delivery-a.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/conductor/conductor-conductor-delivery-b.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/conductor/conductor-conductor-restarts.test.mjs
node .claude/scripts/changelog-validate.mjs --base origin/main
```
