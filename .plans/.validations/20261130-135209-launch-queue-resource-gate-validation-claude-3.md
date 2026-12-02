**Validation round:** 3

## Plan validation: 20261130-135209-launch-queue-resource-gate.md

**Verdict:** APPROVE WITH CHANGES

The round 2 edits mostly match the code. D3/step 8b (`noteStart()` before `runLauncher()` in `/api/resume` and before the `spawn()` in `launchGeneric()`), D8 (`loadLast() === gate.lastStartAt`), D9 (`startedAt` mark, `PENDING_MS`), D11/`itemAction()` (chat `busy` / `waits.size`), step 8 (keeps `startedNow` and `manualNew` for plan 100001 D4 (d)) and the new `watcher.test.mjs` cases all fit the real code and the real harness. Two blocking gaps are left. The batch test depends on the tie order of `at`. Step 19 misses texts in plan 130001 (one of them a test that can no longer pass) and one line in the conductor parent.

### Blocking issues

- [Edge cases / Tests] The batch test assumes launch order. The queue sorts by `at`, then project, then slug (step 3). Step 10 writes the 3 items of one `POST /api/launch` in one loop, so they often get the same millisecond `at`. A tie then sorts `one`, `three`, `two`. With cap 2, `one` and `three` start and `two` waits. The test expects `one` and `two` to start and `three` to show `position: 1`, `reason: 'runs 2/2'`. So the test fails, or it passes only when the clock ticks between writes. It is also a product defect: a ticked batch does not start in the order the owner sent. — plan step 3 (`sorted by at, then project, then slug`), step 10 (loop of `writeItem()`), Tests "A batch goes in line…"; harness `PIPE_SCRIPT` writes nothing, so nothing else changes the order — Fix: make `at` strictly increasing for each item this server writes (for example `max(Date.now(), lastAt + 1)` kept in a module variable, written as ISO). Or add a `seq` tie-breaker. Then add a `queueOrder()` unit case with equal `at` values that keeps the given order (or name the rule). Keep the batch test as written.
- [Breaking changes / Scope] Step 19 does not update all the texts it says it updates. The Breaking changes section says plan 130001 has "two mentions", but it has more, and one of them is a test spec that fails under the new gate:
  - `.plans/20261130-130001-conductor-lead-chats.md:36` "(4-run limit, live run, …" has no "the", so the rule "each 'the 4-run limit'" does not match it.
  - `.plans/20261130-130001-conductor-lead-chats.md:218` "**The 4-run limit holds a go plan**: four plans run (fresh `running` reports); a go plan does not start at 2 ticks". It has a capital "The". With the global cap 6, four running plans do not hold, so a literal implementation of 130001 writes a failing test.
  - `.plans/20261130-130001-conductor-lead-chats.md:29` "Q6 (at most 4 runs per project)" is a context line.
  - `.plans/20261129-172836-conductor-parent.md:30` "Launch, `Waits for:` and the 4-run limit do not change." Step 19 edits only line 28 of that file.
  
  — Fix: in step 19, list each line by its text. 130001 line 12 and line 36 → "the launch gate". Line 218 → "**The launch gate holds a go plan**: `setCap(4)` and four plans run (fresh `running` reports) …", or tell 130001 to use the cap helper of this plan. Line 29 → add "(replaced by the launch gate, plan 135209)". Conductor parent line 30 → "the launch gate". Fix the Breaking changes bullet for 130001 to match.

### Non-blocking concerns

- [References] `crypto.randomBytes(8)` (D7) is not available as written. `server.mjs:32` imports only `{ createHash } from 'node:crypto'`. — Step 4 should add `randomBytes` to that import.
- [Steps] Step 8 wraps the per-plan part of the step 6 loop in `await withStartLock(async () => { … })`. The `continue` lines inside (`server.mjs:2864-2883`) become `return`, and "stop the loop" needs a value that the closure returns (for example `'next' | 'stop'`). Also, the comment at `server.mjs:2859` ("at most WATCH_LIMIT runs") must change too, or the `git grep -c WATCH_LIMIT` check fails. — Say both in step 8.
- [Breaking changes] Two more consumers of `p.launch` see the new `queued` state, and neither is listed:
  - `canAutoLaunch()` needs `plan.launch == null` (`watch.mjs:113`), so a met `Waits for` plan that is also in line is never started by the watcher. It waits for the line. This is fine, but list it and mention it in D10.
  - Watcher step 4 marks a pending auto-start as failed only when `!p.launch` (`server.mjs:2821`). A plan in line never gets "no run started" while it is in line.
- [Edge cases / D8] The `'start'` block re-reads the item, `launch-last.json`, `launches` and the plan file, but not the plan's status. The `status` it uses comes from `listPlans()`, which runs before the awaits of the other projects. The watcher re-reads `loadMeta()` in its no-await block (`server.mjs:2874`). — Mirror it: return when `loadMeta(proj)[slug]?.status` is `parked` or `proposed`.
- [Edge cases / D7] Step 4 does not say what `writeItem()` does with an existing `startedAt`. If a re-launch (second tab, a future `dash launch`) drops `startedAt` from a crash-marked item, the D9 guard is bypassed and the plan can start twice. — Say "keeps `startedAt`".
- [Goal vs D3] The Goal says a batch of 20 does not start at once. But in the `launchbtn` handler (`page/app.js:3509-3513`), a batch of generic-launcher plans calls `/api/launch-generic` once per plan, and D3 starts each at once. A batch of 20 in a non-pipeline project still loads the machine. — State this limit in the Goal and the docs section, or queue generic launches too.
- [Edge cases] Silent drops. An item is removed with no event, chip or notice when its project leaves the registry (for example a rename in ⚙ Settings, which saves the registry through `/api/registry`), when the plan is parked, or when it gets a run. — At least log one line with `redact()`. Consider setting a `launches` entry `{ state: 'failed', output: 'removed from line: <why>' }`, so the row shows "⚠ didn't start".
- [Tests] `conductor.test.mjs:376` starts servers with the watcher on and without `DASH_LOAD_FILE`. That file has no auto-start today, but plan 130001's go-record tests will use that harness, and the real `os.loadavg()` during a parallel `npm test` can close the gate there. — Note in Breaking changes for 130001 that its harness needs `DASH_LOAD_FILE`.
- [Changelog] `audience: internal` is allowed. But the change is visible to the owner (chips, Settings field), and other page features used `both` (`changelog.d/20261129-project-picker.yaml`). — Optional.

### Edge cases the plan should address

- Equal `at` for items of one batch: the start order must follow the request order (blocking item 1).
- A project is renamed or removed in ⚙ Settings while its plans are in line: today the items are deleted silently.
- A re-launch of a plan whose item has a crash `startedAt` mark: the mark must stay.
- The owner parks a plan during the awaits of a queue check: the start must not happen.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (except the missing `randomBytes` import)
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done): 130001 lines 29/36/218 and conductor parent line 30 are missed; `canAutoLaunch()` and step 4 `!p.launch` are not listed
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently (Q6 is changed by owner decision 1A)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (local-only app; 400 and 403 cases present)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected: the batch test depends on the tie order
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail (`memory_pressure -Q` prints "System-wide memory free percentage: 70%" here; `changelog-validate.mjs` exists)

```
Update the plan at .plans/20261130-135209-launch-queue-resource-gate.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Keep the request order in the line. Plan step 10 writes the items of one POST /api/launch in one loop, so they can get the same millisecond `at`, and step 3 then sorts the tie by slug ("one", "three", "two"), which breaks the test "A batch goes in line and starts one by one". Make `at` strictly increasing per item in writeItem() (for example max(Date.now(), lastAt + 1) in a module variable) or add a `seq` tie-breaker. Add a queueOrder() unit case for equal `at`. (evidence: plan steps 3 and 10; Tests "A batch goes in line…")
2. Step 19 and the Breaking changes bullet for plan 130001: list each line by its text. .plans/20261130-130001-conductor-lead-chats.md line 12 "the 4-run limit" and line 36 "(4-run limit, live run" → "the launch gate"; line 218 test "**The 4-run limit holds a go plan**: four plans run…" → "**The launch gate holds a go plan**: setCap(4) and four plans run…" (with cap 6, four runs do not hold, so the test as written fails); line 29 "Q6 (at most 4 runs per project)" → add "(replaced by the launch gate, plan 135209)". Also .plans/20261129-172836-conductor-parent.md line 30 "Launch, `Waits for:` and the 4-run limit do not change." → "the launch gate". (evidence: .plans/20261130-130001-conductor-lead-chats.md:12,29,36,218; .plans/20261129-172836-conductor-parent.md:30)

SHOULD FIX:
1. Step 4: add `randomBytes` to the `node:crypto` import (today only createHash). (evidence: apps/dashboard/server.mjs:32)
2. Step 8: say that the `continue` lines inside the withStartLock closure become returns, with a returned value that stops the loop; and change the comment "6. auto-starts, at most WATCH_LIMIT runs at the same time", or the git grep check fails. (evidence: apps/dashboard/server.mjs:2859-2890)
3. Breaking changes: list canAutoLaunch() `plan.launch == null` (a met Waits-for plan in line waits for the line; say so in D10) and watcher step 4 `!p.launch` (no "no run started" while in line). (evidence: apps/dashboard/watch.mjs:113; apps/dashboard/server.mjs:2821)
4. Step 6 'start' block: also return when loadMeta(proj)[slug]?.status is parked or proposed, as the watcher does. (evidence: apps/dashboard/server.mjs:2874)
5. Step 4 writeItem(): say it keeps an existing `startedAt`. Without that, a re-launch skips the D9 guard.
6. Goal and docs: say that a batch of generic-launcher plans (/api/launch-generic, one call per plan) is not queued and starts at once (D3). (evidence: apps/dashboard/page/app.js:3509-3513)
7. Log one line (redacted) when startFromLine() drops an item; consider a launches 'failed' entry "removed from line: <why>" so the row shows it.
8. Breaking changes for 130001: its go-record tests need DASH_LOAD_FILE in the conductor.test.mjs envFor, or the real CPU load can close the gate. (evidence: apps/dashboard/test/conductor.test.mjs:376)

ADD THESE EDGE CASES:
- Equal `at` for the items of one batch keeps the request order.
- A project renamed or removed in Settings while its plans are in line.
- A re-launch of an item that has a crash `startedAt` mark.
- The owner parks a plan during the awaits of a queue check.

Do not change anything the validation did not flag.
```
