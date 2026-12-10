**Validation round:** 2

## Plan validation: 20261210-144631-dashboard-lane-chip-and-switch.md

**Verdict:** APPROVE WITH CHANGES

The round 1 fixes are in place and agree with each other across Decisions, Contracts, Wiring, Steps, Tests, Browser test and How to verify. I checked the launch grouping, the HOME/QA_REPORTS_PORT/root check, the real-server 400/404 cases, the local escA, genericRunInfo, the no `--fast` chip, `!p.run && !p.live`, `grep -c`, the fixtures, utimesSync, the scout.mjs writers, the "before" side, the owner-question note, the rule that `full` is stored only for a fast plan, the lanePosts await, and the nested-parentheses case. I found no blocking issue. The new findings below are about chip correctness, one launch path the race fix does not cover, naming, and docs state.

### Blocking issues
- None.

### Non-blocking concerns
- [Edge / wrong chip] A started run whose report has no `- **Lane**:` line shows the plan's `⚡ fast` chip. That run cannot be fast: from plan 3 on, the launcher writes the Lane line when it creates the report (plan 3 step 5, `.plans/20261210-142534-fast-run.md:141`), so a report without it comes from a run before the upgrade. The plan says "A run report with no `- **Lane**:` line shows the plan's chip" (plan:33), and `fastLaneOf()` (plan:157) is `p.run?.lane || p.planLane`. — Suggestion: when `p.run` exists without `run.lane` and the plan lane is `fast`, show `full` with the tooltip "This run started without the fast lane". Add a page unit case for this.
- [Edge / misleading tooltip] Suppose the owner picks "full" on a fast plan and launches it. The report then says `- **Lane**: full` with no reason (plan 3 `launch_lane()`, "full when not asked", fast-run.md:140). The chip takes the run lane and its tooltip becomes "Full pipeline: the plan is not fast" (step 10, plan:158), which is wrong. — Suggestion: for a run lane `full` with no `why`, when `p.planLane?.value === 'fast'`, use "Full pipeline: launched without --fast (your pick)". Add a unit case.
- [Edge / race not fully covered] Only the plan-view ▶ Launch awaits `lanePosts` (step 12). The bar launch `#launchbtn` (`apps/dashboard/page/app.js:4194-4210`) posts `/api/launch` for the ticked plans and does not wait. If the owner clicks "full" and then the bar's launch button right away, the run can start before the pick is saved. — Suggestion: in the `#launchbtn` handler, `await Promise.all(items.map((p) => lanePosts.get(p.key)))` before each `/api/launch` post.
- [Naming] Context (plan:32) says this plan's names "start with `fastLane` or `planLane`/`reportLane`, never only `lane`". The plan still adds `/api/lane`, `laneValue()`, `setLane()`, `lanePosts` and the meta key `lane`. `/api/lane` sits next to the existing `/api/lanes` row (`apps/dashboard/server.mjs:7464`), which means plan-lanes groups. — Suggestion: rename the endpoint to `/api/fast-lane` and the helpers to `fastLaneValue` / `setFastLane` / `fastLanePosts`, or relax the Context sentence to the names it really covers. The stored key `lane` can stay if Contracts says why.
- [Spec ambiguity] The 409 text in step 4 (plan:150) uses "<the line value>", but `planLane()` returns `{ value, why }`, not the raw text. Rebuilding the text from `{ value, why }` matches the test for `full (R6 …)` (plan:181). For a `fast (x)` line it gives `full (lane line: fast (x))`, not the line. — Suggestion: name the exact text, for example `value + (why ? ' (' + why + ')' : '')`, or keep the raw trimmed text from the reader.
- [Contract drift with plan 3] `planLane()` accepts `*` bullets and leading spaces, and skips fenced lines (plan:144). Plan 3's `launch_lane()` reads "the `- **Lane**:` line of the header" and has no fence rule (fast-run.md:140). For example, a `* **Lane**: fast` line makes the dashboard show `⚡ fast` and pass `--fast`, and the launcher then runs full with a NOTE. The outcome is safe because the launcher wins, but the chip is wrong before launch. — Suggestion: match plan 3's reader (only `- **Lane**:`), or write down the difference under Decisions. I could not verify plan 3's exact regex: it is not merged.
- [Docs: current state] Step 15 (plan:164) writes this plan's own roadmap entry as `.plans/20261210-144631-….md` with "all written". The pipeline moves the plan to `.plans/done/` before the commit, so after the merge that path is gone and the plan is built. Plans 1 and 2 write their own `.plans/done/` path and "built", and also update their parent Plans item (`.plans/20261210-111919-unit-suite-covers.md:122`, `.plans/20261210-140356-lane-rules-and-check.md:135`). This plan does not update parent Plans item 4 (`.plans/20261210-111918-fast-lane-parent.md:44`). — Suggestion: write plan 4 as `.plans/done/20261210-144631-….md` and "built" in the roadmap, and add a step that sets parent Plans item 4 to the done path and "built". The How to verify grep still passes.
- [Docs] `docs/plans-dashboard.md:141` says "A generic launcher can write the same lines" and then "`Mode` has no effect for launchers". The new Lane row would suggest that generic launchers get a lane chip, but `genericRunInfo()` (`server.mjs:619-641`) does not carry the field. — Suggestion: step 14 should add "`Lane` has no effect for launchers" to that sentence.
- [Test robustness] The launch case rewrites the launcher after `pipeRepo()`. `fastLaunchOf()` and `pipelineModes()` (`server.mjs:305`) cache by `mtimeMs`. If any `/api/state` build reads the first launcher text in the same millisecond, the cache keeps the old answer. — Suggestion: set the launcher's time forward with `utimesSync()` after the rewrite, as the unit case does.

### Edge cases the plan should address
- A run report with no `- **Lane**:` line on a fast plan: the run was full, so the chip must not say `⚡ fast`.
- A fast plan launched with the "full" pick: the run lane is `full` with no reason, so the tooltip must not say "the plan is not fast".
- The bar launch of ticked plans right after a switch click: it must wait for the lane POST, as the plan-view ▶ Launch does.
- A lane line written with a `*` bullet or inside a header fence: the dashboard and the launcher must read the same answer, or the difference must be documented.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated (server.mjs `parseReport` 484, `pipelineRunInfo` 533, `genericRunInfo` 619, `listPlans` rows 728/786, `modes: pipelineModes` 815, `launchPipeline` 1038, `CTX` 7391, `ctxErrs` 7393, `/api/meta` 7866, `/api/hold` 7884, request handler 7950; app.js `autoChips` 443, `⏸ held` 452, plan view 1261-1387, state mapping 5761, `escA` 4542; `.chip.ok` app.css:206; `text.js` `esc`; 3c plan text for `routes/launch.mjs`, `LAUNCH_NEEDS` with `loadMeta`)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: `runLauncher(` 1042/7917, `launchPipeline(` 4090/4538/7664, `plan-meta.json` writers, `api/state` in apps/plans-mac reads no plan field)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently (the 3c branch question stays with the owner)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no login: the 403 is the cross-site case; there are no tenants)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [ ] Docs: current state only respected (roadmap self-path and parent item 4; generic Lane sentence)
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node --test*)`, `Bash(grep *)`, `Bash(ls *)`, `Bash(node .claude/scripts/changelog-validate.mjs*)` in `.claude/settings.json`; the browser-test server matches `RUN_EXTRA_ALLOW` `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)`; no deny rule matches)

```
Update the plan at .plans/20261210-144631-dashboard-lane-chip-and-switch.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In fastLaneOf()/fastLaneChip() (step 10), show `full` with the tooltip "This run started without the fast lane" when p.run exists with no run.lane and the plan lane is fast. Change the Context "Old data" sentence to match, and add a page unit case. (evidence: plan:33, plan:157; .plans/20261210-142534-fast-run.md:141, where the launcher always writes the Lane line)
2. For a run lane `full` with no reason on a plan whose lane line is fast, use the tooltip "Full pipeline: launched without --fast (your pick)", not "the plan is not fast". Add a unit case. (evidence: plan:158; .plans/20261210-142534-fast-run.md:140)
3. Make the bar launch (#launchbtn handler) await the pending lanePosts of the ticked plans before its /api/launch post, and say so in step 12 and the Decision "▶ Launch waits for a pending lane change". (evidence: apps/dashboard/page/app.js:4194-4210)
4. Make the naming consistent with Context: rename /api/lane to /api/fast-lane (and laneValue/setLane/lanePosts to fastLane… names) in every section, or reword the Context sentence so that it covers only the names the plan really uses. (evidence: plan:32; apps/dashboard/server.mjs:7464 has /api/lanes)
5. In step 4, give the exact 409 text source: value + (why ? ' (' + why + ')' : ''), or the raw trimmed line text. (evidence: plan:150, plan:181)
6. Align planLane() with plan 3's launch_lane() (only `- **Lane**:` lines), or add a Decision that names the difference (the `*` bullet, fences) and the result (the launcher wins). (evidence: plan:144; .plans/20261210-142534-fast-run.md:140)
7. In step 15, write plan 4 as `.plans/done/20261210-144631-dashboard-lane-chip-and-switch.md` and "built". Add a step that sets parent Plans item 4 to the done path and "built", as plans 1 and 2 do. (evidence: plan:164; .plans/20261210-111918-fast-lane-parent.md:44; .plans/20261210-140356-lane-rules-and-check.md:135)
8. In step 14, add "`Lane` has no effect for launchers" next to "`Mode` has no effect for launchers". (evidence: docs/plans-dashboard.md:141; apps/dashboard/server.mjs:636-640)
9. In the launch end-to-end case, set the rewritten launcher's mtime forward with utimesSync(), so the mtime caches cannot keep the old text. (evidence: apps/dashboard/server.mjs:305; plan:191)

ADD THESE EDGE CASES:
- A run report with no Lane line on a fast plan shows full, not ⚡ fast.
- A fast plan launched with the full pick: the tooltip says it was launched without --fast.
- The bar launch of ticked plans right after a switch click waits for the lane POST.
- A `* **Lane**: fast` line, or a lane line inside a header fence: the dashboard and the launcher read the same answer (or the difference is documented).

Do not change anything the validation did not flag.
```
