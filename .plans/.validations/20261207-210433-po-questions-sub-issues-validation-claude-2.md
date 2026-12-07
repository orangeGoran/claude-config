**Validation round:** 2

## Plan validation: 20261207-210433-po-questions-sub-issues.md

**Verdict:** APPROVE WITH CHANGES

All round-1 fixes are in the plan, and they agree across D1 to D12, Contracts, Affected files, Steps, Tests and How to verify. The C1 fix is the one exception: the change of the sheet text is not complete (see N5). No new blocking issue. The findings below are gaps in the wording and edge cases. A run would find most of them through a failing test or a wrong display, but they are cheap to fix in the plan now.

### Round-1 fixes: check

- C1 (release coupling has no open action): D1, step 7 (new Part 2 item; item 5 names only `choice nobody planned`) and the policy row action are in place. The template Part 2 opening line ("for each ticked sheet item that ends with `action: open (...)`", skill-6-finish/SKILL.md:76) is bypassed on purpose ("whatever its action end"). OK.
- C2 (shell-safe title): D3 and step 7 use single quotes and strip `'` `"` backticks `$` `\`. OK.
- C3/X3 (`node --check`): Steps 1, 3 and 4 and How to verify use `node --test`. OK.
- X4 (changelog-validate): step 10 and How to verify. `.claude/scripts/changelog-validate.mjs` exists; allow rule `Bash(node .claude/scripts/changelog-validate.mjs*)` (.claude/settings.json:45). OK.
- X1 (fallback after an ambiguous failure): D5 allows the fallback only on `unknown flag: --parent`. OK. N4 is a remaining gap in the recovery.
- X2 (a marked reply becomes the question): D7 and step 1 check the body first and take the item with the body marker's id. Unit test added. OK. N2 is a remaining side effect.
- C4 (reply cache): D9 and step 4 add `replies.length === comments` and `QUESTION_REPLY_MS`. OK.
- C5 (test race): step 5 note. OK.
- C6 (same id in two sub-issues): D11, step 1 and the unit test. OK.
- C7 (`<n>A` example): D7 and step 7. OK.
- C8 (full-item deepEqual): steps 1 and 2. The deepEqual is at apps/dashboard/test/questions.test.mjs:80-86. OK.
- C9 ("PO comment" text): the description, the Output, decision-policy.md, AGENTS.md.tmpl:72, root AGENTS.md:65, contracts.md:24 and the decision-sheet Finish line (decision-sheet/SKILL.md:182) are listed. The plan does not list the sheet example at decision-sheet/SKILL.md:172 (see N5).
- C10 (more tests): the watcher cases are added. OK.
- C11 (sub-issue in another repo): the `SUB_JQ` `repo` comes from `repository_url`, and step 4 reads the comments with `{ repo: row.repo, number: row.number }`. `listQuestions()` uses only `t.repo` and `t.number` (server.mjs:2450). OK.
- C12 (404): D9 and step 3. On a failure, `gh()` gives stderr as `output` (server.mjs:2283-2285), so a check for `HTTP 404` on `output` works. The fake `fail()` writes the file text to stderr (watcher.test.mjs:53). OK.
- C13 (`not linked` is never tried again): D4 says this is on purpose. The template Resume text does not agree yet (see N3).
- C14 (`--repo` in the Goal): fixed. OK.
- X-nb2 (real GitHub check): in Harness constraints. OK.

### Blocking issues

None.

### Non-blocking concerns

1. [Discrepancy / display] The for-information row text shows the literal `**For information:**` prefix. The Goal (step 4) says the row shows `Needs example/acme-api PR #12 first.`. — `parseQuestion()` uses the first non-comment line when the body has no `**What:**` line (apps/dashboard/questions.mjs:42-49), so `text` = `**For information:** Needs example/acme-api PR #12 first.`. `checklistHtml()` renders it with `esc(q.text)` (apps/dashboard/page/app.js:7988), so the asterisks show. D12 ("no page change") and the Goal example are then wrong, and no test catches it. — Write the for-information body as `**What:** <item text>` plus the marker. The 4a reader then gives the bare text with no code change. Or remove a leading `**For information:**` in `parseQuestion()` and add a unit case. Also add one unit or watcher assert on the `text` of a for-information item.
2. [Edge case / wrong state] A member reply in a sub-issue that holds another good `po-q` marker still becomes a second question inside `ticketQuestions([row, ...replies])`. Step 1 does not take that item. But it shares the number `n`, so a later `1B` reply makes the real question `unclear` ("two questions on this ticket have number 1"). — `ticketQuestions()` makes a question from any member comment with a marker (questions.mjs:150-159), and the shared-number rule is at questions.mjs:173-180. Example: a PO pastes the body of another question as a quote with its hidden marker. — In `subIssueQuestions()`, drop the replies whose body matches a `po-q` marker before the call (as the answer path does with `ANY_MARKER_RE`). Add a unit case: a member reply with a marker of the same number, then `1B` → `answered`.
3. [Template consistency] The skill-6-finish template has two sentences that the plan does not update. (a) The Resume paragraph says "So a `failed (...)` action is tried again" (skill-6-finish/SKILL.md:52). That contradicts D4, where `failed (sub-issue not linked: <url>)` is not tried again because the line holds a URL. (b) The PO-number rule lists the values after `|` as "the comment URL, `failed (<reason>)` or `in the PR body (no ticket)`" (SKILL.md:28). — Add both edits to step 7 and Affected files. (a) A `failed (...)` line with no URL is tried again; a `failed (sub-issue not linked: <url>)` line is not. (b) The value is the sub-issue URL, `<comment url> (comment: old gh)`, `failed (...)` or `in the PR body (no ticket)`.
4. [Recovery wording] D5: after a failed create, "a hit that is a sub-issue of the ticket → record its URL" does not say how to learn that. `gh issue list --json number,title,url` gives no parent. The search can also match a title that only holds the same words (GitHub search splits `20261210-090000-invoice-filter-q1` into tokens). — In D4 (3) and D5, say: (1) read `gh issue view <n> [--repo] --json subIssues` again, and a node whose title holds `<slug>-q<n>:` is linked; (2) a search hit counts only when its title holds the exact `<slug>-q<n>:`.
5. [Sheet text, C9 follow-up] The sheet example still reads "Rule: ship A, ask the PO on the ticket. action: open (comment on #<n>)" (skill-6-finish's sibling decision-sheet/SKILL.md:172). The sheet also has no example for the new open action of a `release coupling` item. The plan changes only the Finish label at decision-sheet/SKILL.md:182. — Change line 172 to "ask the PO in a sub-issue of the ticket. action: open (sub-issue of #<n>)". Or say why it stays, with the parent rule "no phase 4 plan changes the sheet" (orchestrator-parent.md:105). Also say how the sheet ends a `release coupling` item after Part 2: with the comment link from `## Finish`, as decision-sheet/SKILL.md:205 says. A `failed (sub-issue not linked: <url>)` line holds a URL but is not a done action: say that the sheet treats it as failed and not as `action: done (<url>)`.
6. [Test vs template layout] Step 8 asserts that `--parent` and `kind=for-information` are absent with tickets off. Step 7 puts the new sub-issue rule under Rules, and Rules is not inside `@@IF HAS_TICKETS@@`: the comment rule at SKILL.md:24 is unconditional. When the implementer names `--parent` in the rule, or adds the for-information marker to the comment rule's marker list, the tickets-off test fails (test/bootstrap-project.test.mjs:4135-4147). — In step 7, wrap the sub-issue rule (and any for-information marker in the comment rule) in `@@IF HAS_TICKETS@@`. Also remind the implementer that the rendered skill must have no em dash (test/bootstrap-project.test.mjs:4104) and no `: ` in the description (4105-4107).
7. [Read cost] Step 4 reads the comments of every sub-issue whose body has a marker, also when the body author is not `OWNER`/`MEMBER`/`COLLABORATOR`. `subIssueQuestions()` then skips that sub (D7). — In step 4, filter by `association` too before the comment call, so that an ineligible sub-issue costs no call.
8. [Not verified] The GitHub facts in Context: `gh issue create --parent`, `gh issue view --json subIssues` → `{ nodes, totalCount }`, and the REST `sub_issues` fields including `repository_url`. They cannot be proved by reading the repo. The Harness constraints already move the proof to the first real run. Proof: `gh issue create --help` and one real `gh api repos/<o>/<r>/issues/<n>/sub_issues` read on a test repo.

### Edge cases the plan should address

- A reply in a sub-issue that holds a `po-q` marker (a pasted or quoted question). It must not make the real question `unclear` (N2).
- A recovery search that GitHub has not indexed yet on both the first try and the resume. A second create is then possible. D5 names the first miss. Say in the report that the resume also reads `subIssues` first, and that this read does not depend on the search index. D4 (1) does this already, so state it in D5 as the reason.
- A for-information item on a plan whose first ticket is `owner/repo#<n>`: the comment needs `--repo` (the "A ticket keeps its repo" rule, SKILL.md:23). Name it in the new Part 2 item.
- A closed sub-issue whose only reply names both letters (`1A, 1B`). It stays `unclear` with the "names both" note, not the D8 note. Step 1 already does this ("when the item's state is `open`"). A unit case would lock it.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated. Checked: questions.mjs `parseMarker`, `parseQuestion`, `ticketQuestions`; server.mjs:44 import line, the "PO questions" section 2435-2507, `QUESTION_*` constants 2981-2985, step 2b 3850-3883 with the `rows` check at 3870; watcher.test.mjs `FAKE_GH` 45-77, helpers 2499-2530, the `'github-comments'` asserts at 1359 and 2553; questions.test.mjs:80-86; bootstrap tests 4091-4147; contracts.md:24, 25, 59, 60; plans-dashboard.md:646, 648, 652; AGENTS.md:65; AGENTS.md.tmpl:72.
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: `github-comments` only in watcher.test.mjs ×2, dashboard.test.mjs as input data, the docs; conductor.test.mjs's fake gh already fails the comment read with `{}`, so a sub-issue call is never reached there)
- [x] Wiring & registration matches the code
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no new endpoint; the `/api/ledger` access is unchanged)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (no shared contract source; `QUESTION_KINDS` is reused)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run: `node --test*` (settings.json:37), `grep *` (:25), `node .claude/scripts/changelog-validate.mjs*` (:45), `node .claude/scripts/check-slot.mjs *` (:35); no deny rule matches. The run commands of the template (`gh issue create*`, `gh issue edit*`, `gh issue comment*`) are in `write_run_settings()` pr overlay (auto-pipeline.sh:296-297 and template :298-299); `gh issue edit <m> --add-assignee <login>` matches no `pr_deny` rule (:304-307); `gh issue view*` / `gh issue list*` are in render.mjs:660.

```
Update the plan at .plans/20261207-210433-po-questions-sub-issues.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
(none)

SHOULD FIX:
1. Make the for-information row show the bare item text. Write the for-information body as `**What:** <item text>` plus the marker (D2, step 7, Goal step 3), or strip a leading `**For information:**` in parseQuestion(). Add one assert on the `text` of a for-information item. Today parseQuestion() takes the first line and the page shows it with esc(), so the asterisks show (evidence: apps/dashboard/questions.mjs:42-49, apps/dashboard/page/app.js:7988).
2. In subIssueQuestions() (step 1), drop the replies whose body has a po-q marker before the call to ticketQuestions(), so a pasted marker cannot add a second question with the same number and make the real one `unclear`. Add a unit case (evidence: apps/dashboard/questions.mjs:150-159, 173-180).
3. Add two template edits to step 7 and Affected files. (a) The Resume paragraph: a `failed (...)` line with no URL is tried again; `failed (sub-issue not linked: <url>)` is not. (b) The PO-number rule: list the new values after `|` (sub-issue URL, `<comment url> (comment: old gh)`) (evidence: skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/skill-6-finish/SKILL.md:28, :52).
4. In D4 (3) and D5, say how the recovery knows that an issue is linked: read `gh issue view <n> [--repo] --json subIssues` again and match `<slug>-q<n>:` in a node title. A search hit counts only when its title holds the exact `<slug>-q<n>:` (evidence: plan D4, D5).
5. Update or justify the sheet example "ask the PO on the ticket. action: open (comment on #<n>)". Say how the sheet ends a release-coupling item after Part 2. Say that `failed (sub-issue not linked: <url>)` is not `action: done (<url>)` (evidence: skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/decision-sheet/SKILL.md:172, :205).
6. In step 7, put the sub-issue rule (and any for-information marker added to the comment rule) inside `@@IF HAS_TICKETS@@`, so the new tickets-off asserts of step 8 can pass. Note the existing no-em-dash and description checks (evidence: SKILL.md:24, test/bootstrap-project.test.mjs:4104-4107, 4135-4147).
7. In step 4, skip the comment read of a sub-issue whose body author is not OWNER, MEMBER or COLLABORATOR, because subIssueQuestions() drops it anyway (evidence: plan step 4, D7).

ADD THESE EDGE CASES:
- A sub-issue reply that holds a po-q marker of the same number, then `1B` → `answered`, not `unclear`.
- A recovery search that GitHub has not indexed on the first try or on the resume: the resume finds the issue through the `subIssues` read first.
- A for-information comment for a ticket `owner/repo#<n>` uses `--repo`.
- A closed sub-issue whose only reply is `1A, 1B` keeps the "names both" note, not the D8 note (unit case).

Do not change anything the validation did not flag.
```
