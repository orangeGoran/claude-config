**Validation round:** 2

## Plan validation: 20261220-102518-run-start-resume-reliability.md

**Verdict:** APPROVE WITH CHANGES

The round 1 fixes are in every section: F1 to F24 are applied as the round 1 log says. I checked them against the code (core/failed-start.mjs, the r.closed path, the order of the checks in conductorLaunch(), the engines file steps). One test problem is blocking: `slotWhy` depends on a 600 ms freshness window, so the planned `dash launch` tests will fail at random. Four more items should be fixed.

### Blocking issues

- [Tests / flaky] `slotWhy` depends on `GATE_FRESH_MS`, and that value is only 600 ms in the watcher test server. Test (d) of `watcher-dash-launch.test.mjs`, and the existing `deepEqual` checks that Step 7 says to update, will pass or fail at random. — Evidence: `apps/dashboard/server.mjs:335` (`GATE_FRESH_MS = envMs('DASH_GATE_FRESH_MS', 2 * Math.max(WATCH_MS || 0, QUEUE_MS))`); `features/watcher/watcher-helpers.mjs:29` (`TICK = 300`) and `:79`, `:86` (`DASH_WATCH_MS` and `DASH_QUEUE_MS` = TICK), so the window is 600 ms. `conductorLaunch()` runs `git fetch`, `hash-object`, `rev-parse` and maybe `pushPlan()` before the answer (`features/conductor/routes.mjs:721-732`), and Step 7 computes `slotWhy` at the end of that work. Under load (the test line) this often takes more than 600 ms. The test at `watcher-dash-launch.test.mjs:174` closes the gate (`setLoad(HIGH)`), and its exact `deepEqual` checks of success answers are at `:204`, `:218`, `:220`, `:229`. — Why it breaks: an exact `deepEqual` gets `slotWhy` in some runs and not in others, and test (d) misses `slotWhy` when the git work is slow. A flaky check stops a pipeline run at verify. — Fix: (1) In Step 7, read `lastGate()` at the start of `conductorLaunch()`, before the fetch, and keep the 600 ms freshness rule. Or keep the read at the end, but then the tests must not depend on its timing. (2) In the existing tests of the closed-gate block (`:204`, `:218`, `:220`, `:229`), remove `slotWhy` from the body before the `deepEqual` (`const { slotWhy, ...rest } = body`), and do not expect it there. (3) Run test (d) on a server with a larger `DASH_GATE_FRESH_MS`, as `watcher-hold.test.mjs:193` does (`DASH_GATE_FRESH_MS: '1500'`, or more), or check `slotWhy` only through a pure unit test of the answer builder. Write this in Step 7 and in Tests (d).

### Non-blocking concerns

- [Edge case / wrong data] A held record can outlive the auto-resume. After 3 refused tries, `next.limitResumes[slug].state` is `'failed'` (`watcher.mjs:226-229`), so `limitResumeDue()` is false from then on (`limit-resume.mjs:59`). Under a quota hold, `limitResumeDue()` is false too (`limit-resume.mjs:60`). The Step 5 prune keeps the record in both cases (the run is still failed, with the same stop key). The row then keeps the text "auto-resume waits: <old reason>", although the watcher gave up or a quota hold is the real reason. — Suggestion: the prune also removes a record when `next.limitResumes[slug]` has the same key and `state === 'failed'`. A plan that is not due in this tick keeps its record, but the plan says what the row shows then. Add a unit or server test for the give-up case.
- [Scope / file size] `watcher.mjs` has 765 lines (`wc -l`), and the new line-count test fails above 800. Steps 3, 4 and 5 add the start record read, the step 4 retry drop, the step 5 D1 drop, the `held()` helper, five hold sites, the prune and the `resumeHolds` setup. That is about 40 to 50 lines, so the file can go over 800 and the run fails its own test. — Suggestion: name now what moves out. For example, the prune and the record update go into `limit-resume.mjs` as a pure `pruneResumeHolds(holds, plans, resumed)`, and the step 4 and step 5 drop tests go into `core/failed-start.mjs` (for example `retryDrop({ rec, goRec })`). Say this in D7 and Step 5.
- [Step 2 text] `kinds: kind in kinds ? kinds : [...kinds, kind]` uses the JavaScript `in` operator. On an array, `in` checks indexes, so `'gate' in ['gate']` is false. Taken word for word, this adds duplicate kinds. The `gate → hold → gate` unit test catches it, but the step text is wrong. — Suggestion: write `kinds.includes(kind)`.
- [Tests / env leak] `pipelineBash()` runs bash with `...process.env` (`test/bootstrap-project-helpers.mjs:53`). A pipeline run launched by the dashboard exports `AUTO_PIPELINE_ENGINE_*` to its sessions (`features/launch/routes.mjs:72`, `:117`), and the test process gets them too. With a sprint engine set, `engines_restore` does nothing, so tests (c), (c2), (e) and (e2) give other results inside the run. — Suggestion: each engines test starts its body with `unset AUTO_PIPELINE_ENGINE_IMPLEMENT AUTO_PIPELINE_ENGINE_TEST AUTO_PIPELINE_ENGINE_CODE_REVIEW AUTO_PIPELINE_ENGINE_TEST_REVIEW AUTO_PIPELINE_ENGINE_NOTE`, and then sets only what it needs. Today the plan says this only for (b).
- [Clarity, Step 4] `if (rec.state !== 'pending') { pushRetries.delete(rk); continue; }` at `watcher.mjs:243` skips every failed record. The new retry check must come before that line, or it never runs. — Suggestion: say "before the `rec.state !== 'pending'` line".
- [Hold reason order, Step 5] The cached closed gate is checked first, so a plan that the owner holds (`held by you`) gets kind `gate` and the gate text when an earlier project closed the gate in the same tick. `startBusy()` and `resumeHold()` are cheap, synchronous checks. — Suggestion: check `startBusy`, then `resumeHold`, then the cached gate, then `pipelineLive`. The row then shows the owner's own hold first.
- [Text, Step 7] For a plan with `Waits for:` lines whose lines already changed after the failed start, the watcher drops the record at its next check (D1). If `dash launch` runs before that check, it answers "change its Waits for lines", although they already changed. — Suggestion: add "(changed lines are checked at the next watcher check)" to the 409 text.
- [Edge case, D6] A hand resume from a Claude session that a launcher started (for example the finish step of another run) has that run's `AUTO_PIPELINE_ENGINE_*` env, so the env wins and the wrong engines are used. — Suggestion: name this as a known limit in D6, as F13 did for the Codex guard.
- [Hard rules path] "`stopServer()` of `test/teardown.mjs`": the file is `apps/dashboard/test/teardown.mjs`. The root `test/teardown.mjs` does not exist. — Suggestion: write the full path.

### Edge cases the plan should address

- The auto-resume gave up (3 tries, `state: 'failed'`), or a quota hold makes the plan not due. The held record and the row text must not say "waits" for a resume that will not come.
- Two `dash launch` calls before the watcher tick (idempotency). The second call sees the same failed record and a changed hash, so it writes the same go record with the same `retry`. This is safe; one line in the test would prove it.
- `slotWhy` when the gate check is older than `GATE_FRESH_MS` (no `slotWhy`) and when it is fresh (`slotWhy` present). The tests need a deterministic way to test both.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (except `test/teardown.mjs`: it is `apps/dashboard/test/teardown.mjs`)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: `launched`, go records, `eventLine`, the dash launch answer, the engine env; the old 409 text is only in `watcher-dash-launch.test.mjs:60`, `:224`)
- [x] Wiring & registration matches the code (`launchNow` and `GATE_FRESH_MS` are keys of `CTX`, `server.mjs:519`; `lastGate` is exported by the launch feature, `features/launch/routes.mjs:720`; a feature may import core)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (n/a: local-only dashboard; the 409 and 200 paths are covered)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (the `slotWhy` tests are flaky; the engines tests leak env)
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` in `.claude/settings.json` allow; no deny rule matches)

```
Update the plan at .plans/20261220-102518-run-start-resume-reliability.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make the slotWhy tests deterministic. In Step 7, read ctx.launchNow().lastGate() at the start of conductorLaunch() (before the git fetch and push), or say that the tests do not depend on when it is read. In watcher-dash-launch.test.mjs, remove slotWhy from the body before the exact deepEqual checks of the closed-gate test (lines 204, 218, 220, 229). Run test (d) on a server with a larger DASH_GATE_FRESH_MS (as watcher-hold.test.mjs:193 does), or check slotWhy with a pure unit test. Reason: GATE_FRESH_MS is 600 ms in the test server (server.mjs:335, watcher-helpers.mjs:29, :79, :86), and conductorLaunch() runs git work before the answer (routes.mjs:721-732). (evidence: apps/dashboard/server.mjs:335; apps/dashboard/features/watcher/watcher-dash-launch.test.mjs:174, :204, :218)

SHOULD FIX:
1. In Step 5, also prune a resumeHolds record when next.limitResumes[slug] has the same key and state 'failed' (the auto-resume gave up). Say what the row shows when a quota hold makes the plan not due. Add a test. (evidence: apps/dashboard/features/watcher/watcher.mjs:226-229; limit-resume.mjs:59-60)
2. In D7 and Step 5, name what moves out of watcher.mjs if it goes over 800 lines: for example a pure pruneResumeHolds() in limit-resume.mjs and a retry-drop check in core/failed-start.mjs. (evidence: watcher.mjs has 765 lines; the new test fails above 800)
3. In Step 2, replace "kind in kinds" with "kinds.includes(kind)". (evidence: plan Step 2)
4. In Tests (launcher), start each engines test body with an unset of the five AUTO_PIPELINE_ENGINE_* names, because pipelineBash() gives bash the env of the test process. (evidence: test/bootstrap-project-helpers.mjs:53; apps/dashboard/features/launch/routes.mjs:72)
5. In Step 4, put the retry drop before the line "if (rec.state !== 'pending') { pushRetries.delete(rk); continue; }". (evidence: apps/dashboard/features/watcher/watcher.mjs:243)
6. In Step 5, check startBusy and resumeHold before the cached closed gate, so that the owner's hold shows as its own reason. (evidence: watcher.mjs:467-468)
7. In Step 7, add to the 409 text for a plan with Waits for lines that changed lines are checked at the next watcher check. (evidence: plan D1 and Step 7)
8. In Hard rules, write apps/dashboard/test/teardown.mjs (test/teardown.mjs does not exist).

ADD THESE EDGE CASES:
- The auto-resume gave up after 3 tries, or a quota hold makes the plan not due: the row must not say "auto-resume waits" with an old reason.
- A second dash launch before the watcher tick writes the same retry go record (idempotent).
- A hand resume from a session that a launcher started has that run's engine env (a known limit in D6).

Do not change anything the validation did not flag.
```
