**Validation round:** 2

## Plan validation: 20261212-224014-po-blocking-questions.md

**Verdict:** APPROVE WITH CHANGES

The round 1 fixes are in the plan and match the code: D2 `cut`, D4a, D6a, D7, D7a, D13, the KNOWN_USES pairs, the parent 4c-2 line. One end-to-end test case contradicts the plan's own D4a rules and cannot pass as written. The other findings are small.

Checked against the code: `sectionBullets()` / `BULLET_MAX` / `BULLETS_MAX` / `NO_QUESTION_RE` / `ownerQuestions()` (conductor.mjs:44-45, 433-475); lead intro lines (conductor.mjs:358-359); `goList()` and `conductorLaunch()` (routes.mjs:573-594, 620-641); `goCheck`/`notNow` and both call sites (watcher.mjs:199-258); `WATCHER_NEEDS` (watcher.mjs:1, 17), which has no `gitRaw` or `planBase` today; `CTX` holds `gitRaw`, `planBase`, `gh`, `ghProblem`, `loadJson`, `writeJsonFile`, `notifyMac`, `redact`, `conductorNow`, `json`, `safeName`, `projByName` (server.mjs:504-513); the `gh` wrapper (server.mjs:279); the `ghListsRoutes()` return (gh-lists.mjs:220); `gh()` (gh-lists.mjs:16-25); `answerEvents()` (questions.mjs:231-254); `parseMarker`, `GITHUB_LOGIN_RE`, `QUESTION_KINDS` (questions.mjs:10-32); `parseTickets`/`ticketKey` (core/groups.mjs:25, 57); `hasMasterMarker` (core/plan-tree.mjs:51); `mergeParentBusy` and the NOT_OWNER answer (dash-push.mjs:187-222); `features/conductor/index.mjs`; `FAKE_GH` (watcher-helpers.mjs:45-77, 790 lines); `KNOWN_USES` (features.test.mjs:133-237); `dash.mjs` COMMANDS and `refused()` (bin/dash.mjs:179, 407); `notifyMac` throws via `fence()` (watcher-notify.mjs:32, 161-166); `ownsConductors = () => ownsWatcher()` (routes.mjs:26); `policy.po.assignee` (skills/bootstrap-project/references/bootstrap.example.json:67-70); the launcher reads the plan's Base line (auto-pipeline.sh:8), so `planBase(text) || pipelineBase(proj)` is right. Line counts are correct: routes.mjs 713, watcher-helpers.mjs 790. The allow rules exist: `Bash(node .claude/scripts/check-slot.mjs *)`, `Bash(grep *)`, `Bash(node .claude/scripts/changelog-validate.mjs*)` (settings.json:25, 38, 49). No deny rule matches.

### Blocking issues

- [Tests / Discrepancies] The "A failed create" case cannot pass as written. Its second call expects `q2: the create result is not known yet`, but by D4a the loop stops at Q1 first. Q1 was created in the first call, so `ask-po.json` holds `{ at, ticket, url }` for Q1. The fake `subs-31.json` is never updated (`extra-gh.cjs` only logs and prints a URL), so the second call finds no marker hit for Q1. D4a rule 2 then gives `409 q1: <url> is not a sub-issue of …`, and step 4 says a D4a 409 "stops the loop". — plan lines 50, 160, 198 — the test fails, or the run "fixes" D4a to make it pass — fix: in this case, after the first call, the test writes a member sub-issue row with the Q1 marker into `subs-31.json`, so Q1 reads as `exists`. Then the case asserts `exists: q1 …` and the Q2 409. Check every other two-call case the same way: the "Never twice" case already sets `subs-31.json`.

### Non-blocking concerns

- [Concurrency] `ask-po.json` is one file per project, but the busy set is per plan. Two `ask-po` calls for two plans of the same project can run at once. Each one awaits `gh` between its read and its write, so with a load-once/write-later pattern one call can overwrite the other's pending record. A lost record removes the D4a guard for that create. — plan lines 47-52, 160; `writeJsonFile` is sync (server.mjs:371-376) — say in step 4 that each write loads the file again and changes only its own id, with no `await` between that load and the write.
- [Edge / D6a] `poCheck()` treats every failed `git show` as "no questions", also a timeout or a git error. Only "the path is not on origin" makes that safe. — plan line 56, step 7; `gitRaw` gives `err` (server.mjs:405-409) — hold (true) on a failure other than a missing path, for example when `err` does not match `does not exist` / `exists on disk, but not in`.
- [Edge / D4a] Every create failure other than `unknown flag: --parent` keeps a pending record with no `url`, so the next call waits 10 minutes. That also covers failures that stop before any request: `gh is not installed` (ENOENT) and `gh is not logged in` (`ghProblem()`, gh-lists.mjs:26-27). — plan line 52 — drop the record for those too, as for the old gh.
- [Edge / D4a] The search answer is not defined when it is not a JSON array. Today the `FAKE_GH` default prints `{}` (watcher-helpers.mjs:76). — plan line 51 — state that output which does not parse as an array is "a failed search" (409). Also, the test-written `extra-gh.cjs` must print `{}` for any call it does not handle, because the hook now catches every call that today gets the default `{}`.
- [Tests] The `poQuestions()` cases (1500-character bullet) are listed under `conductor-pure-conductor.test.mjs` (plan line 183), but step 2 adds only `parsePoQuestion` to that file's import (line 154). — add `poQuestions` to that import, or move the case to `conductor-pure-ledger.test.mjs`.
- [Tests] The "Posts the questions" case asserts "one sub-issue read of `#31`" in the fake `calls.log`. Because the plan has a Tickets line, the watcher's own ticket read (4b `refreshQuestions()`) logs the same `api …/sub_issues` call on any tick. Also, `calls.log` joins args with spaces, so a multi-line `--body` spans several log lines (watcher-helpers.mjs:50). — assert "at least one sub-issue read before the first create". Take the body from the `extra-gh.cjs` log, written as JSON, not from `calls.log`.
- [Reference implementation] `dash-push.mjs` has a unit check that its NEEDS list covers every context read (`routes-dash-push.test.mjs:16-30`). The plan adds `ASK_PO_NEEDS` with no such check. A missing key only shows at server start. — add one small unit case (a `routes-ask-po.test.mjs`, or a case in an existing file) that mirrors it, or name the deviation.
- [How to verify] Step 7 changes `WATCHER_NEEDS`, and `test/routes-watcher.test.mjs:15-19` asserts that `WATCHER_NEEDS` equals the keys read exactly. Only "Test (full)" runs it. — add `node .claude/scripts/check-slot.mjs one apps/dashboard/test/routes-watcher.test.mjs` to step 7 and to "How to verify".
- [Commands] Step 9 asks for a `wc -l` check. No allow rule covers `wc` (`.claude/settings.json` allow; `RUN_EXTRA_ALLOW` and `write_run_settings()` of auto-pipeline.sh:81, 451-458), so a headless run gets it denied. — say "count the lines with the Read tool", or drop the check (D12 already gives the count).
- [Consistency] The conductor intro line still says that a question about "a fact that only the owner or the PO knows" goes to the owner (conductor.mjs:333). The plan changes only the lead line (358). — in step 2, also send a PO-section question in that conductor line to ask-po, or state that the new D9 line takes priority.
- [Edge] The PO can change the answer after the lead applied it (4a gives a new event when the choice changes, questions.mjs:249). The D9 rule does not say what the lead does when the bullet is already gone and a decision line exists. — add one sentence: replace the PO decision line, and tell the owner when the plan already started.

### Edge cases the plan should address

- Two `ask-po` calls for different plans of one project at the same time: `ask-po.json` must not lose a record (see above).
- A transient `git show` failure in `poCheck()`: it must not free a plan whose origin copy still has the question.
- `gh` missing or logged out at create time: no 10-minute wait for a create that never ran.
- A changed PO answer after the plan was updated or started.
- Stale `ask-po.json` records: a record with a `url` stays until a later `ask-po` of that plan finds the hit. Say whether a record whose question bullet is gone is removed.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (the 4b/4c-1 symbols come from those plans: not verified in the tree, covered by `Waits for`)
- [ ] Reference implementation mirrored, deviations justified (no NEEDS-coverage unit check as `routes-dash-push.test.mjs` has)
- [x] Breaking changes for changed symbols listed (consumer search done: `sectionBullets` has only the two callers; `WATCHER_NEEDS` test noted above)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently (F4 of round 1 not raised again)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (cross-site 403, not-owner)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (one case contradicts D4a)
- [x] Docs: current state only respected
- [x] Contracts respected (`kind` from `QUESTION_KINDS`)
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (the rows are allowed; the `wc -l` of step 9 is not; routes-watcher.test.mjs is missing)

```
Update the plan at .plans/20261212-224014-po-blocking-questions.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Fix the "A failed create" end-to-end case: after the first call, the test writes a member sub-issue row with the Q1 marker into subs-31.json, so the second call prints exists: q1 and then gives the q2 "create result is not known yet" stop. Today D4a rule 2 stops the loop at q1 ("<url> is not a sub-issue"), because the fake subs list stays empty. Check every other multi-call case the same way. (evidence: plan lines 50, 160, 198)

SHOULD FIX:
1. Step 4 / D4a: each write of ask-po.json loads the file again and changes only its own id, with no await between that load and the write, so two ask-po calls for two plans of one project do not lose a pending record. (evidence: plan lines 47-52; server.mjs:371-376)
2. D6a / step 7: poCheck() counts only a "path not on origin" git answer as "no questions"; any other git failure holds the plan. (evidence: plan line 56; server.mjs:405-409)
3. D4a: drop the pending record, as for "unknown flag: --parent", when the create fails with "gh is not installed" or "gh is not logged in" (ghProblem()). (evidence: gh-lists.mjs:26-27)
4. D4a: a search output that does not parse as a JSON array is "a failed search"; the test's extra-gh.cjs prints {} for every call it does not handle. (evidence: watcher-helpers.mjs:76)
5. Step 2: add poQuestions to the import of conductor-pure-conductor.test.mjs, or move the 1500-character poQuestions case to conductor-pure-ledger.test.mjs. (evidence: plan lines 154, 183)
6. "Posts the questions" case: assert at least one sub-issue read before the first create (the watcher's own ticket read logs the same call), and take the body from the extra-gh.cjs JSON log, not from calls.log. (evidence: watcher-helpers.mjs:50)
7. Add a unit check that ASK_PO_NEEDS covers every context read of ask-po.mjs, as routes-dash-push.test.mjs does, or name the deviation. (evidence: routes-dash-push.test.mjs:16-30)
8. Add node .claude/scripts/check-slot.mjs one apps/dashboard/test/routes-watcher.test.mjs to step 7 and to How to verify (it asserts WATCHER_NEEDS equals the keys read). (evidence: test/routes-watcher.test.mjs:15-19)
9. Step 9: replace the wc -l check with a line count by the Read tool (no allow rule for wc). (evidence: .claude/settings.json allow list; auto-pipeline.sh:81)
10. Step 2: make the conductor intro line about "a fact that only the owner or the PO knows" send a ## Questions for the PO question to ask-po, not to the owner. (evidence: conductor.mjs:333)

ADD THESE EDGE CASES:
- Two ask-po calls for different plans of one project at the same time.
- A transient git show failure in poCheck().
- gh missing or logged out at create time.
- The PO changes the answer after the lead applied it (the bullet is gone, a PO decision line exists).
- Stale ask-po.json records whose question bullet is gone.

Do not change anything the validation did not flag.
```
