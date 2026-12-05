**Validation round:** 1

## Plan validation: 20261203-222518-conductor-lead-slots.md

**Verdict:** APPROVE WITH CHANGES

TLDR: The design matches owner decisions 1A and 2A, and the server side checks out. The slot pick has no race on the `--new` path, `slug` is in scope in `chatOnLine()`, and relays reattach by `m.slug`. The plan misses page consumers of `ckChat` and `data-lead`, so a sprint "Open <project> lead" button and the "… lead chat shows beside the checklist" line would break. It also does not list five existing tests that its changes break, and it leaves a few behaviours open: the text and labels a slot shows, the refusal text for a busy `--lead`, and how `leadIntro` handles the 3e merge.

### Blocking issues

- [Breaking changes / Affected files] Two page consumers of `ckChat` and `data-lead` are not in the plan. After step 10 they break. — `apps/dashboard/page/app.js:7533` writes `esc(ckChat)` into "<x> lead chat shows beside the checklist". With `ckChat` as `{ project, slug }`, this prints `[object Object] lead chat shows …`. `apps/dashboard/page/app.js:7316` (`sprintNextHtml()`, "Open <project> lead") makes `data-lead` buttons with no `data-slot`. The `[data-lead]` handler (`app.js:7693-7698`) builds `ckChat` from the dataset, so without a default the slug is `undefined`. `syncChat()` then asks for `lead=<p>&slug=undefined`, and `chatKind()` answers 400 (`server.mjs:2124-2131`). Also `app.js:7668` builds the paint key from `(ckChat || '')`, which becomes the same `[object Object]` string for every slot. — Effect: the sprint "Next:" lead button opens nothing, the Conductor box shows wrong text, and the paint key cannot tell slots apart. — Fix: in step 10 and Affected files, name `sprintNextHtml()` (`data-lead` with no `data-slot` → slot `lead`), the line at 7533 (show `<project> <slug>`), and the key at 7668 (use `project + '/' + slug`). In the `[data-lead]` handler, default `data-slot` to `LEAD_SLUG`/`'lead'`.

### Non-blocking concerns

- [Breaking changes] Existing tests that the plan breaks are not listed. In `apps/dashboard/test/conductor.test.mjs:1474,1486,1491`, `assert.equal(r.stdout.trim(), 'sent')` fails when D5 prints `sent to <slug>`. `conductor.test.mjs:1468,1484,1495` compare the received intro with `leadIntroText({ project, group })` (no `lead`), so D7's slot line breaks the deepEqual. In `apps/dashboard/test/dashboard.test.mjs:5648,5652`, the regexes match `data-lead="acme-api">Open</button>` and `…data-lead="acme-web" title=…`, and `data-slot` breaks them. `dashboard.test.mjs:5539,5561-5563`: the renderChecklist harness's `button('acme-api')` has no `slot`, it expects `synced` `{ key: 'lead:acme-api/lead', … }`, and its `'G' + (chat || '')` turns into `G[object Object]`. — Add these to Breaking changes and to steps 11/12 as "update".
- [Breaking changes] The text about the busy-lead test is wrong. The 3b test (`conductor.test.mjs:1564-1578`) sends `second` and `third` with no `--new`, so under D2 they still go to slot `lead` and are still refused. That test does not change. — Reword: the busy-lead test stays as it is, and a new test covers `--new` → `lead-2` and the "all 3" refusal.
- [Merge with 3e] 3e D17 (`.plans/20261203-205827-conductor-go.md:66`) renders `leadIntro(proj)` before each lead message to compare `introHash`. If 3e merges first, that second caller of `leadIntro` gets no slot. The intro then reads "lead chat undefined", or its hash differs on every message, which repeats the refresh. "shared files only" (plan line 24) hides this. — Give `leadIntro(proj, slug = LEAD_SLUG)` and `leadIntroText({ …, lead = LEAD_SLUG })` a default, and write in Context that the 3e refresh caller must pass `ch.slug` / `slug`.
- [Spec gap] Behaviour that the plan leaves open:
  - D2 gives no refusal text for a busy slot named with `lead` (for example `--lead 2`). Today's text names only the project (`server.mjs:6165`). Write `The lead chat lead-2 of <project> is working …` or keep today's text, and test it.
  - D6 does not say what a chip and a Needs-you-now row show. Today both show `projPill + 'lead <state>'` and `'<project> lead chat asks you'` (`app.js:7496,7527`), so two chips of one project look the same. Write the labels: `lead-2 idle`, `acme-web lead-2 chat asks you`.
- [Docs] Step 13 leaves out the "Tickets from a lead chat" bullet, which also describes one chip per lead chat, the state file `lead.json` and `slug=lead` (`docs/plans-dashboard.md:592`). The chat head pill at `app.js:1663` (`<project> lead`) also gives no slot name. Add both.
- [Owner decision fidelity] D8 adds "cost" to the list of questions that the conductor never answers. Owner decision 2A has no "cost", and the lead intro's list (`conductor.mjs:194`) has none either. This is stricter, so it is safe, but it is a silent deviation. Drop it, or write that it is a choice of the plan with its reason.
- [Goal example vs intro] Goal step 5 says the lead "validates again" after it applies an answer. Neither today's lead intro (`conductor.mjs:195`) nor D9 tells the lead to validate again. Add that line to D9, or take it out of the example.
- [Parent plan] AGENTS.md says the parent plan holds the owner's decisions. The parent's Goal still says "one lead chat per repo" (`.plans/20261129-172836-conductor-parent.md:10`), and step 14 adds only the 3f item. Also add decisions 1A and 2A (3 Dec 2026) to "Decisions taken by the owner". The parent has no 3e item yet (lines 32-40), so 3f must not land as an item after a missing 3e.
- [Slot pick] D2/D3 take the first idle slot in the order `lead`, `lead-2`, `lead-3`. Slot `lead` is idle with an open question, so the next `--new` restarts it before an unused `lead-2`. The conductor's `--lead 1` answer then meets a busy chat. D3 says nothing is lost, but this sends answers to slots that are busy more often than needed. Suggest that the pick prefers a slot with no live chat and no `lastReply`, then the slot with the oldest `lastReply`.
- [Naming] `lead` means two things. In `/api/chat*`, `lead=<project>` (`server.mjs:6736`). In `/api/lead` and `/api/lead/send`, the plan makes `lead=<slug>`. This works, but it is easy to mix up. Add one sentence about it to the docs, or name the new field `slot`.
- [CLI] `dash lead <project> [2|3]` (D5) does not accept `1`, but `--lead <1-3>` does. Accept 1–3 in both.
- [Public repo, not verified] The plan says the sprint name `[client name redacted]` and the "8D and 4-Step … customer report" goal are made up. I found no `[client name redacted]` in the repo docs or in the private memory notes, but I cannot prove that it is not a real product or client name. Goal line 10 also describes the owner's real 3 Dec sessions. A neutral name (`demo`) removes the doubt.

### Edge cases the plan should address

- **The harness stub is shared by all slots.** `FAKE_CLAUDE` keys its folder on `path.basename(process.cwd())` (`conductor.test.mjs:416`), and all 3 slots run in the repo root. So `hold`, `ask-tool`, `reply.txt`, `log.jsonl` and `count` are shared. Two stubs that start at the same time can read the same `count` and both take `ses-1`. Add a Harness constraint: after each send, wait until that slot's message is in `log.jsonl` before the next send; test one slot alone for each per-slot event test (`--lead 3` with `ask-tool`); and tell the slots apart by the slot line of their intro. `leadOf()` (`conductor.test.mjs:649-672`) hard-codes `slug=lead` and `lead.json`, so it needs a slot argument.
- **A slot that is closing.** `leadSend()` counts a `ch.closing` chat as free (`server.mjs:6164`). With `lead` and no `fresh`, `chatMessage()` then awaits the exit (`server.mjs:5538-5542`), so a second request in that time can pick the same slot. The `--new` path is safe, because `chatRestart()` removes the chat at once (`server.mjs:5675-5678`). Write this in D2.
- **The answer slot is busy.** `--lead <n>` for an answer meets a busy slot that D3 reused. The intro should say: use `--new` with the plan file named, or wait for the `lead-reply` of that slot.
- **The mapping for slot 1.** The event text for slot `lead` stays `lead chat` (D4). The conductor intro must say that it means `--lead 1`.
- **A slot with no repo GitHub remote.** No change, but the slot intro must keep the "no GitHub repo" line (`conductor.mjs:199`).

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (`LEAD_SLUG` `conductor.mjs:22`, `eventLine` 79, `introText` 153, `leadIntroText` 189; `leadChatProj` `server.mjs:2111`, `chatKind` 2124, `leadPendingAdd` 6128, `leadFlushOne` 6135, `leadFlush` 6147, `leadSend` 6156, `leadState` 6176, `leadIntro` 6085, the `chatOnLine` lead blocks 5358/5399 with `slug` in scope at 5307, the intro block of `chatMessage` 5570, `conductorState` leads 1758, `/api/lead` 6730, `chatFile` 4806, `chatRestart` 5675; `dash.mjs` send 151, lead 161, ledger 95; `app.js` chatWho 1584, checklistHtml 7440, ckChat 7591/7667-7698)
- [ ] Reference implementation mirrored, deviations justified ("cost" in D8 is not justified)
- [ ] Breaking changes for changed symbols listed (consumer search done: `sprintNextHtml` data-lead, `app.js:7533`/`7668`, the existing `'sent'`, intro and checklist tests are missing)
- [x] Wiring & registration matches the code (`dash.mjs` imports from `conductor.mjs` already; the server import line is at 51)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (cross-site and second dashboard rerun with `lead-2`; no sign-in in this project)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [ ] Public repo: no private data respected (not verified for `[client name redacted]` and the 3 Dec session details)
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected (harness gaps under Edge cases)
- [x] Docs: current state only respected (bullet 592 is missing)
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail (`.claude/scripts/changelog-validate.mjs` exists; the two greps are weak checks of presence)

```
Update the plan at .plans/20261203-222518-conductor-lead-slots.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In step 10 and in Affected files and Breaking changes, name every page consumer of ckChat and data-lead. (a) sprintNextHtml() makes "Open <project> lead" buttons with data-lead and no data-slot: the [data-lead] handler must default the slot to 'lead'. (b) The Conductor box line `esc(ckChat) + ' lead chat shows beside the checklist'` must show `<project> <slug>`. (c) The paint key `(ckChat || '')` must become `project + '/' + slug`. (evidence: apps/dashboard/page/app.js:7316, 7533, 7668, 7693-7698; server.mjs:2124-2131 gives 400 for slug undefined)

SHOULD FIX:
1. List the existing tests that this plan breaks, and mark them "update" in steps 11 and 12: conductor.test.mjs:1474,1486,1491 ('sent' → 'sent to lead'); conductor.test.mjs:1468 (the intro deepEqual with no `lead`); dashboard.test.mjs:5648,5652 (the data-lead regexes); dashboard.test.mjs:5539,5561-5563 (the renderChecklist harness: button dataset slot, the synced key, 'G' + chat). (evidence: those lines)
2. Correct the Breaking changes line about the busy-lead test. It sends with no --new (conductor.test.mjs:1564-1578), so it stays as it is. The --new → lead-2 case and the "all 3" refusal are new tests. (evidence: conductor.test.mjs:1570-1575)
3. Give leadIntro(proj, slug = LEAD_SLUG) and leadIntroText({ …, lead = LEAD_SLUG }) a default. In Context, write that the 3e D17 refresh caller of leadIntro must pass the chat's slug when 3e merges first. (evidence: .plans/20261203-205827-conductor-go.md:66; server.mjs:6085)
4. Write the refusal text for a busy slot named with `lead`. Write the chip label (`lead-2 idle`) and the Needs-you-now text (`<project> lead-2 chat asks you`), and test them. (evidence: server.mjs:6165; app.js:7496, 7527)
5. Add docs/plans-dashboard.md "Tickets from a lead chat" (chips, lead.json, slug=lead) and the chat head pill to steps 10 and 13. (evidence: docs/plans-dashboard.md:592; app.js:1663)
6. Take "cost" out of the D8 list, or give the reason (owner decision 2A has no "cost"). (evidence: conductor.mjs:194)
7. Add "validate again" to D9's lead intro line, or take it out of Goal step 5. (evidence: conductor.mjs:195)
8. In step 14, also add owner decisions 1A and 2A to the parent plan's "Decisions taken by the owner", and change its Goal "one lead chat per repo". (evidence: .plans/20261129-172836-conductor-parent.md:10, 18-26)
9. Accept 1–3 in `dash lead <project> [n]`, the same as --lead. (evidence: plan D5)
10. Replace the sprint name `[client name redacted]` and the 3 Dec session details with neutral made-up values, unless you are sure they are not real names. (evidence: plan lines 10, 15, 18)

ADD THESE EDGE CASES:
- Harness: all slots share one FAKE_CLAUDE folder (cwd basename): wait for each slot's message in log.jsonl before the next send (the `count` file race), test the per-slot events one slot at a time, tell the slots apart by the intro slot line, and give leadOf() a slot argument (conductor.test.mjs:416, 649-672).
- A closing slot counts as free in leadSend(), and chatMessage() awaits its exit: with `lead` and no fresh, two requests can pick it. The --new path is safe (chatRestart removes the chat at once). (server.mjs:5538-5542, 6164, 5675-5678)
- An answer for a slot that --new reused and is now busy: the intro says to resend with --new and the plan file, or wait for that slot's lead-reply.
- The conductor intro maps "lead chat" (slot lead) to --lead 1.
- Optional: the free-slot pick prefers a never-used or closed slot before an idle slot with a recent reply.

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.
