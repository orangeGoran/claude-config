# Plan: dash push takes parent plans without a validation log

- **Base**: main
- **Parent**: `.plans/20261129-172836-conductor-parent.md` (follow-up of plan 3e)
- **Tickets**: #75

## Goal

`dash push` (POST /api/conductor/push) accepts a parent plan with no validation log, so the conductor can commit and push the lead chats' edits of parent plans. Today these edits stay uncommitted in the main checkout: they block `git pull --ff-only` after a merge (the auto pull after PR #71 failed on 2026-12-07 09:35) and conflict with run branches that also edit the parent. `dash launch` keeps refusing a parent plan, now with its own clear message, and the watcher never starts a parent plan (not through a `Waits for:` line, not through a go record). The conductor and lead chat intros learn the new flow: a lead names the parent plan it changed, the conductor pushes it, and never launches it.

This serves the conductor work of `.plans/20261129-172836-conductor-parent.md` (plan 3e, the go: `dash push` and `dash launch`).

## Context

- Parent plan sections: the conductor parent plan, plan 3e (`.plans/done/20261203-205827-conductor-go.md`, D4–D8: dash push guards).
- Today: `conductorPush()` in `apps/dashboard/server.mjs` refuses each plan with `409 validate the plan first: <slug>` when `hasRoundLog()` is false and `jumpPlanTrusted()` is false. `conductorLaunch()` has the same check with `409 validate the plan first`. Parent plans never get a validation log, so a parent plan can only be pushed by hand, and the conductor never commits by hand.
- The repo already has a parent plan marker: root `AGENTS.md` (Plans) says a parent plan starts with the line `> **Master plan.**`, and `planTodo()` in `apps/dashboard/plan-tree.mjs` reads it with `MASTER_RE`. All 8 open parent plans in `.plans/` have that line (`grep -rl --max-depth=1 "^> \*\*Master plan\.\*\*" .plans` lists 8 files, among them `.plans/20261206-114057-parallel-runs-parent.md` and `.plans/20261201-163114-pipeline-diet-2-parent.md`, line 3). Their open decisions are under `## Open decisions`, not `## Questions for the owner`, so the questions guard does not refuse them.
- A wider parent rule exists already: `isParentPlan(text)` in `apps/dashboard/insights.mjs` (a copy of `looksRoadmap` in `.claude/scripts/plan-lanes.mjs`) is also true for a title that only says "parent plan" or a header that says "Parent plan." or "parent roadmap". It counts plans for Insights. The push gate must not use it: a child plan with "parent plan" in its title would skip validation. This plan adds a narrower, separately named helper.
- The watcher's start path (`notNow()` in `watchProject()`) reads no validation log: a plan with a met `Waits for:` line, or with a go record, starts without one. Today a parent plan with a `Waits for:` line could start the same way.
- Decisions taken for this plan: see `## Decisions taken for the owner`.
- Open decisions this plan does not take: None.
- Old data: not touched. The change reads plan files only; no stored data changes shape.

## Decisions taken for the owner

- How a parent plan is recognised: the marker line `> **Master plan.**` in the plan header (before the first `## ` line, outside ``` fences), read from the stored blob that dash push commits. The helper is `hasMasterMarker(content)` in `plan-tree.mjs` (not `isParentPlan`, which `insights.mjs` already exports with a wider rule). Not the `-parent` file name suffix (a name says nothing about content, and AGENTS.md makes the marker the rule), and not the children's `- **Parent**:` lines (a new parent plan has no child plan yet, and the check would read every plan file on each push). Header-only, so a child plan that quotes the marker in its body or in a code fence is not a parent.
- No validation log needed for a parent plan in dash push, and no owner question about it: a parent plan holds no implementation steps, dash push still commits only files below `.plans/`, and dash launch refuses a parent plan, so a plan that adds the marker to skip the log cannot run. Safe engineering choice, not a security or data-loss choice.
- `dash launch` of a parent plan gives `409 a parent plan is never launched: launch its child plans`, checked right after the plan text is read (before the Waits for, questions, sprint, parked, run and validation-log guards), so a parent plan always gets this one message.
- The watcher never starts a parent plan: `notNow()` returns true when `hasMasterMarker(nowText)`. This covers a parent plan with a met `Waits for:` line and a go plan that became a parent after `dash launch`. Reason: the push exception is safe only when no start path runs a parent plan (both validators, round 1).
- The ▶ Launch button of the page (an owner action by hand) is not changed: the owner may start any plan by hand.
- The `## Questions for the owner` guard stays for parent plans: a parent plan with a bullet there is still refused by dash push (the owner must answer first).
- The lead intro asks the lead to name a changed parent plan in its report with the line `Parent plan changed: .plans/<file>.md`; the conductor intro tells the conductor to push it with dash push (also alone, also with no READY child) and never to launch it. Reason: the conductor learns of the edit only from the lead report. A parent plan in `.plans/done/` cannot be pushed (dash push reads `.plans/<slug>.md` only): the lead names only open parent plans.
- The conductor intro budget in `conductor.test.mjs` (`big.length < 9100` on origin/main) is raised by 200 over its value on the run's base: in the main checkout the budget case measures 8928 characters today (`node -e` on `introText()` with the test's 30 projects and long command; that checkout may hold uncommitted intro work of another plan), and the new push sentence adds about 150.

## Hard rules

- Restart after dashboard changes: the run changes `apps/dashboard/server.mjs`, `plan-tree.mjs` and `conductor.mjs` in a worktree; the run report lists `npm run restart` under Open items (after the merge and pull). After the restart, a running conductor or lead session gets the changed intro once, at its next message (the server compares the intro hash and sends `INTRO_CHANGED` with the new text).
- No npm dependencies: only plain JS in existing files; `plan-tree.mjs` keeps no imports (its test checks it).
- Public repo: no private data: test data uses made-up names (`Ana Example`, `ana@example.test`, slugs `kid`, `big-parent`).
- Global rules affect every project: not touched. No change to the root `CLAUDE.md` or `skills/`. Root `AGENTS.md` is this repo's file only.
- Never stop processes by name: the tests use the existing watcher test server, stopped by the harness as today.
- Tests for logic changes: unit tests in `apps/dashboard/test/plan-tree.test.mjs`, server tests in `apps/dashboard/test/watcher.test.mjs`, intro tests in `apps/dashboard/test/conductor.test.mjs`.
- Docs: current state only: `docs/plans-dashboard.md` and root `AGENTS.md` describe the new rule in present tense, ASD-STE100, one line per paragraph.

## Endpoint access

| Endpoint | Method | Access |
| --- | --- | --- |
| `/api/conductor/push` | POST | Unchanged: local dashboard only, the same-origin check (403 for a cross-site Origin) and only the dashboard that runs the watcher (`ownsConductors()`). Only the validation-log guard changes. |
| `/api/conductor/launch` | POST | Unchanged access; one new 409 refusal for a parent plan. |

## Contracts

- `POST /api/conductor/push`: a parent plan with no validation log now gives 200 (pushed or skipped) where it gave `409 validate the plan first: <slug>`. Answer shape unchanged.
- `POST /api/conductor/launch`: new refusal `409 a parent plan is never launched: launch its child plans` (it gave `409 validate the plan first` for a parent with no log, and 200 for a parent with a log).
- The watcher: a parent plan with a met `Waits for:` line, or with a go record, no longer starts. Its `wait-met` event is still written.
- Consumers: `apps/dashboard/dash.mjs` prints the error as `dash: 409 <error>` (no change needed); the conductor chat reads it. No page code calls these routes (`grep -n "conductor/push\|conductor/launch" apps/dashboard/page/app.js` gives nothing).

## Reference implementation

- Closest existing pattern: the jump plan exception of the same guard, `jumpPlanTrusted()` in `server.mjs` (a plan that needs no validation log for dash push and dash launch), and the marker reader `planTodo()` / `planParent()` in `plan-tree.mjs`.
- Files read end to end: `apps/dashboard/plan-tree.mjs`; in `server.mjs`: `hasRoundLog()`, `pushPlan()`, `conductorLaunch()`, `planPushFiles()`, `conductorPush()`, `jumpPlanTrusted()`; in `conductor.mjs`: `introText()` lines on push and jump, `leadIntroText()`; tests: `goPlan()`, `goRepo()`, `launchGo()`, `pushRepo()`, `pushGo()`, `dashRun()` and the tests `dash push: one commit with the plan and its validation logs only…` and `dash push: the refusals change nothing on origin` in `watcher.test.mjs`; `plan-tree.test.mjs` head; `leadIntroText` and `introText` tests in `conductor.test.mjs`.
- Mirror: `jumpPlanTrusted(proj, slug, text)` as an extra `&&` term of the guard → `hasMasterMarker(t.out)` in the push guard. `planParent(content)` (header scan, fence skip with `/^\s*```/`, stop at the first `## `) → `hasMasterMarker(content)`. The test `dash push: one commit with the plan…` (gp1) → new test `dash push: a parent plan needs no validation log; dash launch refuses it` (gp12). The parked check in `notNow()` and the test `a parked plan never starts by itself` (api8/web8) → the parent check in `notNow()` and the test `a parent plan with a met Waits for line never starts` (api30/web30).
- Deviations: `hasMasterMarker()` reads the header only, while `planTodo()` uses `MASTER_RE` on the whole text — the push gate must not open for a child plan that quotes the marker in its body; `planTodo()` is not changed (counting is harmless). `isParentPlan()` of `insights.mjs` is not reused — its wider rule (a title with "parent plan") would open the push gate for child plans.

## Affected files

- `apps/dashboard/plan-tree.mjs` — modified: new exported `hasMasterMarker(content)`.
- `apps/dashboard/server.mjs` — modified: import `hasMasterMarker`; `conductorPush()` skips the validation-log refusal for a parent plan; `conductorLaunch()` refuses a parent plan; `notNow()` in `watchProject()` holds a parent plan; doc comments name the rule.
- `apps/dashboard/conductor.mjs` — modified: `introText()` push line names parent plans; `leadIntroText()` report line asks for `Parent plan changed:`; doc comments.
- `apps/dashboard/test/plan-tree.test.mjs` — modified: `hasMasterMarker` unit tests.
- `apps/dashboard/test/watcher.test.mjs` — modified: new test gp12 after the gp7 refusals test; new test api30/web30 after `a parked plan never starts by itself`.
- `apps/dashboard/test/conductor.test.mjs` — modified: intro assertions; the intro budget +200 over its base value.
- `docs/plans-dashboard.md` — modified: the **Push plans** and **Start a plan** bullets of "The conductor", and one sentence in the watcher section (a parent plan never starts by itself).
- `AGENTS.md` — modified: Git section, the `dash push` exception names a parent plan.
- `changelog.d/20261207-dash-push-parent-plans.yaml` — new: release note.

## Wiring & registration

No new wiring — no model, module, route, queue or cross-module provider. `hasMasterMarker` is a new export of the existing module `plan-tree.mjs`, added to the existing import line `import { planParent, planTodo, kidCounts } from './plan-tree.mjs';` of `server.mjs` and of `test/plan-tree.test.mjs`.

## Breaking changes

- `POST /api/conductor/launch` of a parent plan with a validation log now gives 409 (it gave 200). No known use: parent plans are never launched (root `AGENTS.md`, Plans). Consumer: the conductor chat through `dash launch`.
- `POST /api/conductor/push`: only a refusal becomes a success. Consumers: `dash.mjs push`, `pushPlan()` in `conductorLaunch()` (a parent never reaches it: the launch refusal comes first).
- The watcher start (`notNow()`): a parent plan with a met `Waits for:` line no longer starts by itself. No open parent plan has a `Waits for:` header line today: `grep -l "Waits for\*\*:"` on the 8 files of Context finds only `.plans/20261123-100855-orchestrator-parent.md`, and there the text is a quoted example inside a body list item (line 83), not a header line. The owner can still start it with ▶ Launch.

## Steps

1. In `apps/dashboard/plan-tree.mjs`, after `planParent()`, add `export function hasMasterMarker(content)` with an ASD-STE100 doc comment that also says why it is narrower than `isParentPlan()` of `insights.mjs`: it scans lines as `planParent()` does (toggle on lines that match `/^\s*```/`, so an indented fence counts too; skip fenced lines; stop at the first line that starts with `## `) and returns true when a line matches `/^> \*\*Master plan\.\*\*/`; else false. Input that is not a string gives false (`if (typeof content !== 'string') return false;`). CRLF text works: the `\r` stays at the line end and neither test reads it.
2. In `apps/dashboard/test/plan-tree.test.mjs`, add `hasMasterMarker` to the import and add tests: true for `head('> **Master plan.** This file holds no implementation steps.')`; true for the real parent layout (`'# Plan: Big — parent plan\n\n> **Master plan.** No steps.\n\n## Goal\n'`); true for the same text with `\r\n` line ends; false for `head('')`; false when the marker is only after `## Goal`; false when the marker is inside a ``` fence in the header, and inside an indented (`  ````) fence; false for a title with "parent plan" and no marker (the case that `isParentPlan()` of `insights.mjs` takes); false for `null` and for a non-string object (`{ toString: () => '> **Master plan.**' }`).
3. In `apps/dashboard/server.mjs`, add `hasMasterMarker` to the `./plan-tree.mjs` import. In `conductorPush()`, change the guard `if (!hasRoundLog(proj, slug) && !jumpPlanTrusted(proj, slug, t.out)) return no(409, 'validate the plan first: ' + slug);` so that it also passes when `hasMasterMarker(t.out)` (the stored blob that the commit holds). Add a short comment: `// a parent plan holds no steps and is never started: it needs no validation log (#75)`. Add one sentence to the doc comment of `conductorPush()`.
4. In `conductorLaunch()`, right after the `readFileSync` of the plan text (before the `parseWaitsFor(text)` guard), add `if (hasMasterMarker(text)) return no(409, 'a parent plan is never launched: launch its child plans');` and one sentence in its doc comment.
5. In `notNow()` inside `watchProject()` in `server.mjs`, right after `nowText` is read, add `if (hasMasterMarker(nowText)) return true;` with the comment `// a parent plan never starts by itself: dash push takes it with no validation log (#75)`. A go plan that becomes a parent after `dash launch` is held already by the blob check (`goSeen` differs from `rec.blob`), and no new go record can hold parent content (step 4); this line holds a parent plan with a met `Waits for:` line, and every other start path through `notNow()`.
6. In `apps/dashboard/test/watcher.test.mjs`, after the test `dash push: the refusals change nothing on origin`, add the test `dash push: a parent plan needs no validation log; dash launch refuses it` with `pushRepo('gp12', 'gp12g', { kid: goPlan(), 'big-parent': PARENT, body: goPlan(['D1 one'], '## Notes\n\n> **Master plan.** quoted\n\n'), asks: PARENT + '\n## Questions for the owner\n\n- Q1 drop the table?\n' })`, where `PARENT = '# Plan: Big — parent plan\n\n> **Master plan.** This file holds no implementation steps.\n\n## Plans\n\n- One: not written yet\n'`. Steps of the test, in a `try` with `unregister(['gp12'])` in `finally`: `await seen('gp12')`; `r.validate('kid')`; (a) `pushGo('gp12', ['kid', 'big-parent'])` gives 200 `ok: true`, `pushed: ['kid', 'big-parent']`, and `r.shown()` is `['docs(plans): add 2 plans', '.plans/.validations/kid-validation-round-1.md', '.plans/big-parent.md', '.plans/kid.md']`; (b) `launchGo('gp12', 'big-parent')` gives `{ status: 409, body: { error: 'a parent plan is never launched: launch its child plans' } }` and `goDir('gp12')` has no `big-parent.json`; with `r.validate('big-parent')` the launch still gives the same 409; (c) a lead edit: `writeFileSync` the parent with one more list item, `pushGo('gp12', ['big-parent'])` gives 200 with `pushed: ['big-parent']`, `r.shown()` is `['docs(plans): add big-parent plan', '.plans/.validations/big-parent-validation-round-1.md', '.plans/big-parent.md']`, and `git(r.origin, 'rev-parse', 'main:.plans/big-parent.md')` equals `git(r.root, 'hash-object', '--', '.plans/big-parent.md')` (blob ids, because the `git()` helper trims the output); (d) `pushGo('gp12', ['body'])` gives 409 `validate the plan first: body` (a marker below `## ` does not count); (e) `pushGo('gp12', ['asks'])` gives 409 `the plan has questions for the owner: asks`; (f) `dashRun('launch', 'gp12', 'big-parent')` exits 1 with stderr matching `/dash: 409 a parent plan is never launched/`.
7. In `apps/dashboard/test/watcher.test.mjs`, after the test `a parked plan never starts by itself`, add the test `a parent plan with a met Waits for line never starts`, mirrored on it: `makeRepo('api30', { pipeline: false })`, `setPrs('api30', [prRow(1, 'MERGED')])`, `makeRepo('web30', { plans: { big: planText(['api30 PR #1 merged']).replace('# Plan: test\n', '# Plan: test\n\n> **Master plan.** No steps.\n') } })`, `register(...)`; `await settle(async () => ofType(await events('web30'), 'wait-met').length, 'wait-met')`; `await ticks(3)`; `await quiet()`; `assert.deepEqual(argsOf(web), [])`; `unregister(['api30', 'web30'])` in a `finally`. Without step 5 the watcher starts the plan and `argsOf(web)` is not empty.
8. In `apps/dashboard/conductor.mjs`, `introText()`: at the end of the `push` command line add `A parent plan (header line > **Master plan.**) needs no validation log: push it when a lead report says Parent plan changed; never launch it.` (about 150 characters; no other conductor intro line changes). In `leadIntroText()`, extend the report line: `When you changed a parent plan, the report has one line: Parent plan changed: .plans/<file>.md.` Export the start of that line as `PARENT_LINE = 'Parent plan changed:'`, next to `TICKETS_LINE`, and use it in the text. Update both doc comments.
9. In `apps/dashboard/test/conductor.test.mjs`: import `PARENT_LINE`; in the test `leadIntroText: the .plans/ limit, …` assert the text includes `PARENT_LINE + ' .plans/<file>.md'`; add a test `introText: a parent plan is pushed with no validation log and never launched` that asserts the intro includes `needs no validation log`, `Parent plan changed` and `never launch it`. In the test `introText: names the group, the projects and the commands`, raise the budget of `big.length < <value>` by 200 over the value it has on the run's base (9100 on origin/main today; another open change may raise it first), and add to its comment: `a parent plan push rule adds at most 200 (#75)`. Run the test after the change to check the new length is under the new budget.
10. In `docs/plans-dashboard.md`, section "The conductor": in **Push plans**, change "and has a validation log (409 `validate the plan first: <slug>`), except a jump plan that the dashboard wrote, unchanged" so it also names "and a parent plan (a plan whose header has the line `> **Master plan.**`)"; add one sentence: the lead names a changed parent plan in its report (`Parent plan changed: .plans/<file>.md`) and the conductor pushes it. In the **Start a plan** refusal list, add the bullet: the plan is a parent plan (409 `a parent plan is never launched: launch its child plans`). In the watcher section, after the paragraph that starts "The dashboard server checks every project once a minute", add one sentence: a parent plan (header line `> **Master plan.**`) never starts by itself, also when its `Waits for:` line is met; launch its child plans instead.
11. In root `AGENTS.md`, section Git, the push rule: change "of a validated plan with no questions for the owner" to "of a validated plan, or a parent plan, with no questions for the owner".
12. Add `changelog.d/20261207-dash-push-parent-plans.yaml` with `/changelog-entry` (`kind: changed`, `audience: both`, `scope: dashboard-conductor`, with `customer.en`: the conductor now pushes the parent plans that lead chats update, so they no longer stay uncommitted and block the pull after a merge; a parent plan is never started by itself or by the conductor — changelog.d/README.md says `both` for a changed behavior), and check it with `node .claude/scripts/changelog-validate.mjs --base origin/main`.

## Tests

### Unit tests

- `hasMasterMarker`: the marker in the header gives true, also with CRLF line ends; no marker, a marker after the first `## `, a marker inside a fence or an indented fence, a title that only says "parent plan", `null` and a non-string object give false. Without step 1 the import fails, so every case fails.
- `leadIntroText` has the `Parent plan changed: .plans/<file>.md` line; `introText` names the parent push rule. Each assertion fails on the old text. The intro budget test (+200) keeps the intro size in check.

### End-to-end tests

- gp12 (watcher.test.mjs, the real server and a local bare origin): (a) a parent plan with no log is pushed with a validated child in one commit; on the old code this is `409 validate the plan first: big-parent`. (b) launch of a parent gives the new 409 with and without a log, and writes no go record; on the old code the second case gives 200. (c) a later lead edit of the parent is pushed alone as a new commit. (d) a child plan that quotes the marker below `## ` still needs a log (the gate does not open too wide). (e) the questions guard still refuses a parent. (f) the dash CLI prints the new refusal. (a), (b), (c) and (f) fail on the old code; (d) and (e) also pass on the old code: they are regression guards against a gate that opens too wide.
- api30/web30 (watcher.test.mjs): a parent plan with a met `Waits for:` line writes `wait-met` but does not start. On the old code the watcher starts it.
- The existing 409 tests (`validate the plan first` in the cj9 jump test, the go2 launch refusals and the gp7 push refusals) stay unchanged and must still pass: plans with no marker keep the old refusal.

### Harness constraints

None: the watcher test harness runs the real server with a real git origin (a local bare repo), as the other dash push tests do. Each test server is started with `DASH_TEST_TICK=1` by `envFor()`; gp12 needs no tick; api30/web30 asks for ticks with `settle()`, `ticks(3)` and `quiet()`, as `a parked plan never starts by itself` does.

### AI output

None.

## Browser test

None — no screen changes: the change is in two conductor routes, the watcher start check, the chat intro texts and docs.

## How to verify

```bash
node --test apps/dashboard/test/plan-tree.test.mjs
node --test apps/dashboard/test/conductor.test.mjs
node --test apps/dashboard/test/watcher.test.mjs
node .claude/scripts/changelog-validate.mjs --base origin/main
npm test
```
