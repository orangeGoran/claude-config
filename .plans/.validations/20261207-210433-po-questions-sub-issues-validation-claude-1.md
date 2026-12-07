**Validation round:** 1

## Plan validation: 20261207-210433-po-questions-sub-issues.md

**Verdict:** APPROVE WITH CHANGES

TLDR: The reader side (questions.mjs, server section "PO questions", FAKE_GH) is mostly accurate, and its references check out against the code. Three things will break a headless run or give wrong behaviour: (1) the new `release coupling` step never fires, because Part 2 acts only on items that end with `action: open (...)`; (2) the free-text `--title "..."` can run a command substitution or trigger a permission prompt; (3) `node --check` and `node -e` have no allow rule.

Checked and correct: `parseMarker`, `ticketQuestions`, `answerEvents` and `planQuestions` exist with the stated signatures (apps/dashboard/questions.mjs:26,140,220,231). `QUESTION_JQ`, `listQuestions`, `refreshQuestions`, `questionsFor` and `questionsState` are at server.mjs:2442-2507. The import line is at server.mjs:44, and it does not import `parseMarker` yet. Step 2b and the `rows` check are at server.mjs:3850-3883 and 3870. The two `'github-comments'` assertions are at watcher.test.mjs:1359 and 2553. dashboard.test.mjs:6337 and 6357 use the value only as input. The FAKE_GH comments branch is at watcher.test.mjs:71-75, and the new `sub_issues?` URL does not match the `/issues\?/` branch at :68. `Bash(gh issue create*)` and `Bash(gh issue edit*)` are in the pr overlay (auto-pipeline.sh:296-297, template :298-299). `Bash(gh issue view*)` and `Bash(gh issue list*)` are in render.mjs:660 and 742. The local `gh` 2.102.0 lists `--parent` in `gh issue create --help`, and `subIssues` and `parent` in the `gh issue view --json` fields. The page reads only `q.url`, `q.state`, `q.note` and `q.ticketUrl` (app.js:7966-7983). Validation file number: no earlier claude report exists for this plan.

### Blocking issues

1. [Wiring / template] The new Part 2 "Release coupling" item never runs. Evidence: skill-6-finish SKILL.md:76 says Part 2 acts "for each ticked sheet item that ends with `action: open (...)`". decision-policy.md:36 gives `release coupling` the action "State the rule in the PR; do not ask". decision-policy.md:40 says an item ends with `action: open` only when "the run has not done" its action. A sheet writer therefore marks a release-coupling item as done (the rule is in the PR), or the state is unclear. The plan changes only the Part 2 text (Step 7) and does not change the trigger, the policy row or the sheet rule. Result: no for-information line is ever posted, and D1/D2 are dead text. Fix: state in Part 2 that every ticked `release coupling` item gets the for-information line whatever its action state, and say what its `## Finish` and `action: done (<url>)` end look like. Also update the action text of the decision-policy.md:36 row ("State the rule in the PR; post one for-information line on the ticket"), and add decision-policy.md to Affected files. Add a render-test assertion for the new trigger text.
2. [Hard rule / headless permissions / safety] The `gh issue create ... --title "PO question <slug>-q<n>: <What, at most 80 characters>"` command puts free text inside double quotes (plan Step 7, D3). A What sentence with backticks (common: "Default sort of `InvoiceList`") or `$(...)` runs a command substitution in the shell. It also makes Claude Code ask for permission, and in a headless run that means BLOCKED. A `"` in the text breaks the command. The repo already solves this for a free-text search: test/bootstrap-project.test.mjs:4176 asserts the skill-auto-pipeline item 7.5 rule "Write the search text without `"`, `'`, backticks, `$` or `\`". Fix: add the same rule for the sub-issue title (drop or replace those characters before the 80-character cut), and add that text to the `want` list of Step 8.
3. [How to verify / permissions] `node --check apps/dashboard/server.mjs` (How to verify line 4, Steps 3 and 4) and the Step 1 command `node -e "import('./apps/dashboard/questions.mjs')..."` have no allow rule. `.claude/settings.json:4-50` has only `Bash(node --test*)` and named scripts. `RUN_EXTRA_ALLOW` (auto-pipeline.sh:68) and the fixed rules of `write_run_settings()` (auto-pipeline.sh:312-322) have no `node --check` or `node -e`. A headless run stops as BLOCKED at the first one. (I cannot read `.claude/settings.local.json`.) Fix: drop them. `node --test apps/dashboard/test/questions.test.mjs` proves the exports, and `node --test apps/dashboard/test/watcher.test.mjs` loads server.mjs, so it also catches a syntax error.

### Non-blocking concerns

4. [Edge case / D5 of 4a] The D9 reply cache reuses a sub-issue's replies while its `updatedAt` and `comments` count do not change. 4a D5 says "an edited comment is read as it is now" (.plans/done/20261130-130003-po-questions.md:39), and the plan says it keeps D5. I did not verify whether GitHub changes an issue's `updated_at` when a comment is edited. If it does not, a PO who edits "1A" to "1B" is never seen. Also, when the comment list lags behind the sub-issue list (eventual consistency), the cache stores `replies: []` with the new `updatedAt` and never reads again. Suggestion: reuse only when `replies.length === comments`, and read the replies again at least every N ticket reads (or when the cached replies are older than some multiple of `QUESTION_TTL`).
5. [Test fragility] In the first end-to-end test, write `comments-40.json` before the new `subs-31.json` row (`comments: 1`, new `updatedAt`). In the other order, a tick that falls between the two writes caches empty replies under the new `updatedAt`, and the event never comes (a flaky timeout). Say the order in the plan.
6. [Edge case / duplicate events] Two sub-issues with the same `id` (a crash resume where the D4(3) search had not indexed the first issue yet, or a hand copy) give two items with one id. `answerEvents()` (questions.mjs:244-251) then sends one event per item, so the same answer gives two events and two notifications. `ticketQuestions()` dedupes by id for comments (`if (byId.has(mk.id)) continue;`, questions.mjs:152), but `subIssueQuestions()` does not. Fix: keep the oldest sub-issue per id in `subIssueQuestions()` (or in `mergeQuestions()`), and add a unit case for it.
7. [UX / D7] The reply line "Reply with <n>A or <n>B (for example 1A)" works on a shared ticket thread. On the q2 sub-issue it invites "1A", which does not count (n=1 ≠ 2), so the question stays `open`, or becomes `unclear` after the close. Use "(for example <n>A)" in the sub-issue body. The render test string `'<n>A or <n>B'` still matches.
8. [Tests / breaking] Step 1 breaks the existing `deepEqual` of the full item at apps/dashboard/test/questions.test.mjs:82-86 (the new `via`, `issue` and `closed` fields). Name that update in Step 2. Also update the `ticketQuestions()` doc comment that lists the item fields (questions.mjs:131-138).
9. [Docs: current state only / consistency sweep] Text that says "PO comment" stays wrong after the change. It is in decision-policy.md:8 ("as a comment on the plan's ticket") and in the :33 row action. It is in the skill-6-finish description (SKILL.md:3) and Output (SKILL.md:140). It is in skills/bootstrap-project/templates/core/AGENTS.md.tmpl:72, in the root AGENTS.md `/skill-6-finish` line, in the decision-sheet example `action: open (comment on #<n>)` (decision-sheet SKILL.md:172), and in contracts.md:24 ("no PO comment"). Add them to Affected files, or say why each one stays. Also, the parent plan line 105 says "no phase 4 plan changes the sheet". The `<n> PO comments` → `<n> PO questions` edit (and the fix of finding 1) touches the decision-sheet template, so give a reason for that deviation.
10. [Tests] Missing watcher cases for D10: a bad line in the sub-issue list ("gh gave a bad sub-issue list"), a failed sub-issue comment call (`fail-comments-40`), and a sub-issue with no `po-q` marker (skipped, no comment call). Also add the D11 "same id from a comment and a sub-issue → the sub-issue wins" case at the server level.
11. [Edge case] A sub-issue can be in another repository of the same owner (a PO links one by hand, or transfers it). Step 4 builds `key: t.repo + '#' + number` and reads the replies with `{ repo: t.repo, number: row.number }`, so it reads the comments of a different issue. Add `repo: (.repository_url | sub(".*/repos/"; ""))` to `SUB_JQ`, and use that repo for the key and for the comment read.
12. [Edge case / regression] On a host that has no sub-issue API (an older GitHub Enterprise Server: 404 on `/sub_issues`), D10 fails the whole ticket read. That stops the 4a comment questions too, which work today. Decide: either treat a 404 of that endpoint as "no sub-issues", or keep D10 and write the risk under Harness constraints or Open items.
13. [Template clarity] `failed (sub-issue not linked: <url>)` has a URL, and the Resume rule (SKILL.md:52) skips a line that "already has a URL". So such an item is never tried again. That fits "the owner links it by hand", but write it explicitly next to D4(3) and D5. Otherwise a reader of the Resume rule expects that a `failed (...)` line is tried again.
14. [Example accuracy] Goal step 2 uses `--repo example/acme-web` for the ticket `#31`. The Rules (SKILL.md:23) add `--repo` only for the `owner/repo#<n>` form. This is harmless, but match the rule or say that the example ticket is in another repo.

### Edge cases the plan should address

- An edited answer comment on a sub-issue, with no change of `updatedAt` or `comments`: the reply cache hides it (finding 4).
- The sub-issue comment list lags behind the sub-issue list: empty replies are cached forever (finding 4).
- Two sub-issues with the same question id: two events for one answer (finding 6).
- The PO answers "1A" on the q2 sub-issue (finding 7).
- A sub-issue in another repo of the same owner (finding 11).
- The sub_issues endpoint gives 404 on a host with no sub-issues: the 4a comment questions stop (finding 12).
- A sub-issue closed as "not planned" (withdrawn) with no answer shows `unclear` forever. Decide whether `state_reason: not_planned` is a different state, or that `unclear` is right.
- A What sentence with `"`, backticks, `$` or `\` in the title (finding 2).
- The first read after the dashboard restart, with many `po-q` sub-issues that have comments: one ticket read makes one call per sub-issue (up to 100). This is accepted by D9, but give a number in the docs paragraph about the read cost.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done): the questions.test.mjs:82 deepEqual and the stale "PO comment" texts are missing (findings 8, 9)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [ ] Scope stays inside the goal; no open decision is taken silently: the decision-sheet edit contradicts the parent's "no phase 4 plan changes the sheet" with no reason given (finding 9)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (no new endpoint; the access of `/api/ledger` is unchanged)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected: the D10 failure paths and the duplicate-id path have no test (findings 6, 10)
- [ ] Docs: current state only respected: stale "PO comment" texts (finding 9)
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run: `node --check` has no rule (finding 3)

```
Update the plan at .plans/20261207-210433-po-questions-sub-issues.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make the new Part 2 "Release coupling" item reachable. Part 2 acts only on ticked items that end with `action: open (...)`, and the release-coupling policy action "State the rule in the PR; do not ask" is done at once. State that every ticked `release coupling` item gets the for-information line whatever its action state. Say what its `## Finish` line and `action: done (<url>)` end are. Update the action text of the decision-policy.md `release coupling` row, add skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/decision-policy.md to Affected files, and add a render-test string for the new trigger. (evidence: skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/skill-6-finish/SKILL.md:76; skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/decision-policy.md:36,40)
2. Make the sub-issue title shell-safe. Before the 80-character cut, write the What text without `"`, `'`, backticks, `$` or `\`, as the item 7.5 search-text rule does, and add that rule text to the `want` list of Step 8. (evidence: test/bootstrap-project.test.mjs:4176; plan D3 and Step 7)
3. Remove `node --check apps/dashboard/server.mjs` (How to verify, Steps 3 and 4) and the Step 1 `node -e "import(...)"` command: no allow rule matches them in a headless run. Use `node --test apps/dashboard/test/questions.test.mjs` and `node --test apps/dashboard/test/watcher.test.mjs` in their place. (evidence: .claude/settings.json:4-50; .claude/scripts/auto-pipeline.sh:68,312-322)

SHOULD FIX:
1. In D9 and Step 4, reuse the cached replies of a sub-issue only when `replies.length === comments`, and read them again at least every N ticket reads, so an edited answer (4a D5) and a lagging comment list are seen. (evidence: .plans/done/20261130-130003-po-questions.md:39)
2. In the first end-to-end test, write comments-40.json before the changed subs-31.json, and say so in the plan, to avoid a race. (evidence: plan Tests, "Sub-issue read, baseline and one event")
3. Dedupe sub-issue items by id (the oldest wins) in subIssueQuestions() or mergeQuestions(), and add a unit case. Two items with one id give two po-answer events. (evidence: apps/dashboard/questions.mjs:152,244-251)
4. In the sub-issue body use "(for example <n>A)" in place of "(for example 1A)". (evidence: skill-6-finish SKILL.md:86)
5. In Step 2, name the update of the full-item deepEqual, and in Step 1, update the ticketQuestions() doc comment with the new fields. (evidence: apps/dashboard/test/questions.test.mjs:82-86; apps/dashboard/questions.mjs:131-138)
6. Sweep the stale "PO comment" texts. They are in decision-policy.md:8 and :33, skill-6-finish SKILL.md:3 and :140, templates/core/AGENTS.md.tmpl:72, the root AGENTS.md /skill-6-finish line, decision-sheet SKILL.md:172 and contracts.md:24. Add each to Affected files or say why it stays. Give a reason for the decision-sheet edit against the parent line "no phase 4 plan changes the sheet". (evidence: .plans/20261123-100855-orchestrator-parent.md:105)
7. Add watcher tests for a bad sub-issue list line, a failed sub-issue comment call (fail-comments-40), a sub-issue with no marker (no comment call), and the same id from a comment and a sub-issue.
8. Add `repo` (from `.repository_url`) to SUB_JQ, and use it for the sub-issue key and for its comment read.
9. Decide what a 404 of the sub_issues endpoint does (an empty list, or a documented risk), so the 4a comment questions do not stop on such a host.
10. State next to D4(3) and D5 that a `failed (sub-issue not linked: <url>)` line is not tried again on a resume (it has a URL). (evidence: skill-6-finish SKILL.md:52)
11. In Goal step 2, either drop `--repo` for the `#31` ticket or say that the example ticket is in another repo. (evidence: skill-6-finish SKILL.md:23)

ADD THESE EDGE CASES:
- An edited answer comment on a sub-issue with no change of updatedAt or comments count
- The sub-issue comment list lags behind the sub-issue list
- Two sub-issues with the same question id
- The PO writes "1A" on the q2 sub-issue
- A sub-issue in another repo of the same owner
- The sub_issues endpoint gives 404
- A sub-issue closed as "not planned" with no answer
- A What sentence with quotes, backticks, $ or \
- The first read after a restart with many answered sub-issues (the call count)

Do not change anything the validation did not flag.
```
