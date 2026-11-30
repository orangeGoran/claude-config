**Validation round:** 2

## Plan validation: 20261130-100001-watcher-lane-followups.md

**Verdict:** APPROVE WITH CHANGES

The round 1 fixes are mostly consistent. They would compile: `laneData`, `NO_LANES`, the `merged` set, `redact()` (same module), and `sameConditions()` over `{ text }` objects all fit the current code. Two problems are left. One unit-test bullet contradicts the new D19 rule. The D7 hold cleanup is placed where it cannot run for parked or non-met plans.

### Blocking issues

- [Template gap / consistency] The unit-test list contradicts D19. Tests → `laneHold()` bullet 3 (plan line 159) says "a holder with no entry → not in `by`". D19 (line 40), Step 2 bullet 3 (line 130) and the last unit bullet (line 164) say that such a holder holds the plan with `by: [{ slug: <holder>, files: [] }]` and the reason `lane check has no files for <slug>`. — plan lines 40, 130, 159, 164 — If the implementer follows line 159, the D19 rule is dropped or the test fails. Either way the round-1 fix X2 does not land with a consistent test. — Fix: delete "and a holder with no entry" from line 159. Keep the D19 bullet at line 164.

- [Edge case / D7 contradicts Step 6] D7 (line 38) says that the hold goes "when its conditions are no longer all met … when its status becomes parked or proposed". Step 6 (line 136) deletes it only "in the parked/proposed `continue`" (the file re-read at `server.mjs:2675`) and "when the plan's conditions are not all met", with no place named. But `canAutoLaunch()` (`apps/dashboard/watch.mjs:110-117`) returns false for `status === 'parked'/'proposed'` and for not-all-met waits. Step 6 keeps that call as the first `continue` (`server.mjs:2664`), so a plan that is parked in the tick snapshot, or one whose condition went unmet, never reaches either delete. This gives wrong data. `next.held[slug]` stays, `listPlans()` gives `waitHold` (Step 8 filters only on `launchedNow`), and `autoChips()` shows `⏳ held` on a parked plan whose waits are all met. When the plan is unparked, the old hold matches the reason and `by` set, so no new event or notification comes. A plan that the owner launches by hand (`p.live`/`p.launch`/`p.run`, also a `canAutoLaunch()` false) also keeps its entry, although D7 says "the entry goes when the plan starts". — `watch.mjs:111-116`, `server.mjs:2664`, plan lines 38, 136, 138 — Fix: in Step 6, at the top of the loop body before `canAutoLaunch()`, delete `next.held[p.slug]` when `p.status` is parked or proposed, when `p.run || p.live || p.launch`, or when `waitsOf.get(p.slug)` exists and is not all met. Keep the `server.mjs:2675` re-read delete too. Add one end-to-end check: a held plan that gets parked loses `held` in `watch.json`, and `/api/state` gives `waitHold: null`.

### Non-blocking concerns

- [Edge case / D6 reason] `runLanes()` returns `{ error: String(err) }` (`server.mjs:267`). When the checker is killed by the 30 s timeout or exits with empty stderr, the error has only one line, `Error: Command failed: <node path> <root>/.claude/scripts/plan-lanes.mjs --json`. The "last non-empty line" is then the command line with absolute local paths, and that goes into the event, `watch.json` and the macOS notification. The unit test at line 161 covers only the two-line case. — Suggestion: when the last line starts with `Error: Command failed:` (or the error has one line), use a fixed short reason, for example `exit with no message` or `timeout`. Add one unit case.
- [Edge case / D7 dedupe] The hold dedupes on the exact `reason` string. A checker whose last stderr line changes each tick (a time, a PID, a temp path) gives a new `auto-launch-held` event and a notification each minute. — Suggestion: for `lane check failed:` reasons, compare only the prefix, or dedupe on the failure kind. Alternatively, name this limit in Harness constraints or D7.
- [Edge case / custom plansDir] `resolveProject()` accepts a registry `plansDir` (`server.mjs:200`, also `server.mjs:968`). The template plan-lanes reads `<repo>/.plans` unless `PLAN_LANES_PLANS_DIR` is set (`plan-lanes.mjs:74-75`), and `runLanes()` does not set it (`server.mjs:265-266`). For such a project, every candidate gets "no entry for the plan" and is held until the owner changes something (D6). Before this plan, those plans started. — Suggestion: pass `PLAN_LANES_PLANS_DIR: proj.plansDir` in the `runLanes()` env (this also fixes `/api/lanes`), or treat a project whose `plansDir` is not `<root>/.plans` as "no lane data" (D5). Name the choice.
- [Clarity / Step 2 reasons] Step 2 (line 128) lists the short reasons `bad JSON`, `no entry for the plan` and `no lane data` but does not map each input to one. The end-to-end test at line 180 expects exactly `lane check failed: bad JSON` for a checker that prints `null`. — Suggestion: write the mapping. Non-object / array / `null` / `false` / `0` → `bad JSON`. No entry for the slug → `no entry for the plan`. An entry without the two arrays → `no lane data`. `lanes.error` → its redacted last line.
- [Clarity / D19 precedence] Step 2 bullet 3 reads as an early return. It does not say whether a D19 holder wins over real blockers that are already in `by`, or what happens when a holder's `plans[]` entry has a `hardFiles` that is not an array (that crashes `.filter`/`.includes` unless it is guarded). — Suggestion: say "D19 holders are added to `by` with `files: []`, and the reason is the D19 text when any D19 holder exists". Treat a holder entry with a non-array `hardFiles` the same as no entry.
- [Test precision] The end-to-end test "a merged blocker does not hold" (line 179) does not say that `epsilon` must not share hard files with `delta`. `delta` starts first (sorted order, `startedNow`), so a shared file would also hold `epsilon` through D4, and the test would pass for the wrong reason. — Suggestion: give `epsilon` its own file, and assert `held.epsilon.by` = `[{ slug: <open blocker>, … }]`.
- [Robustness] Step 8 gets the slug from "the part of `key` after the first `/`". `listPlans()` already has `slug` in scope (`server.mjs:582`). — Suggestion: pass `slug` to `planWaits()` (or use the last `/`), so a project name with `/` cannot pick the wrong saved entry.
- [Docs] Step 17 updates the `contracts.md` `watch.json` row with `met`, `waits` and `checkedAt`, but does not name `held`. That row lists only what plan-lanes reads, so this is acceptable, but the Contracts section (line 72) names `held` as a new field. — Suggestion: one word in Step 17, or one sentence that plan-lanes does not read `held`.

### Edge cases the plan should address

- A held plan that the owner parks, then unparks — the stale hold must go, or the unpark gives no new event and the parked row shows `⏳ held` (blocking item 2).
- A held plan that the owner launches by hand — `watch.json` keeps `held[slug]` for the life of the plan file (blocking item 2).
- A checker timeout or a crash with empty stderr — the reason must not be the absolute command line.
- A checker whose stderr changes each tick — one notification per minute.
- A project with a registry `plansDir` outside `<root>/.plans` and a lane checker — every auto-start is held.

### Checked and fine

- `canAutoLaunch`, `planWaits` (one caller, `server.mjs:594`), `runLanes`, `lanesFixPrompt`, `loadWatch` blank (`server.mjs:2241`), the `next` copy (`server.mjs:2560`), the `next.met` cleanup (`server.mjs:2627`), step 5 (`server.mjs:2629-2656`), step 6 (`server.mjs:2661-2692`), the `manualNew` `.length` use (`server.mjs:2679-2684`) and the notification loop (`server.mjs:2698-2709`) are all as the plan describes.
- plan-lanes `plans[]` covers every top-level plan (`plan-lanes.mjs:433`), so live, pending and starting holders in `.plans/` have entries, and D19 only fires for real gaps. `blockedByActiveRun` entries are `{ slug, state, files, sources }` with no `branch`, so the `'auto/' + slug` fallback of D18 is needed and correct. `waitsForLines()` (`plan-lanes.mjs:150-161`) normalises text the same way as `parseWaitsFor()` (`watch.mjs:26`), so the D13 "same texts" test does not mark untouched plans as changed.
- D18: `allByBranch` holds the newest PR per head branch over 200 PRs (`server.mjs:1867-1891`), and `auto-pipeline.sh` fetches the base before it makes the worktree (`.claude/scripts/auto-pipeline.sh:686-688`), so a merged blocker's files really are in the new run's base.
- D6 `lanes broke`: `String(err)` of `execFile` is `Error: Command failed: …\nlanes broke\n`, so the last non-empty line is `lanes broke`, as the end-to-end test expects.
- `laneData` with a flag and `NO_LANES`: `null`, `false`, `0`, strings and arrays reach `laneHold()`. Only a plain object with no `error` and no `plans` array skips the check. This matches D5 and D6.
- Conductor: `eventLine()`, `val()` and `p` are on `origin/auto/20261129-172837-conductor-chat-and-events:apps/dashboard/conductor.mjs`, and `conductor.test.mjs` exists there. PR #21 does not touch `watchProject` steps 5 and 6, `canAutoLaunch`, `planWaits`, `laneRowHtml`, `laneCardHtml` or `autoChips` (hunk headers of `git diff -U0 origin/main...origin/auto/20261129-172837-conductor-chat-and-events`). It does change `inline()`, which the page test stubs. The chain 230104 → 230103 → conductor is in the `Waits for` lines, so PR #21 merges first.
- Page: `laneRowHtml`, `laneCardHtml` and `renderLanes` (`app.js:3936-3999`) and `autoChips` (`app.js:365-381`) are as described. The `new Function` cut-out pattern is at `watch.test.mjs:181-190`. `laneCardHtml` calls `laneRowHtml`, so the cut-out needs both functions plus `projLook`, `find`, `inline`, `noLinks`, `esc` and `escA`. The plan names them.
- Tests: `test/bootstrap-project.test.mjs:609/621` is the one `deepEqual` on `waits` that needs `results: null`. The watcher harness (`setPrs`, `prRow`, `argsOf`, `notes`, `extraServers`, `stop()` = `child.kill`) exists as cited.
- Commands: every "How to verify" line exists (`package.json` `test`, `.claude/scripts/changelog-validate.mjs` in `settings.json` allow and in `changelog.d/AGENTS.md`). `conductor.test.mjs` exists only after PR #21, which the chain guarantees.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no new endpoint; `/api/state` access unchanged)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (one unit bullet contradicts D19; no test for the parked/manual hold cleanup)
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail

```
Update the plan at .plans/20261130-100001-watcher-lane-followups.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In Tests → laneHold() bullet 3, delete "and a holder with no entry" from the list of holders that are "not in by". D19, Step 2 and the last laneHold() bullet say that such a holder holds the plan with by [{ slug, files: [] }]. (evidence: plan lines 40, 130, 159, 164)
2. In Step 6, put the D7 cleanup at the top of the loop body, before the canAutoLaunch() call: delete next.held[p.slug] when p.status is parked or proposed, when p.run || p.live || p.launch, or when waitsOf.get(p.slug) exists and is not all met. Keep the delete in the re-read parked/proposed continue. canAutoLaunch() returns false for these plans, so the deletes in the current text never run, and a parked plan keeps waitHold and shows "⏳ held". Add an end-to-end check: a held plan that gets parked loses held in watch.json, and /api/state gives waitHold null. (evidence: apps/dashboard/watch.mjs:110-117, apps/dashboard/server.mjs:2664, 2675)

SHOULD FIX:
1. In D6 and Step 2, when the error has only the "Error: Command failed: <cmd>" line (a timeout or empty stderr), use a fixed short reason (for example "timeout" or "exit with no message") and not the command line with absolute paths. Add one unit case. (evidence: apps/dashboard/server.mjs:267)
2. In Step 2, map each input to its short reason: non-object/array/null/false/0 → "bad JSON"; no entry for the slug → "no entry for the plan"; an entry without the two arrays → "no lane data"; lanes.error → its redacted last line. (evidence: plan lines 128, 180)
3. In Step 2, say how D19 combines with the other blockers: D19 holders go into by with files []; the reason is the D19 text when one exists. Treat a holder entry whose hardFiles is not an array as no entry. (evidence: plan line 130)
4. Decide how a project with a registry plansDir outside <root>/.plans is handled: pass PLAN_LANES_PLANS_DIR: proj.plansDir in runLanes() env, or treat it as "no lane data" (D5). Otherwise every candidate is held with "no entry for the plan". (evidence: apps/dashboard/server.mjs:200, 265-266; skills/bootstrap-project/templates/core/dot-claude/scripts/plan-lanes.mjs:74-75)
5. In the end-to-end test "a merged blocker does not hold", give epsilon a hard file that delta does not have, and assert held.epsilon.by names the open blocker, so the test cannot pass through the startedNow rule. (evidence: plan line 179)
6. In Step 8, pass slug to planWaits() (listPlans() has it) instead of cutting it from key. (evidence: apps/dashboard/server.mjs:582-583)
7. Name in D7 or Harness constraints that a "lane check failed" reason whose text changes each tick gives one event and one notification per tick, or dedupe on the failure kind.

ADD THESE EDGE CASES:
- A held plan that the owner parks, then unparks.
- A held plan that the owner launches by hand.
- A checker timeout or crash with empty stderr.
- A checker whose stderr changes each tick.
- A project with a registry plansDir outside <root>/.plans and a lane checker.

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.
