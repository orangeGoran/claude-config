**Validation round:** 3

## Plan validation: 20261218-133305-telegram-readable-cards.md

**Verdict:** APPROVE WITH CHANGES

Focus: the round 2 edits (steps 2, 5, 8a, 9, 12, 13, 14). I checked them against the code. I did not raise again the findings that rounds 1 and 2 rejected (round 1 F5 `.claude` writes, F16 audience; round 2 F9 lane line).

### Blocking issues

None.

### Non-blocking concerns

- [Edge cases / correctness] Step 2 counts the cut in code points, but the 4096 limit is not a code-point limit. The plan says the plain card has "at most 3500 + 1 + 500 = 4001 characters". With 3500 astral code points (emoji), the card is 7000 UTF-16 units. Telegram counts entity offsets in UTF-16 units, and its length limit is probably counted the same way. I could not check this here: proving it needs a real send. When Telegram refuses such a card (HTTP 400), the plain fallback of step 3 is just as long, so it is refused too and the card is lost. The step 4 test ("a text of 3950 emoji is cut with no broken surrogate pair") passes, but it never checks the length that Telegram sees. — plan step 2, step 4; `apps/dashboard/features/telegram/telegram.mjs:56` (today's cut uses `.slice(0, 4000)` in UTF-16 units) — Fix: measure `CARD_TEXT_MAX` in UTF-16 units (`String.length`) and move the cut back by one when it would split a surrogate pair. Then the 4001 bound holds whichever way Telegram counts. The emoji test then also checks `cardPlain(...).length <= 4096`.
- [Robustness] Step 9 makes `onConductorAsk()` wait for the send result, so it becomes async (or returns a promise). The caller at `apps/dashboard/features/conductor/routes.mjs:460` wraps the call in a sync `try/catch`, and that does not catch a rejected promise. `server.mjs` has no `unhandledRejection` handler (grep found none in `server.mjs` or `core/`). So any throw inside the async body, including a throw before the first `await`, becomes an unhandled rejection, and Node stops the real dashboard. — Fix: step 9 wraps the async body in `try/catch` and logs with `redact()`. Or step 10 adds `.catch(...)` to the call. `onConductorAsk()` returns its promise, so the routes test can `await` it (cases a, e, f, g, k).
- [Tests can fail] Case (l) ("sent at the next tick, before its hold time") only fails without the live check of step 8a when the hold time is large. Step 12 sets `DASH_TELEGRAM_HOLD_MS` "small unless a case says else", and (l) does not say so outright. With a small hold time, the time rule alone releases the card and the case passes on code with no live check. — plan step 12 (l), step 8a — Fix: write "(l) with `DASH_TELEGRAM_HOLD_MS` large".
- [Tests] The new hold test uses a fresh rules file, so the default `r2 quota 80 90` is active. If the fake ctx is copied, `usageNow` gives 85 % (`rules.test.mjs:170`). The first `onTick()` of cases (b), (j) and (l) then also sends a quota card. A check of "sends the run card once" or "sends no run card" that counts every `sendMessage` gives the wrong result. — Fix: in the new test, give `usageNow` no windows, or count only the cards whose text has ` · run `.
- [Tests] Case (k) needs a fake Telegram that answers per request: HTTP 500 for the body that has `the conductor asks you`, and 200 for the others. The existing fake at `rules.test.mjs:151-155` always answers 200. The plan says "the fake Telegram answers HTTP 500 for it", which is clear enough. Say that the new test has its own fake server with this switch.
- [Tests / hygiene] The new test sets `process.env.DASH_TELEGRAM_HOLD_MS`. The existing test deletes `DASH_TELEGRAM_API` in its `finally` (`rules.test.mjs:241`). Step 12 does not say to delete `DASH_TELEGRAM_HOLD_MS` the same way. — Fix: add it.
- [Tests] Step 13, second e2e test: "a test dashboard with the default `envFor()`" must be its own server (`newHome()` + `freePort()` + `startServer(envFor(h, p, { DASH_TELEGRAM_API }))`), not the shared main server of `conductor-helpers.mjs`. If a `telegram.json` lands in the shared `home`, that server has no `DASH_TELEGRAM_API`, so `telegramApi()` (`telegram.mjs:7`) sends the fake token to the real `api.telegram.org`. The test must also `stop()` that server in its `finally`, with `world(..., { h, p })` as in the ask test (`conductor-conductor-settings.test.mjs:5-12,46`). — Fix: say so in step 13.
- [Tests, minor] Step 13 says "The later asks of the test send more cards". By step 9, the `\n` ask at line 31 is a changed open message with no held card, so it sends nothing. Only the `again` ask at line 40, after `done` closed the message, sends a card. The count check after the second ask stays right. The sentence is only loose.
- [Docs] Step 7 adds a new env value, `DASH_TELEGRAM_HOLD_MS`. The env table of `docs/plans-dashboard.md` (lines 1585-1614) lists the other `DASH_*_MS` values, for example `DASH_LEAD_LATE_MS` at line 1605. Step 14 does not add a row for it. — Fix: add a row (default `600000`, at most `86400000`).
- [Edge] Step 9 fallback: the run cards that go out after a failed conductor send skip the mute check, but step 8a drops an entry of a project that is muted now. — Fix: apply the same `mutedNow(project)` drop in the step 9 fallback.

Checked and found correct:
- Step 5: the PR text is built at `rules.mjs:118-120`, with `e.url` as its last line. A card text with no URL line plus `link: e.url || null` avoids the double URL. The changed route check `<b>shop · PR #88 opened · Export CSV</b>` matches cardHtml's first-line rule.
- Step 8a: `groupChats(group).conductor` has `on` and `live` (`features/checklist/routes.mjs:236`). `conductorLive` returns false on an error.
- Step 9 concurrency: load, remove and save happen with no `await` between them, and the removed entries stay local to the call. So two calls cannot both send the same entry.
- Case (j): `onTick()` today saves `save(all.rules, next)` with `next = { ...state }` of its first read (`routes.mjs:70-93`). So (j) fails on that code: the held `shop` entry comes back and the new rule is lost. The tick changes `state.idle` (`idleText` with no state gives `{ since: now }`, `rules.mjs:190`), so it does save. `listPlans` is awaited per project (`routes.mjs:87`), so a fake that waits on a test promise is enough.
- Case (k): HTTP 500 is not 400, so step 3 does not retry and `sendTelegram()` gives false (`telegram.mjs:59-60`). The fallback then sends the run card.
- The existing routes test still passes under the hold: `r3` is removed at line 211, before the run sends at lines 214 and 237. `onConductorAsk` at line 216 sends nothing.
- Step 13: `newHome()` makes only `<h>/.claude` (`conductor-helpers.mjs:283-289`), so the `mkdirSync` of `pipeline-dashboard` is needed. CENTRAL is `CLAUDE_DIR/pipeline-dashboard` (`server.mjs:65`). The test HOME has no `.credentials.json` (`routes/usage.mjs:92`), so the quota rule sends no extra card in the e2e test. The second test fails on the old code: `routes.mjs:452` gates the Telegram call on `!process.env.DASH_NO_NOTIFY`, and the default `envFor()` sets `DASH_NO_NOTIFY: '1'` (`conductor-helpers.mjs:212`).
- Wiring: `dashUrl` exists at `server.mjs:360`, and `CTX` (line 519) does not have it yet. `selQuery` and `ledgerNow` are in `CTX` already. The only consumers of `telegramRoutes`, `TELEGRAM_NEEDS`, `eventTexts` and `sendTelegram` are the files of `features/telegram/` and `features/index.mjs`.
- `envMs(name, def, max)` (`core/env.mjs:10-14`) takes a small value such as 50 and refuses one above the max. This follows the dashboard rule.
- How to verify: each line is a `check-slot.mjs one` row (allow rule `Bash(node .claude/scripts/check-slot.mjs *)`) or `changelog-validate.mjs` (allow rule `Bash(node .claude/scripts/changelog-validate.mjs*)`). No deny rule matches. All the named files exist.

### Edge cases the plan should address

- A dashboard restart while cards are held: until the relays reattach, `ctx.chats` has no conductor chat, so `conductorLive()` is false. If a tick runs in that time, step 8a releases the held card early, and the owner gets two cards for one block. Accepting this is fine ("a second card is better than none"), but say so in step 8a or in the docs.
- The step 9 fallback after a failed conductor card: the mute check (see above).
- `onConductorAsk()` rejects after an await (see above): it must never stop the server.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no new endpoint)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [ ] Docs: current state only respected (the new env value has no row in the env table)
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run

```
Update the plan at .plans/20261218-133305-telegram-readable-cards.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In step 2, measure CARD_TEXT_MAX in UTF-16 units (String.length) and move the cut back by one when it would split a surrogate pair, so the 4001 bound holds whichever way Telegram counts. In step 4, the emoji case also checks cardPlain(...).length <= 4096. (evidence: plan step 2 "counted in code points"; apps/dashboard/features/telegram/telegram.mjs:56)
2. In step 9, make the async onConductorAsk() catch and log its own errors (with redact), or in step 10 add .catch() to the call: the sync try/catch at features/conductor/routes.mjs:460 does not catch a rejected promise, and server.mjs has no unhandledRejection handler. onConductorAsk() returns its promise, so the routes test can await it. (evidence: apps/dashboard/features/conductor/routes.mjs:460)
3. In step 12 case (l), say that DASH_TELEGRAM_HOLD_MS is large, so the case fails without the live check of step 8a. (evidence: plan step 12 "small unless a case says else")
4. In step 12, give the new hold test a usageNow with no windows (or count only the cards with " · run "), so the quota card of the default r2 rule does not change the counts of cases (b), (j) and (l). Give it its own fake Telegram server that answers HTTP 500 for the conductor card in case (k). Delete DASH_TELEGRAM_HOLD_MS in its finally. (evidence: apps/dashboard/features/telegram/rules.test.mjs:151-155,170,241)
5. In step 13, say that the second e2e test starts its own server (newHome, freePort, startServer(envFor(h, p, { DASH_TELEGRAM_API }))), uses world(..., { h, p }) and stops that server in finally, never the shared main server, which has no DASH_TELEGRAM_API. (evidence: apps/dashboard/features/conductor/conductor-helpers.mjs:208-219,283-289; apps/dashboard/features/telegram/telegram.mjs:7)
6. In step 14 and Affected files, add a DASH_TELEGRAM_HOLD_MS row to the env table of docs/plans-dashboard.md (default 600000, at most 86400000). (evidence: docs/plans-dashboard.md:1605)
7. In step 9, drop a removed run card of a project that is muted now before the fallback send, as step 8a does. (evidence: plan step 8a "an entry of a project that is muted now is dropped")

ADD THESE EDGE CASES:
- A dashboard restart while cards are held: until the relays reattach, conductorLive() is false, so step 8a can release a held card early. Accept this and say so in step 8a or step 14.

Do not change anything the validation did not flag.
```

/Users/gorantubic/Workspace/claude-config/.plans/.validations/20261218-133305-telegram-readable-cards-validation-claude-3.md
