**Validation round:** 2

## Plan validation: 20261207-105242-dash-push-parent-plans.md

**Verdict:** APPROVE WITH CHANGES

Scope of this round: the round-1 edits (the `notNow()` guard, test api30/web30, the moved launch check, the `hasMasterMarker` spec, the intro budget, step numbering). The round-1 decision log settled F1–F13; none is raised again.

### Blocking issues

None.

### Non-blocking concerns

- [Estimates vs measurements / merge drift] Step 9 says "raise the budget `big.length < 9100` to `9300`". That is true on `HEAD` and `origin/main` (`git grep` gives `apps/dashboard/test/conductor.test.mjs:165: assert.ok(big.length < 9100, …)`). But the main checkout has uncommitted work on the same line and the same intro: the working tree has `big.length < 9500` with the comment "the plan groups of a sprint add at most 400" (conductor.test.mjs:164-165), plus edits in `apps/dashboard/conductor.mjs`. If that work lands on main before this plan runs, step 9 would lower the budget from 9500 to 9300, while the intro grows by about 400 + 150 over the 8928 measured today, so the test fails (or the run must guess). Suggestion: write step 9 relative: "raise the budget by 200 over its value on the run's base, and measure `introText()` again in the run".
- [Discrepancy] Affected files (line 70) says `introText()` changes the "push line and act-on-your-own line", but step 8 (line 97) says "no other conductor intro line changes" than the push line. Pick one; step 8 is the more recent text (round 1 shortened the addition), so remove "and act-on-your-own line" from Affected files.
- [Edge / UI] A parent plan with a met `Waits for:` line now shows as met on the page but never starts, with no held reason (the go `held` field covers go plans only). The plan adds one docs sentence for this (step 10). Acceptable since no open parent plan has a header `Waits for:` line (Breaking changes, line 86), but a short note in the Decisions bullet (line 29) that the page shows no reason would make the behaviour explicit.

### Checks of the round-1 edits (all hold)

- `notNow()` guard placement: `nowText` is read at `apps/dashboard/server.mjs:4436-4437` (`try { nowText = readFileSync(...) } catch { return true; }`). A line `if (hasMasterMarker(nowText)) return true;` right after it runs before the go branch (4439) and the non-go `sameConditions` check (4445), so it covers both start kinds. `notNow()` is called twice per start (4461 before the lock, 4471 inside the lock with no await before the launch), so the check also catches a marker added during the awaits. A `true` result makes the loop `continue` (4461) or return `'skip'` (4482), so other plans of the tick still start. The `wait-met` event is written earlier, in the conditions loop (4410-4413), so the Contracts line "Its `wait-met` event is still written" is right.
- Step 5's claim about a go plan that becomes a parent: `goCheck()` (4426-4430) stores the go blob only when `goSame()` says the local file and origin still have `rec.blob`; an edited file changes its blob, so `goSeen.get(slug) !== rec.blob` returns true at 4442. Correct.
- Test api30/web30 header: `planText()` (watcher.test.mjs:209-210) gives `'# Plan: test\n\n- **Base**: main\n- **Waits for**: api30 PR #1 merged\n\n## Goal\n\n…'`. The `.replace('# Plan: test\n', '# Plan: test\n\n> **Master plan.** No steps.\n')` replaces the first match only and gives `'# Plan: test\n\n> **Master plan.** No steps.\n\n- **Base**: main\n- **Waits for**: api30 PR #1 merged\n\n## Goal…'`. `parseWaitsFor()` (`apps/dashboard/watch.mjs:17-35`) scans every line before the first `## ` and matches `WAITS_RE` (`/^\s*[-*]\s*\*\*Waits for\*\*:/`), so the condition is still read; `hasMasterMarker()` as specified (header scan, `/^> \*\*Master plan\.\*\*/`) is true for line 3.
- Test api30/web30 can fail: `canAutoLaunch()` (watch.mjs:110-117) and `notNow()` (server.mjs:4432-4450) have no parent check today, and the plan list (server.mjs:705) only adds `todo: planTodo(content)`, which no start check reads. `makeRepo()` defaults to `pipeline: true` with `PIPE_SCRIPT`, which logs to `.claude/scripts/args.log`, read by `argsOf()` (watcher.test.mjs:228). The first watcher test (301-336) proves that the same `planText` + merged PR setup starts and logs `--to-pr <slug>.md`. So without step 5 `argsOf(web)` is `['--to-pr big.md']` and the assert fails. The mirror test `a parked plan never starts by itself` (440-452) has the same shape (settle on `wait-met`, `ticks(3)`, `quiet()`, `argsOf(web)` empty); the plan adds a `try/finally` around `unregister`, which follows the dashboard AGENTS.md rule better than the mirror.
- Moved launch check: in `conductorLaunch()` the text is read at server.mjs:7267-7268 and the first guard is `parseWaitsFor(text)` at 7269; the questions, sprint, parked, launched, run and validation-log guards follow (7270-7279). A check after 7268 gives the parent message first in all cases, so gp12 (b) "with `r.validate('big-parent')` the launch still gives the same 409" holds, and it is the case that fails on the old code (old code would reach the push and the go record).
- Push guard: `conductorPush()` reads the stored blob as `t.out` (7403) and checks questions (7405) before the log (7406), so gp12 (e) gives `the plan has questions for the owner: asks`, and (d) `body` (marker below `## Decisions taken for the owner`, from `goPlan()` at watcher.test.mjs:4212-4213) gives `validate the plan first: body`.
- gp12 expectations: the commit message is `'docs(plans): add ' + pushed.length + ' plans'` or `'docs(plans): add <slug> plan'` (server.mjs:7424); `r.shown()` uses `--format=%s` plus the sorted name list (watcher.test.mjs:5112), so `['docs(plans): add 2 plans', '.plans/.validations/kid-validation-round-1.md', '.plans/big-parent.md', '.plans/kid.md']` and, for (c), `['docs(plans): add big-parent plan', '.plans/.validations/big-parent-validation-round-1.md', '.plans/big-parent.md']` match (the log from (b) is new and untracked, so it goes into the (c) commit). `goRepo().validate()` writes `<slug>-validation-round-1.md` (4232-4235); `goDir()` (4244), `launchGo()` (4239), `dashRun()` (4249) and `pushGo()` (5128) exist with the used signatures. dash.mjs prints `'dash: ' + status + ' ' + error` and exits 1 (dash.mjs:55, 73-76), so (f) matches.
- `hasMasterMarker` spec: mirrors `planParent()` (plan-tree.mjs:14-26: fence regex `/^\s*```/`, skip fenced lines, stop at `## `). CRLF: `startsWith('## ')` and the anchored marker regex ignore a trailing `\r`. All 8 open parent plans have the marker on line 3, before any `## ` (grep over `.plans/`), so header-only reading recognises all of them. `plan-tree.mjs` has no imports, and the test file import line is `import { planParent, planTodo, kidCounts } from '../plan-tree.mjs';` (plan-tree.test.mjs:7), as the plan says; `head()` exists (plan-tree.test.mjs:10).
- Intro texts: `TICKETS_LINE` is exported at conductor.mjs:326 and used at 321; the push command line is conductor.mjs:267; the test `leadIntroText: the .plans/ limit, …` is at conductor.test.mjs:262 and imports `TICKETS_LINE` at line 19. Step 9's assertion strings (`needs no validation log`, `Parent plan changed`, `never launch it`) appear in step 8's text.
- Docs anchors: "The dashboard server checks every project once a minute" (docs/plans-dashboard.md:520), **Push plans** with "has a validation log (409 `validate the plan first: <slug>`), except a jump plan that the dashboard wrote, unchanged" (669), **Start a plan** refusal list (670-676). Root AGENTS.md Git text "of a validated plan with no questions for the owner" exists.
- Step numbering and cross-references: steps 1-12 are in order; "step 4" in step 5, "step 5" in step 7, "step 1" in Tests all point to the right steps. Affected files names gp12 and api30/web30 in the places that steps 6 and 7 use.
- How to verify: `node --test*`, `npm test*` and `node .claude/scripts/changelog-validate.mjs*` have allow rules (`.claude/settings.json` lines 35, 36, 44); no deny rule matches. `scope: dashboard-conductor` is used by earlier entries in `changelog.d/`.

### Edge cases the plan should address

- The sprint plan-groups work that is uncommitted in the main checkout lands first — the budget number in step 9 is then wrong (see the first concern).
- A parent plan with a met `Waits for:` line on the page — the owner sees "met" and no start, with no reason in the row.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (one wording mismatch: Affected files vs step 8)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done in round 1; no new symbol this round)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (no new endpoint; the changed refusals and the success are covered; access unchanged)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run

```
Update the plan at .plans/20261207-105242-dash-push-parent-plans.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In step 9 and in the Decisions bullet on the intro budget, make the budget change relative: "raise the budget of the test `introText: names the group, the projects and the commands` by 200 over its value on the run's base (9100 on origin/main today), and measure introText() again in the run". The main checkout has uncommitted work that sets it to 9500 and grows the intro by up to 400 (evidence: apps/dashboard/test/conductor.test.mjs:164-165 in the working tree vs HEAD:165).
2. In Affected files, change the conductor.mjs line to "introText() push line" only (drop "and act-on-your-own line"), to match step 8 "no other conductor intro line changes" (evidence: plan lines 70 and 97).

ADD THESE EDGE CASES:
- A parent plan with a met Waits for line shows as met on the page but never starts and shows no held reason; say so in the Decisions bullet of the watcher rule (the docs sentence of step 10 tells the owner to start it by hand).

Do not change anything the validation did not flag.
```
