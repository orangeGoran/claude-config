**Validation round:** 2

## Plan validation: 20261212-222232-po-answer-followup.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Tests / discrepancy] Step 5 says that after the new `introText()` line "the old cases pass". They will not. The test `introText: names the group, the projects and the commands` checks the intro length against a fixed budget: `assert.ok(big.length < 11400, String(big.length));` (apps/dashboard/features/conductor/conductor-pure-conductor.test.mjs:145). The comment above it (:138-144) adds up every earlier budget raise to exactly 11,400, so the intro is already close to the limit. The D4 rule (D4, D6 and D7 text, plan lines 47-56) is about 1,500 to 2,000 characters; the quoted `send` text alone is about 900 (plan line 50 is 1,038 characters). The scoped run in step 5 then fails, and the plan has no step that changes the budget. The intro and the event batch share one message of `MESSAGE_MAX` (apps/dashboard/features/conductor/conductor.mjs:16; room computed at apps/dashboard/features/conductor/routes.mjs:117-118), so a bigger intro also leaves less room for events. This was measured from the source only, not by a run. Proof: run the "Test (one file)" row on the test file after step 5. — Fix: in step 6, raise the budget in the test with one more comment clause in the same style ("the PO no rule of 4c-1 adds at most <n>"), with `<n>` measured from the written rule. Keep the rule line short: the lead request can name the steps without repeating every rule word.
- [Global rules / owner decision] D6 (plan line 55) sends each follow-up ticket into the existing intro rule that plans created tickets when the sprints allow (conductor.mjs:330). The root `CLAUDE.md` now says: "A follow-up ticket that a run, lead, review or validator creates is NOT planned or launched by default. Record it with its origin ticket and sprint ... and list it for the owner." and "Plan and fix a follow-up only when something is broken" (CLAUDE.md:25-26, commit 2693363d, made after this plan was written). The plan's Context misquotes this rule as being about tickets that "a run, review or validator finds" (plan line 36) and leaves out "lead". Here the lead chat creates the ticket, so the rule applies word for word. A changed default sort is not "broken" in the rule's sense. New evidence compared with round 1 (F11): the rule text names "lead" explicitly and was committed after the plan, and the plan quotes it wrongly. The mitigation "the decision sheet names this choice" does not follow the rule, which says to record the ticket and list it for the owner. — Fix: follow the rule. In the new intro line, a `PO follow-up <id>:` ticket from a lead reply does not go to the "tickets created" plan rule. The conductor notes `follow-up: <id> <B> → <ref> (from <ticket>, sprint <name or none>) - not planned` and lists it in the owner message. Update Goal step 6, D6, Context line 36 (quote the rule correctly), the intro test strings (`not planned`) and the docs paragraph. If you want automatic planning, write it under an open owner question; do not decide it for the owner.

### Non-blocking concerns

- [Wiring] The plan says `poAnswerNote()` is "imported only by its test" (plan line 96). The conductor tests import every conductor symbol through `conductor-helpers.mjs` (its import list at apps/dashboard/features/conductor/conductor-helpers.mjs:13-17 and its re-export at :592; the test imports from it at conductor-pure-conductor.test.mjs:2). — Suggestion: name the import path. Either add `poAnswerNote` to the helper's import and export lists (the repo pattern) and list `conductor-helpers.mjs` under Affected files, or say that the test imports it straight from `./conductor.mjs`.
- [Discrepancy] Context says a `kind=blocking` line "keeps the plain form with ` (blocking)` at the end (D3)" (plan line 34). D3 gives `(blocking <id>)` (plan line 45), and the unit test expects `blocking s1-q1` (plan line 124). — Suggestion: make line 34 say ` (blocking <id>)`.
- [Edge / no-repo rule] D4 says the conductor sees that "the plan's project has no GitHub repo (the lead intro says it cannot create tickets)" (plan line 49). The lead intro text is about the group, not the project: "This group has no GitHub repo" (conductor.mjs:364). The conductor never reads the lead intro, and `groupRepos()` drops a project without a repo but keeps the others (routes.mjs:219-220). The conductor has no source that tells it that one project has no repo. The lead path already covers this case: no `Tickets created:` line gives the `failed (<reason>)` note and the owner message (plan line 51). — Suggestion: remove the conductor-side no-repo branch, or tell the lead to report "no repo" and let the failed path write the note.
- [Step 3 duplicate work] Step 1 already sets `text: q.text` on the event. Step 3 reads the same value again with `textOf(e.id)` (watcher.mjs:106). — Suggestion: clean `e.text` itself (`e.text = redact(String(e.text).replace(...).trim())`). This gives the same result with one less lookup, and `textOf` can stay where it is.
- [Docs] Step 7 rewrites only the last sentence of docs/plans-dashboard.md:747. The same paragraph still says "The rows show `unclear` first ..." although the checklist shows no question rows (docs/plans-dashboard.md:705, :739). This is outside the plan's goal. 4b may fix it. — Suggestion: leave it, or name it for 4b.
- [Global rule, wider] The existing "tickets created" intro rule (conductor.mjs:330) plans every ticket a lead creates. This also goes against CLAUDE.md:25 for tickets that are not PO follow-ups. That is outside this plan. — Suggestion: record it as a follow-up for the owner (not planned).

### Edge cases the plan should address

- A title that is too long. GitHub refuses an issue title longer than 256 characters. `PO follow-up <id>: <text>` can be 13 + up to 160 (the id) + 2 + 200 (the cut text) characters. A long plan slug goes over the limit, the create fails, and the conductor writes a `failed` note. Tell the lead to cut the text so that the title stays under 250 characters.
- GitHub search splits words at hyphens. The search `'<id> in:title'` can return many issues that share slug words, and can miss issues outside the first page of results. The exact title-prefix check handles extra hits. Say that the lead adds `--limit 100` (the default `gh issue list` limit is 30) so that the real hit is not cut off.
- An answer that changes back to the shipped option after a follow-up note. D4 covers it (owner message). Make sure that the intro test checks the owner-message wording for this case too.

### Checklist

- [ ] All referenced files, lines, sections and symbols exist as stated (Context line 34 vs D3; Context line 36 misquotes CLAUDE.md:25)
- [x] Reference implementation mirrored, deviations justified (`prUpdateText()` conductor.mjs:165; tickets-created rule :330)
- [x] Breaking changes for changed symbols listed (consumer search done: `po-answer` appears only in comments in view.js:334 and dashboard-page-checklist.test.mjs:378; no page code reads it)
- [ ] Wiring & registration matches the code (test import path through conductor-helpers.mjs not named)
- [ ] Scope stays inside the goal; no open decision is taken silently (D6 goes against the global follow-up rule)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoint added or changed)
- [x] Restart after dashboard changes respected (Open items after merge)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected (example/acme-web, ana-po)
- [ ] Global rules affect every project respected (root CLAUDE.md:25-26 not followed by D6)
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (the intro budget test breaks and no step updates it)
- [x] Docs: current state only respected
- [x] Contracts respected (no shared contract source)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`check-slot.mjs` → `Bash(node .claude/scripts/check-slot.mjs *)`; `grep` → `Bash(grep *)`; `changelog-validate.mjs` → `Bash(node .claude/scripts/changelog-validate.mjs*)`; no deny rule matches; no test runner outside the test line)

Verified facts: `eventLine()` po-answer case conductor.mjs:145; `val()` :94 (cut to 200, no line ends); `introText()` :292-337; `leadIntroText()` :350-367; `answerEvents()` questions.mjs:231-254 (event at :250-251); item `url` = question comment URL questions.mjs:155; watcher step 2b watcher.mjs:97-112 (`redact` destructured :17, `textOf` :106, subtitle :109); `leadArgs()` allows `gh issue create --repo <repo> *` routes.mjs:226-233; `Bash(gh issue list*)` .claude/settings.json:31; `dash send` prints `sent to <lead>` and fails on a refused send bin/dash.mjs:179-193; a `--new` send with no free slot is refused routes.mjs:358; intro hash re-send routes.mjs:117; expected events in the tests at questions.test.mjs:240 and watcher-questions.test.mjs:27-28; existing po-answer line test conductor-pure-conductor.test.mjs:64-65; long-value loop :76-82 (does not include po-answer); the plan's long-line estimate (about 1,130 characters, under 1,200) checks out; the D3a test expectation `Sort by date or amount (rm x) id ab` matches the five removed characters.

```
Update the plan at .plans/20261212-222232-po-answer-followup.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Add to step 6 (and the Tests section) a raise of the intro length budget in the test "introText: names the group, the projects and the commands", with one more comment clause in the existing style ("the PO no rule of 4c-1 adds at most <n>", n measured from the written rule). Remove "(the old cases pass)" from step 5, or move the budget change into step 5. Keep the new intro line as short as you can, because the intro and the event batch share MESSAGE_MAX. (evidence: apps/dashboard/features/conductor/conductor-pure-conductor.test.mjs:138-145; conductor.mjs:16; routes.mjs:117-118)
2. Make D6 follow the root CLAUDE.md follow-up rule: a PO follow-up ticket that the lead creates is not planned by default. In the new intro line, a `PO follow-up <id>:` ticket in a lead reply does not go to the "tickets created" plan rule. The conductor notes `follow-up: <id> <B> → <ref> (from <ticket>, sprint <name or none>) - not planned` and lists it in the owner message. Quote the rule correctly in Context (it names "run, lead, review or validator"). Update Goal step 6, D6, the intro test strings and the docs paragraph of step 7. If automatic planning is wanted, write it as an open owner question, not as a decision taken for the owner. (evidence: CLAUDE.md:25-26; plan lines 36 and 55; conductor.mjs:330)

SHOULD FIX:
1. Name how the test gets poAnswerNote(): add it to the import and export lists of conductor-helpers.mjs and list that file under Affected files, or say that the test imports it from ./conductor.mjs. Fix the Wiring sentence. (evidence: conductor-helpers.mjs:13-17, :592; conductor-pure-conductor.test.mjs:2)
2. Make Context line 34 match D3: a blocking line ends with ` (blocking <id>)`, not ` (blocking)`. (evidence: plan lines 34, 45, 124)
3. Remove the conductor-side "project has no GitHub repo" branch of D4, or tell the lead to report "no repo" so that the existing failed path writes the note. The conductor has no source for a project's repo, and the lead intro text is about the group. (evidence: conductor.mjs:364; routes.mjs:219-220)
4. In step 3, clean e.text itself instead of reading it again with textOf(e.id). (evidence: watcher.mjs:106; plan step 1)

ADD THESE EDGE CASES:
- GitHub refuses an issue title over 256 characters: tell the lead to cut the text so that `PO follow-up <id>: <text>` stays under 250 characters.
- `gh issue list` returns 30 results by default and GitHub search splits words at hyphens: add `--limit 100` to the lead's search so that the exact-prefix hit is not cut off.
- The PO goes back to the shipped option after a follow-up note: check the owner-message wording for this case in the intro test.

Do not change anything the validation did not flag.
```
