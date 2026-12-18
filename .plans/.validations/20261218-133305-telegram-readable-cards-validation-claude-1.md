**Validation round:** 1

## Plan validation: 20261218-133305-telegram-readable-cards.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Edge cases / race] The held list can be lost or brought back across the await in `onTick()`. The plan makes `onTick()` "take the held entries, remove them from the state, save, and send them with the other tick texts" (plan step 7), and `onTick()` today reads the file once (`const all = load()`, routes.mjs:70), then awaits `ctx.listPlans(p)` for each project (routes.mjs:87), and at the end writes `save(all.rules, next)` from that first read (routes.mjs:93). `onConductorAsk()` (an HTTP request, conductor/routes.mjs:460) and `POST /api/notify` can run during that await. Example: a card of `shop` is held; the tick starts and waits on `listPlans`; the conductor asks, `onConductorAsk()` drops the held card and sends the conductor card; the tick then saves its old `next` with the held card in it; 10 minutes later the next tick sends the watcher card too. That is the double message that the plan removes. The same write also drops a rule that `POST /api/notify add` saved during the await (existing defect, but the plan builds new state on it). — evidence: apps/dashboard/features/telegram/routes.mjs:67-95 — why it breaks: wrong data (a second card, or a lost rule) — fix: in step 7, do the held release in one synchronous block at the start of `onTick()` (load, take the due entries, save, before any await), and at the end of `onTick()` load the file again and write only the `quota` and `idle` keys into the fresh state, with the fresh rules. Add a test: a held card, `onTick()` with a `listPlans` that waits, `onConductorAsk()` during the wait, then after the hold time no run card is sent.

- [Edge cases] `onConductorAsk()` drops the held cards also when it sends nothing. Step 8: "remove the held entries of `group` from the state (save when it changed). Send the conductor card … when the `conductor-asks` rule is active and …". When the owner pauses or removes `conductor-asks` after a card was held (`asksOn` was true in `onEvents`), the next conductor message removes the held run card and sends no card: the owner gets no message for the blocked run. — evidence: plan step 8; routes.mjs:97-101 (the rule check is the only gate today) — why it breaks: a lost failure message — fix: remove the held entries only when the conductor card is sent (rule active and Telegram ready); otherwise leave them for the release in `onTick()`. Add case (g) to step 11: rule paused after the hold, then `onConductorAsk` → no card, `state.held` keeps the entry, and the tick after the hold time sends the run card.

### Non-blocking concerns

- [Consistency sweep] The mute filter misses blocked runs today: `r.texts.filter((t) => !t.includes(' · run failed · '))` (routes.mjs:62) keeps `<label> · run blocked · <slug>` (rules.mjs:130), while docs/plans-dashboard.md:845 says "A muted project sends no `run-failed` message". Step 6 says "same check on `card.text`", which keeps the defect. — suggestion: filter on `card.run` (the new field), add a muted blocked-run case to the routes test.
- [Discrepancy in the spec] The label rule in step 1 ("the words before the first `:` when they are 1 to 3 words of letters") bolds `http` in a line `http://x:3100 …`, but step 3 asks that such a line is not bolded. — suggestion: write the rule as "1 to 3 words of letters at the line start, then `:` and a space or the line end" (for example `^([A-Za-z]+(?: [A-Za-z]+){0,2}):(?=\s|$)`).
- [HTML] Escape `"` in the `href` too (step 1 says only `&`, `<`, `>`). `dashUrl()` reads the host from `caddy-site.caddy` (watcher-notify.mjs:118-121) and a PR card uses `e.url`; an unescaped `"` breaks the tag. Also turn backtick code into `<code>` before `**x**`, and do not apply bold inside a `<code>` span: Telegram refuses entities nested in `code` (it then falls back to plain text, so this is only a loss of format).
- [Clarity] `HOLD_MS = envMs(...)` "(read at call time)" reads as a constant. Write it as a function `holdMs()` so a test that sets `DASH_TELEGRAM_HOLD_MS` after the import gets it (core/env.mjs:10 reads `process.env` at each call).
- [Clarity] "max 20 entries, the oldest go out first": say if the 21st entry sends the oldest held card at once (recommended) or drops it.
- [Tests, e2e] In conductor-conductor-settings.test.mjs the same test asks two more times after the two asks: line 31 (message still open, no Telegram) and line 40 `again` after the close (no message open, so a second Telegram card). Step 12 must count the cards right after the second ask (line 18-29) with `until()` on the fake server's records plus the existing real-time `sleep(1000)`, or expect two cards at the end. `sendTelegram()` is not awaited (routes.mjs:30), so a count without a wait is flaky.
- [Tests, routes] The existing routes test removes `r3 conductor-asks` (rules.test.mjs:211) before its run-failed sends, and its fake `groupChats()` must default to "not live", or all the existing run-card checks (rules.test.mjs:214-239) become held. Say this in step 11. Lines 221 and 239 compare plain `text`: they change to the HTML text (`<b>…</b>` and the Open link), as step 11 says.
- [Edge] The conductor turned off while a card is held: the card waits the full 10 minutes. Acceptable, but the release in `onTick()` can also send at once when `conductorLive(group)` is false. Optional.
- [Docs] docs/plans-dashboard.md:1214 (Owner message) says only the macOS notification goes out when no message was open; with this plan a changed open message can also send a Telegram card (when it replaces a held run card). Add one sentence there or in the Telegram section.

### Edge cases the plan should address

- A held run that is resumed and goes green within 10 minutes — the held card still says "run blocked" after the hold. Optional: drop a held entry when a later `run-outcome` of the same slug is not failed.
- A restart while a card is held — covered: `state.held` is in `telegram-rules.json` and the next tick of the lock holder releases it. Say this in the Telegram doc text.
- Telegram not ready (no chat id) while cards are held — `onTick()` returns early (routes.mjs:69), so the cards stay; they go out with a late time after setup. Acceptable; optional: drop entries older than 24 h.
- The conductor rewrites an open message for another reason while a run card is held — the run card is dropped and the conductor card goes out, which may not name the run. This is decision 1A as written; state it in the doc.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (sendTelegram telegram.mjs:51, eventTexts rules.mjs:101, TELEGRAM_NEEDS routes.mjs:7, onConductorAsk routes.mjs:97, conductorAsk conductor/routes.mjs:440, groupChats checklist/routes.mjs:230 and exported at :396, ledgerNow and selQuery in CTX server.mjs:519/528, dashUrl server.mjs:360 not in CTX yet, envMs core/env.mjs:10, watcher-notify selQuery :170 and dashUrl :118)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: eventTexts, onConductorAsk, sendTelegram, TELEGRAM_NEEDS have only the consumers named)
- [x] Wiring & registration matches the code (ledgerNow is lazy, so the feature order does not matter)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope — no new endpoint; case (f) covers another group
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (missing: the onTick race and the paused-rule drop, see blocking)
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` settings.json:38, `Bash(node .claude/scripts/changelog-validate.mjs*)` settings.json:49)

```
Update the plan at .plans/20261218-133305-telegram-readable-cards.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In step 7, release the due held cards in one synchronous block at the start of onTick() (load, take the entries whose at is the hold time or more ago, save, before any await), and at the end of onTick() load the rules file again and write only the quota and idle keys into the fresh state with the fresh rules, so an onConductorAsk() or a POST /api/notify during the listPlans await is not overwritten. Add a routes test for it (a listPlans that waits, onConductorAsk during the wait, no run card after the hold time). (evidence: apps/dashboard/features/telegram/routes.mjs:70, :87, :93)
2. In step 8, remove the held entries of the group only when the conductor card is sent (Telegram ready and the conductor-asks rule active); otherwise keep them for the release in onTick(). Add case (g) to step 11: rule paused after the hold, onConductorAsk sends nothing and state.held keeps the entry, then the tick after the hold time sends the run card. (evidence: plan step 8; apps/dashboard/features/telegram/routes.mjs:97-101)

SHOULD FIX:
1. In step 6, filter muted projects on card.run, not on the text ' · run failed · ' (it misses ' · run blocked · '), and add a muted blocked-run case. (evidence: apps/dashboard/features/telegram/routes.mjs:62, rules.mjs:130, docs/plans-dashboard.md:845)
2. In step 1, define the label as 1 to 3 words of letters at the line start followed by ':' and a space or the line end, so 'http://x:3100' is not bolded (step 3 expects that). (evidence: plan steps 1 and 3)
3. In step 1, escape '"' in the href too, turn backtick code into <code> before the **x** bold, and do not bold inside a code span. (evidence: apps/dashboard/features/watcher/watcher-notify.mjs:118-121)
4. Write HOLD_MS as a function holdMs() that calls envMs at each use. (evidence: apps/dashboard/core/env.mjs:10)
5. Say what happens to the 21st held entry (send the oldest at once). (evidence: plan step 6)
6. In step 12, count the Telegram cards right after the second ask with until() on the fake server's records and the existing sleep(1000); the later asks of the same test (the open rewrite at line 31 and 'again' after the close at line 40) give one more card. (evidence: apps/dashboard/features/conductor/conductor-conductor-settings.test.mjs:18-40)
7. In step 11, say the fake groupChats() defaults to not live, so the existing run-card checks are not held, and that lines 221 and 239 change to the HTML text. (evidence: apps/dashboard/features/telegram/rules.test.mjs:211-239)
8. In step 13, also say in the Owner message line that a changed open message sends a Telegram card when it replaces a held run card. (evidence: docs/plans-dashboard.md:1214)

ADD THESE EDGE CASES:
- A held run that is resumed and goes green within the hold time (optional drop on a later non-failed run-outcome of the same slug).
- A restart while a card is held (state.held survives in telegram-rules.json; the lock holder's next tick releases it).
- Telegram not ready while cards are held (onTick returns early; optional: drop entries older than 24 h).
- The conductor rewrites an open message for another reason while a card is held (the run card is dropped, as decision 1A says).

Do not change anything the validation did not flag.
```
