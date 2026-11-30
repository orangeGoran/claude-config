**Validation round:** 3

## Plan validation: 20261130-130003-po-questions.md

**Verdict:** APPROVE WITH CHANGES

Scope of this round: the trusted-logins feature (D19 to D24) and every place it touches. The rest of the plan was checked in rounds 1 and 2 and is not checked again here, except where D19 to D24 change it.

Checked against source (all exist as the plan states):
- `apps/dashboard/server.mjs`: `LEDGER_DIR` (1434), `conductorFile()` (1438), `loadConductor()` (1444), `saveConductor()` with tmp + rename (1446-1451), `ledgerState()` and its `questions: { source: null, … 'No question source is set up yet.' }` line (1501, 1564), `groupChatProj()` (1639-1645: `safeGroup` + some registered project has the group), `loadJson(f, fallback)` (175), `crossSiteReason()` (148-158), the `BIND`/`LOOPBACK` check and the `crossSiteReason` check at the top of the handler (4469-4473), the `POST /api/conductor` block (4691-4701), `triageReader()` (2040), `refreshTriage()` (2017-2025: a failed read also sets `at`), watchProject step 1b and the `listPlans(proj)).filter` / `bySlug` lines (2688-2713), `STALE_RUN_MS` (2317), `loadWatch()` `blank` (2335), `holdsLock()` (2347), `CENTRAL` under `HOME` (52-54).
- `apps/dashboard/page/app.js`: `byId` (60), `selectionIn` (152), `answer()`/`post()` (3378-3392: a 400 `{ error }` JSON comes back to the caller), `CK_CHIP` (6010), `checklistHtml()` (6145-6215, the Questions box at 6209-6212), `renderChecklist()` (6257-6325, the paint guard at 6292, the `ckCond` listener at 6295-6303), the `watchSubmodules` comma field (3886).
- `apps/dashboard/page/app.css`: `.ck-*` rules 1156-1193, `.ck-cond*` at 1190-1193.
- Tests: `dashboard.test.mjs` checklist page test (3787-3832, old assertions at 3831-3832), conductor-box test (3758-3776, `questions: { items: [] }`), the renderChecklist harness test (3585-3698); `watcher.test.mjs` `TICK = 300` (21), `post` (180), `ticks()` (183), `getLedger()` (887), the `Origin: https://evil.example` → 403 pattern (697, 1103).
- `docs/plans-dashboard.md:463` holds the paragraph the plan replaces; `:472` documents `POST /api/conductor` in the same style the plan mirrors.

### Blocking issues

- [Tests / Breaking changes] Step 8 breaks the existing renderChecklist harness test, and the plan does not list it. — `apps/dashboard/test/dashboard.test.mjs:3585-3618` extracts the real `renderChecklist()` with `pick()` and runs it with a stub `els` map that has only `detail`, `logbody`, `logpane`, `logtitle` and `ckEdit` (3592-3597), and with no `document` in scope. Step 8 (plan line 187) adds `byId('ckTrustedSave').addEventListener(…)` with no null check ("`byId('ckTrustedSave')` is never null there") and a paint guard that reads `document.activeElement`. — In that harness every paint throws `TypeError` (no `ckTrustedSave` stub), and every tick call with no selection (`p5` at 3640) throws `ReferenceError: document is not defined`. Step 9's `node --test apps/dashboard/test/dashboard.test.mjs` fails, and the Affected files / Breaking changes / step 9 name only the checklist page test. — Fix: in step 8, guard the listener as `ckCond` is guarded (`const ts = byId('ckTrustedSave'); if (ts) ts.addEventListener(…)`) and read the focus through a small page helper (or `typeof document !== 'undefined'`); in step 9 and Affected files, update the renderChecklist harness test (add `ckTrustedSave` and `ckTrusted` stubs and a `document = { activeElement: null }` stub) and add cases there: a tick with `activeElement.id === 'ckTrusted'` does not paint, a call by the owner (`byUser`) paints. This also gives the D21 focus rule a unit test (rule "Tests for logic changes"; today only the browser test checks it, plan line 262).

- [Tests] The end-to-end case "a trusted login set in the checklist makes an outside PO's answer count" cannot pass reliably as written. — Plan line 241: "after the baseline of `#31`, add a reply `1B` by `ana-po` with `CONTRIBUTOR` → after 2 ticks the item stays `open` … POST … The next `GET /api/ledger` → … the item `answered` …, with no new `/issues/31/comments` call". The cache is read again only after `QUESTION_TTL = 5 * WATCH_MS` (plan line 175, D8), and `TICK = 300` (`apps/dashboard/test/watcher.test.mjs:21`), so 2 ticks (`ticks(2)` = 1000 ms, line 183) is less than one TTL (1500 ms). — (a) "stays open" after 2 ticks passes only because the cache has no reply row yet, so it does not prove that a `CONTRIBUTOR` reply is ignored; (b) the GET right after the POST shows `open` (the rows still lack the reply), so the `answered` assertion fails, or passes only when a tick happened to re-read; (c) "no new comments call" is a timing race with the watcher's own TTL re-read. — Fix: after adding the reply, wait until `ghCalls('pq-web')` has one more `/issues/31/comments` line (the reply is in the cache), then assert `open` and no event; then POST, then assert the GET gives `answered` and `trusted: ['ana-po']`. Drop the "no new comments call" assertion (the case "a ledger request starts no read", plan line 240, already proves that GET starts no read), or note the call count right before the GET and accept only the watcher's TTL reads.

### Non-blocking concerns

- [Discrepancy] Step 12 quotes text that is not in the roadmap. — Plan line 191: "replace `phase 4 is not written yet`". `docs/roadmap.md:31` (also on `origin/main`) says "phase 4 is split into 4a to 4d, and 4a (the PO answers on the ticket comments, `.plans/20261130-130003-po-questions.md`) is planned". — Change step 12 to replace that clause with "… and 4a … (`.plans/done/20261130-130003-po-questions.md`) is built".
- [Consistency] The `questionsState` signature has three forms. — Plan line 107 `questions: questionsState(projs)`; step 4 (line 182) `questionsState = (group, stateProjects)`; step 5 (line 184) `questionsState(group, projs)`. — Make line 107 `questionsState(group, projs)`.
- [UX / D21] A failed Save loses what the owner typed. — Step 8 (line 187) does `body._ck = null; renderChecklist(true);` also after an `{ error }` alert, and a `byUser` paint ignores the focus guard, so the field goes back to the saved list; the browser test (line 262) types `bea_po`, sees the alert, and then the typed text is gone. — Repaint only on success, or put the typed text back into `#ckTrusted` after the paint on an error.
- [UX / D21] Enter in `#ckTrusted` does nothing (no form, no key listener). — Plan line 187. — Add an Enter key listener that clicks `#ckTrustedSave`, or wrap the field in a `<form>` with a submit listener.
- [Edge / D21] `maxlength="2000"` is below the longest valid list. — 50 logins of 39 characters joined with `, ` are 50*39 + 49*2 = 2048 characters (D22 allows this). Such a list shows, but the owner cannot type in the field. — Use `maxlength="2100"` or no `maxlength` (the server checks the list).
- [Edge / D22] The login rule refuses some real logins. — `GITHUB_LOGIN_RE` (plan line 164) refuses `_` (Enterprise Managed Users have logins like `ana_example`) and old logins with a trailing or double hyphen. Such a PO is usually a member anyway, so D4 covers them; say so in D22, so the refusal is a known limit and not a surprise.
- [Edge / D19] Adding a login can send many notifications at once. — D19 (plan line 54): one `po-answer` event and one notification per question the login now answers, also for old answers on every ticket of the group. Fine for the conductor; say in D19 (and the guide paragraph of step 11) that a new trusted login can give several notifications on the next tick.
- [Edge / D20] A hand-edited `questions.json` with `"@ana-po"` drops that login silently. — `questionSettings()` (plan line 165) keeps only strings that match `GITHUB_LOGIN_RE` and does not strip `@`, while `checkLogins()` does (line 166). — Strip one leading `@` and trim in `questionSettings()` too, so the file and the route read the same.

### Edge cases the plan should address

- A login added while the read of a ticket is failing — `questionsFor()` builds items from the old rows, so the ledger shows `answered`, but the ticket is not in `okKeys` (step 6), so the event comes only after the next good read. Correct, but say it in D19 so the delay is expected.
- A login removed and added again — the state goes `answered:B` → `open` → `answered:B`, which is a second event (D10). Consistent with D10; name it in D19 so the test author knows it is intended.
- The Save button pressed twice fast — two POSTs with the same body; both write the same file through tmp + rename (`saveConductor()` pattern, `server.mjs:1446-1451`). Harmless; no change needed.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated (except the stale roadmap quote of step 12)
- [x] Reference implementation mirrored, deviations justified (`conductorFile()`/`POST /api/conductor`/`ckCond` mirrored; the own file and the row cache are justified in D20 and D24)
- [ ] Breaking changes for changed symbols listed (consumer search done) — the renderChecklist harness test (`dashboard.test.mjs:3585`) is missing
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently (the owner decided the trust list on 2026-11-30; the parent plan line 101 records it)
- [ ] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint — the route cases are listed (200, 400 ×3, 403), but the trusted end-to-end case has a timing flaw
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected — the D21 focus guard and the Save listener have no unit test
- [x] Docs: current state only respected
- [x] Contracts respected (no shared contract source)
- [x] "How to verify" commands are real and can fail

```
Update the plan at .plans/20261130-130003-po-questions.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In step 8, guard the Save listener as ckCond is guarded (const ts = byId('ckTrustedSave'); if (ts) ts.addEventListener(...)) and read the focus in a way that does not throw when document is missing. In step 9, Affected files and Breaking changes, add the renderChecklist harness test of dashboard.test.mjs: add ckTrustedSave and ckTrusted stubs and a document = { activeElement: null } stub, and add two cases: a tick while activeElement.id is 'ckTrusted' does not paint; a call with byUser paints. (evidence: apps/dashboard/test/dashboard.test.mjs:3585-3618, the els stub at 3592-3597 has only ckEdit; the tick call at 3640)
2. In the end-to-end case "a trusted login set in the checklist makes an outside PO's answer count", after adding the CONTRIBUTOR reply wait until ghCalls('pq-web') has one more /issues/31/comments call before asserting "open, no event"; then POST and assert the ledger item is answered. Remove the "no new /issues/31/comments call" assertion (the "a ledger request starts no read" case covers it). (evidence: apps/dashboard/test/watcher.test.mjs:21 TICK = 300 and :183 ticks(); plan line 175 QUESTION_TTL = 5 * WATCH_MS)

SHOULD FIX:
1. In step 12, replace the clause "phase 4 is split into 4a to 4d, and 4a (... .plans/20261130-130003-po-questions.md) is planned" (the text "phase 4 is not written yet" is not in the file). (evidence: docs/roadmap.md:31)
2. In the Reference implementation, write questionsState(group, projs) as in steps 4 and 5. (evidence: plan lines 107, 182, 184)
3. In step 8, on a failed Save keep the typed text in #ckTrusted (repaint only on success, or put the text back after the paint). (evidence: apps/dashboard/page/app.js:6295-6303 repaints after an error)
4. In step 8, make Enter in #ckTrusted save (a key listener or a form submit).
5. In step 8, use maxlength="2100" or no maxlength: 50 logins of 39 characters with ", " are 2048 characters.
6. In questionSettings(), trim and strip one leading @ as checkLogins() does.
7. In D22, say that logins with "_" (Enterprise Managed Users) or old logins with a trailing or double hyphen are refused, and that D4 covers such a PO when the PO is a member.
8. In D19 and the step 11 guide paragraph, say that a new trusted login can give several po-answer notifications on the next tick (one per question it already answered).

ADD THESE EDGE CASES:
- A login added while the read of a ticket fails: the ledger shows answered at once, the event comes after the next good read.
- A login removed and added again gives a second po-answer event (D10 rule).

Do not change anything the validation did not flag.
```
