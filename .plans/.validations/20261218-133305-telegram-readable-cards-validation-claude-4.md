**Validation round:** 4

## Plan validation: 20261218-133305-telegram-readable-cards.md

**Verdict:** APPROVE WITH CHANGES

The round 3 edits are consistent with the code and with each other. The new cases (k) to (o) can each fail without their feature, and the test setup can be built. No blocking issue. Three wording gaps in step 9 can lead an implementer to a duplicate card or an unclear match. They should be fixed, but they do not give wrong or unsafe work. The plan already accepts a second card as the worst case.

### Blocking issues

None.

### Non-blocking concerns

- [Steps 7/8/9 consistency] Step 9 does not say how the "those entries" of the result step are found again after the fresh load. Held entries have no id (`{ at, project, group, text, link }`, step 7). — plan step 9 ("remove those entries (a fresh load …)"). — Without a key, an implementer can remove or send by `group` alone. That also catches an entry that `onEvents()` held for the same group during the `await`, so it is removed with no card (true branch) or sent early (false branch). — Say that the result step matches on `group` plus the exact `sending` value that this call wrote (or add an `id` to each entry), and acts only on matched entries that are still in the file.
- [Steps 8a/9 double release] The false branch of step 9 says "remove them and send their run cards at once". It does not say "only the entries still in the file after a fresh load". When the conductor send takes more than 60 s (a blocked event loop: `request()` in `features/telegram/telegram.mjs:32-45` has an idle timeout of 10 s per request and a second request for the 400 fallback), a tick can release the entry by step 8a first. A failed send then sends the same run card again. — plan steps 8a and 9; `telegram.mjs:35,41`. — Make both branches read the file again and act only on the matched entries that are still there. Then the tick release and the failed-send release cannot both send one entry.
- [Step 9 wording] "send the conductor card … when `open` is false or the group had held entries": with `open: true`, it is not clear whether an entry with a fresh `sending` mark of another call counts. If it counts, a second conductor card goes out with nothing to release. — plan step 9, case (m). — Say "the group had held entries that this call takes (no fresh `sending` mark)".
- [Step 9 result vs step 6 `send()`] `send(c, cards)` of step 6 starts each send and does not give a result. The current `send` at `features/telegram/routes.mjs:30` gives nothing. Step 9 needs the boolean of the conductor card's `sendTelegram()`. — Say that step 9 calls `sendTelegram(c, cardPlain(card, { short: c.short }), { html: cardHtml(card, { short: c.short }) })` itself (or that `send()` gives the promises), so that short mode also applies to the conductor card.
- [Step 9 ready check] The current `onConductorAsk()` returns at once when `!ready(c)` (`features/telegram/routes.mjs:99`). Step 9 does not say that this check stays. Without it, the entries get a mark and the card is not sent (`sendTelegram()` gives false for no chat id). The false branch then sends run cards that also fail. — Keep the `ready(c)` return first.
- [Step 4 wording] Step 4 says "a line break 100 code points before the limit", but step 2 measures in UTF-16 units. For the ASCII test text the two are the same. Write "units" so the wording does not conflict.

### Edge cases the plan should address

- `onEvents()` holds a new card for group `shop` while `onConductorAsk('shop', …)` waits for Telegram. The new entry has no mark, so it must stay held after the result step. Add one assert to case (j) or (m): an entry added during the await stays in `state.held`.
- The conductor send ends after more than 60 s, and a tick released the entry in between. The failed branch must not send it again (see the second concern above).

### Checks done (round 3 edits)

- Step 2 (UTF-16 cut): `String.length` counts UTF-16 units. 3950 emoji give 7900 units. A cut of 3499 units would split the pair at units 3498–3499, so the "one less" rule keeps 3498 units plus `…`. The test fails on a plain `slice(0, 3499)` (a lone high surrogate). The test can check this with `String.prototype.isWellFormed()` (Node 20+) or a regex.
- Step 7 (redaction): `redact()` at `core/watch.mjs:338-346` hides `token=…`, `sk-…` and a URL query. Only the card text is redacted, not `link`, so the `?sel=` and `?checklist=` links stay whole. Case (n) fails on the old code, because `onEvents()` sends `r.texts` unredacted (`routes.mjs:58-64`).
- Step 7 overflow mute and case (o): this needs a `mutedNow` per project name in the new test's ctx (the existing ctx has `mutedNow: () => false`, `rules.test.mjs:169`). The plan implies this but does not say it.
- Step 8a and case (l): the live check comes from `groupChats(group).conductor.{on,live}` (`features/checklist/routes.mjs:236`). The check is exported (`:396`), and `ledgerNow` is in CTX (`server.mjs:528`). With a large hold, case (l) can fail only through the live check. That is correct.
- Step 8c and case (j): today `onTick()` saves `all.rules` and `{ ...state }` of its first read (`routes.mjs:70-93`), so the held entry comes back. Case (j) fails on that. `onTick()` is awaited by the watcher (`features/watcher/watcher.mjs:678`), so two ticks never overlap.
- Case (k): a 500 is not a 400, so `sendTelegram()` makes no plain retry and gives false. The run card's HTML starts with `<b>shop · run …`, so the fake server answers it with 200. This case is feasible.
- Case (m): a `sending` mark written by the test into the file controls both paths. Without the mark check, a tick (small hold) or a second ask takes the entry, so the case fails.
- Step 12 setup: with no usage windows, `quotaTexts` sends nothing, so the counts hold. The `DASH_TELEGRAM_HOLD_MS` delete and `holdMs()` read at each call match `envMs()` (`core/env.mjs:10-14`).
- Step 13 first e2e: `conductorAsk()` today calls Telegram only under `!open && !DASH_NO_NOTIFY` (`features/conductor/routes.mjs:452-460`). The ask test sets `DASH_NO_NOTIFY: ''` (`conductor-conductor-settings.test.mjs:10`). The throwaway HOME has no `usage-claude.json` and no `.codex/sessions`, and the keychain read is skipped for a HOME that is not the real one (`routes/usage.mjs:39-43, 93`). So no quota card comes, and the "exactly one" count holds. The 30 open PRs of `world()` send nothing under the default rules. `newHome()` makes only `<home>/.claude` (`conductor-helpers.mjs:283-289`), as step 13 says. The test file must also import `mkdirSync` and `node:http`, which its current import line (`:2`) does not have. This is an implementation detail.
- Step 13 second e2e: the default `DASH_NO_NOTIFY: '1'` (`conductor-helpers.mjs:212`) makes it fail on the old code. It uses its own server and HOME.
- Step 14: the `DASH_LEAD_HOLD_MAX_MS` row exists at `docs/plans-dashboard.md:1606`. The Owner message item is at `:1214`, the rules rows at `:839,841`, and the mute sentence at `:845`.
- Context "Not in scope": correct. `POST /api/notify` (`routes.mjs:115-147`) and `onTick()` already read, change and write the file in one process, and step 10 calls `onConductorAsk()` only under `holdsLock()`.
- Allow rules: `Bash(node .claude/scripts/check-slot.mjs *)` (`.claude/settings.json:38`, `auto-pipeline.sh:82`) and `Bash(node .claude/scripts/changelog-validate.mjs*)` (`settings.json:49`). No test runner command is outside the test line.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: `onConductorAsk` has one caller at `features/conductor/routes.mjs:460`; `onEvents` and `onTick` callers at `watcher-notify.mjs:109`, `watcher.mjs:678`)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no new endpoint; per-group scope covered by case f)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run

```
Update the plan at .plans/20261218-133305-telegram-readable-cards.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In step 9, say how the result step finds the entries of this call again after the fresh load: match on group plus the exact `sending` value that this call wrote (or give each held entry an `id`). Say that both the true branch and the false branch act only on matched entries that are still in the file. Then an entry that a tick released after 60 s is not sent a second time, and an entry that onEvents() held during the await is not touched (evidence: plan steps 8a and 9; features/telegram/telegram.mjs:35,41).
2. In step 9, write "the group had held entries that this call takes (no fresh `sending` mark)" for the open: true send condition (evidence: plan step 9, case m).
3. In step 9, say that the conductor card is sent with sendTelegram(c, cardPlain(card, { short: c.short }), { html: cardHtml(card, { short: c.short }) }) directly (or that send() gives its promises), so that step 9 gets the boolean and short mode applies (evidence: features/telegram/routes.mjs:30).
4. In step 9, keep the current early return when Telegram is not ready (`!ready(c)`) before any mark is written (evidence: features/telegram/routes.mjs:99).
5. In step 12, say that the new test's ctx has a `mutedNow(name)` that the test can switch per project name, for cases (h), (k) and (o) (evidence: rules.test.mjs:169 has `mutedNow: () => false`).
6. In step 4, write "100 units before the limit" instead of "100 code points", to match step 2.

ADD THESE EDGE CASES:
- In case (j) or (m): a run card that onEvents() holds for the same group while onConductorAsk() waits for Telegram stays in state.held after the result step.
- The conductor send ends after more than 60 s, and a tick released the marked entry in between: the false branch does not send that run card again.

Do not change anything the validation did not flag.
```
