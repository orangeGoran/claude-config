**Validation round:** 2

## Plan validation: 20261214-145138-test-workers-shipyard-view.md

**Verdict:** APPROVE WITH CHANGES

The round-1 fixes are in the plan and they agree across Goal, Decisions, Contracts, Steps, Tests and Browser test. Examples: one pill rule (Goal 5, Decisions line 49, step 5, tests); `withRemote()` runs before the empty check (step 7, drawer tests); the off-worker `–` cells (steps 5 and 10, tests); the `settingsDirty` order (step 11 matches the regex at `apps/dashboard/test/budget-card.test.mjs:97`). Two defects remain, and both are in the Browser test setup. Neither changes the product code.

### Blocking issues
- [Commands / headless allow rules] Browser test step 1 runs `git init` and `git -C <tmp>/acme-web remote add origin …`. No allow rule matches these commands. Plan line 186 says "every command in a form that the run allow rules match", but this is not true. — `.claude/settings.json:7-21` allows only read-only git verbs (`git status*`, `git remote get-url*`, …). `RUN_EXTRA_ALLOW` at `.claude/scripts/auto-pipeline.sh:81` has no git rule. The fixed rules of `write_run_settings()` (`auto-pipeline.sh:452-461`) allow only `git add*`, `git commit*`, `git restore*`, `git mv*`, `git rev-parse*`, `git hash-object*` and `mkdir*`. `local_git_rules()` gives read-only verbs for the main checkout and the worktree only. — When the headless run reaches step 1, it stops as BLOCKED, so the Browser test never runs. — Fix: make the temp repo without git commands. Option 1: `mkdir -p <tmp>/acme-web/.git/objects <tmp>/acme-web/.git/refs/heads`, then write `<tmp>/acme-web/.git/HEAD` (`ref: refs/heads/main`) and `<tmp>/acme-web/.git/config` (with `[remote "origin"] url = https://github.com/example/acme-web.git`) with the Write tool. `git remote get-url origin` reads that config. Option 2: give the project root as the run worktree itself and send offers with the origin of that worktree. Then say in the plan which allow rule each Browser test command matches.
- [Browser test vs plan-1 contract] The offer body of Browser test step 6 (plan line 191) names id, origin, sha, suite, part, parts and need, but not `args`. Plan 1 Contracts (`.plans/20261213-231135-test-workers-coordinator.md:74`) says the offer body is `{ id, origin, sha, suite, part, parts, args, need }`, and "`args` not a list of at most 64 texts…" is a 400. — The offer would get 400, not 200. The background poll then gets no job, and no screenshot shows a job. — Fix: add `"args": []` to the offer body of step 6 and of the `4243-1-1` offer. Step 1 of the run checks the merged validator.

### Non-blocking concerns
- [Browser test timing] The reservation is dropped when no confirm comes in 10 s, and a job with no beat for 30 s is `lost` (plan 1 Contracts line 74, step 6 at line 148). In the Browser test, the agent sends the offer, the confirm and the beats as separate tool calls, and also takes screenshots at two widths between them. — A slow turn drops the reservation or loses the job, and the screenshots then show no job. — Say what to do: send the offer and the confirm in back-to-back calls; send a beat before each screenshot; when the job is lost, offer again with the next try id (`4242-1-2`).
- [Browser test: `mini` shows `not seen`] `mini` polls only once in the Browser test. After that poll gets its job, there is no next poll, so 60 s later the State cell shows `not seen` (step 5 rule: on, and no poll for over 60 s). Beats do not set `seenAt` (Contracts line 75: the last `GET /worker/next`). The real worker asks again at once (plan 1 step 10, line 152), so production is fine. — Take the screenshots of `mini` in the first 60 s, or start a second background long poll of `mini` after the job arrives, and add this to "What to compare".
- [Browser test: the `4243-1-1` check] Plan 1's rule is "a spec goes to a worker that has a live long poll and free cores" (coordinator plan line 148). At that point `mini` has no live long poll, so the 204 does not depend on "more than the 2 free cores of `mini`". The check still proves that the off `pc` is skipped, because `pc` has a live poll. — Change the reason in the text, so that the owner does not think it is a capacity check.
- [Goal vs step 5 text] Goal step 3 shows the Last seen cell as `3 s ago` (line 22). Step 5 says "the wait text", and the unit test expects `3 s` (line 161). — Use one form everywhere.
- [Join rule edge] `withRemote()` joins on `pid` and `project` (step 5). A local run gets its `project` from its root path (`whoOf()` in `apps/dashboard/features/test-line/line-rows.mjs:14-22`), and the job gets it from the origin match (plan 1 step 8). When a run's folder belongs to no registry project (`project: null`, the `folder` cell), or when two `testWorkers` projects share one origin, the two values differ. The drawer then draws the local row and also a remote-only row with the same pid. — Join when the pids are equal and either the projects are equal or the run's `project` is null. Add one test.
- [Consumers grep] Contracts line 84 says to check consumers with `grep -rn "api/workers" apps/`. That grep also matches `/api/workers/offer`, `/confirm`, `/job` and `/cancel` of the plan-1 wrapper and tests. — Grep for `'/api/workers'` with the closing quote, or name the expected matches.
- [Breaking changes] Plan 1 describes the `GET /api/workers` answer only in prose. If the merged answer is a bare array or another top-level shape, `{ workers, jobs }` changes it, and the plan-1 test "GET /api/workers lists a polling worker…" (coordinator plan line 166) must change too. — Add to step 1: when the merged shape differs, update that plan-1 test and list it under Breaking changes in the run report.
- [Harness] Step 9 changes only `export function` to `function` in the `DRAWER_CODE` cut-out (`apps/dashboard/features/test-line/dashboard-test-line.test.mjs:50-53`). An `export const` in `workers-view.js` would break that function body. — Say that `workers-view.js` exports only functions.
- [Write outside the worktree] The Browser test writes `<tmp>/.claude/pipeline-projects.json` and `workers.json` with the Write tool. This review cannot read the owner's user settings or `.claude/settings.local.json`, so it is not verified that a headless run may write a temp path outside the worktree. Earlier browser tests with a throwaway HOME would prove it.

### Edge cases the plan should address
- A local run whose `project` is null and that has a remote part. Without the join fix above, the drawer shows a duplicate row.
- Two registry projects with `testWorkers` and the same origin. Which project name the job gets decides the join and the picker filter.
- A switch POST for a name that no worker uses, with `on: true`: 200 with the list unchanged. One test line would prove that this is idempotent.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated (repo files checked: `drawer.js` has 260 lines; `panel.js:197-219,270-297,332-355`; `features/index.mjs:43`; `featurePageProblems()` at `routes/page.mjs:64`; `budget-card.test.mjs:91-97`; `raw` imported at `dashboard-test-line.test.mjs:7`; `docs/plans-dashboard.md` "The registry" and "Test line"; `docs/roadmap.md:44`). Plan-1 symbols judged against the plan-1 text.
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done): the plan-1 test of `GET /api/workers` may change, see above
- [x] Wiring & registration matches the code (the test-line `page` list, the `routes` of the feature, `page/js/` served without a list)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 403 / 404 (the 404 `{ error }` of an old server) per endpoint; no tenant scope
- [x] Restart after dashboard changes respected (Open items, line 55)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected (example.test names, `example/acme-web`)
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected (`stopServer()`, the test dashboard stopped by PID)
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run: the How-to-verify rows are fine (`Bash(node .claude/scripts/check-slot.mjs *)`, `auto-pipeline.sh:81`; the new test files are in the `npm test` globs of `package.json:9`), but Browser test step 1 has no allow rule

```
Update the plan at .plans/20261214-145138-test-workers-shipyard-view.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In Browser test step 1, replace `git init` and `git -C <tmp>/acme-web remote add origin …` with commands that have an allow rule: `mkdir -p <tmp>/acme-web/.git/objects <tmp>/acme-web/.git/refs/heads`, then write `<tmp>/acme-web/.git/HEAD` (`ref: refs/heads/main`) and `<tmp>/acme-web/.git/config` (with `[remote "origin"]` and `url = https://github.com/example/acme-web.git`) with the Write tool. The other way is to use the run worktree as the project root. No run rule allows `git init` or `git remote add` (evidence: .claude/settings.json:7-21; .claude/scripts/auto-pipeline.sh:81 and :452-461).
2. Add `"args": []` to the offer body of Browser test step 6 and to the `4243-1-1` offer, because plan 1 refuses an offer without an `args` list with 400 (evidence: .plans/20261213-231135-test-workers-coordinator.md:74).

SHOULD FIX:
1. Browser test: send the offer and the confirm in back-to-back calls (a reservation with no confirm is dropped after 10 s), send a beat before each screenshot, and when the job is lost, offer again with the next try id (evidence: coordinator plan :74, :148).
2. Browser test: take the screenshots of `mini` in the first 60 s after its poll, or start a second background long poll of `mini`, because a beat does not set `seenAt` and the State cell becomes `not seen` (evidence: plan line 75, step 5).
3. Browser test: the `4243-1-1` 204 holds because `mini` has no live long poll, not because of its free cores. Change the reason text (evidence: coordinator plan :148).
4. Use one Last seen form (`3 s` or `3 s ago`) in Goal step 3, step 5 and the workers-view test (evidence: plan lines 22, 144, 161).
5. In `withRemote()`, join when the pids are equal and either the projects are equal or the run's `project` is null. Add a test (evidence: apps/dashboard/features/test-line/line-rows.mjs:14-22).
6. Change the consumer grep in Contracts to match only `'/api/workers'` with the closing quote (evidence: plan line 84).
7. In step 1: when the merged `GET /api/workers` answer has another top-level shape, update the plan-1 routes test and list it in the run report as a breaking change (evidence: coordinator plan :166).
8. In step 9, say that `workers-view.js` exports only functions, so that the `DRAWER_CODE` cut-out stays valid (evidence: apps/dashboard/features/test-line/dashboard-test-line.test.mjs:50-53).

ADD THESE EDGE CASES:
- A local run with `project: null` that has a remote part (no duplicate row).
- Two `testWorkers` projects with the same origin (which project name the job gets).
- A switch POST with `on: true` for a name that is not in the off list: 200 with the list unchanged.

Do not change anything the validation did not flag.
```
