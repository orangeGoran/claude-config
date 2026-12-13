**Validation round:** 2

## Plan validation: 20261212-222204-po-review-handoff.md

**Verdict:** APPROVE WITH CHANGES

The 3h-1 symbols (`sprint-issue.mjs` `safeText`/`prsKnown`/`sprintIssueBody`, `issue-sync.mjs` `sprintIssueSync`, `fake-gh.mjs`, the 3h-1 SPRINTS_NEEDS keys) were checked against the text of `.plans/20261212-210942-sprint-tracking-issue.md` (steps 3, 5, 6), not against the tree. Everything else was checked in the tree. Most round-1 fixes are applied consistently: the import cycle is gone (issue-sync calls `reviewSection()`, passes `reviewText`); `recordsOf` has the default `() => []`; `report()` gets an optional 4th argument that fits the current helper (`watcher-helpers.mjs:226-227`) and the `finishDone` regex matches the extra text; `PR_READ_JQ` has `state`; `parsePrRead()` covers the `{ ok, out }` / `{ ok: false, output }` shapes of `gh()` (`routes/gh-lists.mjs:16-25`). Two round-1 fixes (the D4 pending mark and the D5 per-login split) interact with D3 ("a record with `requested` is final") and make new defects.

### Blocking issues

1. [Edge cases / plan consistency] The per-login split can stop half way, and the D3 finality rule then drops the rest for ever, silently. — Plan step 5 POST bullet: "each counts toward `POST_MAX`; logins left over wait for the next tick" and "the taken logins go into `requested`"; step 5 (c): only items "with no record `requested`" are handled; D3: "A record with `requested` set is final". — Example: trusted `[ana-po, bo-po, cy-po, ext-po]` (`ext-po` not a collaborator, which `docs/plans-dashboard.md:749` allows). PR #7: combined POST 422 (1), ana-po ok (2), bo-po ok (3), cy-po ok (4), ext-po 422 (5). PR #8 in the same tick: combined 422 counts as the 5th... the cap is hit before any per-login POST, or, with the order reversed, PR #7 stops after ana-po and `requested: ['ana-po']` makes the record final, so bo-po and cy-po never get a request and no error names them. With 10 trusted logins (REVIEW_MAX) and one non-collaborator the split needs 11 POSTs, more than `POST_MAX = 5`, so it can never finish. Related: step 5 (a) sets `requested: posting.logins`, which overwrites the logins that earlier per-login POSTs of the same split already took; and the plan does not say that `requested` is saved after each per-login success (a crash in the middle loses the earlier successes from the record). — Wrong data: a PO the owner configured is never asked, and nothing shows it. — Fix (one of): (A) check the cap only before a PR starts, and let the split of one PR finish in the same tick (it can go over `POST_MAX` by at most `REVIEW_MAX`); or (B) keep the left-over logins in the record (`pending: [logins]`) and make D3 read "final when `requested` is set and `pending` is empty". In both: step 5 (a) merges `posting.logins` into the existing `requested`; each per-login success saves `requested` at once. Add a unit test: 10 trusted logins, one refused → after the step(s), 9 logins in `requested`, the refused one in `error`.

2. [Plan consistency / D4] D4's safety argument says "a missed request is visible and a person can fix it", but nothing shows `unconfirmed`. — Plan D4 (Reason); Contracts: `reviews` is `[{ pull, url, requested, error }]` (no `unconfirmed`); step 5 `reviewsOf()` copies only those keys; step 3 `reviewSection()` writes `review requested from <logins>` for any record with `requested`; step 9 shows only records with `error`. — A crash, or a lost lock between the pending save and the POST (step 5 POST bullet: "save the record with `posting` (the save fences), then `ctx.fence()`, then gh"; a throw at that second fence leaves `posting` saved and no POST), becomes `requested: ['ana-po'], unconfirmed: true` at the next tick, and the card and the sprint issue then say "review requested from ana-po" although GitHub never got it. The PO is never asked and nobody sees it. — Fix: (a) add `unconfirmed` to the `reviews` items (Contracts, step 5 `reviewsOf()`), show it on the card (step 9: `PO review: #7 request not confirmed, check the PR`) and in the issue line (`review request not confirmed: ana-po`), with a test each; (b) remove the extra `ctx.fence()` after the pending save: the save's own fence is the fence right before the POST (say "no `await` between the save and the gh call"), so a lock loss cannot leave a mark with no POST. Optional: at (a), one PR read can confirm the mark when the login is still in `requested_reviewers`.

### Non-blocking concerns

1. [Edge cases / D5] The "4xx record" state has no field, and its text can lose the status. — Step 5 (c): "skip it when ... the record has a 4xx error and its `trusted` equals the sorted trusted logins now"; the stored error is `redact(ctx.ghProblem(output))`, and `ghProblem()` keeps the first line cut to 160 characters (`routes/gh-lists.mjs:26-27`). The real gh text for this 422 is `gh: Reviews may only be requested from collaborators. One or more of the users or teams you specified is not a collaborator of the <repo> repository. (HTTP 422)`, longer than 160, so `(HTTP 422)` is cut. An implementer who tests `isRefusal(record.error)` gets false and retries every tick (no `retryAfter` on this path), which is worse than before the fix. — Suggestion: say that `isRefusal()` takes the raw `output` of `ctx.gh()`; mark the state with `trusted` alone ("a record with `trusted` set and no `requested` is a refusal") and clear `trusted` on every other error path (5xx, failed read, NO_PO), or add a field `refused: true`.
2. [Edge cases] "Only the author is trusted" makes a PR read at each tick for ever. — Step 5 (c): that path sets `error` with no `retryAfter` and no `trusted`, so the next tick reads the PR again (one gh call per minute per PR). — Suggestion: set `trusted` on this path too, so it waits for a change of the trusted logins, as a 4xx.
3. [Plan consistency / D5] `reviewSection()` does not skip the error of a `prClosed` record. — D5: "When the PR is merged or closed, the record gets `prClosed: true` and its error is no longer shown"; step 5 `reviewsOf()` hides it for the card, but step 7 passes the raw `recordsOf()` records to `reviewSection()`, and step 3 does not mention `prClosed`. The issue section then keeps "review not requested: no PO is set" after the merge. — Suggestion: step 3: a `prClosed` record with no `requested` gets no line (or a line with no error); add a unit test.
4. [Discrepancy] The questions item has no top-level `choice`. — Context line 29 names the fields `project`, `plan`, `state`, `choice`, `url`, `text`; the item is built at `features/checklist/questions.mjs:154-156` with `n`, `state`, `answer`, `note`, and the choice is `answer.choice` (`questions.mjs:184`). The `[q1]` label needs `n`; `unclear` needs `note`. — Suggestion: name `n`, `answer.choice` and `note` in Context and in step 3.
5. [UI text] The partial-refusal event reads wrong. — Step 10 text `PO review of <pull> not requested: <error>` with the step 5 error `not requested from ext-po: …` gives `PO review of example/acme-api#7 not requested: not requested from ext-po: …`, although ana-po got the request. — Suggestion: `PO review of <pull>: <error>`, and make the NO_PO / failure errors start with `not requested: ` themselves; update the eventLine test and the docs row.
6. [Edge cases] A `prClosed` record and a PR that is open again. — Step 5 (c) skip rules do not name `prClosed`. A read that says `closed` while the PR list still says `OPEN` (the list can be up to 2 × `PR_TTL` old, `gh-lists.mjs:14`, `:91-93`) is read again at each tick until the list catches up; a reopened PR keeps `prClosed: true` while it gets a request. — Suggestion: a read that says `open` clears `prClosed`; or skip a `prClosed` record while the list says the PR is not `OPEN`.
7. [Edge cases, round 1 not answered] A plan whose `- **Sprint**:` line changes after its record exists keeps the old `sprint` in the record, so the card and the issue section show it under the old sprint. The round-1 decision log does not mention it. — Suggestion: one sentence: the record keeps the sprint of the request (or `recordsOf()` uses the plan's current Sprint line).
8. [Plan consistency] The record of Goal step 5 has no `title`, but the section line of step 6 shows `#7 Language support API`, and the Contracts list `title`. — Suggestion: add `"title": "Language support API"` to the example.

### Edge cases the plan should address

- A split that needs more POSTs than `POST_MAX` (10 trusted logins, one refused) — Blocking 1.
- A crash or lock loss between the pending save and the POST — Blocking 2.
- A 422 text longer than 160 characters (the `(HTTP 422)` part is cut by `ghProblem()`) — Non-blocking 1.
- A PR that is closed and opened again after its record got `prClosed` — Non-blocking 6.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (tree: `pipelineRunInfo()` and `parseReport()` in `features/plans/project-plans.mjs:137-201`; `report()` and `setPrs()` in `watcher-helpers.mjs:200-227`; the fake `pulls/<n>` branch at `watcher-helpers.mjs:61-65`; `gh()`/`ghProblem()` in `routes/gh-lists.mjs:16-27`; `loadQuestionSettings()` at `features/checklist/routes.mjs:43`, lower-case logins at `questions.mjs:97-108`; `LEDGER_DIR` = `groups` at `features/checklist/routes.mjs:22`; `sprintsState()`/`sprintTick()`/`SPRINTS_NEEDS` in `features/sprints/routes.mjs`; `eventLine()` and `val()` in `features/conductor/conductor.mjs:94,117-162`; skill-6-finish Part 4 items 7 and 8; the plan row `run`, `live`, `pr`, `sprint` in `routes/project-runs.mjs:206-241`, archived rows keep `pr` at `:280`; event table row at `docs/plans-dashboard.md:687`. Exception: Context names a `choice` field that does not exist, Non-blocking 4)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered; no import cycle)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (no new endpoint; the unit and watcher tests cover success, no PO, refusal, bad read, lock loss, unknown data, cap) — the split-over-cap and the unconfirmed display have no test (Blocking 1, 2)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (no shared contract source)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` at `.claude/settings.json:38`, `Bash(grep *)` at `:25`; the browser test start matches `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` in `RUN_EXTRA_ALLOW`, `auto-pipeline.sh:81`; no test runner outside the test line)

```
Update the plan at .plans/20261212-222204-po-review-handoff.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make the per-login split finish or keep its rest. Today step 5 says "logins left over wait for the next tick", but D3 and step 5 (c) treat a record with `requested` as final, so the left-over logins are never requested and no error names them (10 trusted logins with one refused need 11 POSTs, more than POST_MAX = 5). Either check POST_MAX only before a PR starts and let one PR's split finish in the same tick, or keep the left-over logins in the record (`pending`) and make D3 "final when requested is set and pending is empty". Also: step 5 (a) merges posting.logins into the existing `requested` (it must not overwrite it), and each per-login success saves `requested` at once. Add a po-review-sync unit test: 10 trusted logins, one refused -> 9 in requested, the refused one in error. (evidence: plan step 5 POST bullet and (a), (c); D3; docs/plans-dashboard.md:749)
2. Make `unconfirmed` visible, as D4's reason claims. Add `unconfirmed` to the `reviews` items (Contracts, step 5 reviewsOf()), show it on the sprint card (step 9) and in the issue line (step 3 reviewSection(), for example "review request not confirmed: ana-po"), with a test each. Remove the extra `ctx.fence()` between the pending save and the POST: the save's fence is the fence right before the POST, with no await between the save and the gh call, so a lock loss cannot leave a pending mark with no POST. (evidence: plan D4, Contracts, step 3, step 5 POST bullet, step 9)

SHOULD FIX:
1. Define the 4xx state: isRefusal() takes the raw ctx.gh() output (ghProblem() cuts the text to 160 characters and can drop "(HTTP 422)"); mark the refusal with `trusted` (or a `refused` field) and clear `trusted` on every other error path. (evidence: routes/gh-lists.mjs:26-27; plan step 5 (c))
2. Set `trusted` on the "only the author is trusted" path too, so it does not read the PR at each tick. (evidence: plan step 5 (c))
3. In reviewSection(), give a prClosed record with no `requested` no error line, as D5 says; add a unit test. (evidence: plan D5, step 3, step 7)
4. In Context and step 3, name the real question fields: `n`, `answer.choice`, `note` (there is no top-level `choice`). (evidence: apps/dashboard/features/checklist/questions.mjs:154-156, 184)
5. Change the event text to "PO review of <pull>: <error>" so the partial-refusal event does not read "not requested: not requested from ext-po"; update the eventLine test and the docs row. (evidence: plan step 10, step 5)
6. Say what a PR read that says `open` does to a record with prClosed (clear it), or skip a prClosed record while the PR list says the PR is not OPEN. (evidence: plan step 5 (b), (c); routes/gh-lists.mjs:91-93)
7. Say which sprint a record shows under when the plan's Sprint line changes after the request. (evidence: round-1 claude report, edge cases)
8. Add "title" to the example record of Goal step 5. (evidence: plan Goal step 5 and 6, Contracts)

ADD THESE EDGE CASES:
- A split that needs more POSTs than POST_MAX.
- A crash or a lock loss between the pending save and the POST.
- A 422 text longer than 160 characters.
- A PR that is closed and opened again after its record got prClosed.

Do not change anything the validation did not flag.
```
