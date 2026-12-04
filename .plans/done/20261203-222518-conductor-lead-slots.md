# Plan: Up to 3 lead chats per repo, and the conductor answers the questions that the sprint decides

- **Base**: main
- **Parent**: .plans/20261129-172836-conductor-parent.md

## Goal

Plan 3f of the conductor parent plan. It removes the last two places where the owner relays work by hand between chats.

1. **Up to 3 lead chats per repo** (owner decision 1A, 3 Dec 2026). Today each repo has one lead chat (plan 3b D6, `LEAD_SLUG = 'lead'`), and `leadSend()` refuses a busy one. On 3 Dec the owner ran 3 planning sessions in one repo at the same time (contracts child plans, the 4-Step revalidation, the plans for two tickets). With one lead chat the conductor would have run them one after the other, so it asked the owner to open the sessions by hand.
2. **The conductor answers the plan questions that the sprint decides** (owner decision 2A, 3 Dec 2026). On 3 Dec the owner carried 10 questions from planning sessions to the conductor and its answer back; the conductor answered each from the sprint brief, and the owner took every answer.

Example, end to end (made-up values):

1. The group `acme` has `acme-web`. Its sprint `spring` has the goal "8D and 4-Step from complaint to customer report, with little typing".
2. The conductor runs `dash send acme-web --new "Run /skill-1-plan for: #41 … --max-rounds 2"`. The answer is `sent to lead`. It runs `dash send acme-web --new "Run /skill-1-plan for: #42 …"` → `sent to lead-2`, and a third → `sent to lead-3`. A fourth `--new` gets `no free lead chat in acme-web: lead working, lead-2 working, lead-3 working`.
3. `lead-2` ends its turn with the plan `.plans/20261204-091000-close-hint.md` and one question under `## Questions for the owner`: "Show 'First confirm D6 …' (A) or only 'D6 …' (B) next to the grey Close button?" The conductor gets `- 09:40 acme-web lead-2 chat done: Plan saved … Questions: 1`.
4. The sprint goal decides it (the goal asks for little guessing: tell the user what to do). The conductor runs `dash send acme-web --lead 2 "Answer for .plans/20261204-091000-close-hint.md, question 1: A. Conductor decision, sprint spring: the sprint goal asks for little guessing, so the line says what to do."`.
5. `lead-2` moves the question to `## Decisions taken for the owner` as `- **Conductor (sprint spring):** A — the sprint goal asks for little guessing, so the line says what to do.`, and removes the question.
6. The conductor's next message to the owner has the line `Decided by me: #42 close hint — A (sprint goal)`. The owner sees the same bullet in the plan and in the go list before the run.

## Context

- Parent plan sections: Goal; "Decisions taken by the owner (2026-11-29)"; "Plans, in order" (this plan becomes 3f, after 3e). Built base: 3b (`.plans/done/20261130-130001-conductor-lead-chats.md`: D6 one lead chat per repo, D8 `dash send` refuses a busy lead, D9 the lead intro, D10 lead events, D16 the lead chips, D17 the question rules). Planned and validated: 3e (`.plans/20261203-205827-conductor-go.md`: the go, `dash push`, the intro refresh D17, `dash merge-parent`); it changes the same files (`conductor.mjs` `introText()`, `dash.mjs`, `server.mjs`), so the second PR to merge runs `/merge-parent` (shared files only; no code of this plan needs 3e).
- Decisions taken for this plan: 1A and 2A of the owner (3 Dec 2026, in the chat), as in the Goal.
- Open decisions this plan does not take: None. Not in scope: lead chats for sessions that the owner starts by hand; the PO channel (orchestrator phase 4); a status line in the validation logs (3b D18).

## Decisions taken for the owner

- **D1 — Three named slots: `lead`, `lead-2`, `lead-3`.** `conductor.mjs` exports `LEAD_SLUGS = ['lead', 'lead-2', 'lead-3']` (`LEAD_SLUG` stays as the first item) and `leadSlug(n)` (1–3 → the slug, else null). Each slot is a chat of the existing lead chat project (`leadChatProj()`), with its own state file `state/<project>/lead/ask/<slug>.json` (`chatFile()`), so the state of the first slot stays where it is. Reason: an existing lead chat keeps its session; no state moves.
- **D2 — `POST /api/lead/send` picks the slot.** The body gets `lead` (optional, one of `LEAD_SLUGS`, else 400 `bad lead`). With `lead`: that slot, as today (with `fresh: true` it starts a new session there). With `fresh: true` and no `lead`: the first slot in the order of `LEAD_SLUGS` that is free: no live chat, or a live chat that is not working (`busy`, a permission card, a background task); when none is free, `{ ok: false, output }` where `output` names each slot and why: `no free lead chat in <project>: lead working, lead-2 has an unread reply (dash lead <project> 2), lead-3 starting`; a slot with an unread reply is freed by `dash lead`, a working slot by its lead-reply event. With no `fresh` and no `lead`: slot `lead`, as today. The answer gets `lead: <slug>`. A slot is free for `--new` only when it is not reserved (below), its chat is missing or not working and not closing (`ch.closing`), and its last reply was read: `lastReply` is missing or has `readAt`. `readAt` is set by `GET /api/lead` only in the dashboard that owns the conductors (`ownsConductors()`; another dashboard answers but marks nothing), only on the reply it returns (the saved `lastReply.at` still equals the returned one), with no `await` between `loadChat()` and `saveChat()`, so a newer reply is never marked or overwritten. The same free test applies to `fresh: true` with an explicit `lead`: that slot must be free too (an unread reply answers `<slug> of <project> has a reply you did not read: run dash lead <project> <n> first`). With no `fresh`, `--lead <n>` sends into the open session (an answer), and only the reservation and the working check apply. The pick reserves the slot in an in-memory `Set` `leadSlotBusy` of `<project>/<slug>` (checked and added with no `await` between) and releases it in a `finally` after `chatMessage()` returns, also on a failed start; a reserved slot is not free and a request for it with `--lead` answers `<slug> of <project> is starting: try again`. A request with `--lead <n>` for a slot that is working answers `<slug> of <project> is working. Wait for its lead-reply event.` Reason: owner decision 1A; the default keeps today's callers working; `chatMessage()` can await a closing chat, so the check alone does not stop two requests from taking one slot; a reply that was not read is never overwritten by new work.
- **D3 — A read slot with an open question can be reused.** After the conductor read the reply (`dash lead`), a `--new` request can take that idle slot even when its plan still has a question. This loses nothing: the question is in the plan file, and the intro tells the conductor to name the plan file in each answer, so any lead chat can apply it; when the slot that wrote the plan is working, the conductor sends the answer to another free slot with `--new`. The intro also tells the conductor to send the open answers before new work. Reason: a slot "reserved for an answer" would block a slot for as long as the answer takes.
- **D4 — Lead events name their slot.** `lead-reply` and `lead-asks` get `lead: <slug>`. `eventLine()` shows `<project> lead chat …` for `lead` (as today) and `<project> lead-2 chat …` for the others. `leadFlushOne()` moves the pending events of every slot (it loops over `LEAD_SLUGS`). Reason: the conductor must know which chat to answer.
- **D5 — `GET /api/lead?project=<p>&lead=<slug>`** gives the state of one slot (default `lead`), with `lead` in the answer; a bad `lead` gives 400 `bad lead`. `dash lead <project> [1|2|3]` reads it (default 1). `dash send <project> [--new] [--lead <1-3>] <text>`: `--lead` and `--new` only right after the project, in any order; `sent to <slug>` is printed. Reason: the same commands, one more argument.
- **D6 — The checklist shows one chip per slot that has a state or a live chat.** `/api/ledger` `conductor.leads` gets one entry per such slot: `{ project, lead, live, busy, asks }` (slot `lead` always, as today; `lead-2`/`lead-3` only when their state file exists or their chat is live). Each chip shows `<project> <slug> <state>` (for example `acme-web lead-2 idle`) and its **Open** button carries `data-lead="<project>"` and `data-slot="<slug>"`; a button with no `data-slot` (the sprint **Open <project> lead** button of `sprintNextHtml()`) opens slot `lead`. `ckChat` becomes `{ project, slug }`, and the **Conductor** button (`data-lead=""`) sets it to null (the conductor chat), as today: `syncChat()` gets `{ key: 'lead:' + project + '/' + slug, lead: project, slug }`, the paint key of `renderChecklist()` uses `project + '/' + slug`, the line "… lead chat shows beside the checklist" names `<project> <slug>`, and the check that the shown chat still exists looks for the slot in `leads`. The chat header pill (`<project> lead` in the chat head) names the slot. A Needs-you-now row reads `<project> <slug> asks you`. `chatKind()` accepts a lead `slug` that is in `LEAD_SLUGS`. "Needs you now" shows each slot that asks for a permission. Reason: owner decision 1A ("one chip per lead chat").
- **D7 — The lead intro tells a lead about the other slots.** `leadIntroText()` gets `lead` (the slot) and adds: `You are the lead chat <slug> of <project>. Up to 2 other lead chats work in this repo at the same time: change only the plan files of your own request.` and: `When the conductor answers a question, it names the plan file: apply it there, also when you did not write that plan.` Reason: two leads must not edit one plan, and an answer can reach another slot (D3).
- **D8 — The conductor answers a question that the sprint decides (owner decision 2A).** The intro rule: for each bullet under `## Questions for the owner` in a lead's plan, first check whether an active sprint (goal, tickets, holds, cut rule), an earlier owner answer in the ledger notes, or the owner's request decides it. If yes, and the question is not about data loss, security or access, a breaking contract, production impact, or a fact that only the owner or the PO knows, answer it yourself: `dash send <project> --lead <n> "Answer for <plan file>, question <k>: <choice>. Conductor decision, <source>: <one-line reason>."`, add `dash note <group> "decided: <ticket> <question> — <choice> (<source>)"`, and list it in your next message to the owner under `Decided by me:`. Else put it into your owner message as today. Reason: owner decision 2A.
- **D9 — The lead writes a conductor answer as a marked decision.** The lead intro: an answer that says `Conductor decision` goes under `## Decisions taken for the owner` as `- **Conductor (<source>):** <choice> — <reason>.`, and its question bullet is removed. So `ownerDecisions()` shows it in the go list and in `dash launch` without a parser change, and the owner can tell it from the lead's own decisions. Reason: one section, one parser, a visible mark.
- **D12 — Slot 1 is `lead`.** The event text `<project> lead chat …` is slot 1 (`--lead 1`); the conductor intro says so. `leadIntro(proj, slug = 'lead')` and `leadIntroText({ …, lead = 'lead' })` default to slot 1, so plan 3e's intro refresh, which calls `leadIntro(proj)`, keeps working; when both plans are merged, the refresh passes the slot (the second plan to merge does it in its `/merge-parent`).
- **D13 — Delivery stays at least once.** The restart tests check that the relay's replay of a result adds no second event (the `lastResultKey` and `lastAskId` keys, per slot); a crash between the event write and the shortening of `pending` can still repeat an event, as 3b D10 says.
- **D10 — The intro bound.** The conductor intro grows by about 700 characters (an estimate; the test measures the result) and the lead intro by about 300. The `introText` test bound is the one of plan 3e (7,000) when 3e merged first, else it moves from 5,000 to 6,000 here; the second plan to merge sets the bound to the measured worst case plus 500. Reason: the batch room subtracts the real intro length.
- **D11 — No new limit for running chats.** Three lead chats of each repo can run at the same time; the launch gate counts runs, not chats. Reason: planning chats are short and the owner asked for 3; a machine-wide chat limit is a separate question.

## Hard rules

- **Restart after dashboard changes.** The plan changes `apps/dashboard/server.mjs` and `apps/dashboard/page/app.js`. The run works in a worktree and does not restart; its report lists under Open items: after the merge and `git pull` in the main checkout, run `pgrep -fl chat-relay.mjs`, then `npm run restart` only when the live chats run under the relay. Live lead chats survive: slot `lead` keeps its state file.
- **No npm dependencies.** `conductor.mjs` stays import-free; `dash.mjs` uses `fetch` and Node built-ins. `package.json` does not change.
- **Public repo: no private data.** Tests and docs use made-up groups and repos (`acme`, `acme-web`, `cd-*`); the example uses a made-up sprint `spring` with no client facts.
- **Global rules affect every project.** The root `CLAUDE.md` and `skills/` are not touched.
- **Never stop processes by name.** The tests use the existing harness of `conductor.test.mjs` (servers stopped by their child handle, relays ended through their sockets).
- **Tests for logic changes.** New cases in `apps/dashboard/test/conductor.test.mjs` (helpers, slots, routes, events, `dash`) and `apps/dashboard/test/dashboard.test.mjs` (the checklist chips). `npm test` runs them.
- **Docs: current state only.** `docs/plans-dashboard.md` "The conductor" (lead chats, `dash send`, `dash lead`, the question rule); ASD-STE100, one line per paragraph.

## Endpoint access

| Endpoint | Method | Access |
| --- | --- | --- |
| `/api/lead/send` (changed: `lead`) | POST | Unchanged: local only, cross-site check, no sign-in, no rate limit; refused on a dashboard that does not own the conductors (3b D14). |
| `/api/lead` (changed: `lead`) | GET | Unchanged. |
| `/api/chat*` with `lead=<project>&slug=<lead|lead-2|lead-3>` | GET, POST | Unchanged access; `chatKind()` accepts the two new slugs. |
| `/api/ledger` (changed answer) | GET | Unchanged. |

## Contracts

The project has no shared contract source. Changed shapes:

- `POST /api/lead/send` body: adds `lead?: 'lead' | 'lead-2' | 'lead-3'`; answer adds `lead`. Consumer: `dash.mjs` `send`.
- `GET /api/lead`: query adds `lead`; answer adds `lead`. Consumer: `dash.mjs` `lead`.
- Events `lead-reply`, `lead-asks`: add `lead`. Consumers: `eventLine()`, the conductor batch, `dash events`.
- `/api/ledger` `conductor.leads[]`: adds `lead`; can hold up to 3 entries per project. Consumers: `dash.mjs` `ledger`, `page/app.js` `checklistHtml()`, `renderChecklist()`.

## Reference implementation

- Closest existing pattern: the one-slot lead chat of plan 3b.
- Files read end to end: `apps/dashboard/conductor.mjs` (`LEAD_SLUG`, `eventLine()`, `introText()`, `leadIntroText()`); in `server.mjs`: `leadChatProj()`, `chatKind()`, `leadSend()`, `leadState()`, `leadPendingAdd()`, `leadFlushOne()`, `leadFlush()`, `leadIntro()`, the lead parts of `chatOnLine()` (the `lead-asks` and `lead-reply` blocks), the lead intro block of `chatMessage()`, the `leads` list of `conductorState()`, the `/api/lead` GET route, `chatFile()`; `dash.mjs` `send`, `lead`, `ledger`; `page/app.js` `chatWho()`, `checklistHtml()` (lead chips, Needs you now), `renderChecklist()` (`ckChat`, `syncChat()`, `[data-lead]`).
- Mirror: one `LEAD_SLUG` → `LEAD_SLUGS`; `leadSend(b)` → the same function with a slot pick; `leadState(name)` → `leadState(name, slug)`; `leadFlushOne(lp)` → a loop over slots; `ckChat` string → `{ project, slug }`.
- Deviations: None — the slots reuse the lead chat project, its folders and its events.

## Affected files

- `apps/dashboard/conductor.mjs` — modified: `LEAD_SLUGS`, `leadSlug()`, `eventLine()` slot names, `introText()` (slots, `--lead`, the question rule D8), `leadIntroText()` (`lead`, D7, D9).
- `apps/dashboard/server.mjs` — modified: `chatKind()`, `leadSend()`, `leadState()`, `leadFlushOne()`, the `lead` field of the lead events in `chatOnLine()`, `leadIntro()` with the slot, `conductorState()` `leads`, the `/api/lead` GET route.
- `apps/dashboard/dash.mjs` — modified: `send` (`--lead`), `lead` (slot), `ledger` (slot names), the usage lines.
- `apps/dashboard/page/app.js` — modified: lead chips with `data-slot` in `checklistHtml()`, the sprint **Open <project> lead** button of `sprintNextHtml()` (default slot), `ckChat` as `{ project, slug }` in `renderChecklist()` (paint key, `syncChat()` key, the exists-check, the "shows beside the checklist" line), the chat header pill of a lead chat, Needs you now rows per slot.
- `apps/dashboard/test/conductor.test.mjs` — modified: unit and route tests below.
- `apps/dashboard/test/dashboard.test.mjs` — modified: `checklistHtml()` chips per slot.
- `docs/plans-dashboard.md` — modified: "The conductor" (lead chats, the `dash` table rows of `send` and `lead`, the question rule).
- `.plans/20261129-172836-conductor-parent.md` — modified: item 3f in "Plans, in order".
- `docs/roadmap.md` — modified: the orchestrator line names plan 3f.
- `changelog.d/20261203-conductor-lead-slots.yaml` — new: the release note.

## Wiring & registration

| Thing | Declared in | Exported by | Imported by the consumer | Registration points |
| --- | --- | --- | --- | --- |
| `LEAD_SLUGS`, `leadSlug` | `conductor.mjs` | `export const` / `export function` | `server.mjs` (its `conductor.mjs` import line, next to `LEAD_SLUG`), `dash.mjs` | none |
| `lead` body/query field | `server.mjs` routes `/api/lead/send`, `/api/lead` | — | `dash.mjs` `call()` | the existing routes |
| `data-slot` | `page/app.js` `checklistHtml()` | — | `renderChecklist()` `[data-lead]` handler | none |

## Breaking changes

- `leadSend()`: with `fresh: true` and no `lead`, a busy first slot no longer refuses: the request goes to the next free slot. Consumers: `dash send --new`. The 3b busy-lead test sends with no `--new`, so it does not change. The 3b test "dash send starts the lead chat in the repo root …; --new starts a new session" changes: its `--new` after an unread first reply now goes to `lead-2`; the test runs `dash lead` first to keep its check of a new session in `lead`, and gets one more case for `lead-2`. The route test that compares the whole `/api/lead` answer gets the `lead` field. The page text for slot `lead` changes: "lead chat asks you" becomes "<project> lead asks you", and the chip text becomes `<project> lead <state>`; their `dashboard.test.mjs` assertions change. Existing tests that change (step 11): the `dash send` tests that expect the output `sent` (now `sent to lead`), the test that compares the lead intro built with no slot (now with the default slot), and in `dashboard.test.mjs` the checklist harness and the lead button and key assertions.
- `eventLine()` of `lead-reply`/`lead-asks`: unchanged text for slot `lead`; new text for the others. Consumers: the conductor batch, `dash events`, the `eventLine` tests.
- `/api/ledger` `conductor.leads[]`: more entries per project, a new `lead` field. Consumers: `dash ledger`, the checklist page (both changed here).
- `leadIntroText()`: a new `lead` argument and new lines. Consumers: `leadIntro()` in `server.mjs`, its tests.

## Steps

1. In `conductor.mjs`, add `LEAD_SLUGS` and `leadSlug(n)` with doc comments; keep `LEAD_SLUG`.
2. In `conductor.mjs` `eventLine()`, show the slot name for `lead-reply` and `lead-asks` when `lead` is set and is not `lead` (D4).
3. In `conductor.mjs` `leadIntroText()`, add the `lead` argument and the lines of D7 and D9; update its doc comment.
4. In `conductor.mjs` `introText()`, change the `send` line (`--new` picks a free lead chat, `--lead <1-3>` sends to one), the `lead` line (`lead <project> [2|3]`), and add the question rule of D8, the "name the plan file in each answer, answer before new work" rule of D3, the "run dash lead after each lead-reply: a slot is reused only after its reply was read" rule of D2, and "lead chat in an event is slot 1" (D12); update the doc comment.
5. In `server.mjs`, import `LEAD_SLUGS`; change `chatKind()` to accept a lead slug in `LEAD_SLUGS`; change `leadIntro(proj)` to `leadIntro(proj, slug)` and its caller in `chatMessage()` to pass the slot.
6. In `server.mjs` `chatOnLine()`, add `lead: slug` to the `lead-asks` and `lead-reply` events; in `leadFlushOne()`, loop over `LEAD_SLUGS`: a slot with no pending events is skipped (the loop goes on; today's early `return` becomes a `continue`), each slot's `pending` is read and shortened by itself, and an error in one slot is logged and the loop goes on to the next.
7. In `server.mjs` `leadSend()`, add the slot pick of D2: the `lead` field, the `leadSlotBusy` reservation (released in a `finally`), the free-slot test (not reserved, not working, not closing, last reply read), the "no free lead chat" (with each slot's reason), "is starting", "is working" and "unread reply" texts, the same free test for an explicit `lead` with `fresh`, `lead` in the answer.
8. In `server.mjs`, change `leadState(name)` to `leadState(name, slug)` and the `/api/lead` GET route to read `lead` (400 `bad lead`); when the answer has a `lastReply` and this dashboard owns the conductors, save `readAt` on that reply only (same `at`, no `await` between load and save, D2); change the `leads` list of `conductorState()` to one entry per slot of D6.
9. In `dash.mjs`, add `--lead <1-3>` to `send`, the slot argument to `lead`, the slot name to the `lead` lines of `ledger`, and the usage lines.
10. In `page/app.js`: in `checklistHtml()`, one chip per `leads` entry with `data-lead` and `data-slot` and the labels of D6, and one Needs-you-now row per slot that asks; in `renderChecklist()`, `ckChat` as `{ project, slug }` (the `[data-lead]` handler takes `data-slot`, default `lead`), the paint key, the exists-check, `syncChat()` and the "shows beside the checklist" line; in the chat head, the lead pill names the slot. `sprintNextHtml()` stays as it is (its button opens slot `lead` by the default).
11. In `conductor.test.mjs`, add the tests of the Tests section and change the existing tests named in Breaking changes.
12. In `dashboard.test.mjs`, add the `checklistHtml()` test of two slots and the sprint-button default, and change the checklist harness and the lead button and key assertions named in Breaking changes.
13. In `docs/plans-dashboard.md` "The conductor": the **Lead chats** bullet (3 slots, `--new`, `--lead`, the chips), the rows of `send` and `lead` in the `dash` table, and a **Questions the sprint decides** bullet (D8, D9).
14. In `.plans/20261129-172836-conductor-parent.md` "Plans, in order", add `3f — Lead slots and sprint answers` with this file as a sub-item of item 3c (after 3c-2), record the owner decisions 1A and 2A in a new line "Decisions taken by the owner (2026-12-03)" below the 2026-11-29 list, and change the Goal line "one lead chat per repo" to "up to 3 lead chats per repo"; in `docs/roadmap.md`, add "its plan 3f (`.plans/20261203-222518-conductor-lead-slots.md`) is planned" to the orchestrator line.
15. Add the release note with `/changelog-entry` (`changelog.d/20261203-conductor-lead-slots.yaml`).

## Tests

### Unit tests

- `leadSlug()`: 1 → `lead`, 2 → `lead-2`, 3 → `lead-3`, 0/4/`'x'` → null. Fails without step 1.
- `eventLine()`: a `lead-reply` with `lead: 'lead-2'` shows `acme-web lead-2 chat done`; with `lead: 'lead'` or no `lead` the text is today's. Fails without step 2.
- `leadIntroText({ project, group, lead: 'lead-2', repos })` holds `lead chat lead-2`, `change only the plan files of your own request`, `Conductor decision`, `**Conductor (`. Fails without step 3.
- `introText()` holds `--lead <1-3>`, `Answer for <plan file>`, `Decided by me:`, the not-to-decide list (`data loss`, `security`, `breaking contract`, `production`, `only the owner or the PO`), and stays below the bound of D10. Fails without step 4.

### End-to-end tests

In `conductor.test.mjs` (stub claude, the test dashboard owns the conductors). The stub claude keeps its control files per working folder, and all slots run in the repo root: each test waits for one slot's message in the stub log before it sends to the next slot, checks the events of one slot at a time, and gives the test helper that reads a lead chat (`leadOf()`) a slot argument.

- **Three slots**: with a stub claude that stays busy, three `dash send cd-web --new "…"` print `sent to lead`, `sent to lead-2`, `sent to lead-3`; each slot's chat runs in the repo root and got the lead intro with its own slot name; a fourth prints `no free lead chat in cd-web: lead working, lead-2 working, lead-3 working` and exits 1. Fails without step 7.
- **An unread reply blocks reuse**: `lead` ends a turn; before `dash lead cd-web 1`, a `--new` goes to `lead-2`; after `dash lead cd-web 1`, the next `--new` goes to `lead` again. Fails without the `readAt` rule of step 7–8.
- **A closing slot is not free**: a new stub marker delays the stub's exit after a kill; while slot `lead` closes (`ch.closing`), `--new` goes to `lead-2`, and `--lead 1` answers `lead of cd-web is starting: try again` (its reservation is held while `chatMessage()` waits for the exit). Fails without the reservation and the closing check.
- **An explicit fresh slot with an unread reply**: `dash send cd-web --new --lead 1 …` after an unread reply of `lead` answers `lead of cd-web has a reply you did not read …`; after `dash lead cd-web 1` it starts a new session.
- **No free slot names the reasons**: with `lead` working, `lead-2` unread and `lead-3` working, `--new` prints `no free lead chat in cd-web: lead working, lead-2 has an unread reply (dash lead cd-web 2), lead-3 working`.
- **Read mark owner**: `GET /api/lead` on a second dashboard with the same HOME returns the reply and saves no `readAt`; on the owner it saves `readAt` only for the returned `at`.
- **A later slot flushes alone**: with no pending events in `lead` and one in `lead-3`, the next watcher tick adds the `lead-3` event.
- **`--lead`**: `dash send cd-web --lead 2 "Answer …"` goes to the session of `lead-2` (no new session); `--lead 4` exits 2; `POST /api/lead/send` with `lead: 'x'` → 400 `bad lead`.
- **Events per slot**: a `lead-2` turn that ends gives one `lead-reply` event with `lead: 'lead-2'` in `events.jsonl` and in the conductor batch; a permission card in `lead-3` gives one `lead-asks` with `lead: 'lead-3'`; a restart adds no second event from the relay's replay of the result (the 3b restart tests, run for slot `lead-2`; delivery stays at least once, D13). Fails without step 6.
- **`dash lead cd-web 2`** prints the `lead-2` state and its last reply, `dash lead cd-web 1` and `dash lead cd-web` print slot `lead`; `/api/lead?lead=lead-9` → 400.
- **Ledger**: `/api/ledger` `conductor.leads` lists `lead`, and `lead-2` only after it ran; each with `busy`/`asks`. Fails without step 8.
- **Old state**: a lead state file of slot `lead` written before this plan (no `lead` field in its pending events) still flushes its events, which show as `lead chat` (today's text).
- **Cross-site and second dashboard**: the existing route checks of 3b, run with `lead: 'lead-2'`.

In `dashboard.test.mjs`:

- `checklistHtml()` with `leads` `[{ project: 'acme-web', lead: 'lead' …}, { project: 'acme-web', lead: 'lead-2', asks: true … }]` gives two chips, each with `data-slot`, and a Needs-you-now row `acme-web lead-2 asks you`; and in the `renderChecklist` harness of `dashboard.test.mjs` (its fake lead entries get a `lead` field): a sprint **Open acme-web lead** button with no `data-slot` opens slot `lead`, and the **Conductor** button returns to the conductor chat. Fails without step 10.

### Harness constraints

- Whether the real conductor picks the right questions to answer (D8) is model behavior; the tests check the intro text and the routes. It stays unverified until the owner sees one real `Decided by me:` line after the merge.
- The checklist's click on a slot chip that opens its chat beside the checklist is a browser action; the page test checks the HTML and the `ckChat` value, the browser test below checks the click.

### AI output

None — no line is about text an AI writes; the intros are fixed text.

## Browser test

- Routes: `/?checklist=<group>` of a test dashboard with a group of one repo.
- Siblings: the conductor chat beside the checklist (the **Conductor** button returns to it).
- Same in every place: None.
- Widths: 1440 px (chips and the chat beside the checklist) and 390 px with touch (no chat; the chips' Open buttons are hidden, as today).
- Account and data: no account; a test dashboard with `DASH_PORT` on a free port, a made-up group `acme` with `acme-web`, and two lead slots that ran (a stub claude).
- What to check, on the test dashboard alone: the checklist shows a chip `acme-web lead idle` and a chip `acme-web lead-2 idle`; **Open** on `lead-2` shows the `lead-2` chat beside the checklist with the pill `acme-web lead-2`; **Conductor** returns to the conductor chat; the sprint **Open acme-web lead** button shows slot `lead`.

## How to verify

```bash
node --test apps/dashboard/test/conductor.test.mjs
node --test apps/dashboard/test/dashboard.test.mjs
npm test
node .claude/scripts/changelog-validate.mjs --base origin/main
grep -n "LEAD_SLUGS" apps/dashboard/conductor.mjs
grep -n "bad lead" apps/dashboard/server.mjs
```
