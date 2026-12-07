**Validation round:** 1

## Plan validation: 20261207-105242-dash-push-parent-plans.md

**Verdict:** APPROVE WITH CHANGES

The plan is mostly accurate. The guard lines, the test helpers, the `r.shown()` lists and the fail-without-feature claims all match the code. One blocking problem: the new export `isParentPlan` has the same name as an existing export in `insights.mjs`, and that function uses a different, wider rule. The plan does not mention it. There are also a few wrong facts and some test details to tighten.

### Blocking issues

- [Reference implementation / follow the existing pattern] The plan adds `export function isParentPlan(content)` to `plan-tree.mjs`, but the same app already exports `isParentPlan(text)` from `apps/dashboard/insights.mjs:237`. That rule is a copy of `looksRoadmap` in `.claude/scripts/plan-lanes.mjs:462`, and it gives true for a title that says "parent plan" (`apps/dashboard/test/insights.test.mjs:752`: `isParentPlan('# Plan: Demo work — parent plan\n\nText.\n') === true`). The planned unit test says the opposite: "false for a title with 'parent plan' and no marker" (plan step 2). The Reference implementation section names only `planTodo()`/`planParent()` and does not mention this function. This is a silent deviation. Two exports in one app with the same name and opposite answers is unsafe for a security gate: a later edit that imports `isParentPlan` from `insights.mjs` (or a reviewer who merges the two) would open the push gate for any plan whose title says "parent plan", with no validation log. Fix: give the new function its own name (for example `hasMasterMarker(content)` or `isMasterPlan(content)`). In Reference implementation, name `insights.mjs` `isParentPlan()` and `plan-lanes.mjs` `looksRoadmap`, and say why the gate does not reuse them: they are wider (title words, "Parent plan." anywhere in the header) and right for counting, but too wide for a gate.

### Non-blocking concerns

- [Discrepancy] Context says "Both open parent plans (`parallel-runs-parent`, `pipeline-diet-2-parent`) have that line as line 3". There are 8 open parent plans in `.plans/` with the marker: also conductor, chats-screen, bootstrap-fleet-upgrade, hands-off-pipeline, orchestrator and dashboard-split. I checked with `grep -l "^> \*\*Master plan" -r .plans`. Each one has the marker on line 3 before `## Goal`, and none has `## Questions for the owner` (`grep -c` gives 0 in each). The conclusion holds; fix the count and the list.
- [Discrepancy] The Hard rules say "A restart re-sends no intro to running lead chats: new lead and conductor sessions get the new text." That is wrong. `server.mjs:6345-6348` (conductor) and `server.mjs:6363-6366` (lead) send `INTRO_CHANGED` and the new intro once to a running session at its next message, when `introHash` differs. This is good for the feature: running chats learn the rule. Fix the sentence so the run report's Open item is correct.
- [Tests: budget not measured] `apps/dashboard/test/conductor.test.mjs:165` asserts `big.length < 9100` for the conductor intro. Step 6 adds about 250–300 characters. The plan does not measure today's length, so this assertion may fail. I did not verify the length: running node is outside this review's limits. Add a step that reads the current length (for example, run `node --test apps/dashboard/test/conductor.test.mjs` and read the assertion message). If needed, raise the budget with a comment line in the style of lines 161–164 ("#75 adds at most 300").
- [Test precision] Step 5(c) says "the origin blob equals the local file". The `git()` helper trims its output (`watcher.test.mjs:114`), so comparing `git show` output with `readFileSync` text fails on the trailing newline. Say how to compare: `git(r.origin, 'rev-parse', 'main:.plans/big-parent.md')` against `git(r.root, 'hash-object', '.plans/big-parent.md')`. Also give the exact list for (c): `['docs(plans): add big-parent plan', '.plans/.validations/big-parent-validation-round-1.md', '.plans/big-parent.md']`. The round log written in (b) is untracked, so `planPushFiles()` (`server.mjs:7311-7326`) puts it into the commit.
- [Guard order] Step 4 puts the parent refusal right before the validation-log guard (`server.mjs:7279`). It therefore comes after the Waits-for, questions, sprint, parked/proposed, launched-before and run/worktree guards (`server.mjs:7269-7277`). In a group with an active "everything else waits" sprint, a parent plan gives the sprint refusal, not "a parent plan is never launched". That matches the stated decision ("the other launch guards keep their order"), but the refusal for a parent is clearer and more stable when it comes right after the text read (`server.mjs:7268`). Either move it, or keep it and state the order in the docs bullet of step 8.
- [Tests wording] Tests says the assertions fail on the old code. That is true for (a) (old: 409 at `server.mjs:7406`), (b) (old: 409 `validate the plan first` at `server.mjs:7279` without a log, and 200 with a log), (c) and (f). (d) and (e) also pass on the old code. They are regression guards, which is correct, but say so.
- [Scope / parent link] The plan serves conductor plan 3e but has no `- **Parent**:` header line, and `.plans/20261129-172836-conductor-parent.md` does not list it. Optional: add the header line and a one-line item under the 3e entry of the parent plan.
- [Edge] A parent plan in `.plans/done/` cannot be pushed with dash push (it reads only `plansDir`, `server.mjs:7394`). Say this in the docs sentence of step 8, so a lead does not report `Parent plan changed: .plans/done/…`.

### Edge cases the plan should address

- A parent plan file with CRLF line ends. The regex has no `$` and `## ` still matches, so it works. A unit test with `\r\n` would lock this in.
- A child plan whose header quotes the marker inside a `>` block with leading spaces (`  > **Master plan.**`). The anchored regex gives false, which is correct. Optional test.
- A lead adds the marker to a child plan to skip validation. The push goes through, `dash launch` refuses, and the watcher's `Waits for:` path (`notNow()`) starts plans with no log check today. The plan says this is out of scope and that no parent has a `Waits for:` line. A marker plus a `Waits for:` line would still start through the watcher. Name this in "Decisions taken" as an accepted gap, or add `isParentPlan`/the new name to the Waits-for start guard.

### Verified (no finding)

- `conductorPush()` guard text at `server.mjs:7406` and `conductorLaunch()` guard at `server.mjs:7279` match the plan's quotes. `t.out` is the stored blob (`server.mjs:7403`). `text` in launch is the local file (`server.mjs:7268`).
- The import line `import { planParent, planTodo, kidCounts } from './plan-tree.mjs';` is at `server.mjs:51`. `plan-tree.test.mjs:7` has the same import, and `head()` is at `plan-tree.test.mjs:10`.
- `planParent()`'s fence/`## ` scan is at `plan-tree.mjs:14-26`. `MASTER_RE` is at `plan-tree.mjs:28`.
- `TICKETS_LINE` is at `conductor.mjs:325` and is imported in `conductor.test.mjs:19`. The push line and the "Act on your own" line are at `conductor.mjs:267` and `:281`. No conductor test asserts a substring that spans the planned insertion points.
- Helpers: `pushRepo` (`watcher.test.mjs:5099`), `goPlan` (`:4212`), `pushGo` (`:5128`), `launchGo` (`:4239`), `goDir` (`:4244`), `dashRun` (`:4249`), `seen` (`:234`), `unregister` (`:194`), `r.validate` (`:4232`), `r.shown` (`:5112`). The gp7 refusals test is at `:5322`. `gp12` is not used yet.
- `r.shown()` order: `git show --name-only` lists paths in tree (byte) order. `.plans/.validations/…` comes before `.plans/big-parent.md`, which comes before `.plans/kid.md`, because `.` (0x2E) < `b` < `k`. This is the same pattern as gp1/gp2 (`watcher.test.mjs:5151`, `:5173`). The subject `docs(plans): add 2 plans` comes from `server.mjs:7424`, and `%s` hides the body. The expected list in step 5(a) is correct, and `files` would be 3.
- The planned `PARENT` has `## Plans`, not `## Questions for the owner`, so the questions guard passes. `asks` appends a questions section, so (e) gives `the plan has questions for the owner: asks` (`server.mjs:7405`).
- `dash.mjs:76` prints `dash: <status> <error>` and exits 1 (`dash.mjs:55`), so (f) works.
- The root `AGENTS.md` Git rule text "of a validated plan with no questions for the owner" exists. Root `AGENTS.md` is not symlinked (the symlinked file is the root `CLAUDE.md`).
- The `docs/plans-dashboard.md:669` quote ("except a jump plan that the dashboard wrote, unchanged") and the Start a plan refusal list (`:670-676`) exist.
- The changelog keys match `changelog.d/20261204-conductor-pushes-plans.yaml`, and `changelog.d/AGENTS.md:7` forbids `customer` for internal entries.
- Allow rules: `Bash(node --test*)`, `Bash(npm test*)` and `Bash(node .claude/scripts/changelog-validate.mjs*)` are in `.claude/settings.json` allow. No deny rule matches them.
- No consumer of `/api/conductor/push` or `/api/conductor/launch` exists in `page/app.js`. Callers: `dash.mjs` and `pushPlan()` (`server.mjs:7248`).

### Checklist
- [ ] All referenced files, lines, sections and symbols exist as stated (the "both open parent plans" count and the intro re-send claim are wrong)
- [ ] Reference implementation mirrored, deviations justified (the existing `insights.mjs` `isParentPlan` is not named)
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (the access is unchanged; the 403 and not-owner cases are in gp7)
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
1. Rename the new plan-tree.mjs export (for example hasMasterMarker or isMasterPlan) everywhere in the plan. apps/dashboard/insights.mjs already exports isParentPlan with a wider rule that gives true for a "parent plan" title (insights.test.mjs:752). In Reference implementation, name insights.mjs isParentPlan() and plan-lanes.mjs looksRoadmap, and say why the push gate does not reuse them: they are too wide for a gate. (evidence: apps/dashboard/insights.mjs:237, .claude/scripts/plan-lanes.mjs:462)

SHOULD FIX:
1. In Context, replace "Both open parent plans" with the real count: 8 open parent plans in .plans/, each with the marker on line 3 and none with ## Questions for the owner. (evidence: grep -l "^> \*\*Master plan" -r .plans)
2. In Hard rules, fix the restart sentence: a running conductor or lead session gets INTRO_CHANGED plus the new intro once, at its next message. (evidence: apps/dashboard/server.mjs:6345-6348, 6363-6366)
3. Add a step that measures the conductor intro length against the budget big.length < 9100. If the new text goes over, raise the budget with a comment line. (evidence: apps/dashboard/test/conductor.test.mjs:165)
4. In step 5(c), compare blobs with git(r.origin, 'rev-parse', 'main:.plans/big-parent.md') against git(r.root, 'hash-object', '.plans/big-parent.md'), because git() trims its output. Give the exact r.shown() list ['docs(plans): add big-parent plan', '.plans/.validations/big-parent-validation-round-1.md', '.plans/big-parent.md']. (evidence: apps/dashboard/test/watcher.test.mjs:114, apps/dashboard/server.mjs:7311-7326)
5. Either move the parent refusal in conductorLaunch() right after the text read, so a sprint, run or parked guard does not hide it, or state the order in the docs bullet. (evidence: apps/dashboard/server.mjs:7268-7279)
6. In Tests, say that (d) and (e) are regression guards that also pass on the old code. Only (a), (b), (c) and (f) fail without the feature.
7. Optional: add a - **Parent**: .plans/20261129-172836-conductor-parent.md header line, and list the plan under 3e in that parent plan.

ADD THESE EDGE CASES:
- A unit test with CRLF line ends (the marker line ends in \r).
- A parent plan in .plans/done/ cannot be pushed (dash push reads plansDir only, server.mjs:7394): say it in the docs and the lead intro, so a lead never reports a .plans/done/ path.
- A child plan with the marker and a Waits for: line: the push needs no log, and the watcher's Waits-for start (notNow) checks no log. Record it as an accepted gap, or add the marker check to that start guard.

Do not change anything the validation did not flag.
```
