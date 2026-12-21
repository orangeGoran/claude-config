**Validation round:** 3

## Plan validation: 20261220-182321-telegram-launch-and-allow.md

**Verdict:** APPROVE WITH CHANGES

The edit after the owner answers (Q1 A, Q2 B) is complete and consistent: no leftover `asks` rule anywhere (grep of the plan: only "no rule kind `asks`" statements at lines 28, 33, 45, 68, 183), no `rules.mjs`, `drawer.js` or `dash.mjs` in Affected files or Steps, and every step cross-reference matches the new numbers (Q1 → steps 5 and 6, Q2 → step 8, `launchBlock()` → step 5, `code` → step 4, `askShown()` → step 8, bot cases → step 3). One defect remains in the signature of the new helper `askShown()`.

### Blocking issues

- [References and signatures] `askShown(request, id)` cannot do what the plan asks of it. — plan line 41 and step 8 (line 136): "a pure helper `askShown(request, id)` (exported from `features/telegram/bot.mjs`; it imports `redactFull` … and `cardPlain`, `cardHtml` …)" must (a) accept only an `ASK_BUTTONS` tool and (b) measure "`cardPlain()` or `cardHtml()` of the card (with the link)" against 4000 characters; the Tests (line 146) use "a link of 500 characters plus a long title". With only `(request, id)` it has no title and no link to measure, and no `ASK_BUTTONS`. `ASK_BUTTONS` lives in `features/watcher/watcher-notify.mjs:10`; the plan sends it through `TELEGRAM_NEEDS` (Wiring line 114), so a pure helper in `bot.mjs` does not see it. An implementer who imports it from `../watcher/watcher-notify.mjs` breaks `test/features.test.mjs:246` (the import is not in `KNOWN_USES`, lines 133-230). — Wrong card limit or a failing features test. — Give the helper every input it needs, for example `askShown(request, id, { tools, title, link })`, where `routes.mjs` passes `ctx.ASK_BUTTONS`, the card title and the Open link, and update the Wiring row of `askShown()` and the `bot.test.mjs` cases (pass a fake tool set and a 500-character link).

### Non-blocking concerns

- [Parallel change] The main checkout has an uncommitted `force: true` ("Start now") branch in the `/api/launch` handler that uses `await withStartLock(...)` and answers 409 "starts now" and 500 `start now failed` — `apps/dashboard/features/launch/routes.mjs:662-685` (working tree; `git grep "force === true" origin/main` finds nothing), plus changes in `routes-launch.test.mjs` and `docs/plans-dashboard.md`. — When that change lands on `main` before this run, step 1 ("`const launchPlans = (proj, items) => { … }`", codes list without the force answers) loses `b.force` or must become async. Add one line to step 1: when the handler has the `force` branch, `launchPlans()` takes `(proj, items, { force })`, is async, and keeps those answers too; the Telegram tap never passes `force`.
- [Docs: current state only] `docs/plans-dashboard.md:840` says the server sends Telegram messages "only for the rules that you set". With Q2 B the ask card goes out with no rule, so that sentence becomes wrong. Step 11 changes only the "Answer in Telegram" part (line 883 onward). Add line 840 to step 11. Line 885 ("a conductor card has **Status**") also changes; step 11 covers it only implicitly.
- [Display] The description line goes into the card `text`, and `cardHtml()` formats text lines: `**x**` becomes bold, `` `x` `` becomes code, a leading `Word:` becomes bold (`features/telegram/telegram.mjs:89-128`). So the HTML card does not show the description "unchanged" (the plan's decision, line 41). The command is safe in `<pre>`. Suggestion: refuse buttons for a description that has `` ` `` or `**`, or show it in the `code` part as well.
- [Parent plan] The parent plan still lists Q1 and Q2 as open — `.plans/20261218-133304-telegram-two-way-parent.md:40` and `:44`. Record the owner answers (Q1 A, Q2 B) there, so the parent and the child agree. (Context only; not validated.)

### Edge cases the plan should address

- The owner answers the ask in the dashboard (or in the macOS notification) first — the Telegram card keeps live Allow / Deny buttons; a tap then gives "The agent no longer waits for this answer." (the Gone test covers the answer). This is acceptable; one doc line would say so.
- A Launch button on a card whose plan was launched from the dashboard in the meantime — covered by the queue, `starting` and run-report checks of `launchBlock()`.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (`TELEGRAM_NEEDS` routes.mjs:11-12, `CHAT_SESSION_NEEDS` chat-session.mjs:15, `noteAsk(ch, j.request_id, j.request)` chat-session.mjs:258, `chatAnswer` chat-actions.mjs:144/548, `telegramNow` in CTX server.mjs:531, `sprintHold` conductor routes.mjs:580/829, `mergeWait` sprints routes.mjs:740, `launches`/`readQueue`/`quotaHoldNow` launch routes.mjs:743-746, `CARD_KINDS`/`BUTTON_LABELS`/`HELP_TEXT` bot.mjs:14-20); except the `askShown()` signature (blocking issue)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code (the `askShown()` row lacks `ASK_BUTTONS`, title and link)
- [x] Scope stays inside the goal; no open decision is taken silently (Q1 A, Q2 B are owner answers)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no new endpoint; `/api/launch` answers kept)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [ ] Docs: current state only respected (docs/plans-dashboard.md:840 not in step 11)
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)`, `.claude/settings.json:38`; no deny rule matches)
- [x] Release note step present (step 12)

Edit check for the owner answers: Affected files (16 entries) match steps 1-12; `rules.test.mjs` needs only the new fake ctx keys (its fake ctx asserts every `TELEGRAM_NEEDS` key, rules.test.mjs:207 and :329; `holdsLock` is false there, so the new slug scan of `onConductorAsk()` does not run); Browser test `None` is justified (no file of `page/`, `drawer.js` or any page module in Affected files); the lane line matches `node .claude/scripts/lane-check.mjs plan` ("full (R1 size: 15 files, limit 4)").

```
Update the plan at .plans/20261220-182321-telegram-launch-and-allow.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Give askShown() every input it needs: change its signature to askShown(request, id, { tools, title, link }) (or similar), where routes.mjs passes ctx.ASK_BUTTONS, the card title and the Open link; bot.mjs must not import ASK_BUTTONS from features/watcher (test/features.test.mjs:246 fails on a feature import that is not in KNOWN_USES). Update the decision bullet (line 41), step 8, the Wiring row of askShown() and the bot.test.mjs cases (a fake tool set, a 500-character link). (evidence: plan lines 41, 114, 136, 146; features/watcher/watcher-notify.mjs:10; test/features.test.mjs:133-246)

SHOULD FIX:
1. In step 1, add: when the /api/launch handler on main has the force (Start now) branch, launchPlans() takes (proj, items, { force }), is async and keeps the force answers (409 starts now, 500 start now failed); the Telegram tap never passes force. (evidence: uncommitted apps/dashboard/features/launch/routes.mjs:662-685 in the main checkout)
2. In step 11, also change docs/plans-dashboard.md:840 ("only for the rules that you set": the ask card goes out with no rule) and line 885 (a conductor card can now have Launch buttons). (evidence: docs/plans-dashboard.md:840, :885)
3. Make the description line safe from the card formatting: refuse buttons when the description has a backtick or **, or show it in the code part. (evidence: features/telegram/telegram.mjs:89-128)
4. Record the owner answers Q1 A and Q2 B in the parent plan, where they are still listed as open. (evidence: .plans/20261218-133304-telegram-two-way-parent.md:40, :44)

ADD THESE EDGE CASES:
- The ask is answered in the dashboard or the macOS notification first: the Telegram buttons stay, and a tap answers "The agent no longer waits for this answer." (say so in the docs line).

Do not change anything the validation did not flag.
```
