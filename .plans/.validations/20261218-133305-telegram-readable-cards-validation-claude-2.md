**Validation round:** 2

## Plan validation: 20261218-133305-telegram-readable-cards.md

**Verdict:** APPROVE WITH CHANGES

The round 1 edits fit the code. Step 1 keeps `redact()` exactly the same. The DASH_NO_NOTIFY change breaks no existing test. Step numbers inside the plan are right. No blocking issue. Five should-fix items: two make test cases (j) and (a)-(i) prove what the plan says they prove, one makes the e2e write work, and two are small accuracy points.

### Blocking issues

None.

### Non-blocking concerns

- [Tests / case (j)] Case (j) does not prove the step 8c fix unless the test controls two things. (1) The hold time. Step 12 sets `DASH_TELEGRAM_HOLD_MS` "small" for all hold cases. If the `shop` entry is already due when `onTick()` starts, step 8a releases it before the `await`, so `onConductorAsk()` during the wait finds nothing held, and the "no `shop` entry" check passes even when 8c saves the first read. (2) A forced save. Today `onTick()` saves only when `JSON.stringify(next) !== JSON.stringify(state)` (`apps/dashboard/features/telegram/routes.mjs:93`). If the idle state does not change in that tick, code without 8c does not save, and the "new rule is in the file" check passes. — evidence: `routes.mjs:67-95`; `holdMs()` is read per call (step 7) — fix: in (j), set `DASH_TELEGRAM_HOLD_MS` large (for example 60000) before the tick and small only after the release. Use an idle rule that is new in that tick, so `state.idle` goes from empty to `{ since, sent: false }` and the old save path runs. Feasibility is fine: the fake ctx is a plain object, and `onTick()` reads `ctx.listPlans` at call time (`routes.mjs:87`), so the test can swap in a function that waits on a promise.
- [Tests / routes test] The hold cases (a), (b), (e), (f), (g) and (i) need an active `conductor-asks` rule, and (a)-(i) need an active `run-failed` rule. The existing routes test removes `r3` (conductor-asks) at `apps/dashboard/features/telegram/rules.test.mjs:211`, and the plan does not say to add it again. Without that rule, `asksOn()` is false, nothing is held, and (a) fails for the wrong reason. — evidence: `rules.test.mjs:211`, `rules.test.mjs:186` — fix: say in step 12 that the hold cases add `{ kind: 'conductor-asks' }` with `POST /api/notify` first, or run them in a new test with a fresh `central`. A new test also keeps the existing count checks (`texts.length, 4` at `rules.test.mjs:226`) unchanged.
- [E2E / step 13] Step 13 writes `<test home>/.claude/pipeline-dashboard/telegram.json`, but `newHome()` makes only `<home>/.claude/` (`apps/dashboard/features/conductor/conductor-helpers.mjs:283-286`). If the test writes before `startServer()`, the `pipeline-dashboard` folder may not exist, and `writeFileSync` throws ENOENT. The path itself is right: the conductor `envFor()` sets no `DASH_CLAUDE_DIR`, and `CENTRAL = path.join(CLAUDE_DIR, 'pipeline-dashboard')` (`apps/dashboard/server.mjs:63-65`). — fix: add `mkdirSync(..., { recursive: true })` before the write, or write after the server started.
- [Tests / step 10] No test proves the DASH_NO_NOTIFY change. The ask e2e test already starts its server with `DASH_NO_NOTIFY: ''` (`conductor-conductor-settings.test.mjs:10`), so it passes with or without the change. — suggestion: in the routes or e2e test, add one ask with `DASH_NO_NOTIFY=1` that still sends the Telegram card. Or say in Tests why this is not covered.
- [Accuracy / PR card] A PR card's text already ends with the PR URL line (`rules.mjs:118`, test `rules.test.mjs:53`), and step 5 also gives it `link: e.url`. So the card shows the URL and then an Open link to the same URL. — suggestion: accept this and say so, or leave `link` null for PR cards. Do not change `texts`.
- [Header] The Lane line says "R1 size: 11 files", but Affected files now lists 12 (two were added in round 1: `core/watch.mjs`, `test/watch.test.mjs`). The lane stays `full` either way. — fix: change the count to 12.

### Checked and fine (round 1 edits)

- Step 1: `redact()` is the replacements plus `.slice(0, 500)` (`apps/dashboard/core/watch.mjs:338-346`). `redactFull(text).slice(0, 500)` gives the same output, and the existing test (`apps/dashboard/test/watch.test.mjs:71-82`, including the 2000-character length check at line 81) keeps passing. The new test fails without the export.
- Step 2: the cut rules (code points with `Array.from`, a back-off of 300 or 100, a hard cut at `CARD_TEXT_MAX - 1` plus `…`, the link outside the cut) are clear and testable. The three cut tests of step 4 each fail without the feature. `CARD_TEXT_MAX` 3900 plus a short link stays under 4096.
- Step 3: `request()` gives `{ ok, status }` (`telegram.mjs:39`), so an HTTP 400 check is possible. The plain cut of 4000 stays for the callers without `html`.
- Step 8: the current `onTick()` loads once, awaits `ctx.listPlans` per project, then saves `all.rules` (`routes.mjs:70-93`). Parts 8a and 8c remove the lost-write race. The quota work of 8b has no `await`.
- Step 9: the drop happens only with a send. A paused rule changes nothing, and step 8a releases the entries at the next tick. Case (g) covers it.
- Step 10: the Telegram call sits inside `!open && holdsLock() && !process.env.DASH_NO_NOTIFY` (`apps/dashboard/features/conductor/routes.mjs:452-461`). No existing test depends on Telegram being off through DASH_NO_NOTIFY. Only `features/telegram/*.test.mjs` set `DASH_TELEGRAM_API` or write a `telegram.json`; `grep` found no test home with a `telegram.json`. So every test dashboard has `ready(c)` false and sends nothing. `onEvents()` is called with no DASH_NO_NOTIFY check (`apps/dashboard/features/watcher/watcher-notify.mjs:109`), as the plan says.
- Step 12 (a)-(i): (a) fails on the old code, which sends two messages. (b) fails with no release. (e) fails on the old code, which ignores `open` and sends. (f), (g) and (i) fail as the Tests section says. (h) fails with the old text filter (`routes.mjs:62` matches only `' · run failed · '`, and `rules.mjs:130` writes `' · run blocked · '`). (c) and (d) guard against holding too much and pass on the old code; the plan does not claim otherwise.
- Wiring: `dashUrl` is declared at `server.mjs:360` but is not in `CTX` (`server.mjs:519-528`), so step 11 is needed. `selQuery`, `ledgerNow` and `telegramNow` are already in `CTX`. `groupChats()` gives `conductor.on` and `conductor.live` (`apps/dashboard/features/checklist/routes.mjs:230-236`) and is exported (`:396`).
- Step references: step 9 "by step 8a", Tests "(step 1)", "(step 4)" and "cases (a) to (j) of step 12" all point to the right steps.
- Affected files: every file that a step edits is listed (`core/env.mjs` is only imported). `features.test.mjs` is a check, not an edit. Importing from `core/` is allowed.
- Verify commands: the `check-slot.mjs` rows match `Bash(node .claude/scripts/check-slot.mjs *)` (`.claude/settings.json:38`, and `RUN_EXTRA_ALLOW` in `auto-pipeline.sh:82`). `changelog-validate.mjs` matches `.claude/settings.json:49`. No runner outside the test line.

### Edge cases the plan should address

- The conductor goes off (`on` false) while its run card is held. The card then waits the full hold time, though no conductor message can come any more. This is acceptable as written; the docs of step 14 could say "at most 10 minutes".
- A conductor message about another topic drops a held run card of the same group (decision 1A). This is accepted by decision 1A. Step 14 should say it in the docs, so the owner knows that the conductor's card replaces the watcher card.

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
- [ ] Tests for logic changes respected (case (j) setup and the conductor-asks rule of the hold cases need the fixes above; the DASH_NO_NOTIFY change has no test)
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run

```
Update the plan at .plans/20261218-133305-telegram-readable-cards.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In step 12 case (j), set DASH_TELEGRAM_HOLD_MS large (for example 60000) while the shop entry is held and during the tick, and small only after the release, so step 8a does not release the entry before the await. Use an idle rule that is new in that tick, so state.idle changes and the old save path would run. (evidence: apps/dashboard/features/telegram/routes.mjs:67-95, line 93 saves only on a change)
2. In step 12, say that the hold cases first add an active conductor-asks rule with POST /api/notify (the existing test removes r3), or run them in a new test with a fresh central folder. (evidence: apps/dashboard/features/telegram/rules.test.mjs:211)
3. In step 13, make the folder <test home>/.claude/pipeline-dashboard with mkdirSync recursive before the telegram.json write. (evidence: apps/dashboard/features/conductor/conductor-helpers.mjs:283-286 makes only <home>/.claude)
4. Add one test that a conductor ask still sends the Telegram card with DASH_NO_NOTIFY=1, or say in Tests why it is not covered. (evidence: apps/dashboard/features/conductor/conductor-conductor-settings.test.mjs:10 runs with DASH_NO_NOTIFY '')
5. In step 5, decide on the PR card link: the text already ends with the PR URL (rules.mjs:118). Leave link null for PR cards, or say that the duplicate is accepted. (evidence: apps/dashboard/features/telegram/rules.mjs:118)
6. Change the Lane line to "R1 size: 12 files". (evidence: the Affected files section lists 12 files)

ADD THESE EDGE CASES:
- The conductor is switched off while its run card is held: the card waits up to the hold time (say "at most 10 minutes" in the docs of step 14).
- A conductor message about another topic drops the held run cards of its group (decision 1A): say it in the docs of step 14.

Do not change anything the validation did not flag.
```

.plans/.validations/20261218-133305-telegram-readable-cards-validation-claude-2.md
