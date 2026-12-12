**Validation round:** 4

## Plan validation: 20261207-210433-po-questions-sub-issues.md

**Verdict:** APPROVE WITH CHANGES

The round-3 retarget is correct: every cited module, line and symbol exists on today's main (details in the checklist). One problem blocks: the new 404 guard (D9, step 4) compares the saved states of every id, so on a GitHub with no sub-issues a ticket can stay frozen for good. Some smaller gaps follow.

### Blocking issues

- [Edge cases / wrong data] The 404 guard of D9 can freeze a ticket for good on a GitHub with no sub-issues. That is the very case D9 is for. — Evidence: `apps/dashboard/features/checklist/questions.mjs:231-253` (`answerEvents()` rebuilds `states[k] = {}` for each read key and fills it only from this read's items. So the saved states of a ticket hold exactly the ids of its last good read). `apps/dashboard/features/watcher/watcher.mjs:99-101` (`okReads` → `items` come from `planQuestions()`, which keeps only the items whose `plan` is in `t.slugs`; `questions.mjs:220-223`). Plan D9 and step 4: "for a ticket `t` with `questionLists[t.key].noSubs` … when `saved.questions?.states?.[t.key]` has an id that is not among them, leave `t` out of `okReads`". — Why it breaks: on GitHub Enterprise Server every read sets `noSubs: true`, because `c.subs` is always `[]`. Take a ticket with two plans. One plan is archived and its PR merged more than `QUESTION_KEEP_MS` ago, so `ticketsToRead()` drops its slug (`questions.mjs:204-206`). Or a 4a comment question is deleted. Then the saved states keep an id that no later read gives. The guard holds the ticket out of `okReads` on every tick. A new 4a comment answer on that ticket never gives a `po-answer` event, and the ledger always shows "the sub-issue list gave HTTP 404; the saved answers are kept". Before this plan, the same ticket worked (4a). In the restart test the guard is right. But it cannot tell "a sub-issue id that the 404 hides" from "an id that is gone for a good reason", because `watch.json` does not record where an id came from. — Fix: let the guard look only at ids that came from a sub-issue. Recommended: step 2b keeps an additive `watch.json` `questions.subIds` (`{ <ticket>: [ids of items with via 'sub-issue'] }`). It writes the value after `answerEvents()` (its `next` has only `tickets` and `states`, so step 2b must merge the key in and keep the old entry for unread tickets). The guard then fires only for a missing id from that list. Update Contracts ("`watch.json` `questions`: unchanged shape" becomes "one additive key"), Affected files, Steps 4 and 6, and add a test: a GHES-style ticket (404 on every read) whose comment question disappears still gives an event for a new comment answer. Simpler second choice: compare only saved ids whose plan prefix (`<slug>-q`) is in `t.slugs`, and write down the deleted-comment case as an accepted freeze, with an escape for the owner.

### Non-blocking concerns

- [Discrepancy] Reference implementation cites `watchProject()` step 2b at `features/watcher/watcher.mjs:79-102`. Step 2b runs from line 79 to line 113 (the notification loop ends at :112, the block closes at :113). Step 4's ":97-101" is right. — Change the range to `:79-113`.
- [Template gap] Tickets off: the new release-coupling item is inside `@@IF HAS_TICKETS@@`, and item 5 (outside any IF, `skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/skill-6-finish/SKILL.md:104`) will name only `choice nobody planned`. So a tickets-off render no longer says what Part 2 does with a `release coupling` item. — Keep `release coupling` in item 5 inside an `@@IFNOT HAS_TICKETS@@` branch. Or keep it in item 5 for both renders with "(with a ticket: item 2)".
- [Template gap] A release-coupling item with no ticket keeps an open action. D1 changes the policy action to "post one for-information line on the plan's ticket" (`decision-policy.md:36`). Only `product choice` has the no-ticket rule of the sheet (`decision-sheet/SKILL.md:94`: "ends with `action: done (no ticket or no PO; this sheet is the record)`"). A plan with no Tickets line, or a tickets-off project, gets a release-coupling item that ends with `action: open (...)` and that nothing ever closes. — In step 7, extend `decision-sheet/SKILL.md:94` to `release coupling` with no ticket (for example `action: done (no ticket; the release rule is in the PR)`), and add a render assertion.
- [Tests] The "404 after a restart" test does not fix the order of its setup. `restartMain()` asks one tick at once (`watcher-helpers.mjs:257-261`), so the read after the restart happens inside it. — Write `fail-subs-31` before `restartMain()`. Also assert that a `sub_issues` call ran after the restart (as `commentCalls()` does for comments), so the test proves the 404 path ran.
- [Clarity] Step 4's guard says "take the ids of its items". Name them: the `planQuestions()` items of `t` in this tick's `items` (the same set that `answerEvents()` saves). Then the comparison uses the same filter as the saved states.
- [Step size] Step 4 (rewrite `refreshQuestions()` plus the watcher guard) and step 7 (four template files) take much more than 2–5 minutes each. Think about a split: step 4a for `gh-lists.mjs` and step 4b for `watcher.mjs`, and step 7 split per file.
- [Not verified] These GitHub facts cannot be checked by reading the repo: `gh issue create --parent`, `gh issue view --json subIssues` (its node fields, mainly `title`), the exact error texts `Unknown JSON field` and `unknown flag: --parent`, and the `sub_issues` REST fields (`repository_url`, `comments`). The Harness constraints already defer them to the first real run. Proof would be `gh issue create --help` and `gh issue view --json` on a real gh version (read only).

### Edge cases the plan should address

- On a GitHub with no sub-issues (always 404), a question disappears from a ticket because its plan is archived past the keep window or its comment is deleted. The ticket must not freeze. See the blocking item.
- A ticket number that is a pull request: the comments call works, and `sub_issues` probably gives 404, so the ticket gets `noSubs: true`. It works with the current rule. Give it one sentence in D9, so nobody "fixes" it later.
- A sub-issue that someone unlinks and links again after it was answered: its saved state is lost on the read where it is missing, so the link again gives a second `po-answer` event. A 4a comment that is deleted and posted again does the same. Say whether this is accepted.
- The step 2b error stays on the cache entry until the next successful refresh, even when the guard no longer fires. Say that this is intended. Or clear it in step 2b when the guard does not fire on a `noSubs` ticket.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (`gh-lists.mjs` 221 lines, :4 / :145 / :152 / :154 / :159 / :174 / :185 / :195 / :217. `watcher.mjs` 463 lines, `QUESTION_TICK_READS` :6, okReads :99. `questions.mjs` `parseMarker` :26, `ticketQuestions` :140, `planQuestions` :220, `answerEvents` :231. `watcher-helpers.mjs` 790 lines, `FAKE_GH` :45-77, comments branch :71-75, block :412, `setComments` :416, `poComment` :418. `watcher-questions.test.mjs` 295 lines, :14. `watcher-ledger.test.mjs` :35. `features.test.mjs:150`. `panel.js:112`. `docs/plans-dashboard.md` :737 and :747. Finish template Part 2 at :79, the tickets-off test at :69, the render test at :14). One range is off (:79-102); see non-blocking.
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (`grep -rn github-comments` over apps, docs, skills and test matches the plan's list. `routes-gh-lists.test.mjs` keeps passing: its fake gh prints '' for the `sub_issues` call, which gives an empty list)
- [x] Wiring & registration matches the code (`questionLists` is a CTX getter and in `WATCHER_NEEDS`, so step 2b can set `.error` on the shared entry; the `KNOWN_USES` pair exists)
- [x] Scope stays inside the goal; no open decision is taken silently (it matches parent 4b at line 102 and roadmap line 31)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no new endpoint; `/api/ledger` access unchanged)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected (a test for the blocking fix is still missing)
- [x] Docs: current state only respected
- [x] Contracts respected (it changes once the blocking fix adds a `watch.json` key)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)`, `Bash(grep *)` and `Bash(node .claude/scripts/changelog-validate.mjs*)` are in `.claude/settings.json` allow. No deny rule matches. No bare test runner is used)

```
Update the plan at .plans/20261207-210433-po-questions-sub-issues.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make the D9 404 guard look only at ids that came from a sub-issue. Today it compares every saved id of the ticket, so on a GitHub with no sub-issues (404 on every read) a ticket whose comment question disappears, or whose older plan falls out of t.slugs, stays out of okReads for good: no more po-answer events and a permanent error. Recommended: step 2b keeps an additive watch.json questions.subIds ({ <ticket>: [ids of items with via 'sub-issue'] }), merged into answerEvents()' next (keep the old entry for unread tickets), and the guard fires only for a missing id from that list. Update D9, Contracts (watch.json questions gets one additive key), Affected files, Steps 4 and 6, and add a watcher test: a ticket with 404 on every read whose comment question disappears still gives an event for a new comment answer. (evidence: apps/dashboard/features/checklist/questions.mjs:231-253, :204-206, :220-223; apps/dashboard/features/watcher/watcher.mjs:99-101)

SHOULD FIX:
1. Change the Reference implementation range of step 2b from watcher.mjs:79-102 to :79-113. (evidence: apps/dashboard/features/watcher/watcher.mjs:79-113)
2. Keep `release coupling` named in item 5 for the tickets-off render (an @@IFNOT HAS_TICKETS@@ branch), so that render still says Part 2 does nothing for it. (evidence: skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/skill-6-finish/SKILL.md:104)
3. In step 7, extend the no-ticket rule of the decision sheet to `release coupling` (for example action: done (no ticket; the release rule is in the PR)), so the new policy action never leaves an open action with no ticket, and add a render assertion. (evidence: skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/decision-sheet/SKILL.md:94; decision-policy.md:36)
4. In the "404 after a restart" test, write fail-subs-31 before restartMain() (it asks a tick at once), and assert that a sub_issues call ran after the restart. (evidence: apps/dashboard/features/watcher/watcher-helpers.mjs:257-261)
5. In step 4, say that the guard compares against the planQuestions() items of t in this tick's items (the set answerEvents() saves).
6. Split step 4 (gh-lists.mjs / watcher.mjs) and step 7 (per template file) into steps of 2–5 minutes.

ADD THESE EDGE CASES:
- A ticket number that is a pull request: sub_issues 404 → noSubs: true; say in D9 that this is expected.
- A sub-issue that someone unlinks and links again after it was answered gives a second po-answer event (as a re-posted 4a comment does); say whether this is accepted.
- The step 2b error stays until the next successful refresh; say that this is intended, or clear it when the guard does not fire.

Do not change anything the validation did not flag.
```
