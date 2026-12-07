**Validation round:** 2

## Plan validation: 20261207-123013-run-slot-wait-and-hold.md

**Verdict:** APPROVE WITH CHANGES

Round-1 fixes F1–F16 checked against the code: F1 (run-strip test), F2 (autoChips harness), F3 (`lastGate.at` + `DASH_GATE_FRESH_MS`), F4 (reason order), F5 (held plan stays listed), F7 (`/api/hold` answers), F8 (own-dashboard check), F9, F11, F13, F15, F16 are in the plan and match the code. Two new problems come from the round-1 fixes: the new 409 of `/api/launch` has an answer shape that the page does not show (B1), and the new two-dashboard browser test has commands with no allow rule and no throwaway HOME (B2).

### Blocking issues

1. [Wiring / Reference implementation] The new `/api/launch` 409 answers `{ error: 'the plan is held: release it first' }`. The page does not show it. — `apps/dashboard/page/app.js:4118-4123` (`post()` alerts only when `r.output` is set); `app.js:1417` (`.then(afterLaunch)`, `afterLaunch()` at `app.js:4144` ignores the answer); `app.js:4131` (▶ Launch queued, `await post(...)`). The pattern that the plan says it mirrors is `PR_UPDATE_BUSY = { ok: false, output: 'A PR update is running in this plan. Try again in a minute.' }` (`apps/dashboard/server.mjs:3536`), used at `server.mjs:8144`. — With `{ error }`, a click on ▶ Launch of a held plan does nothing that the owner can see. The Breaking changes line "`post()` shows the error" is wrong. The Browser test expects "▶ Launch of the held plan shows the 409 message", so it fails. — Fix: answer 409 `{ ok: false, output: 'The plan is held: click ▶ Release first.' }` (a constant next to `PR_UPDATE_BUSY`). Change Contracts, Endpoint access, step 9 and the "▶ Launch refuses a held plan" test to that body. Fix the Breaking changes sentence.

2. [Commands / Browser test safety] Commands in the Browser test have no allow rule, and the start command has no throwaway HOME. — Plan "Browser test" (old code "a `git worktree` of `origin/main`"; start command `DASH_PORT=<free port> DASH_NO_OPEN=1 DASH_LOAD_FILE=<file …> node apps/dashboard/server.mjs`).
   - `.claude/settings.json:4-49` has no `git worktree` rule. `RUN_EXTRA_ALLOW` (`.claude/scripts/auto-pipeline.sh:68`) has none. The fixed rules of `write_run_settings()` (`auto-pipeline.sh:312-322`) have none. So `git worktree add` stops the headless run (BLOCKED).
   - The only server rule is `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)`. It matches only the relative path `node apps/dashboard/server.mjs`. An old-code server in another worktree must run with that worktree as cwd. The plan does not say how, and a compound `cd … &&` is denied.
   - The command has no `HOME=`. Without it, the test dashboard uses the real HOME: "Register a made-up project `hold-web`" then writes into the real `~/.claude/pipeline-projects.json`, and the test server competes for the real `watcher.lock`. The "proves it is its own" check would then stop the test, or it is skipped.
   - The made-up project needs a fake `.claude/scripts/auto-pipeline.sh` (as `PIPE_SCRIPT` in `test/watcher.test.mjs:112`) for `hasPipeline`. Without it, ▶ Launch is a generic launch and no launch line exists.
   - Fix: drop the old-code worktree dashboard. Take "before" as `/skill-3-test` Step 2.5 does: read-only screenshots of the real app on http://127.0.0.1:4899, with no clicks, no POST and no registration (`.claude/skills/skill-3-test/SKILL.md:106-108`). Or write "before: not taken" with the reason. Write the new-code start command with `HOME=<throwaway dir>` after `DASH_PORT=` (for example `DASH_PORT=<port> HOME=<dir> DASH_NO_OPEN=1 DASH_LOAD_FILE=<file> node apps/dashboard/server.mjs`), so the rule matches. Say that `hold-web` gets a fake `auto-pipeline.sh` that only logs its arguments.

### Non-blocking concerns

1. [Edge case / wrong data] A held plan stays in `🚦 Ready, waiting for a run slot` after it ran. — Step 11: `slotWaiting` is true for `p.hold` unless the plan is archived, live, starting or failed. D8 allows a held line item to start anyway (the launcher was marked). After that run ends, the plan has `p.run` (and a worktree), and it still shows as "Ready, waiting … ⏸ held by you", next to its row in `✓ Waiting on you` or `⏳ Launched, in progress`. — Suggestion: the held clause of `slotWaiting` also needs no `p.run` and no `p.worktree`. The plan view keeps `▶ Release` because step 12 keys it on `p.hold`. Add both cases to `slot-wait.test.mjs`.
2. [Tests] The fixtures of the changed run-strip test have no `hasPipeline`. — `apps/dashboard/test/dashboard.test.mjs:5041-5047`. If `slotWaiting` uses `!p.hasPipeline`, the `waiting` list is empty and the test fails. The plan text "`p.hasPipeline` is false" is ambiguous. — Suggestion: add `hasPipeline: true` to the fixture rows in step 12, or write `p.hasPipeline === false` in step 11.
3. [Tests] The order of the steps in "launch queue: a held plan keeps its place and the next one starts" conflicts with step 9. — If the test holds the first plan before ▶ Launch, `/api/launch` now answers 409. If it launches first with a calm gate, `queueTick()` (`server.mjs:8163`) starts the first plan before the hold. — Suggestion: write the order. `setLoad(HIGH)`, `launchIn` both, hold the first, `setLoad(CALM)`, then `settle` until the second plan started. The first plan stays `queued` at position 1.
4. [Docs] The new env `DASH_GATE_FRESH_MS` is not in the Environment table (`docs/plans-dashboard.md` "## Environment", line 901 on) or in the server's help text (`server.mjs:115-126`). The release `queueTick()` of step 10 also runs under `DASH_TEST_TICK=1`, but the hook text lists only "▶ Launch, a check during a check and the gap retry" (`server.mjs:119-122`, `docs/plans-dashboard.md:916`). — Suggestion: add both lines in step 4/13.
5. [Edge case] `slotReason` for a plan in line falls back to `launch.reason`. `queuedLaunch()` fills `launch.reason` from `lastGate` with no freshness check (`server.mjs:5245-5247`). So when `slotWhy` is null because the gate result is old, the old short reason (`runs 3/3`) still shows. D4 says "an old gate result must not show as the reason". — This happens only when the line checks stop (the lock holder checks every `QUEUE_MS` while the line is not empty). Keep the fallback because `watch.test.mjs:333` expects it, but say in D4 that it is accepted.
6. [Scope / text] The group `🚦 Ready, waiting for a run slot` also lists rows that do not wait for a slot. Examples: go plans that `goList()` holds for `parked`, `proposed`, `has Waits for lines`, `has questions for the owner` or a sprint rule (`server.mjs:7333-7338`), and Waits-for-met plans in a dashboard with the watcher off or without the lock ("starts at the next watcher check", but nothing starts them). Today these show under `⏳ Starting` (`app.js:962-963`), so this is no regression. — Suggestion: say so in D3, or use a group title that includes them (for example `🚦 Ready, not started`).
7. [Edge case] `/api/hold` accepts a plan of a generic project (no pipeline) and a proposed plan. It writes a hold that has no effect. — Suggestion: answer 400 `not a pipeline project` as `/api/launch` does (`server.mjs:8141`), or say why not.
8. [Context] The main checkout has uncommitted changes in `server.mjs` and `app.js` (sprint ticket route, Insights, chat tabs). I checked `git diff`: none of them touches the symbols of this plan. The run starts from `origin/main`, so the line numbers can differ by about 40.

### Edge cases the plan should address

- A hold on a line item that the launcher already marked (D8): the row still says "in line #n — ⏸ held by you" until the run goes live, because `queuedLaunch()` does not expose `startedAt`. After the run, the plan must not stay in the Ready group (NB1).
- A batch ▶ Launch queued with one held plan: the whole batch is refused. The owner must see which plan is held (the `output` text of B1 can name the slug).
- A held plan that moves to `done/` and comes back with ↩ Unarchive: the `hold` key is still in `plan-meta.json`, so the plan is held again. Say if that is wanted.
- `DASH_WATCH_MS` that is not a number: `WATCH_MS` is `NaN` (`server.mjs:3491`), `2 * Math.max(NaN, …)` is `NaN`, and a `NaN` freshness never makes `slotWhy` old. Use `envMs()` with a finite default, or guard it.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated (launch-gate.mjs `itemAction`/`gateCheck`; watch.mjs `canAutoLaunch`; server.mjs `listPlans`, `goList`, step 6 `notNow`, `startFromLine`, `queuedLaunch`, `lastGate`, `gateNow`, `envMs`, `WATCH_MS`, `QUEUE_MS`, `GAP_MS`, `/api/meta`, `/api/launch`, `/api/unqueue`, `planPost`; app.js `renderList`, `autoChips`, `lineWhy`, `goWhy`, the plan-view block; the tests named)
- [ ] Reference implementation mirrored, deviations justified (B1: the 409 body does not mirror `PR_UPDATE_BUSY`)
- [x] Breaking changes for changed symbols listed (consumer search done; one wrong sentence, B1)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no sign-in: 401 does not apply, D6)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [ ] Docs: current state only respected (NB4: the env table and the help text are missing)
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (How to verify: yes, `node --test*`, `node .claude/scripts/changelog-validate.mjs*`, `npm test*`; the Browser test: no, B2)

```
Update the plan at .plans/20261207-123013-run-slot-wait-and-hold.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Change the held 409 of POST /api/launch to the shape that the page shows: { ok: false, output: 'The plan is held: click ▶ Release first.' } (a constant next to PR_UPDATE_BUSY). Update Contracts, Endpoint access, step 9, the "▶ Launch refuses a held plan" test, and the Breaking changes sentence about post(). (evidence: apps/dashboard/page/app.js:4118-4123 alerts only r.output; apps/dashboard/server.mjs:3536 PR_UPDATE_BUSY)
2. Rewrite the Browser test commands. Remove the old-code git worktree dashboard: it has no allow rule, and it would need another cwd. Take "before" as read-only screenshots of http://127.0.0.1:4899 (no clicks, no POST, no registration), or write "before: not taken" with the reason. Write the new-code start command with HOME=<throwaway dir> after DASH_PORT= (for example DASH_PORT=<port> HOME=<dir> DASH_NO_OPEN=1 DASH_LOAD_FILE=<file> node apps/dashboard/server.mjs). Say that hold-web gets a fake .claude/scripts/auto-pipeline.sh that only logs its arguments. (evidence: .claude/settings.json:4-49, .claude/scripts/auto-pipeline.sh:68 and 312-322 have no git worktree rule; .claude/skills/skill-3-test/SKILL.md:106-108)

SHOULD FIX:
1. In step 11, make the held clause of slotWaiting also need no p.run and no p.worktree, so a held plan that ran (D8) does not stay in the Ready group. Keep ▶ Release in the plan view on p.hold. Add both cases to slot-wait.test.mjs. (evidence: step 11, D8)
2. In step 12, add hasPipeline: true to the fixture rows of the changed run-strip test, or write p.hasPipeline === false in step 11. (evidence: apps/dashboard/test/dashboard.test.mjs:5041-5047)
3. In the test "launch queue: a held plan keeps its place and the next one starts", write the order: setLoad(HIGH), launch both, hold the first, setLoad(CALM), settle until the second started. (evidence: step 9 409; server.mjs:8163 queueTick() on launch)
4. Add DASH_GATE_FRESH_MS to the Environment table of docs/plans-dashboard.md and to the help text of server.mjs. Add "a ▶ Release" to the DASH_TEST_TICK exceptions in both places. (evidence: server.mjs:115-126, docs/plans-dashboard.md:916)
5. In D4, say that a plan in line can still show the short launch.reason of an old gate result as the last fallback, and why that is accepted. (evidence: server.mjs:5245-5247, test/watch.test.mjs:333)
6. In D3, say that the new group also lists go plans that are held for other reasons and Waits-for-met plans in a dashboard without the watcher lock, as ⏳ Starting does today. Or use a group title that includes them. (evidence: server.mjs:7333-7338, app.js:962-963)
7. Make POST /api/hold answer 400 'not a pipeline project' for a project with no pipeline, or say why it does not. (evidence: server.mjs:8141)

ADD THESE EDGE CASES:
- A hold on a marked line item: the row says "in line — held" until the run goes live, and the plan must not stay in the Ready group after the run.
- A batch ▶ Launch queued with one held plan is refused as a whole: the output names the held plan.
- ↩ Unarchive of a held plan: the hold comes back (say if that is wanted).
- DASH_WATCH_MS that is not a number gives a NaN GATE_FRESH_MS: guard it.

Do not change anything the validation did not flag.
```
