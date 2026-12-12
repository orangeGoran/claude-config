**Validation round:** 3

## Plan validation: 20261207-210433-po-questions-sub-issues.md

**Verdict:** NEEDS REWORK

TLDR: the design (D1 to D12) still fits the code, and the template, policy, contracts and docs targets exist as stated. But the plan was written before the dashboard split, so most dashboard file paths, the "server section" location, the import line, the test file paths and one consumer of `'github-comments'` are stale. A run that follows the steps literally edits files that do not exist (or the wrong file), misses one assertion that then fails, and its How to verify uses `node --test`, which the test-line hook blocks.

### Blocking issues

- [Discrepancy: moved module] `apps/dashboard/questions.mjs` does not exist. The pure helpers now live in `apps/dashboard/features/checklist/questions.mjs` (`parseMarker` :26, `parseQuestion` :40, `answerTokens` :66, `ticketQuestions` :140, `ticketsToRead` :200, `planQuestions` :220, `answerEvents` :231, `sortQuestions` :282). Its one import is `import { ticketKey } from '../../core/groups.mjs';` (:7), not `./groups.mjs` (plan Hard rules line 57). — Plan lines 10, 56, 57, 61, 83, 84, 96, 115, 129 — Step 1 and Affected files name a missing file. — Replace every `apps/dashboard/questions.mjs` with `apps/dashboard/features/checklist/questions.mjs`, and the Hard rule "keeps its one import `./groups.mjs`" with "keeps its one import `../../core/groups.mjs`".
- [Discrepancy: moved server section] The section "PO questions" is no longer in `apps/dashboard/server.mjs`. It is in the route module `apps/dashboard/routes/gh-lists.mjs`, section `// ---------- PO questions (gh CLI) ----------` (:145): `QUESTION_JQ` :152, `questionLists` :154, `listQuestions()` :159, `refreshQuestions()` :174, `questionsFor()` :185, `questionsState()` :195 (with `source: 'github-comments'` at :217), and the return list :220. `server.mjs` only forwards (`questionsFor` / `questionsState` wrappers at server.mjs:289-290). `apps/dashboard/AGENTS.md` ("A file stays under about 800 lines": never add a new section to `server.mjs`) makes editing `server.mjs` for this wrong. — Plan lines 56, 83, 84, 98, 116, 134, 135, 197 — Steps 3 and 4 point at code that is not in server.mjs. — Change Steps 3 and 4, Affected files, Wiring and Reference implementation to `apps/dashboard/routes/gh-lists.mjs`; `SUB_JQ` and `listSubIssues()` go after `listQuestions()` (gh-lists.mjs:172); `questionsState()` change is at gh-lists.mjs:217. `server.mjs` needs no change (state that). The Restart hard rule still applies (gh-lists.mjs and questions.mjs are imported by server.mjs:50 and :38); name these two files in it.
- [Wiring] The import that gets `subIssueQuestions, mergeQuestions, parseMarker` is `apps/dashboard/routes/gh-lists.mjs:4` (`import { ticketsToRead, ticketQuestions, planQuestions, sortQuestions } from '../features/checklist/questions.mjs';`), not "the existing `import { … } from './questions.mjs';` line" of `server.mjs` (server.mjs:38 imports other helpers from `./features/checklist/questions.mjs` and does not need the new ones). The pair `'routes/gh-lists.mjs': ['checklist']` is already in `KNOWN_USES` (`apps/dashboard/test/features.test.mjs:150`), so no new pair is needed; say so. — Plan lines 115, 134 — Wrong file for the import. — Fix the Wiring row and Step 3.
- [Discrepancy: watcher step 2b] `watchProject()` step 2b is now in `apps/dashboard/features/watcher/watcher.mjs:79-101` (the `rows` check at :99, `questionsFor()` at :100); `QUESTION_TICK_READS` is `features/watcher/watcher.mjs:6`, `QUESTION_TTL` :4. — Plan lines 83, 84, 135, D9 line 49 — Stale location. — Point these references at `features/watcher/watcher.mjs` (the plan's claim "step 2b needs no change" still holds for that code).
- [Breaking changes: missed consumer] The second `'github-comments'` assertion is not in `watcher-questions.test.mjs`. The two are `apps/dashboard/features/watcher/watcher-questions.test.mjs:14` (`Q.source`) and `apps/dashboard/features/watcher/watcher-ledger.test.mjs:35` (`b.questions.source`). The plan (Contracts line 74, Breaking changes line 122, Step 6 line 137) says both are in `watcher-questions.test.mjs`, so `watcher-ledger.test.mjs:35` stays and fails after Step 4. — Breaks `Test (full)`. — List `watcher-ledger.test.mjs:35` in Breaking changes and Affected files, and change it in Step 6.
- [Discrepancy: moved test files] `apps/dashboard/test/questions.test.mjs`, `apps/dashboard/test/watcher-questions.test.mjs` and `apps/dashboard/test/watcher-helpers.mjs` do not exist. They are `apps/dashboard/features/checklist/questions.test.mjs`, `apps/dashboard/features/watcher/watcher-questions.test.mjs` and `apps/dashboard/features/watcher/watcher-helpers.mjs` (`FAKE_GH` :45-77, header lines :42-44, comments branch :71-75, `setComments` :416, `poComment` :418, `poReply` :425, `pqRepo` :429, `commentCalls` :441, `baseline` :442). `dashboard-page-checklist.test.mjs` is `apps/dashboard/features/checklist/dashboard-page-checklist.test.mjs` (:362, :382). Note: the 4a helpers are in `watcher-helpers.mjs`, not in the test file (plan line 83). — Plan lines 61, 74, 83, 84, 97, 99, 122, 132-137, 153, 160, 187-188 — Steps edit and run missing files. — Replace every path.
- [Discrepancy: moved bootstrap test] The finish-skill tests are no longer in `test/bootstrap-project.test.mjs`. They are in `test/bootstrap-project-finish.test.mjs`: "the finish skill renders with the decision-sheet module, with its parts, markers and crash lines" (:14, `want` list from :21) and "tickets off: no PO comment file, the question goes into the PR body, and the overlay keeps gh issue comment" (:69). `grep` for "finish skill renders" and "tickets off" in `test/bootstrap-project.test.mjs` finds nothing. — Plan lines 61, 76, 77, 84, 105, 145, 189, 197 — Step 8 edits the wrong file. — Use `test/bootstrap-project-finish.test.mjs` everywhere; the test name now ends with ", with its parts, markers and crash lines"; the tickets-off test can also rename its "no PO comment file" title.
- [Commands: test line] How to verify lines 187-189 and the "Run" lines of Steps 1, 2, 3, 5, 6 and 8 use `node --test <file>`. The project has test rows (AGENTS.md **Commands**: "Test (one file)" = `node .claude/scripts/check-slot.mjs one <file>`), and `.claude/scripts/test-line-guard.mjs` blocks `node --test` outside the line (:12; only the fixed `.claude/scripts/<name>.selftest.mjs` rows pass, :494-495). A headless run stops on them. — Breaks the run. — Replace each with `node .claude/scripts/check-slot.mjs one <new path>` (started in the background, as the AGENTS.md test-line paragraph says). `check-slot.mjs *`, `grep *` and `changelog-validate.mjs*` have allow rules (`.claude/settings.json` :38, :25, :49).

### Non-blocking concerns

- [File size] `apps/dashboard/features/watcher/watcher-helpers.mjs` has 790 lines (`wc -l`). Step 5 adds the `FAKE_GH` branch, two header lines, `setSubs()` and `poSub()`: about 15 lines, over the "about 800 lines" rule of `apps/dashboard/AGENTS.md`. — Put only the `FAKE_GH` branch and its header lines in the helpers, and define `setSubs()` / `poSub()` in `watcher-questions.test.mjs`, or name the split under Open items.
- [Breaking changes: unit test of the route module] `apps/dashboard/test/routes-gh-lists.test.mjs:34-38` calls `refreshQuestions()` and `questionsFor()` with a fake `gh` that prints the same file for every call. With the new read, the sub-issue call also gets `''` (an empty list), so it should still pass, but the plan does not list it. — Add it to Breaking changes ("keeps passing") and consider one case there for `listSubIssues()` (404, bad line).
- [Other fake gh] `apps/dashboard/features/conductor/conductor-helpers.mjs:59-80` has its own `FAKE_GH` whose fallback prints `{}`; its comments call already fails as "bad comment list", so the new sub-issue call is never reached there. No change needed; worth one line in Harness constraints.
- [Overlap section stale] `.plans/20261207-205558-plan-base-drives-run.md` (3d-1) is done (`.plans/done/20261207-205558-plan-base-drives-run.md`), and 3d-2 (PR #232, long sprint branches) also merged. — Rewrite "Overlap with other plans" for today's open plans (or "None").
- [Reference implementation] "Files read end to end" (line 84) names the old files; update to the new paths so the reviewer can repeat it.
- [Contracts consumers] `apps/dashboard/page/app.js` (line 74) does not exist; `questions.trusted` is read in `apps/dashboard/features/checklist/panel.js:112`. — Fix the consumer name.
- [Docs] `docs/plans-dashboard.md:747` still says the notification opens "the Sprint view, with the "Questions" fold open", which contradicts the removed box (:705) and D12. Step 9 rewrites the "Questions" paragraphs; name this sentence so the doc and D12 agree.
- [Changelog name] `changelog.d/20261207-po-questions-sub-issues.yaml` uses the plan date; other entries use the date of the change. Not a rule in `changelog.d/AGENTS.md`; optional.

### Edge cases the plan should address

- Concurrent reads of one ticket — Step 4 says "the read becomes one async function" but does not say that the `c.loading` guard of gh-lists.mjs:176-177 stays; without it a second tick (or the pool at watcher.mjs:92-96) can start a second read and the last writer wins with a mixed `rows`/`subs` pair.
- A sub-issue whose `repository_url` points at another owner (GitHub forbids it, but the reader should not trust it) — `listQuestions(proj, { repo: row.repo, … })` then reads a repo outside the project; say whether such a row is skipped.
- A sub-issue read that has more than 100 sub-issues — `--paginate` covers it; say that the per-ticket call count then grows (budget note in D9).

### Checklist

- [ ] All referenced files, lines, sections and symbols exist as stated (questions.mjs, server section, test files, bootstrap test file all moved)
- [x] Reference implementation mirrored, deviations justified (the design mirrors 4a; paths stale)
- [ ] Breaking changes for changed symbols listed (consumer search done) (watcher-ledger.test.mjs:35 and routes-gh-lists.test.mjs missing)
- [ ] Wiring & registration matches the code (import is gh-lists.mjs:4, not server.mjs)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no new endpoint; the ledger route is unchanged)
- [x] Restart after dashboard changes respected (file names must be updated)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected (paths must be updated)
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`node --test` is blocked by the test-line hook)

Verified and still correct: the template paths `skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/skill-6-finish/SKILL.md` (Part 2 opening :79, item 1 :81-95, item 5 :104, Timeline line :105, q<n> rule :29, comment rule :24-27, Resume :53, `description:` :3, Output :148), `.../decision-sheet/SKILL.md` (:174 example, :184 "PO comments", :215 needs-you rule), `.../decision-policy.md` (:8 PO line, :33 product choice, :36 release coupling), `templates/core/AGENTS.md.tmpl:73`, root `AGENTS.md:69`, `references/contracts.md` (:31, :32, :68, :70); the run rules (`auto-pipeline.sh` template :390-401: `gh issue create*`, `gh issue edit*`, `pr_deny` has no `--parent` and no rule that matches `--add-assignee`; `render.mjs:713` `gh issue view*`, `gh issue list*`); `run-report.mjs` `--question`/`--bar` accept the new values after `|` (:188, :204, :759-762); `docs/plans-dashboard.md` "Groups and the checklist" (:697, `source: github-comments` at :737); the header Tickets and Sprint lines.

```
Update the plan at .plans/20261207-210433-po-questions-sub-issues.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Replace every apps/dashboard/questions.mjs with apps/dashboard/features/checklist/questions.mjs, and change the Hard rule "keeps its one import ./groups.mjs" to "keeps its one import ../../core/groups.mjs" (evidence: apps/dashboard/features/checklist/questions.mjs:7).
2. Move all "section PO questions" work from apps/dashboard/server.mjs to apps/dashboard/routes/gh-lists.mjs (section at :145; QUESTION_JQ :152, listQuestions :159, refreshQuestions :174, questionsFor :185, questionsState :195, source at :217). State that server.mjs does not change. In the Restart hard rule, name gh-lists.mjs and features/checklist/questions.mjs (both imported by server.mjs:50 and :38) (evidence: apps/dashboard/routes/gh-lists.mjs:145-220; apps/dashboard/AGENTS.md "A file stays under about 800 lines").
3. In Wiring and Step 3, add subIssueQuestions, mergeQuestions, parseMarker to the import at apps/dashboard/routes/gh-lists.mjs:4; note that KNOWN_USES already has 'routes/gh-lists.mjs': ['checklist'] (evidence: apps/dashboard/test/features.test.mjs:150).
4. Point watchProject() step 2b and QUESTION_TICK_READS at apps/dashboard/features/watcher/watcher.mjs (:79-101 and :6) (evidence: features/watcher/watcher.mjs:6, :99-100).
5. Add apps/dashboard/features/watcher/watcher-ledger.test.mjs:35 ('github-comments') to Contracts, Breaking changes, Affected files and Step 6; the second assertion is not in watcher-questions.test.mjs (evidence: features/watcher/watcher-ledger.test.mjs:35, features/watcher/watcher-questions.test.mjs:14).
6. Replace the test paths: apps/dashboard/features/checklist/questions.test.mjs, apps/dashboard/features/watcher/watcher-questions.test.mjs, apps/dashboard/features/watcher/watcher-helpers.mjs (FAKE_GH :45-77, setComments :416, poComment :418, poReply :425, pqRepo :429, baseline :442), apps/dashboard/features/checklist/dashboard-page-checklist.test.mjs (evidence: those files).
7. Replace test/bootstrap-project.test.mjs with test/bootstrap-project-finish.test.mjs in Hard rules, Contracts, Affected files, Step 8 and How to verify; the tests are "the finish skill renders with the decision-sheet module, with its parts, markers and crash lines" (:14) and "tickets off: ..." (:69) (evidence: test/bootstrap-project-finish.test.mjs:14, :69).
8. Replace every node --test <file> in Steps 1, 2, 3, 5, 6, 8 and How to verify with node .claude/scripts/check-slot.mjs one <file> (run in the background); the test-line hook blocks node --test (evidence: AGENTS.md Commands "Test (one file)"; .claude/scripts/test-line-guard.mjs:12, :494-495).

SHOULD FIX:
1. Keep watcher-helpers.mjs under about 800 lines: define setSubs()/poSub() in watcher-questions.test.mjs, or name the split under Open items (evidence: wc -l gives 790 for features/watcher/watcher-helpers.mjs).
2. List apps/dashboard/test/routes-gh-lists.test.mjs:34-38 in Breaking changes as "keeps passing", and consider a listSubIssues() unit case there (evidence: test/routes-gh-lists.test.mjs:36-38).
3. Rewrite "Overlap with other plans": 3d-1 is in .plans/done/ and 3d-2 (PR #232) merged (evidence: .plans/done/20261207-205558-plan-base-drives-run.md).
4. Update "Files read end to end" to the new paths, and replace the consumer apps/dashboard/page/app.js with apps/dashboard/features/checklist/panel.js:112.
5. In Step 9, also fix docs/plans-dashboard.md:747 ("with the Questions fold open"), which contradicts D12 and :705.

ADD THESE EDGE CASES:
- Step 4 keeps the c.loading guard of gh-lists.mjs:176-177, so two reads of one ticket never run at the same time and never store a mixed rows/subs pair.
- A sub-issue row whose repository_url is in another owner's repo is skipped before any comment call.
- More than 100 sub-issues: --paginate reads them; the D9 cost note counts the extra pages.

Do not change anything the validation did not flag.
```
