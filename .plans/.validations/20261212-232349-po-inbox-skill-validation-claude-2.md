**Validation round:** 2

## Plan validation: 20261212-232349-po-inbox-skill.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues
None. Round 1 findings F1 to F14, E1 and E2 are applied, and this round found no new breaking problem.

### Non-blocking concerns
- [Discrepancy / edge case] D2 says a question is "unclear" when its number is shared by "two open questions on one ticket". The reader does not apply that rule to sub-issues: 4b `subIssueQuestions()` runs `ticketQuestions([row, ...replies])` on each sub-issue by itself, so it sees one question per sub-issue, and 4b's test says "two sub-issues with `q1` and `q2` ... no `unclear` for a shared number across sub-issues" (.plans/20261207-210433-po-questions-sub-issues.md:137, :162). The Goal example itself has this case: #44 (`...-blocking-q1`) and #40 (`...-q1`) are both sub-issues of #31. Today a `1B` reply on #44 counts for the dashboard, but with the D2 wording the skill shows it as "unclear". The PO then answers again for no reason. — Limit the shared-number rule to comment questions on the same issue (the 4a transport, `ticketQuestions()` at apps/dashboard/features/checklist/questions.mjs:170-180). A sub-issue question is answered by `<n><L>` or `<id> <L>` in its own sub-issue's comments.
- [Discrepancy] The D2 answered rule says the line "starts with `<n><L>`". The reader also accepts a list marker (`- 1B`), a token list (`1A, 2B`) and `<id>: B` / `<id>=B` (questions.mjs:14-15, the `answerTokens()` doc at :61-64). If the skill misses one of these forms, it shows an answered question as open, and the PO posts a second answer (the later answer replaces the earlier one). — In D2 and in the SKILL.md step, name the accepted forms as `answerTokens()` reads them: an optional `- ` or `* `, a list of `<n><L>` tokens separated by `,` or `;`, or the id with an optional `:` or `=`.
- [Edge case] D3a: "with no write, triage or maintain permission" does not name `admin`. A repo admin or owner then gets the trust warning for no reason. The check is also stricter than the reader. The reader counts author association (OWNER, MEMBER, COLLABORATOR, questions.mjs:16), and an org member or collaborator with read access still counts. — Use the association rule, or name the read: for example `viewerPermission` (ADMIN, MAINTAIN, WRITE, TRIAGE = no warning). Also say "per repo" when the PO answers in several repos.
- [Edge case] D2 counts a question only from OWNER, MEMBER or COLLABORATOR, but it does not say what to do when the tool gives no author association. Some connector tool results may not have the field (not verified). If the skill drops each such question, it can say "No open questions" when it is wrong. — Add: an unknown association → the item is shown with "cannot check the author", and the list gets the "may be incomplete" line.
- [Edge case] D2 lists a sub-issue that is "closed in the last 30 days". The dashboard reads every sub-issue of an active plan's ticket at any age (4b step 4), so a blocking plan can still wait on a sub-issue that was closed with no answer more than 30 days ago. The skill then hides it. — Take closed sub-issues through the direct read of the parent ticket with no age limit, or name the 30-day limit in the "may be incomplete" line.
- [Unverified] D4 closes only a sub-issue whose body says "then close this issue". That text is in the 4b body (4b:21, :47) and in the 4c-2 body (4c-2 D3, .plans/20261212-224014-po-blocking-questions.md:46). The 4c-3 run-question body is shown only as "This question blocks the run of plan <slug> until you answer. …" (.plans/20261212-230310-po-run-questions-resume.md:24, :46). If that body has no close text, the skill does not close `-run-q` sub-issues. This is safe, but check the 4c-3 body after it is merged.
- [Tests] The test case "it holds no search line without a scope" does not say how it checks. — Make it concrete: each line that holds `in:body` or `in:comments` also holds `repo:`, `org:` or the scope placeholder of the skill.
- [Edge case] D2 has a 50-item cap and a "page could not be read" line, but it does not say that the comments of one issue are paginated (more than 100 comments). — Add "read all pages of an issue's comments; a page that fails → may be incomplete".

### Edge cases the plan should address
- Two sub-issues of one ticket with the same `q<n>` (the Goal example: #44 and #40) — the reader does not make them unclear, so the skill must not do so either.
- An answer written as `- 1B` or `1A, 2B` — the reader counts it, so the skill must count it too.
- The PO is a repo admin — no trust warning.
- The tool gives no author association — show the question and mark the list as possibly incomplete. Do not drop it.
- A sub-issue closed more than 30 days ago with no answer, while its blocking plan still waits.
- An issue with more than 100 comments.

### Checked and correct
- `QUESTION_KINDS`, `MARKER_RE`, `ANY_MARKER_RE`, `ANSWER_LINE_RE`, `ID_LINE_RE` and `MEMBER_ASSOCIATIONS` are at questions.mjs:10-16. `parseMarker()` is at :26, `answerTokens()` is at :66 (it drops the text after an unclosed `<!--`, and it skips fences and `>` lines, as D2 and D3 say), and the trusted logins are at :161.
- The example `20261214-090000-invoice-export-blocking-q1 B` does not match `ANSWER_LINE_RE` (4 digits come before a letter), and it matches `ID_LINE_RE` with the groups (id, `B`).
- scripts/setup-claude.sh:63-71 asks one question for each `skills/*/` folder. README.md:47 is the "Use the skills" line and README.md:67 is the `/merge-parent` row. The `test` script of package.json:9 has the `test/*.test.mjs` glob. test/merge-parent-skill.test.mjs exists, and it reads its skill as text. skills/commit-message/SKILL.md is a frontmatter skill (it has `allowed-tools`, and the plan leaves that out with a reason).
- docs/plans-dashboard.md:697 has "Groups and the checklist" with the PO question paragraphs (:745-751). docs/roadmap.md:31 is the Orchestrator line. Parent plan 4d (orchestrator-parent:107) agrees with the plan, including the `<id> <LETTER>` form.
- apps/dashboard/test/features.test.mjs scans only imports inside apps/dashboard, so a root test that reads questions.mjs as text breaks no rule.
- How to verify: `node .claude/scripts/check-slot.mjs *` (settings.json:38, RUN_EXTRA_ALLOW), `Bash(grep *)` (settings.json:25) and `node .claude/scripts/changelog-validate.mjs*` (settings.json:49) are allowed, and no deny rule (settings.json:55-69) matches them. No test runner runs outside the test line. The new test can fail when the regex or the skill text changes.
- Hard rules: no dashboard file changes (no restart needed), no dependencies, only made-up names, the skill is linked only after a yes, no processes are stopped, there is a text test, and the docs are current state only.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done; no symbol changes)
- [x] Wiring & registration matches the code (setup-claude.sh loop links the folder)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (not applicable: no endpoint)
- [x] Restart after dashboard changes respected (no dashboard file changes)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (the kinds and the regex are cut from questions.mjs)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run

```
Update the plan at .plans/20261212-232349-po-inbox-skill.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In D2, limit the "a number that two open questions share → unclear" rule to comment questions on the same issue; a sub-issue question is read only with its own sub-issue's comments, as 4b subIssueQuestions() does (evidence: .plans/20261207-210433-po-questions-sub-issues.md:137, :162; the Goal example has #44 and #40, both q1 under #31).
2. In D2 and in the SKILL.md "Find the questions" step, name the answer forms that answerTokens() accepts: an optional "- " or "* ", a list of <n><L> tokens separated by "," or ";", and <id> with an optional ":" or "=" (evidence: apps/dashboard/features/checklist/questions.mjs:14-15, :61-64).
3. In D3a, add admin to the permissions that need no warning (or use viewerPermission ADMIN/MAINTAIN/WRITE/TRIAGE), and do the check for each repo the PO answers in (evidence: questions.mjs:16 counts by association).
4. In D2, say what the skill does when a tool result has no author association: show the item with "cannot check the author" and add the "may be incomplete" line (evidence: questions.mjs:149).
5. In D2, take closed sub-issues with no answer through the direct read of the parent ticket with no 30-day limit, or name the limit in the "may be incomplete" line (evidence: 4b step 4 reads every sub-issue of the ticket).
6. In Tests, make "no search line without a scope" concrete: each line that holds in:body or in:comments also holds repo:, org: or the skill's scope placeholder.

ADD THESE EDGE CASES:
- Two sub-issues of one ticket share q<n>: the skill does not mark them unclear.
- An answer as "- 1B" or "1A, 2B" counts as answered.
- The PO is a repo admin: no trust warning.
- No author association in the tool result: show the item and mark the list as possibly incomplete.
- A closed sub-issue with no answer, older than 30 days, of a plan that still waits.
- An issue with more than 100 comments: read all pages; a failed page gives "may be incomplete".

Do not change anything the validation did not flag.
```
