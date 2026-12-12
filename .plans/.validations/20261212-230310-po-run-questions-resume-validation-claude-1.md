**Validation round:** 1

## Plan validation: 20261212-230310-po-run-questions-resume.md

**Verdict:** NEEDS REWORK

The design is sound and is consistent with the parent plan (4c-3 line at `.plans/20261123-100855-orchestrator-parent.md:106` already records D1/D2). The references to the current tree check out (`/api/resume` handler at `apps/dashboard/features/launch/routes.mjs:653-660`, `resumeFlag()` at :119-121, the returned object at :667-670, `PR_UPDATE_BUSY` at `server.mjs:332`, `questionsFor(t, trusted)` at `routes/gh-lists.mjs:185`, `ledger.loadQuestionSettings(group).trustedLogins` at `features/watcher/watcher.mjs:97`, `launchNow` in `CTX`, `bootstrapRepo`/`pipelineOf`/`PIPELINE_FILES` in `test/bootstrap-project-helpers.mjs:20-25`, `decided in the plan` at `decision-policy.md:28`, no `reportBrief` in `apps/dashboard`). Four gaps would still give a wrong answer, a killed chat, or a stuck run. Each fix is local to the plan.

### Blocking issues

- [Edge cases / wrong data] The D8 "no repeat" key (`**PO (` plus ` Q<n> `) collides with the 4c-2 plan answer lines — plan line 50 (D8); 4c-2 D9 (`.plans/20261212-224014-po-blocking-questions.md:61`) makes the lead write `- **PO (<url>):** Q<n> <B> — <option text>` under the same `## Decisions taken for the owner` of the same plan file — A plan that had a 4c-2 blocking `Q1` and then a run `Q1` gets `written: 0` for the run answer. The run resumes with no answer for its question, or it reads the plan-question line `Q1 B — …` as the answer to the run's `Q1` (a wrong decision). — Key the line on the run question id or the sub-issue, for example add `(<slug>-run-q<n>)` to the line, or match on the sub-issue URL prefix `…/issues/<m>#`. Say the key in D8, in step 4 and in the "No double line" test, and add a test with a 4c-2 `- **PO (…/issues/44#…):** Q1 B — …` line already in the worktree plan (the run Q1 line must still be written).

- [Safety / chat kill] `dash resume` can end a working plan chat. D6 (plan line 48) takes only "the project and slug checks of `conductorMergeParent()`" plus `pipelineLive()`, and D9 reuses `runLauncher()`. `runLauncher()` calls `ctx.chatEnd(proj, s)` for each slug (`apps/dashboard/features/launch/routes.mjs:64`), and `chatEnd()` kills the plan chat and its parked chats (`apps/dashboard/features/chat/chat-actions.mjs:188-191`). `pipelineLive()` leaves out the plan's own chat on purpose (`routes/project-runs.mjs:61-62`). — The owner can be in the plan chat of a stopped run (for example looking at the questions). The conductor then runs `dash resume` and kills that chat mid-turn. `/api/resume` does the same, but that is the owner's own click; this is an AI start path. — Add the chat check of `conductorMergeParent()` (`apps/dashboard/features/conductor/dash-push.mjs:213-214, 218-219`: `working(chats.get(key)) || parkedWorking(key)` → the busy answer, checked again after the `pipelineLive` await). Add `chats` and `parkedWorking` to `ASK_PO_NEEDS`, and add a refusal test (a working plan chat → `ok: false`, no launcher call, the chat still alive).

- [Edge cases / owner question lost] The conductor rule (D10, plan line 52) sends a `needs-you` stop to the owner only on `409 the plan has no questions for the PO` or a refusal. Two cases get no owner message: (a) a mixed stop that has both `## Questions` (owner) and `## Questions for the PO`: `ask-po` posts, and the owner learns about the owner question only after the PO answers and `dash resume` gives 409; (b) a later stop of the same run with only an owner question: D3 keeps the answered PO bullets in the report (plan line 45), so `ask-po` sees the bullets, finds every sub-issue as `exists` (4c-2 D4, `.plans/20261212-224014-po-blocking-questions.md:47`) and answers `ok: true` with `posted: []`. No refusal comes, no answer event comes (the PO already answered), and the owner is never told. — Make `conductorAskPo()` tell the conductor about the owner part. For example: the run source answers with `owner: <n>` (the questions under `## Questions`) and `answered: <n>`. Then the D10 line says: `owner > 0` → the stop goes to the owner message too, and `posted` empty with every PO question answered → run `dash resume` now. Add a test for each case to `watcher-ask-po.test.mjs` and the intro check.

- [Edge cases / broken recovery] `--forget` cannot clear a run question. 4c-2 `--forget q<n>` removes only the record `<slug>-blocking-q<n>` (`.plans/20261212-224014-po-blocking-questions.md:164`), and the conductor intro tells the conductor to run it after the owner's go. D4 (plan line 46) gives a run question the id `<slug>-run-q<n>` and says the pending records are "the 4c-2 code". When a run question's create result is not known (4c-2 D4a stop), `--forget q1` removes the wrong record (or none), and the run question stays stuck for good. — In D4 and step 4, let `b.forget` use the same source pick as the post (the run report when its status is `NEEDS DECISION` and it has PO bullets, else the plan), or accept `run-q<n>`. Add a test: a D4a stop on `<slug>-run-q1`, then `--forget 1` clears it, then the next `ask-po` posts once.

### Non-blocking concerns

- [Race / idempotency] Two `dash resume` calls close together can start two launchers. `resumeRun()` returns at once. Until the claude session starts, the report still says `NEEDS DECISION` (the shell sets Status `RUNNING` only later, for example at `.claude/scripts/auto-pipeline.sh:1060`), and `pipelineLive()` is false, so a second call passes every D6 check. The shell's `pgrep` guards (`auto-pipeline.sh:1484-1496`) see nothing yet. — Also refuse when `launchNow().launches.get(proj.name + '/' + slug)?.state === 'starting'`, as `features/watcher/watcher-pr-update.mjs:55` already does. Add a test: two resumes, one launcher call.
- [Fail-open check] D6 finds owner questions only as "`### Question` headings or list lines". Today the template gives no form for the questions under `## Questions` (`needs-decision.md` line 16: "each question exactly as `/skill-2-implement` wrote it"; `skill-2-implement/SKILL.md:90` is free prose). A `## Question 1: …` heading (the global question format) ends the section, so the section looks empty. — Fail closed: any text under `## Questions` that is not `None`, or any `## Question` heading in the report, counts as an owner question. The resumed run would stop again, but that costs a run and confuses the conductor.
- [Template] The D3 text names policy kinds (`ticket against plan`, `open decision`, `no rule`). These kinds exist only with the decision-sheet module. Step 1 places the new block after the paragraph "When `/skill-2-implement` reports open questions", which is outside `@@IF MOD_DECISION_SHEET@@` (template lines 5-14). With tickets on and decision-sheet off, the rendered text names kinds that do not exist. — Nest the block in both conditions (`render.mjs:1138-1158` supports nesting), or word it without the kinds. Add a test with `p.modules['decision-sheet'] = false`.
- [Test fixture] The finish test's tickets-off fixture also deletes `p.policy.backend.status` (`test/bootstrap-project-finish.test.mjs:70, 192`). The plan says only `delete p.git.tickets` "as the finish test does". — Copy the full edit.
- [Test fixture] `resumeRun(proj, slug)` with no mode takes the mode from the report (`features/launch/routes.mjs:119-121`, `pipelineRunInfo().mode`). — Say that the test report has a `**Mode**: pr` line, or `--to-pr` falls back to the default mode and the "Resume after the answer" check fails for the wrong reason.
- [Wiring] The `KNOWN_USES` pair `'features/conductor/watcher-run-resume.test.mjs': ['watcher', 'checklist']` makes `features.test.mjs` fail when the new test does not import from `features/checklist/` (the test fails on a pair that is not used: `apps/dashboard/test/features.test.mjs:234`). — Name the checklist import (for example `parseMarker`), or list only `['watcher']`.
- [Breaking changes] Other consumers of `/api/resume` are not listed: `apps/dashboard/test/dashboard-router.test.mjs:185`, `features/fast-lane/dashboard-fast-lane.test.mjs`, `features/watcher/watcher-pr-update-a.test.mjs`, `features/watcher/watcher-tickets.test.mjs`, `features/plans/plan-detail.js` (the page caller). The behaviour does not change, so this is a list gap only.
- [Generic projects] `addPoDecision()` hard-codes `## Context`. The template uses `## @@PLAN_CONTEXT@@` (`needs-decision.md` line 9), and other projects can name that section differently. The fallback ("else at the end") is safe, but say it in D8.
- [Policy match] The plan line `- **PO (<url>):** Q1 A — <option>. Decided by the owner.` does not name the question, and the resumed run must match it to the report's question by the option text. — Add the `<what>` of the bullet (for example `Q1 Which invoices go into the export: A — …`), so the match is plain.

### Edge cases the plan should address

- An earlier stop that the owner answered by hand leaves its text under `## Questions` in the report (the template does not clear it). Every later PO stop of the same run then gets `409 the run has questions for the owner`. Say whether a resumed run clears or marks old questions, or accept the 409 and say so.
- The PO changes the answer between the `po-answer` event and `dash resume` (`1A` then `1B`). `dash resume` writes the newest cached answer. Say that this is intended, and test that the line has `B`.
- The run report was edited after the post (a bullet's option text changed). The cached item options come from the sub-issue body, and the line text comes from the report bullet. Say which text wins (the report bullet), or refuse on a mismatch.
- The watcher does not own the lock in this dashboard (`questionsFor()` gives an empty cache). `dash resume` then answers `409 no PO answer yet` forever. The owner check already covers this, but say it.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated (current tree; the 4b/4c-1/4c-2 symbols are checked against those plans)
- [x] Reference implementation mirrored, deviations justified (except the missing chat check of `conductorMergeParent()`: blocking 2)
- [ ] Breaking changes for changed symbols listed (consumer search done): `/api/resume` consumers missing (non-blocking)
- [x] Wiring & registration matches the code (declared, exported, imported, registered); all new `ASK_PO_NEEDS` keys are `CTX` keys
- [x] Scope stays inside the goal; no open decision is taken silently
- [ ] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint: the cases of blocking 1-4 are missing
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (no contract source yet)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)`, `Bash(grep *)`, `Bash(node .claude/scripts/changelog-validate.mjs*)` in `.claude/settings.json`; no deny rule matches)

```
Update the plan at .plans/20261212-230310-po-run-questions-resume.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Change the D8 "no repeat" key so that it cannot match a 4c-2 plan-question line (`- **PO (<url>):** Q<n> …`, written by the lead per 4c-2 D9). Key on the run question id (put `(<slug>-run-q<n>)` in the line) or on the sub-issue URL prefix. Update D8, step 4 and the "No double line" test, and add a test where the worktree plan already holds a 4c-2 `Q1` PO line and the run `Q1` line is still written. (evidence: plan line 50; .plans/20261212-224014-po-blocking-questions.md:61)
2. Add the chat check of conductorMergeParent() to D6 and step 4: a working plan chat or parked chat (`working(chats.get(key)) || parkedWorking(key)`, checked again after the pipelineLive await) gives the busy answer, because runLauncher() calls chatEnd(), which kills the plan chat. Add `chats` and `parkedWorking` to ASK_PO_NEEDS, and add a refusal test (no launcher call, the chat stays). (evidence: apps/dashboard/features/launch/routes.mjs:64; apps/dashboard/features/chat/chat-actions.mjs:188-191; apps/dashboard/features/conductor/dash-push.mjs:213-219)
3. Make sure that the owner hears about owner questions at a needs-you stop. Let the run-source answer of conductorAskPo() report the count of `## Questions` items and of answered PO questions, and extend the D10 intro line: owner questions > 0 → the stop goes to the owner message; nothing posted and every PO question answered → run dash resume. Cover a mixed stop and a later stop with only old answered PO bullets in watcher-ask-po.test.mjs and in the intro test. (evidence: plan lines 45, 52; .plans/20261212-224014-po-blocking-questions.md:47)
4. Make `ask-po --forget q<n>` work for run questions: use the same source pick as the post (the run report when it says NEEDS DECISION and has PO bullets), or accept `run-q<n>`. State it in D4 and step 4, and add a test (a D4a stop on `<slug>-run-q1`, forget, then one post). (evidence: plan line 46; .plans/20261212-224014-po-blocking-questions.md:164)

SHOULD FIX:
1. In conductorResume(), also refuse while `launchNow().launches.get(key)?.state === 'starting'` (the pattern of watcher-pr-update.mjs:55), and add a test where two resumes give one launcher call. (evidence: apps/dashboard/features/watcher/watcher-pr-update.mjs:55; .claude/scripts/auto-pipeline.sh:1484-1496)
2. Make the D6 owner-question check fail closed: any text under `## Questions` that is not `None`, or any `## Question` heading in the report, counts. (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/needs-decision.md:16)
3. Nest the new template block in both `@@IF MOD_DECISION_SHEET@@` and `@@IF HAS_TICKETS@@` (or word it without the policy kinds), and add a render test with decision-sheet off and tickets on. (evidence: needs-decision.md:5-14; skills/bootstrap-project/scripts/render.mjs:1138-1158)
4. In the tickets-off fixture, also `delete p.policy.backend.status`, as the finish test does. (evidence: test/bootstrap-project-finish.test.mjs:70)
5. Say that the watcher-run-resume test report has a `**Mode**: pr` line, so that resumeRun() with no mode gives `--to-pr`. (evidence: apps/dashboard/features/launch/routes.mjs:119-121)
6. Name the checklist import of watcher-run-resume.test.mjs, or list only ['watcher'] in KNOWN_USES. (evidence: apps/dashboard/test/features.test.mjs:234)
7. List the other /api/resume consumers under Breaking changes (dashboard-router.test.mjs:185, dashboard-fast-lane.test.mjs, watcher-pr-update-a.test.mjs, watcher-tickets.test.mjs, plan-detail.js).
8. In D8, say that addPoDecision() looks for `## Context` and falls back to the end of the file in a project whose context section has another name, and add the bullet's `<what>` to the plan line.

ADD THESE EDGE CASES:
- Old owner text under `## Questions` from an earlier hand-answered stop makes every later PO stop give 409: say whether the run clears it, or accept the 409.
- The PO changes the answer before dash resume: the newest cached answer is written (test with B).
- A report bullet that was edited after the post: say which option text the line takes, or refuse on a mismatch.
- A dashboard that does not run the watcher has an empty cache: dash resume answers "no PO answer yet" (covered by the owner check, but say it).

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.
