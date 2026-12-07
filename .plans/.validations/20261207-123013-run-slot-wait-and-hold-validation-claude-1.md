**Validation round:** 1

## Plan validation: 20261207-123013-run-slot-wait-and-hold.md

**Verdict:** NEEDS REWORK

### Blocking issues

1. [Breaking changes / tests] Step 12 makes `launching` keep only `starting(p)`, and the plan says no test checks this (Breaking changes: "`dashboard.test.mjs` has no assertion on it"). That is wrong. — `apps/dashboard/test/dashboard.test.mjs:5034-5050` ("the run strip shows starting plans first, then the plans in the launch line by their place") takes `const launching = …` out of app.js and expects `['demo/go', 'demo/one', 'demo/two', 'demo/three']`, which includes the queued rows. — After step 12, `npm test` fails. The grep in the plan searched for "⏳ Starting" only, not for `launching`. — Fix: list this test under Breaking changes and add a step that rewrites it. The new test checks that `launching` keeps only the starting plan, and that the new `waiting` list sorts the line items by position.

2. [Breaking changes / tests] Step 11 makes `lineWhy` and `goWhy` return `slotReason(p)` (an import), but the `autoChips` harness in `watch.test.mjs` takes those lines out of app.js and runs them in a `new Function` that has only `chatChip` and `prChip`. — `apps/dashboard/test/watch.test.mjs:248-258`. The tests at `:332-336` call the in-line branch, so `slotReason` gives a ReferenceError. `:335` also expects the fallback `title="starts at the next check"`, but `slotReason` gives `starts at the next watcher check` (step 10). — The tests fail, and a queued line item now says "next watcher check", which is the wrong timer (the line has its own queue check). — Fix: list `watch.test.mjs` autoChips harness under Breaking changes. Add a step that passes `slotReason` into the harness (or imports it from `page/js/slot-wait.js`), and add the `⏸ held` chip assertion there. Either keep the line fallback text `starts at the next check` for `inLine(p)` in `slotReason`, or change `:335` on purpose and say why.

3. [Edge case / wrong data] `slotWhy` comes from `lastGate`, and `lastGate` changes only when `gateNow()` runs. — `server.mjs:5059-5073`; `gateNow` is called only at `:4505` (step 6, only after `canAutoLaunch` passes and no earlier closed gate in this tick, `:4496-4499`), `:5113` (`startFromLine`, only when the line is not empty, `:5112`) and `:7925` (`GET /api/launch-gate`). — (a) The planned server test "with a calm load file and the plan held, `slotWhy` is null" (Tests, "slotWhy names the closed gate") cannot pass. After hold, `canAutoLaunch` refuses the plan (step 3), the line is empty, so no gate check runs and `lastGate` keeps the old `CPU load 20.0/8` value. (b) In real use, a plan with met waits whose chat is busy (`canAutoLaunch` refuses it at `watch.mjs:114`) shows an old gate text as its reason. A gate that is open now but was closed at the last check also shows "all run slots are in use" until some other plan triggers a check. (c) A dashboard without the watcher lock (Shipyard, a second server) never runs `gateNow`, so `slotWhy` is always null there. — Fix: store the check time in `lastGate` (for example `at: Date.now()`) and give `slotWhy` only when the check is recent (for example 2 × the watch interval). Otherwise give null so the fallback shows. Change the test to match the chosen rule. Also add the busy-chat reason for a waits-met plan (`p.chatting || p.chatWaits` → "waits for its chat") before `slotWhy` in `slotReason`. Name the no-lock dashboard case in Harness constraints or in the docs step.

4. [Wrong data] The order in `slotReason` (step 10) gives wrong reasons for launch-line items. `p.status === 'parked'` → `parked` beats everything, but the launch line starts parked plans. — `launch-gate.mjs:60` ("A parked plan and a plan with an old report and no worktree start, as ▶ Launch starts them"), `test/launch-gate.test.mjs:98`. Also `p.go?.held` beats `p.slotWhy`/`launch.reason`, so a plan that is in line and also has a go record shows the go hold (for example `has Waits for lines`), which the line does not obey (`server.mjs:5127-5165` never reads the go record). — A parked plan in line shows "parked" while it starts at the next open gate. — Fix: split `slotReason` by kind. For `inLine(p)`: hold → chat → `slotWhy` → `launch.reason` → `starts at the next check`. For go and waits-met: hold → parked → `go.held` → chat → `slotWhy` → `starts at the next watcher check`. Add a unit test for "parked and in line".

### Non-blocking concerns

1. [Contracts / discrepancy] The plan says "`dash.mjs` prints nothing of `held`". — `apps/dashboard/dash.mjs:115` prints `, held: <g.held>` for each go of a group. — The effect is fine (it prints `held: held by you`), but correct the Contracts line and list `dash.mjs:115` as a consumer.

2. [Breaking changes] Readers of `plan-meta.json` other than the server are not listed. — `.claude/scripts/plan-lanes.mjs:279-281` writes the note "status parked: the watcher does not start it by itself" and has no `hold` case. `apps/scout/scout.mjs:535-537` writes whole entries, but only for new slugs (safe). — Add `plan-lanes.mjs` to Breaking changes. Either add a `hold` note there (with a test), or say why it stays as it is.

3. [Scope / semantics] `slotWaiting` lists parked waits-met plans and plans of projects without a pipeline (`hasPipeline` false: step 6 runs only `if (proj.hasPipeline)`, `server.mjs:4461`). Neither "waits for a run slot", and neither starts. — Add `p.hasPipeline` to the waits-met kind. Decide whether parked plans belong in "Ready, waiting for a run slot"; they never start until unparked.

4. [Edge case] A held plan from the plan view: `▶ Launch` (`/api/launch`, `server.mjs:8103-8125`) puts a held plan in line, where it waits with no message. With the queue off (`:8109`) it starts at once, so the hold has no effect. — Say which one is intended (D2 says "whatever started it"). Either answer 409 `held` from `/api/launch` for a held plan, or document that ▶ Launch from the plan view still queues it and the strip shows it as held.

5. [Edge case] A held line item that is marked as started (`startedAt`, preflight) is still `launch.state === 'queued'` (`queuedLaunch`, `server.mjs:5205-5212`, which does not expose `startedAt`), so it shows `⏸ Hold`. A click changes the row to "held by you" but the launcher goes on (step 2 deviation). — Expose `starting: startedAt != null` (or similar) in `queuedLaunch` and hide the Hold button, or say in the row text that the start is under way.

6. [Endpoint tests] `/api/hold` with a valid slug that has no plan file writes a meta entry for a plan that does not exist (`planPost` checks only `safeName`, `server.mjs:7798-7801`). — Answer 404 `no plan` when `<plansDir>/<slug>.md` is missing, and add the test (the template asks for 404 per endpoint). Also test the idempotence: `hold: true` twice keeps the first time, and `hold: false` on a plan with no entry answers `{ ok: true, hold: null }`.

7. [Tests] Step 11 adds a `⏸ held` chip in `autoChips()`, but no test checks it. — Add a case in the `watch.test.mjs` autoChips harness (finding B2).

8. [Browser test] "What to compare" says the old app on 4899 shows the test plan under `⏳ Starting`. The real dashboard on 4899 runs the real HOME and never sees the throwaway project `hold-web`. — Use a second test dashboard on the main checkout (old code) with the same throwaway HOME for the "before", or say that the before is a screenshot of the old group in the real dashboard. Also keep `DASH_PORT=` as the first word of the start command: the run allow rule is `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` (`.claude/scripts/auto-pipeline.sh:68`). A command that starts with `HOME=` has no allow rule.

9. [Docs] Step 13 changes "The conductor" sentence at `docs/plans-dashboard.md:672`. Also update `(for example parked, or a sprint rule)` there to include `held by you`. Check the "Launch queue" section (`:153`) for the `⏳ Starting` wording too.

10. [Context] "seen on 2026-12-07 at about 12:40" and the ticket history in the Goal are history, not a plan fact. This is fine in a plan, but keep it out of the docs and the changelog summary.

### Edge cases the plan should address

- `lastGate` is old or null (no lock, no check since the gate changed) — the reason text must not claim "all run slots are in use" when it does not know.
- A waits-met plan with a busy chat or a permission question — the reason must be the chat, not the gate.
- A parked plan in the launch line — it starts. The reason must not say "parked".
- A plan in the launch line that also has a go record — the line rules apply, not `go.held`.
- A held line item that is marked as started (launcher in preflight) — the hold cannot stop it. The row must not say "held by you" with no effect.
- `▶ Launch` on a held plan, with the queue on and with the queue off.
- `/api/hold` for a slug with no plan file (404), `hold: true` twice (same time), and `hold: false` with no entry.
- A held plan that later moves to `done/` — the `hold` key stays in `plan-meta.json` (harmless; say so or remove it on archive).
- A project without a pipeline with met waits — it never starts by itself, so it does not belong in the group.

### Checklist
- [ ] All referenced files, lines, sections and symbols exist as stated (symbols exist; the "no test asserts" and "dash.mjs prints nothing of held" claims are wrong)
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done) — `dashboard.test.mjs:5034`, `watch.test.mjs:248`, `dash.mjs:115` and `plan-lanes.mjs:279` are missing
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [ ] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint — no 404 case for `/api/hold` (401/403 do not apply: the request guard covers it)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected — one planned server test cannot pass (B3)
- [x] Docs: current state only respected
- [x] Contracts respected (no shared contract source)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node --test*)`, `Bash(npm test*)`, `Bash(node .claude/scripts/changelog-validate.mjs*)` in `.claude/settings.json`)

```
Update the plan at .plans/20261207-123013-run-slot-wait-and-hold.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. List apps/dashboard/test/dashboard.test.mjs "the run strip shows starting plans first, then the plans in the launch line by their place" under Breaking changes. It cuts `const launching` out of app.js and expects the queued rows. Add a step that rewrites it: `launching` keeps only the starting plan, and the new `waiting` list sorts the line items by position. Remove the claim that no test asserts it. (evidence: apps/dashboard/test/dashboard.test.mjs:5034-5050)
2. List the autoChips harness of apps/dashboard/test/watch.test.mjs under Breaking changes. It runs lineWhy/goWhy/autoChips in a new Function with no slotReason, so it throws after step 11. Add a step that gives the harness slotReason (import it from page/js/slot-wait.js and pass it in). Keep the launch-line fallback text "starts at the next check" for a line item, or change the assertion at :335 on purpose and say why. (evidence: apps/dashboard/test/watch.test.mjs:248-258, :332-336)
3. Fix stale slotWhy. lastGate changes only in gateNow(), which runs only for a candidate that passes canAutoLaunch, for a non-empty line, or on GET /api/launch-gate. Store the check time in lastGate and give slotWhy only when the check is recent (for example 2 x the watch interval), else null. Rewrite the "with a calm load file and the plan held, slotWhy is null" test to match: as written it cannot pass. Put a busy chat or a permission question of a waits-met plan (p.chatting || p.chatWaits) before slotWhy in slotReason. Name the case of a dashboard without the watcher lock (slotWhy is always null) in the docs step or in Harness constraints. (evidence: apps/dashboard/server.mjs:4496-4506, :5059-5073, :5112-5113, apps/dashboard/watch.mjs:114)
4. Split slotReason by kind. A line item: hold -> chat -> slotWhy -> launch.reason -> "starts at the next check" (the launch line starts parked plans and ignores go.held). A go or waits-met plan: hold -> parked -> go.held -> chat -> slotWhy -> "starts at the next watcher check". Add unit tests for "parked and in line" and "in line with a go record". (evidence: apps/dashboard/launch-gate.mjs:60, apps/dashboard/test/launch-gate.test.mjs:98, apps/dashboard/server.mjs:5127-5165)

SHOULD FIX:
1. Correct the Contracts line: dash.mjs prints `held: <g.held>` for each go of a group. List it as a consumer. (evidence: apps/dashboard/dash.mjs:115)
2. Add .claude/scripts/plan-lanes.mjs to Breaking changes. Its waiting note knows parked/proposed but not hold. Add a hold note with a test, or say why it stays. (evidence: .claude/scripts/plan-lanes.mjs:279-281)
3. In slotWaiting, require p.hasPipeline for the waits-met kind (step 6 runs only for pipeline projects). Decide whether parked waits-met plans belong in the group. (evidence: apps/dashboard/server.mjs:4461)
4. Say what ▶ Launch does for a held plan (queue on: it waits in line as held; queue off: it starts at once). Either refuse it with 409, or document it. (evidence: apps/dashboard/server.mjs:8103-8125)
5. A line item marked as started (startedAt) still shows as queued with a Hold button, but the hold cannot stop it. Expose the mark in queuedLaunch and hide Hold, or show "starting" for it. (evidence: apps/dashboard/server.mjs:5205-5212)
6. /api/hold: answer 404 when the plan file does not exist, and test it. Also test that hold:true twice keeps the first time and that hold:false with no entry gives { ok: true, hold: null }. (evidence: apps/dashboard/server.mjs:7798-7801)
7. Add a test for the new ⏸ held chip of autoChips(). (evidence: apps/dashboard/test/watch.test.mjs:248-337)
8. Browser test: the real dashboard on 4899 cannot see the throwaway project, so the "before" needs an old-code test dashboard on the same throwaway HOME. Start each test dashboard with DASH_PORT= as the first word, so that the allow rule Bash(DASH_PORT=* node apps/dashboard/server.mjs*) matches. (evidence: .claude/scripts/auto-pipeline.sh:68)
9. Step 13: in docs/plans-dashboard.md "The conductor", add `held by you` to the example held reasons. (evidence: docs/plans-dashboard.md:672)

ADD THESE EDGE CASES:
- lastGate is old or null (no lock, no check since the gate changed)
- a waits-met plan with a busy chat or a permission question
- a parked plan in the launch line (it starts)
- a plan in the launch line that also has a go record
- a held line item that is already marked as started
- ▶ Launch on a held plan, queue on and queue off
- /api/hold for a slug with no plan file, hold:true twice, hold:false with no entry
- a held plan that moves to done/ (the hold key stays)
- a project without a pipeline with met waits

Do not change anything the validation did not flag.
```
