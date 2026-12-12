**Validation round:** 2

## Plan validation: 20261212-002542-test-line-shipyard.md

**Verdict:** APPROVE WITH CHANGES

The round-1 fixes are consistent across the sections: `liveOldSlots` appears in Affected files, Wiring, Contracts, step 2, step 4, step 5 and Tests. `runs`/`waitingRuns`/`inLineMs` match across Goal, Decisions, Contracts, steps 10, 12 and 14, and Tests. The watcher text and key-list changes appear in Affected files, Breaking changes, step 7, step 8 and How to verify. `worktreeOf` is gone from `TEST_LINE_NEEDS`. The confirm on "Open the test line" appears in Decisions, step 14, Tests and the Browser test. I found no blocking issue. The findings below are new: none of them repeats a settled round-1 item.

### Blocking issues

None.

### Non-blocking concerns

- [Discrepancy / Docs] The Decision "Where the view lives" says "the palette and the ⋯ menu reach it in Shipyard too". In Shipyard the page has no ⋯ button: `useNativeMenu()` hides it, and each ⋯ item needs its own native hook (`apps/dashboard/page/js/shell/keys.js:95-99`, `window.dashboard` hooks at `keys.js:122-127`). `docs/plans-dashboard.md:372` also says "the items of the ⋯ menu are in the macOS menu bar". After this plan that sentence is false, because Test line is a ⋯ item with no menu-bar entry. — Correct the reason: in Shipyard the view opens through ⌘K and the Settings card button. Add `docs/plans-dashboard.md:372` to step 17 and Affected files: one sentence that says Test line is not in the menu bar and opens with ⌘K → "Test line" or ⚙ Settings. Optional: add `toggleTestLine: menuHook('testLineBtn')` to `keys.js` so that a later Swift item can call it. Name that hook as an open item.
- [Discrepancy] The numbers in the Goal example do not add up. In step 3 the head line says `10/8 cores in use`. The only running run is row 1 with `8 cores`, row 2 waits, and the example shows no old slot files and no hidden-runs line. Step 1 also says `10/10 cores in use`, but nothing in the example uses the other 2 cores. `used` is `coresInUse()`, which is the sum of the running tickets plus the old slots (plan-1 worktree `check-slot.mjs:472-484`). — Add a third run row (for example a running `one` run of `demo-api` with 2 cores), or a hidden-runs line, or change the head line to `8/8`.
- [Docs: current state only] Step 17 changes only the load bullet and the `CPU load 11.2/10` example (`docs/plans-dashboard.md:167,171`). `docs/plans-dashboard.md:183` keeps `last check: all run slots are in use (run slots 3/3, CPU load 4.1/14, memory 42% free)`. After step 6, `gateText()` shows the budget (`/10` on 14 cores), so that example becomes wrong. The doc comment `apps/dashboard/page/js/slot-wait.js:50` has the same example. — Add both to step 17 and Affected files, or say why they stay.
- [Tests] `routes-test-line.test.mjs` has no NEEDS completeness case. The sibling route modules have one: `features/fast-lane/routes-fast-lane.test.mjs:39-46` and `features/fleet/routes-fleet.test.mjs:47-56` check that the module reads every `ctx.<key>` in its NEEDS and no other key. `test/dashboard-route-modules.test.mjs:55` checks that each feature's NEEDS keys exist in `CTX`. Its list is spread by hand, and `test/dashboard-helpers.mjs:31-35` re-exports each NEEDS. — Add the "every ctx.<name> and no other" case to `routes-test-line.test.mjs`. Optionally add `TEST_LINE_NEEDS` to the `dashboard-route-modules.test.mjs:55` list through `dashboard-helpers.mjs`, which is an allowed importer.
- [Edge / UI] Step 14 says "`testBudget` input sets `budgetVal` (empty → null)". When a `type="number"` input holds text that is not a number (`abc`, `8,5` in some locales), its `.value` is `''`. With this rule, a typo turns into `{"cores": null}` and deletes the saved `budget.json` without a word. — Treat `el.validity.badInput` as an error: keep the form dirty and show an alert on save, or skip the budget POST. Map only a really empty field to null. Add a `budgetChange`/handler case to the tests.
- [Edge / Mapping] `legacyWorktrees` is `path.join(path.dirname(root), 'worktrees')` (`apps/dashboard/routes/registry.mjs:54`). Every registry project in the same parent folder (for example two repos in one workspace folder) has the same legacy folder. A ticket root in that flat folder therefore matches several projects, and "Which project a run belongs to" does not say which project wins. — State the rule (the first project in registry order, or no project with `folder` shown when more than one matches) and add a `whoOf` case with two projects that share a parent folder.
- [Contracts / Step clarity] `lineNow(env, cores)` returns `{ ...budgetNow, used, oldSlots, tickets }`, and `budgetNow` returns `{ budget, defaultBudget, saved }` (step 5). Neither adds `cores`. Contracts list `cores` first in the GET answer, but step 10 does not say that the route adds it. — In step 10, say that the answer is `{ cores, ...lineNow(...), tickets: <filled>, runs, waitingRuns }`.
- [Edge / Data] `lineNow` reads the pool twice: once with `coresInUse()`, once with `lineTickets()`. A ticket that starts or ends between the two reads makes `used` differ from the sum of the `cores` of the `run` tickets in `runs`. This is harmless, because the next 5 s draw fixes it. — Say so in Contracts ("`used` and `runs` come from two reads and can differ for one draw"), so that a test does not assert equality on a live pool.
- [Steps] Step 2 (`enqueue`, `main`, two new exports, the header) and step 14 (a new module, the `panel.js` fetch, dirty check, three handlers, save order, hint, and a test regex) each take more than 2–5 minutes. — Split each into two steps. This is a style point.
- [Breaking changes] With a budget below the core count, any test server with the watcher on and no `DASH_LOAD_FILE` now holds the gate at a lower real load. Example: `features/conductor/conductor-helpers.mjs:194-201` `envFor()` sets no load file; only `watcher-dash-push.test.mjs` and `test/watcher-chat.test.mjs` set one. On a 14-core Mac running the full suite (about 10 cores busy), such a server sees the gate closed more often. I did not verify that no conductor test needs an open gate. — Add one line to Breaking changes: "a test server with the watcher on and no `DASH_LOAD_FILE` holds at load ≥ budget". Or grep the conductor tests for starts through the gate.

### Edge cases the plan should address

- A `type="number"` field with text that is not a number reads as `''` and would delete the saved budget. A typo must not silently reset the machine-wide budget.
- A ticket root in a legacy worktrees folder that several projects share (`registry.mjs:54`). The wrong project name in the drawer is wrong data.
- `POST /api/test-budget` with the body `null`: `server.mjs:688` reads `b.project` before the handler runs and answers 500 `{ error: "TypeError…" }`, not the 400 of Contracts. This behaviour is older than the plan. Name it as known, or leave it out of Contracts, so that a test does not expect 400.
- A run that joins again after its waiting ticket was gone (plan-1 worktree `check-slot.mjs:913`) gets a new `at`. `inLineMs` uses the lowest `at` of the run, so the wait time stays correct only while one older ticket remains. Say that the re-join keeps the run's first `at`, or accept the reset.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated. Exceptions: the Shipyard ⋯-menu claim, see above. Checked: `gateCheck`/`gateText` at `core/launch-gate.mjs:24-45`, `gateNow`/`machineNow`/`lastGate` at `features/launch/routes.mjs:306-364`, the GET gate keys at `:547`, watcher texts at `watcher-hold.test.mjs:198` and `watcher-launch-queue.test.mjs:45,61,65,398`, `panel.js:197-325`, `registry.mjs:53-54`, and plan-1 `budgetOf`/`readLock`/`ticketFiles`/`slotFiles`/`lockIsStale`/`reclaimLocked`/`coresInUse`/`enqueue`/`startHead` with its `...s.data` rewrite at `:583`, plus the import guard `:962`.
- [x] Reference implementation mirrored, deviations justified (Fleet drawer, fast-lane routes, engine-card, the gate card)
- [x] Breaking changes for changed symbols listed (consumer search done: `gateCheck`/`gateText` in `features/launch/routes.mjs`, `routes/project-runs.mjs:224`, `launch-gate.test.mjs`; `Object.keys(g.gate)` only at `watcher-launch-queue.test.mjs:398`)
- [x] Wiring & registration matches the code (the `FEATURES` entry form as `fleet`; `FEATURE_PAGES['test-line']` as `'fast-lane'` at `main.js:47`; the binding test at `features.test.mjs:316-337` accepts it; `core/` imports no feature (`features.test.mjs:239-253`))
- [x] Scope stays inside the goal; no open decision is taken silently (round-robin stays open)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (local one-user server; 403 cross-site and wrong host covered; no 404 case applies)
- [x] Restart after dashboard changes respected (step 20)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected (template change named; root CLAUDE.md and skill rules unchanged)
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [ ] Docs: current state only respected (`docs/plans-dashboard.md:183,372` and `slot-wait.js:50` are left stale)
- [x] Contracts respected (no shared contract source; the budget rule is imported from the template, not copied)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node --test*)`, `Bash(node .claude/scripts/changelog-validate.mjs*)` and `Bash(node .claude/scripts/check-slot.mjs *)` in `.claude/settings.json:38,41,49`; no deny rule matches; the Browser test server start matches `RUN_EXTRA_ALLOW` `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` at `auto-pipeline.sh:78`)

```
Update the plan at .plans/20261212-002542-test-line-shipyard.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In Decisions "Where the view lives", correct the reason: in Shipyard the ⋯ button is hidden (useNativeMenu), so Test line opens through ⌘K and the Settings card button only. Add docs/plans-dashboard.md:372 (the "items of the ⋯ menu are in the macOS menu bar" sentence) to step 17 and Affected files, with one sentence that Test line has no menu-bar item. Optionally add a toggleTestLine menuHook in page/js/shell/keys.js and name the Swift item as an open item. (evidence: apps/dashboard/page/js/shell/keys.js:95-99,122-127; docs/plans-dashboard.md:372)
2. Make the Goal example add up: the head line "10/8 cores in use" (step 3) and "10/10" (step 1) need runs that use 10 cores. Add a running row (for example a demo-api `one` run with 2 cores) or change the numbers. (evidence: plan Goal steps 1 and 3; check-slot.mjs coresInUse in the plan-1 worktree, lines 472-484)
3. Add docs/plans-dashboard.md:183 (the `CPU load 4.1/14` slotWhy example) and the doc comment apps/dashboard/page/js/slot-wait.js:50 to step 17 and Affected files: gateText now shows the budget. (evidence: docs/plans-dashboard.md:183; slot-wait.js:50)
4. Add a TEST_LINE_NEEDS completeness case to routes-test-line.test.mjs (every ctx.<name> of the module and no other; a missing key is named), as the fast-lane and fleet route tests do. Optionally add TEST_LINE_NEEDS to the NEEDS-in-CTX list of test/dashboard-route-modules.test.mjs:55 through dashboard-helpers.mjs. (evidence: features/fast-lane/routes-fast-lane.test.mjs:39-46; features/fleet/routes-fleet.test.mjs:47-56; test/dashboard-route-modules.test.mjs:55)
5. In step 14, map only a truly empty testBudget field to null; when the field holds text that is not a number (validity.badInput), keep it dirty and show an alert on save instead of posting {"cores": null}. Add a test. (evidence: plan step 14 "empty → null")
6. In Decisions "Which project a run belongs to", say which project wins when several registry projects share one legacyWorktrees folder (same parent folder), and add a whoOf case for it. (evidence: apps/dashboard/routes/registry.mjs:54)
7. In step 10, say that the GET answer adds `cores` (machineCores()) to lineNow(): lineNow and budgetNow do not return it. (evidence: plan step 5 and Contracts GET key list)
8. In Contracts, say that `used` and `runs` come from two reads of the pool and can differ for one draw. (evidence: plan step 5 lineNow)
9. Add to Breaking changes: a test server with the watcher on and no DASH_LOAD_FILE now holds at a real load ≥ budget (for example the conductor test servers). (evidence: features/conductor/conductor-helpers.mjs:194-201)
10. Split step 2 and step 14 into smaller steps (each is longer than 5 minutes).

ADD THESE EDGE CASES:
- A number field with text that is not a number must not delete the saved budget.
- A ticket root in a legacy worktrees folder that several projects share.
- POST /api/test-budget with the body `null` gives 500 from server.mjs:688 before the handler runs (older behaviour); do not expect 400 for it.
- A run that joins the line again gets a new `at`; say whether inLineMs keeps the first join time.

Do not change anything the validation did not flag.
```
