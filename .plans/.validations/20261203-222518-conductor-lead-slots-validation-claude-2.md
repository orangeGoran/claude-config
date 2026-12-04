**Validation round:** 2

## Plan validation: 20261203-222518-conductor-lead-slots.md

**Verdict:** APPROVE WITH CHANGES

Most round 1 fixes are correct and agree with each other. D2 (reservation, closing, readAt), D3, D6, D12, D13 and steps 4, 7, 8, 10, 12 and 14 match the code. Two defects in the new `readAt` rule remain: an existing 3b test breaks and Breaking changes does not list it, and the "all 3 … working" refusal can make the conductor wait for nothing. One new test cannot be built as written. The plan holds no real client or person names (it uses `acme`, `acme-web`, `cd-*` and the sprint `spring`).

### Blocking issues

- [Breaking changes / D2 readAt] The `readAt` rule changes what `dash send --new` does on an idle slot `lead`, and an existing test breaks. Breaking changes does not list either. — `apps/dashboard/test/conductor.test.mjs:1466-1497`: after the first turn of `lead` ends (`await l.idle()`), the test runs `dash send <api> --new next` with no `dash lead` before it. It expects `l.starts().length === 2` for the `lead` folder and `ses-2` in the `lead` state. Under D2, `lastReply` (written by `server.mjs:5404-5411` with no `readAt`) is unread, so `--new` goes to `lead-2`. — The implementer meets a failing 3b test that the plan does not name. It can then "fix" D2 the wrong way (for example, set `readAt` on the send). — Fix: in Breaking changes, add "`--new` skips a slot whose last reply was not read (`dash lead`); before this plan, `--new` restarted slot `lead`". In step 11 and Breaking changes, name the test `e2e: dash send starts the lead chat in the repo root …` (`conductor.test.mjs:1466`): run `dash lead <api>` before its `--new`, or assert that the message goes to `lead-2`.
- [D2 texts / edge case] The refusal `all 3 lead chats of <project> are working. Wait for a lead-reply event.` is wrong when a slot is idle but its reply is unread. The lead-reply events of those slots already came, so a conductor that obeys the text waits for an event that never comes. — `server.mjs:5408` writes `lastReply` with no `readAt`. So the state of each existing slot `lead` written before this plan counts as unread. A conductor session that started before the merge keeps its old intro (`conductor.mjs:165`, "lead <project> — … Run it after each lead-reply event"), and until plan 3e (D17 intro refresh) is merged it never gets the new rule of step 4. On the first `--new` after the restart, slot `lead` is skipped. After two more requests, the conductor gets "all 3 … working" and stops. — Wrong behavior: the conductor waits, and the owner relays by hand again (the exact problem of the Goal). — Fix: when no slot is free, the text names each slot that is blocked only because its reply is unread, and the command that frees it. Example: `all 3 lead chats of acme-web are taken: lead-2 has a reply you did not read (run dash lead acme-web 2); lead and lead-3 are working.` Use the "working … wait for a lead-reply event" text only when every slot is really working or starting. Add an end-to-end test: 3 slots end their turns with no `dash lead`, so the 4th `--new` prints the `dash lead` hint. Optionally, also count a `lastReply` with no `readAt` that is older than the server start as read (the migration case).

### Non-blocking concerns

- [Breaking changes] `conductor.test.mjs:1684` uses `deepEqual` on the `/api/lead` body `{ project, live, busy, asks, lastReply }`. D5 adds `lead`, so this assertion fails. — Add it to the existing tests that change (step 11).
- [Tests / D2 reservation] The test "A slot that closes or starts is not free" cannot be built as written, and it cannot fail without the reservation. `chatMessage()` awaits only for a closing chat (`server.mjs:5538-5543`). Lead projects have `plansDir: …/no-plans` (`server.mjs:2115`), so `pipelineLive` is never awaited. `chatRestart()` deletes the chat with no `closing` flag (`server.mjs:5678`), so `ch.busy = true` (`server.mjs:5585`) is set with no `await` after the pick. Two simultaneous `fresh: true` POSTs never interleave, and the stub has no "delay its start" marker (`conductor.test.mjs:398-412`: `late-init` delays the session id, not `chatMessage()`). The only real window is a request with no `fresh` (`--lead n`) to a chat that is closing. — Rewrite the test: add a stub marker that delays the exit after a kill (for example `slow-exit`: ignore SIGTERM for 1.5 s), bring slot 1 into `closing` (the idle close), send `--lead 1` (it waits in `chatMessage()`), then send a second `--lead 1` (expect `lead of cd-web is starting: try again`) and a `--new` (expect `lead-2`). Add "Fails without the `leadSlotBusy` reservation of step 7". Name the new marker in the stub's marker comment.
- [D6 page] The **Conductor** button has `data-lead=""` (`page/app.js:7533`). The handler sets `ckChat = btn.dataset.lead || null` (`page/app.js:7694`). D6 says "a button with no `data-slot` opens slot `lead`". With an object `ckChat`, an implementer can build `{ project: '', slug: 'lead' }` for the Conductor button. — In D6 and step 10, say: an empty `data-lead` sets `ckChat` to null (the conductor chat). The existing harness checks this with `button('')` (`test/dashboard.test.mjs:5539`, `5568-5570`).
- [Tests / D6] The new page test puts the sprint-button check ("sets `ckChat` to `{ project: 'acme-web', slug: 'lead' }`") under `checklistHtml()`, but `checklistHtml()` does not set `ckChat`. The `[data-lead]` handler in `renderChecklist()` sets it (`page/app.js:7693-7698`). — Move that check to the `renderChecklist` harness test (`test/dashboard.test.mjs:5512`). Its fake ledger answer has `leads: [{ project: 'acme-api' }]` with no `lead` field (`test/dashboard.test.mjs:5552`). Add `lead: 'lead'` there, or make the exists-check treat a missing `lead` as `lead`. Say which one.
- [D6 labels] For slot `lead`, the Needs-you-now text changes from `acme-api lead chat asks you` (`page/app.js:7496`, asserted at `test/dashboard.test.mjs:5647`) to `acme-api lead asks you`. The chip text changes from `lead idle` (`page/app.js:7527`, asserted at `test/dashboard.test.mjs:5651-5656`) to `<project> lead idle` beside the project pill. — Name these assertions in Breaking changes. Say whether the chip repeats the project name next to `projPill()`, which already shows it.
- [D2 readAt write] `readAt` is saved by a GET in any dashboard, also one that does not own the conductors. This is a read-modify-write of the slot's state file. A second process can write back an older `lastReply` over a newer one that the owner dashboard wrote between the load and the save (`server.mjs:5404-5411`). — Set `readAt` only when the loaded `lastReply.at` is the one returned, with load and save next to each other (no `await`). Optionally, set it only in the dashboard that owns the conductors (`ownsConductors()`, as `leadSend()` does at `server.mjs:6160`).
- [Step 14] "Plans, in order" of the parent plan has items 1-5, with "Later — the coordinator" as 5 and no 3e item yet (`.plans/20261129-172836-conductor-parent.md:32-39`). The owner decisions header has the date 2026-11-29 (`:22`). — Say where 3f goes (after 3e, before "Later"). Write the 3 Dec decisions with their own date in the bullet.

### Edge cases the plan should address

- A slot `lead` whose state was written before this plan (a `lastReply` with no `readAt`): `--new` skips it until a `dash lead` (see blocking 2).
- A `--lead n` answer sent to an idle slot whose reply is still unread: the new reply replaces the unread one. Say that this is accepted (the conductor chose the slot), or refuse it with the `dash lead` hint.
- `dash lead` run by the conductor while the slot's next turn already ended: `readAt` must mark only the reply that the answer returned (compare `at`).

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done): `conductor.test.mjs:1466-1497`, `:1684`, the label assertions in `dashboard.test.mjs` are missing
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (local-only API; bad `lead` 400, cross-site and second dashboard checks are reused)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected (no real client or person names in the plan)
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected: the reservation test cannot fail as written
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail

```
Update the plan at .plans/20261203-222518-conductor-lead-slots.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In Breaking changes, add: "--new skips a slot whose last reply was not read (dash lead); before this plan, --new restarted slot lead". In Breaking changes and step 11, name the 3b test "e2e: dash send starts the lead chat in the repo root ..." and say how it changes: run dash lead <api> before its --new, or assert lead-2. (evidence: apps/dashboard/test/conductor.test.mjs:1466-1497, server.mjs:5404-5411)
2. In D2 and step 7, give the no-free-slot refusal a text that names each slot that is blocked only by an unread reply and the command that frees it (for example "lead-2 has a reply you did not read (run dash lead acme-web 2)"). Keep "working ... wait for a lead-reply event" only for slots that are really working or starting. Add an end-to-end test where 3 slots end their turns with no dash lead, and the 4th --new prints the dash lead hint. Say how a lastReply written before this plan (no readAt) counts. (evidence: server.mjs:5408, conductor.mjs:165; an old conductor session keeps its old intro until 3e's refresh)

SHOULD FIX:
1. Add the /api/lead deepEqual at conductor.test.mjs:1684 (the new lead field) to the existing tests that change. (evidence: apps/dashboard/test/conductor.test.mjs:1684)
2. Rewrite the test "A slot that closes or starts is not free". The only await window is a request with no fresh to a closing chat. Add a stub marker that delays the exit after a kill (for example slow-exit), bring slot 1 into closing, send --lead 1, then a second --lead 1 (expect "lead of cd-web is starting: try again") and a --new (expect lead-2). Add "Fails without the leadSlotBusy reservation of step 7". (evidence: server.mjs:5538-5543, 5585, 5678, 2115; conductor.test.mjs:398-412)
3. In D6 and step 10, say that an empty data-lead (the Conductor button) sets ckChat to null. (evidence: page/app.js:7533, 7694; test/dashboard.test.mjs:5539, 5568-5570)
4. Move the sprint-button ckChat check from the checklistHtml() test to the renderChecklist harness test. Give its fake leads a lead field, or make the exists-check treat a missing lead as 'lead'. (evidence: page/app.js:7693-7698; test/dashboard.test.mjs:5512, 5552)
5. Name the label assertions that change for slot lead: "lead chat asks you" becomes "<project> lead asks you", and the chip text changes. Say whether the chip repeats the project next to projPill(). (evidence: page/app.js:7496, 7527; test/dashboard.test.mjs:5647, 5651-5656)
6. Set readAt only for the reply that the GET returned (same at), with load and save next to each other and no await between them. Optionally, set it only in the dashboard that owns the conductors. (evidence: server.mjs:5404-5411, 6160)
7. In step 14, say where 3f goes in "Plans, in order" (after 3e, before "Later"), and date the 3 Dec decisions in their bullet. (evidence: .plans/20261129-172836-conductor-parent.md:22, 32-39)

ADD THESE EDGE CASES:
- A slot lead whose state was written before this plan (lastReply with no readAt).
- A --lead n answer to an idle slot whose reply is still unread (the new reply replaces it): accept it or refuse it with the dash lead hint.
- dash lead after the slot's next turn already ended: readAt marks only the reply that was returned.

Do not change anything the validation did not flag.
```
