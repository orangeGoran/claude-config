**Validation round:** 3

## Plan validation: 20261208-105044-conductor-chat-notes.md

**Verdict:** APPROVE WITH CHANGES

The plan implements the owner decision of 8 Dec 2026 correctly on the server side. The AI only drafts a note. There is no `dash tell` command and no allow rule for plan chats. Only `POST /api/conductor/tell` writes the `chat-note` event, with `by: 'owner'`. Most references exist as stated. They include `addEvents()` (server.mjs:3087), `conductorMergeParent()` (6849), `planPost()` (7103), `chatGet()` (7130), `loadChat()`/`saveChat()` (4922/4925), `chatState()` (5963), `chatStart()` and its allow line (5554, 5591), `leadArgs()` (6259), the `APP_JS` fill (7167-7174), `outcomeEvents()` (watch.mjs:85), `eventLine()`/`introText()` (conductor.mjs:110/259), `chatNoPlan` (app.js:1614), `chatItemBody` (app.js:2134), the chat log click listener (app.js:1774-1787), and `it.mid` on agent items (server.mjs:5163). I found no leftover of the old `dash tell` / allow-rule design. Lines 12, 46 and 81 of the plan only say that it is gone.

Two page-side gaps remain. (1) The plan treats the project chats and the upgrade chat as plan chats. (2) The "Sent" state has no paint path when the state comes after the history load.

### Blocking issues

- [Scope / wrong behaviour] D13, step 7 and step 8 call any chat with `c.p.project` + `c.p.slug` that is not a lead or conductor chat a "plan chat". Project chats and the upgrade chat also match. They have a project and a slug but no plan file. — Evidence: app.js:5686-5693 (`kind: 'upgrade'` and `kind: 'chat'` items carry `project` and the chat `slug`); server.mjs:2187 (`PROJECT_CHAT = /^chat-\d{8}-\d{6}$/`); server.mjs:5426 (the server already tells project chats apart from plan chats); step 7 `planChatArgs()` checks only `proj.group`, `!isGroup`, `!isLead`. — Why it breaks: in a project of a group, a ⌘N project chat or the upgrade chat gets the system prompt "This plan belongs to …". Its AI drafts notes, and the page shows a Send button. That button always fails with 404 `plan not found` (step 6 (3)). — Fix: draw the box only for plan items (`c.p.kind` not `'chat'`, `'upgrade'` or `'wt'`). Give the hint in `planChatArgs()` only when the slug is not `PROJECT_CHAT`, is not the upgrade chat, and has a plan file in `.plans/` or `.plans/done/`. Add an e2e check: a project chat (`chat-<date>`) of `acme-api` has no `--append-system-prompt`.

- [Page wiring / wrong data] The "Sent" state of a draft box has no reliable paint path. — Evidence: `chatBind()` sets `st: {}` (app.js:1696). It starts `chatLoad('init')` (app.js:1798) and the SSE stream (app.js:1800-1803) at the same time, so the history items can render before the first `state` event. The page's `chatState(st)` (app.js:2160-2196) replaces `c.st`, but it repaints the log only on a session change or busy→idle. It never repaints for a new `notesSent`. The page does not call `GET /api/chat`, so the claim "from `notesSent` of `GET /api/chat`" (Example step 9) is not how the page gets it. Step 8 reads `ch.st.notesSent[k]`. With `c.st = {}`, that throws a TypeError, and the whole history render fails. Step 8 says "the textarea value is set after the HTML is in the page", but it names no place that does it. The HTML goes in through `box.innerHTML` / `insertAdjacentHTML` in `chatLoadEnd()` (app.js:1989, 1994, 2000). Step 6 saves `notesSent` but sends no `state` event, so a second open tab keeps an active Send button (server.mjs:5275 `chatEmitState()` exists). `chatItemBody()` also renders the run Log tab with `c = lg`, `p: {}` (app.js:4300, 4337), so the code must read `c`, not the global `ch`. — Why it breaks: after a reload, a sent draft can show as unsent, which breaks Example step 9 and Browser test step 4. In the worst case, the chat log does not render at all. — Fix:
  - Read `(c.st.notesSent || {})[k]` from `c`.
  - Add one `paintDrafts(box, c)` pass in `chatLoadEnd()`, next to the `.cpre` pass (app.js:2004). It sets each `textarea.value` (`draftEdits` or the draft), the count, and the sent/unsent state.
  - Call `paintDrafts()` from the page `chatState()` when `notesSent` changed.
  - In `conductorTell()`, call `chatEmitState(proj, slug)` after `saveChat()`.

### Non-blocking concerns

- [Edge / key] One Claude message id can carry several text blocks, and each block becomes one agent item with the same `mid` (server.mjs:5163). If `n` counts drafts per item, two items of one message both give `<mid>#0`, and the second Send answers `already: true`. — Count `n` over all items with the same `mid`, or add the item's text-block index to the key.
- [D8 vs existing rule] The notification code treats needs-you → needs-you with a status that now starts with `PR OPEN` as new (server.mjs:4044-4048). D8 sends no brief then. Open items that come only at PR OPEN would not reach the conductor. — Use the same rule as the notification, or say why it differs.
- [Tests] The e2e test "events.jsonl is a folder" expects "the exact line that step 6 logs", but step 6 defines no text. — Write the log line text in step 6.
- [Tests] dashboard.test.mjs:5821 lists the fill marks that must be gone from `/app.js`. — Add `/*@TELL_MAX*/` and `/*@NOTE_LANG*/` to that list.
- [Tests for logic] The page logic has only the browser test: the plan-chat check, the Send enable rule (trimmed length 1 to TELL_MAX) and the sent/unsent HTML. — Move `draftBoxHtml()` and `canSend()` into `page/js/chat-notes.js` and test them in `chat-notes.test.mjs`.
- [Page] `post()` shows an `alert()` for every answer with `output` (app.js:4102). For `NOT_OWNER` the plan wants the status line. — Use `fetch` + `answer()` (app.js:4091) directly, or accept the alert.
- [Count] The server turns line ends into spaces (D4). The page counts `value.length` with raw `\r\n`. — Use one rule on both sides, for example `/[\r\n]+/g` → `' '`, then trim.
- [Wording] D15 says a state event "paints the log again". It does not: only `chatLoad()` repaints, for items from `r.first` (app.js:1997-2000). The `Map` is still right. Fix the reason text.
- [Live answer] A streaming or landing answer renders with `md()` directly (app.js:2208-2209). The draft shows as a raw code block until the item lands in the history. — Say so in step 8 or in the docs paragraph.
- [After merge] A live conductor session keeps its old intro until its next session. The new `chat-note` line explains itself, but the "owner instruction" rule of `introText()` arrives only with a new session. — Add one line to After merge.
- [Numbering] The decision list starts at D3 and skips D11 (D1, D2 and D11 are leftovers of earlier rounds). This is harmless. You can renumber or keep the gaps.

### Edge cases the plan should address

- A project chat or upgrade chat of a grouped project — the plan must not offer a draft box there (blocking item 1).
- Two tabs on the same plan chat — after a Send in tab A, tab B must turn read-only (needs `chatEmitState`).
- A `notesSent` key evicted after 50 newer sends — an old draft can then be sent again. Say that this is accepted.
- The AI writes a draft longer than 500 characters — `maxlength` does not cut a value that a script sets. The box must open with Send disabled and the count in red, not with a truncated text.
- The project leaves the group after a draft was written — the box disappears (D13), and a Send that is in flight gets 400 `bad project`. The status line must show the error text.

### Checklist

- [ ] All referenced files, lines, sections and symbols exist as stated (Example step 9: the page reads the SSE state, not `GET /api/chat`)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: `addEvents(` callers server.mjs:3691/3740/3818/3835/3878/4039/6315 and CTX; `lead-reply` readers only in conductor.mjs and server.mjs)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [ ] Scope stays inside the goal; no open decision is taken silently (scope is right; the "plan chat" boundary is too wide)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (cross-site and NOT_OWNER stand in for 401/403)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected (template change named, generic)
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (page draft-box logic untested outside the browser test)
- [x] Docs: current state only respected
- [x] Contracts respected (TELL_MAX and NOTE_LANG filled from conductor.mjs)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`node --test*`, `grep *`, `node .claude/scripts/changelog-validate.mjs*`, `node .claude/scripts/check-slot.mjs *` in .claude/settings.json; the browser-test dashboard is allowed by `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` in RUN_EXTRA_ALLOW; no deny rule matches)

```
Update the plan at .plans/20261208-105044-conductor-chat-notes.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Limit "plan chat" to real plan chats. On the page (D13, step 8), draw the draft box only when c.p.kind is not 'chat', 'upgrade' or 'wt'. On the server (step 7, planChatArgs), give the hint only when the slug does not match PROJECT_CHAT, is not the upgrade chat, and has a plan file in .plans/ or .plans/done/. Add an e2e check: a project chat chat-<date> of acme-api gets no --append-system-prompt. (evidence: apps/dashboard/page/app.js:5686-5693, apps/dashboard/server.mjs:2187, apps/dashboard/server.mjs:5426)
2. Give the sent state a real paint path. Read (c.st.notesSent || {})[k] from the chat object c, never ch.st.notesSent[k]: c.st starts as {} and chatItemBody also renders the run log with c = lg. Add a paintDrafts(box, c) pass in chatLoadEnd() next to the .cpre pass. It sets each textarea.value (draftEdits or the draft), the count, and the sent/unsent state. Call paintDrafts() from the page chatState() when notesSent changed. In conductorTell() call chatEmitState(proj, slug) after saveChat(). Fix Example step 9: the page gets notesSent from the SSE state event. (evidence: apps/dashboard/page/app.js:1696, 1798-1803, 1989-2011, 2160-2196, 4300, 4337; apps/dashboard/server.mjs:5275)

SHOULD FIX:
1. Make the draft key unique when one message id has several text items: count n over all items with the same mid, or add the text-block index. (evidence: apps/dashboard/server.mjs:5163)
2. Say whether the run-outcome brief also goes out for needs-you -> needs-you with a status that now starts with PR OPEN, as the notification rule does, and say why. (evidence: apps/dashboard/server.mjs:4044-4048)
3. Write the exact log line text in step 6 for the events.jsonl write error that the e2e test matches.
4. Add /*@TELL_MAX*/ and /*@NOTE_LANG*/ to the "marks are filled" list of the page test. (evidence: apps/dashboard/test/dashboard.test.mjs:5821)
5. Move draftBoxHtml() and canSend() into page/js/chat-notes.js and unit-test them in chat-notes.test.mjs.
6. Send the tell request with fetch + answer(), not post(): post() alerts on every output. Or say that the alert is accepted. (evidence: apps/dashboard/page/app.js:4102)
7. Use one line-end rule on the page count and on the server (for example /[\r\n]+/g -> ' ', then trim).
8. Fix the D15 reason: only chatLoad() repaints log items, a state event does not. (evidence: apps/dashboard/page/app.js:1997-2000, 2160-2196)
9. State that a streaming or landing answer shows the draft as a code block until it lands. (evidence: apps/dashboard/page/app.js:2208-2209)
10. Add to After merge: a live conductor session gets the new chat-note intro rule only at its next session.

ADD THESE EDGE CASES:
- Two tabs on the same plan chat: after a Send in one tab, the other tab turns read-only.
- A notesSent key evicted after 50 newer sends: say that a resend is accepted.
- An AI draft longer than 500 characters: the box opens with Send disabled, and the text is not cut.
- The project leaves its group while a draft is open: the Send gives 400 bad project, and the status line shows it.

Do not change anything the validation did not flag.
```
