**Validation round:** 1

## Plan validation: 20261130-130003-po-questions.md

**Verdict:** APPROVE WITH CHANGES

TLDR: The plan is well grounded. Almost every symbol, line anchor and helper it names exists as stated. Two things are wrong. First, the watcher step reads only active plans, so archived plans (D7) never produce an event. Second, an existing test asserts `questions.source === null`, and the plan does not list it. The other findings are robustness gaps.

### Blocking issues

1. [Discrepancy / Edge case] Step 6 gives `plans` to `ticketsToRead()`, but in `watchProject()` that list has no archived plans. `apps/dashboard/server.mjs:2712` is `const plans = (await listPlans(proj)).filter((p) => !p.archived);`. Because of that, the watcher never reads the tickets of an archived plan whose PR is open or merged in the last 14 days. It never writes a `po-answer` event or a notification for them. This contradicts D7, the Goal (check-after-push answers come "while the PO tests the merged work", after the plan moved to `.plans/done/`), and the `ticketsToRead()` contract that reads `archived`. Only `GET /api/ledger` (`questionsState()` takes `p.plans` from `fullState()`, which includes archived plans, server.mjs:673 and 618-647) would show such rows. The end-to-end test "archived plans count while their PR is open or merged in the last 14 days" passes only if a ledger request triggers the read. The main use case (the PO answers after the merge) then gives no event. Fix: in step 6, keep the full list (`const allPlans = await listPlans(proj); const plans = allPlans.filter((p) => !p.archived);`) and give `allPlans` to `ticketsToRead()`. Make the archived end-to-end test assert a `po-answer` event for the archived plan with no `/api/ledger` call before it.
2. [Breaking changes] The consumer `apps/dashboard/test/watcher.test.mjs:937` `assert.equal(b.questions.source, null);` in "group ledger: the chain of one ticket from two repos" is missing from the list. Plan Contracts (line 78) and Breaking changes (line 127) say this test only asserts `questions.items` is `[]` "which stays true". After step 5, `source` is always `'github-comments'`, so `npm test` fails. Fix: add a step that changes line 937 to `'github-comments'` (and optionally asserts the new empty `note`). List it under Breaking changes.

### Non-blocking concerns

3. [Steps / Harness] The `FAKE_GH` branch in step 10 is written with single backslashes (`/\/issues\/\d+\/comments\?/`, `'\n'`). `FAKE_GH` is a template literal (`apps/dashboard/test/watcher.test.mjs:36-62`): the existing branches double every backslash (`/\\/pulls\\?/`, `'\\n'`). A literal copy becomes `//issues/d+/...` (a JS comment) and breaks the stand-in. Say "double the backslashes, as the other branches do", or write the step with doubled backslashes.
4. [Edge case / D5] Any trusted comment with no marker counts as an answer, and any `<n><letter>` token in it counts. Examples: a developer (`bea-dev`, MEMBER) writes "see step 2b". The owner's own comments that carry no marker (for example the `skill-5-ship` evidence comment) are another source. Such text silently answers q2 with B and sends a `po-answer` event to the conductor. This is the "never guess" risk that D6 guards against. Suggestion: count only tokens at the start of a line (`^\s*(\d{1,3}[A-Za-z])(?![A-Za-z0-9])` and the tokens that follow in a `,`/`and` list on that line). The Goal reply "1B, the finance team sorts by amount" still matches. Add a unit case `'see step 2b'` → `[]`.
5. [Edge case / D10] The `next.states` cap "keeps the last 2,000 entries in insertion order". A JS object keeps the first insertion position when a key is updated, so the cap drops the oldest *first-seen* ids, even when their ticket is still read. A dropped id on a ticket that stays in `tickets` then has no old state. Its next read gives `answered:<c>` ≠ undefined, and an old answer notifies again. Suggestion: delete and set again (move to the end) for each item read this tick, or drop only the states of tickets that left `next.tickets`. Add a unit case.
6. [Edge case / performance] Step 6 reads up to 20 tickets one at a time inside `watchProject()`. `gh()` has a 30 s timeout (server.mjs:1930) and `--paginate` can take several calls. All 20 caches expire together (same TTL), so a slow GitHub can hold the whole tick (`watching`, server.mjs:2827) for minutes for every project after this one. Suggestion: read with a small pool (for example 4 at a time), or start the stale reads in the `Promise.all` of `watchTick()` as the triage read does (server.mjs:2839-2849), and only await them in step 2b.
7. ["How to verify" can fail] The last `node -e` check looks for `No question source is set up yet`. Today that text is only in `server.mjs:1564`. `page/app.js:6212` has `None yet. Questions from agents will show here.` and `docs/plans-dashboard.md:463` has `The "Questions" part stays empty ("None yet.")`. So the check cannot fail for the page or the guide. Add those two old texts to the check.
8. [Consistency] Step 4 `questionsState()` says "for each of the first 20". Use `QUESTION_TICKETS_MAX`, as step 6 does.
9. [Owner decisions] D1 takes the parent plan's open decision (per ticket or per delivery). The parent copy in the working tree already shows it struck out as "Decided in plan 4a (D1)" (`.plans/20261123-100855-orchestrator-parent.md:125`, uncommitted). Context line 28 says the owner said "decide by yourself if possible". That is acceptable, but the decision log of this round should name it, so the owner sees it before the go.
10. [Edge case / D4] `author_association` is computed for the reading token. A PO in an organization with a *private* membership can show as `CONTRIBUTOR` or `NONE` to some viewers. Add this to the existing Open decision, so the owner checks it on the first real run (not verified here: it needs a real GitHub org).

### Edge cases the plan should address

- An answer comment that is edited (1A → 1B): `ticketQuestions()` sees the new body with the old `createdAt`. That gives a choice change and one event. Say so in the docs paragraph, and add a unit or watcher case.
- An answer comment that is deleted: the row goes back to `open` with no event, and `states` holds `open`. A later new answer then gives an event, which is correct. State it.
- A ticket that is moved to another repo or deleted (404 on every read): the error row stays on each tick. Confirm that it is acceptable or keep the last good items (as the plan does).
- Two projects of a group read the same ticket key, and both share one `questionLists` entry (keyed by ticket key, not by project). This is correct for real GitHub. State it in the code comment, so a later per-project cache does not break D13.
- A plan with several tickets: the finish step posts only on the first ticket, but the reader reads all of them (more GitHub calls). This is acceptable. You can cap it with D7.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (`listTriage`/`refreshTriage`/`triageFor`/`triageLists`/`TRIAGE_JQ`/`triageReader` server.mjs:2003-2045, `STALE_RUN_MS` :2317, `loadWatch` blank :2335, `const bySlug` :2713, `ledgerState` questions :1564, `ticketKey` groups.mjs:56, `eventLine` conductor.mjs:62, `CK_CHIP` app.js:6010, Questions box app.js:6209-6212, dashboard.test.mjs:3791/3813/3831-3832, docs anchors :421/:437/:461/:463, roadmap line 31 "phase 4 is not written yet"). One exception: finding 1 (the archived plans are not in `plans`).
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done): watcher.test.mjs:937 is missing (finding 2)
- [x] Wiring & registration matches the code
- [x] Scope stays inside the goal; no open decision is taken silently (D1 is stated; see finding 9)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope: no new endpoint, `/api/ledger` access unchanged. The other-project scope is covered by the D13 test.
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (no contract source; the marker text is taken from the finish-step plan, line 160)
- [ ] "How to verify" commands are real and can fail: the last command cannot fail for the page or the docs (finding 7)

```
Update the plan at .plans/20261130-130003-po-questions.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In step 6, give ticketsToRead() the full plan list, archived plans included. watchProject() today has `const plans = (await listPlans(proj)).filter((p) => !p.archived);`, so archived plans with an open or recently merged PR never give a po-answer event. Keep `allPlans = await listPlans(proj)` and give it to ticketsToRead(). Make the archived end-to-end test assert a po-answer event with no /api/ledger request before it. (evidence: apps/dashboard/server.mjs:2712)
2. Add apps/dashboard/test/watcher.test.mjs:937 `assert.equal(b.questions.source, null);` to Contracts and Breaking changes, and add a step that changes it to 'github-comments'. The plan says that this test only asserts items is []. (evidence: apps/dashboard/test/watcher.test.mjs:936-937)

SHOULD FIX:
1. In step 10, write the FAKE_GH branch with doubled backslashes (`\\/issues\\/\\d+\\/comments\\?`, `'\\n'`), because FAKE_GH is a template literal. (evidence: apps/dashboard/test/watcher.test.mjs:36-62)
2. In D5 and answerTokens(), count only tokens at the start of a line (and the comma or "and" list that follows on that line), so prose such as "see step 2b" by a member is not an answer. Add a unit case. (evidence: plan D5, step 1 answerTokens)
3. In answerEvents(), refresh the position of each state that is read this tick (delete, then set), or drop only the states of tickets that left `tickets`, so the 2,000 cap never drops a live id and notifies an old answer again. Add a unit case. (evidence: plan step 1 answerEvents)
4. In step 6, read the stale tickets with a small pool, or start them in watchTick()'s Promise.all, so that 20 serial gh calls (30 s timeout each) do not hold the tick. (evidence: apps/dashboard/server.mjs:1930, 2827-2849)
5. Make the last "How to verify" command also look for `None yet. Questions from agents` in page/app.js and `stays empty ("None yet.")` in docs/plans-dashboard.md. (evidence: apps/dashboard/page/app.js:6212, docs/plans-dashboard.md:463)
6. In step 4, use QUESTION_TICKETS_MAX instead of "the first 20". (evidence: plan step 4)
7. Add to the Open decision that a PO with a private organization membership can show as CONTRIBUTOR or NONE. (evidence: plan D4)

ADD THESE EDGE CASES:
- An edited answer comment (1A to 1B) gives one choice-change event.
- A deleted answer comment sets the row back to open, with no event.
- A ticket that gives 404 on every read keeps its last items and shows one error row.
- Two projects that read the same ticket share one questionLists entry (keyed by ticket); D13 filters by plan slug.

Do not change anything the validation did not flag.
```
