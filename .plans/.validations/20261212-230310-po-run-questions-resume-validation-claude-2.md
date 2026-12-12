**Validation round:** 2

## Plan validation: 20261212-230310-po-run-questions-resume.md

**Verdict:** NEEDS REWORK

Scope note: 4b, 4c-1 and 4c-2 are not merged. `ask-po.mjs`, `poQuestions()`, `parsePoQuestion()`, `PO_BULLET_MAX`, `poAnswerNote()`, `listSubIssues`, `subs-31.json` / `fail-subs-31`, `routes-ask-po.test.mjs` and `watcher-ask-po.test.mjs` were checked against those plans only, not against code. The round 1 points F1 to F14 are not raised again.

### Blocking issues

- [Discrepancy / wrong behavior] The flagship PO kind `ticket against plan` is never resolved by the written answer. The resumed run sees the same question again and stops again. — `skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/decision-policy.md:22` ("from the top row down. The first row that matches decides"), `:27` (`ticket against plan`: "The text of the plan's ticket and the plan say different things, also about a choice that the plan answers"), `:28` (`decided in the plan` comes after it). The plan claims the opposite at plan line 33 ("So the resumed run needs no new rule to use the answer") and in Goal step 6. — What goes wrong: in the Goal example the ticket still says "all invoices" after `dash resume`. The plan line written under `## Decisions taken for the owner` is a choice that the plan answers, and row 27 matches first, so the kind is still `ticket against plan` (Needs you). The run stops with `NEEDS DECISION` again and writes the same question as Q2. Then `dash ask-po` posts it again, and the loop goes on, with one more PO sub-issue per round. The `open decision` row (`:26`) does not have this problem, because it matches only when the plan gives no explicit answer. — Fix: pick one and write it down as a decision. (a) Take `ticket against plan` out of the PO kinds in D3 and in step 1, so it stays an owner question, and change the Goal example to an `open decision` or `no rule` product question. Or (b) change the decision policy template: row 27 does not match when a `## Decisions taken for the owner` bullet that ends with `Decided by the owner.` answers the question. That means one more template file in Affected files, Steps and the render test, and a note that this also changes the owner's own flow. Add a render-test assertion for the choice you make.

### Non-blocking concerns

- [Edge case / reference deviation] The chat check of D6 runs before the `await pipelineLive()` inside `resumeRun()`, and nothing checks it again after that await. — `apps/dashboard/features/conductor/dash-push.mjs:214-219`: the reference `conductorMergeParent()` checks the chat again after `await pipelineLive()` ("the chat can have started a turn during that await"). `runLauncher()` calls `ctx.chatEnd()` (`apps/dashboard/features/launch/routes.mjs:64`). — The deviation is not stated, and D6 names "no lost chat work" as its reason. Suggestion: the conductor's sync `before()` checks the chat first (`chats.get(key)` busy, waits or bg, or `parkedWorking(key)`) and throws. That gives `busy: 'write'` and the chat text. Or `resumeRun()` takes a sync `check` callback that runs after the live check. Add one unit case for it.
- [Edge case] D10 runs `dash ask-po` at every `needs-you` run outcome, but `needs-you` also covers `PR OPEN`, `COMMITTED` and (in verify mode) `VERIFIED`. — `.claude/scripts/auto-pipeline.sh:254-255`; the conductor line shows only the outcome (`apps/dashboard/features/conductor/conductor.mjs:126`), although the event has `status` (`apps/dashboard/core/watch.mjs:91`). — Every finished run then gets a `dash ask-po` call. A plan that the owner launched with an open 4c-2 `## Questions for the PO` bullet (the owner's ▶ Launch is not held, 4c-2 D6) gets that question posted as "blocks plan … until you answer" after its PR opened. Suggestion: add ` [<status>]` to the `run-outcome` line text, or say in D10 "a `needs-you` line of a `NEEDS DECISION` status". Also update plan line 35 ("a run with no PO questions gives 409"): with D4, a `NEEDS DECISION` run always answers 200.
- [Discrepancy] Two different intro budgets. — Plan line 109 (Affected files) says "13200 → 13800"; D10 (line 52), step 6 (line 147) and Tests (line 158) say 13900. — Make them the same (13900).
- [Discrepancy] KNOWN_USES: Affected files (line 113) says "(watcher, checklist)", but step 7 (line 148) adds only `['watcher']` and says that the test imports only `watcher-helpers.mjs`. — `apps/dashboard/test/features.test.mjs:175` (the `watcher-dash-push` pair). The test fails on a missing pair and also on an unused pair. — Pick one. When the test imports `parseMarker` or `QUESTION_KINDS` from `../checklist/questions.mjs`, list both.
- [Breaking changes] The new `{ busy: 'live' }` of `/api/resume` is wider than "the launcher refused a live run before too". `pipelineLive()` also returns true for an interactive claude session that is active in the worktree when the plan has no dashboard chat. — `apps/dashboard/routes/project-runs.mjs:57-63` (`chatActiveIn(worktreeOf(...))`), against the launcher checks at `.claude/scripts/auto-pipeline.sh:1484-1496` (only `claude -p /skill-auto-pipeline`, suite, Codex and chain). — The owner's ▶ Resume now gets 409 `the run is live` while the owner works in the worktree from VS Code. This is probably right, but say so in Breaking changes and docs.
- [Contracts] `busy: 'write'` has no answer text. — D9 (line 51) defines texts only for `resume`, `live` and `pr-update`; step 4 (line 143) maps "the others with the D9 texts". — Define it, for example `{ ok: false, output: 'the plan in the worktree cannot be written: <error>' }` (passed through `redact()`).
- [Edge case] The D8 key match "a line that holds `<slug>-run-q<n>`" is a substring match, so `<slug>-run-q1` is found in a line of `<slug>-run-q10`. — D8 line 50, `appliedIds()` in step 4. — Match the id followed by a non-digit (the line form puts ` (Q` after it), with the slug escaped in the regex.
- [Tests] `runLauncher()` is module-local and spawns `bash proj.launcherScript` (`apps/dashboard/features/launch/routes.mjs:59-71`), so the unit case "one runLauncher call" needs a stub launcher script in the fake ctx, or the `launches` map as proof. Name the method in Tests so the case is real.
- [Size] `ask-po.mjs` gets the 4c-2 code plus the run source, `conductorResume()` and `addPoDecision()`. The rule "A file stays under about 800 lines" (`apps/dashboard/AGENTS.md`) applies. Add "split when it goes over about 800 lines, or name the split in Open items" to step 4.

### Edge cases the plan should address

- A later stop after the owner answered an earlier owner question: the old `## Questions` text can stay in the report, so `ownerQuestions` is 1 for ever and the PO flow never resumes by itself. Say in D3 that each stop replaces the `## Questions` section with only the open owner questions (or `None`). This fails safe (the owner gets asked), but it hides the feature.
- A `NEEDS DECISION` run whose plan in the main checkout also has an unposted 4c-2 `## Questions for the PO` bullet: D4 takes the run as the only source, so the plan question is never posted while the run is stopped. Say what happens.
- `--forget q<n>` after the resume started (the report is no longer `NEEDS DECISION`) targets `<slug>-blocking-q<n>`, not the run question. Say this in the docs, or make `--forget` accept the full id.
- A launcher `SKIP` / `BLOCKED: preflight` after `before()` wrote the answer: the answer stays applied and a second `dash resume` writes 0 lines and launches again. This is good, but name it as intended.

### Checklist

- [ ] All referenced files, lines, sections and symbols exist as stated (the existing ones do; the 4b/4c-1/4c-2 symbols are not verified; the claim on plan line 33 is wrong for `ticket against plan`)
- [ ] Reference implementation mirrored, deviations justified (the chat re-check after the await is a silent deviation)
- [x] Breaking changes for changed symbols listed (consumer search done: `grep -rln "api/resume"` matches the list; the wider `live` meaning should be named)
- [x] Wiring & registration matches the code (`launchNow`, `questionsFor`, `loadMeta`, `worktreeOf`, `ledgerNow`, `chats`, `parkedWorking`, `PR_UPDATE_BUSY` are all `CTX` keys in `apps/dashboard/server.mjs:504-513`; `COMMANDS` at `apps/dashboard/bin/dash.mjs:407`)
- [x] Scope stays inside the goal; no open decision is taken silently (both 4c-3 open decisions are taken as the parent recommends, and the parent line 106 records them)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (NOT_OWNER, cross-site 403, 400, 404, the 409 refusals)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)`, `Bash(grep *)`, `Bash(node .claude/scripts/changelog-validate.mjs*)` in `.claude/settings.json`; no deny rule matches; no bare test runner)

```
Update the plan at .plans/20261212-230310-po-run-questions-resume.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Fix the resume loop of the kind `ticket against plan`. The decision policy finds the kind "from the top row down", and the `ticket against plan` row comes before `decided in the plan` and matches "also about a choice that the plan answers". So the written PO answer does not resolve the question: the resumed run stops again and asks again. Either (a) remove `ticket against plan` from the PO kinds in D3 and step 1, keep it an owner question, and change the Goal example to an `open decision` / `no rule` product question; or (b) change the decision-policy template so that row 27 does not match when a `## Decisions taken for the owner` bullet ending with `Decided by the owner.` answers that question. Add the file to Affected files and Steps, add a render-test assertion, and note the effect on the owner's own flow. Correct Context line 33 and Goal step 6 to match. (evidence: skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/decision-policy.md:22, :27, :28)

SHOULD FIX:
1. Check the chat again after the `await pipelineLive()` (do it in the sync `before()` of `dash resume`, or with a sync check callback of `resumeRun()`), as conductorMergeParent does; add a unit case. (evidence: apps/dashboard/features/conductor/dash-push.mjs:214-219; apps/dashboard/features/launch/routes.mjs:64)
2. Limit the D10 `dash ask-po` rule to a `NEEDS DECISION` stop: add the status to the run-outcome line text, or word the rule on the status. `needs-you` also covers PR OPEN, COMMITTED and VERIFIED. Update Context line 35 (with D4, a NEEDS DECISION run answers 200, not 409). (evidence: .claude/scripts/auto-pipeline.sh:254-255; apps/dashboard/features/conductor/conductor.mjs:126; apps/dashboard/core/watch.mjs:91)
3. Use one intro budget everywhere: Affected files says 13800, D10, step 6 and Tests say 13900. (evidence: plan lines 109, 52, 147, 158)
4. Use the same KNOWN_USES pair in Affected files (watcher, checklist) and step 7 (watcher only), matching the real imports of the new test. (evidence: apps/dashboard/test/features.test.mjs:175)
5. In Breaking changes, name that `/api/resume` now also refuses while an interactive claude session is active in the worktree (pipelineLive -> chatActiveIn). (evidence: apps/dashboard/routes/project-runs.mjs:57-63)
6. Define the answer text of `busy: 'write'`. (evidence: plan D9 line 51, step 4 line 143)
7. Match the applied id with a non-digit after it (q1 against q10), with the slug escaped. (evidence: plan D8 line 50)
8. Say how the resumeRun unit test counts launcher calls (a stub launcher script or the launches map), since runLauncher is module-local. (evidence: apps/dashboard/features/launch/routes.mjs:59-71)
9. In step 4, add the 800-line rule for ask-po.mjs (split it, or name the split in Open items). (evidence: apps/dashboard/AGENTS.md "A file stays under about 800 lines")

ADD THESE EDGE CASES:
- Each stop replaces the report's `## Questions` section with only the open owner questions, so an old answered owner question does not hold ownerQuestions at 1.
- A NEEDS DECISION run whose main-checkout plan also has an unposted 4c-2 PO bullet: say which source wins and what happens to the plan question.
- `--forget q<n>` after the resume started targets the `-blocking-q` id: document it, or accept the full id.
- A launcher SKIP or preflight BLOCKED after the answer was written: the answer stays applied; a second dash resume writes 0 lines and launches again.

Do not change anything the validation did not flag.
```

.plans/.validations/20261212-230310-po-run-questions-resume-validation-claude-2.md
