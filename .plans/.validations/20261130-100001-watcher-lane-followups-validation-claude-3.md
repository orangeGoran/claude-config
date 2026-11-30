**Validation round:** 3

## Plan validation: 20261130-100001-watcher-lane-followups.md

**Verdict:** APPROVE WITH CHANGES

Scope of this round: the owner decision 1A (2026-11-30) change to D1 and D18 (D20), and its spread into Goal, D4, Steps 2 and 6 (c)-(g), the unit tests, the two end-to-end tests, Harness constraints and Steps 16-17. Rounds 1 and 2 validated the rest.

### Blocking issues

None. The new rule is consistent across Goal (plan line 16), D1 (31-35), D4 (38), D18 (42), D20 (43), Step 2 (131-134), Step 6 (c)-(g) (142-146), the unit tests (173), both end-to-end tests (189-195), Harness constraints (203) and Steps 16-17 (156-157), and it is implementable against the real code:

- `isRunning(p, now)` exists at `apps/dashboard/server.mjs:2754` (`runningCount([p], now, STALE_RUN_MS) === 1`), before `watchProject()` (2756). `runningCount()` at `apps/dashboard/watch.mjs:97-102` counts live, a `starting` launch, or a fresh `running` report that is not CLEANED/unknown.
- `bySlug` (server.mjs:2805), `now` and `startedNow` of step 6 (2861), `manualNew` (2878-2882, today a `.length` number) and the 4-run check (2883) are where Step 6 (d)/(e) puts the new code; that region has no await after `fence()` (2865-2866), so the memory-only release check fits.
- `prLists[proj.root].allByBranch[<branch>].state` is filled by `refreshPrList()` (server.mjs:2066-2081, from `gh api .../pulls?state=all`) and refreshed for every project at the start of each tick in `watchTick()` (2931-2941), as D18 says.
- The template's `plans[]` entry has `branch: branchOf(slug)` (`plan-lanes.mjs:460`), `hardFiles` (465) and `blockedByActiveRun: [{ slug, state, files, sources }]` filtered to non-empty `files` (483-490), so `branchOf(s) = laneEntry(s)?.branch || 'auto/' + s` works.
- Test harness: `report()` writes `## Status: <status>` (`watcher.test.mjs:169-170`); `outcomeOf()` (server.mjs:424-426) maps `RUNNING` → running, `PR OPEN …` → needs-you, `BLOCKED …` → failed, so `run-z`/`busy-run` run, `done-run` does not, and the `PR OPEN` reports release. `setPrs()` (143-148) writes the per-repo list that the fake `gh` (36-62) reads by the cwd folder name, so `setPrs('web31', [prRow(7, 'OPEN', { headRefName: 'auto/run-z' })])` reaches `prLists[web31].allByBranch['auto/run-z']`. `prRow()` (137-141) takes `headRefName` in `extra`.
- `beta` stays held on `alpha` (pending): the fake pipeline exits 0, so `launches.delete(key)` (server.mjs:847) and step 4 keeps `launched.alpha.state === 'pending'` until `PENDING_MS` = 10 min (2412, 2821). Plan order is `planFiles()` `.sort()` (304-306), so `alpha` is processed before `beta` and `gamma` in the first tick, which makes the expected `['--to-pr alpha.md']` deterministic.
- 4-run limit (`WATCH_LIMIT = 4`, server.mjs:2408): in test 1, `running` = 1 (`run-z`) + `startedNow`; `alpha` after its launch counts 0 (no run, no live, launch deleted). In test 2, one project per case keeps each project at ≤ 1 running + 1 start. A single project would have hit the limit (3 RUNNING blockers + starts), so the split is needed and correct.

### Non-blocking concerns

- [Edge cases] A reused branch can release a run that still runs — `refreshPrList()` keeps only the newest PR per branch (server.mjs:2072-2074, "newest first: keep the first PR per branch") and the stored row has `mergedAt` but no `createdAt`. A plan moved back from `done/` and started again (the existing test at `watcher.test.mjs:528`) runs on the same `auto/<slug>` branch while its old PR is `MERGED`, so `hasPr(slug)` is true and D18 releases a run that is in implement. Suggestion: name this case in D18 as accepted (the second plan to merge fixes it with `/merge-parent`), or release on `MERGED` only when `mergedAt` is newer than the blocker's `reportAt`.
- [Tests] Test "only a running blocker with no PR holds" (plan line 190) does not give the candidates' `hardFiles` or the blockers' `files`. Without a `hardFiles` array the candidate gets `lane check failed: no lane data` (Step 2), and a blocker with empty `files` is never in `by`. Suggestion: write "each candidate `{ hardFiles: ['apps/x.mjs'], blockedByActiveRun: [{ slug: <blocker>, state: 'in-flight', files: ['apps/x.mjs'] }] }`".
- [Tests] In `web34` the `MERGED` row on `auto/old-run` makes a `pr-merged` event for `web34` and a `pullRoot()` call (server.mjs:2769-2773), which returns "Not pulled: … is not a git repository" (2270). Harmless, but an extra event in the test's event list. Suggestion: call `setPrs('web34', …)` before `register()` so the first tick takes it as the baseline (the "no flood on the first tick" rule, test at 598), or say that the event is expected.
- [Docs/Contracts] Step 17 (plan line 157) says the watcher "holds only on a run that is still running and has no open or merged PR". That omits the D4 holders (a plan started in this or a recent tick) and the D6 hold on a failed checker, which Step 16 does name. Suggestion: add "or a plan that started in the last minutes; a failing checker also holds".
- [Wording] D1 (line 33) says "The D4 holders always hold", but D4 (line 38) excludes a live plan whose branch has an OPEN/MERGED PR. The intent is "a D4 holder is never in `released`" (Step 6 (e) skips slugs in `holders`). Suggestion: write "The D4 holders are never released".
- [Tests] Test 1 releases `gamma` by two changes at once (report `PR OPEN` and an OPEN PR). The report alone already makes `!isRunning`, so this step does not prove the PR rule; test 2 (`web35`, RUNNING + OPEN PR) does. Fine as is; the plan could say so in Harness constraints.

### Edge cases the plan should address

- A re-run of a slug whose old PR on the same branch is MERGED or OPEN — D18 releases it while it runs (see above).
- A blocker whose newest PR on its branch is `CLOSED` while the run continues — it holds (correct, safe side); worth one sentence in D18 so an implementer does not add `CLOSED` to the release list.
- A project with no GitHub PR list (`prLists[root]` missing or `gh` error, which keeps the old `allByBranch`, server.mjs:2079) — `hasPr` is false or stale; the release then depends only on `isRunning`. Safe, but worth one sentence.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done; earlier rounds)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently (D20 records owner decision 1A)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no new endpoint; `/api/state` access unchanged)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail

```
Update the plan at .plans/20261130-100001-watcher-lane-followups.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In the end-to-end test "only a running blocker with no PR holds", give each candidate's lane entry in full: `{ hardFiles: ['apps/x.mjs'], blockedByActiveRun: [{ slug: <blocker>, state: 'in-flight', files: ['apps/x.mjs'] }] }`; without `hardFiles` the candidate gets "lane check failed: no lane data" (evidence: Step 2; plan-lanes.mjs:483-490).
2. In the same test, write the web34 MERGED row with setPrs() before register(), or say that the extra pr-merged event and "Not pulled" text are expected (evidence: server.mjs:2769-2773, 2270).
3. In Step 17, extend the contracts line: the watcher also holds on a plan that started in the last minutes (D4) and when the checker fails (D6) (evidence: plan lines 38, 40, 157).
4. In D1, change "The D4 holders always hold" to "The D4 holders are never released" (a live plan with an OPEN/MERGED PR is not a D4 holder) (evidence: plan lines 33, 38, 144).
5. In D18, name the reused-branch case: allByBranch keeps only the newest PR per branch, so a re-run of a slug whose old PR on auto/<slug> is MERGED is released while it runs. Either accept it (the second plan to merge fixes it with /merge-parent) or release on MERGED only when mergedAt is newer than the blocker's reportAt (evidence: server.mjs:2072-2075; watcher.test.mjs:528).

ADD THESE EDGE CASES:
- A blocker whose newest PR is CLOSED while the run continues: it holds (do not add CLOSED to the release states).
- A project with no PR list or a gh error (stale allByBranch kept): the release then depends on isRunning only.

Do not change anything the validation did not flag.
```
