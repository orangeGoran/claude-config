**Validation round:** 1

## Plan validation: 20261212-002542-test-line-shipyard.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Breaking changes] The new gate reason text breaks 4 watcher assertions that the plan does not list. Step 7 passes the budget of the test's load file cores to `gateCheck` (`budgetOf({}, 8, <temp pool>)` = default `max(1, 4, 4)` = 4), so a `HIGH` load (`load: 20, cores: 8`) now gives `CPU load 20.0/4`, not `CPU load 20.0/8`. — `apps/dashboard/features/watcher/watcher-hold.test.mjs:198` (`/^CPU load 20\.0\/8 \(run slots \d+\/\d+, CPU load 20\.0\/8\)$/`), `apps/dashboard/features/watcher/watcher-launch-queue.test.mjs:45`, `:61`, `:65` (`l.reason === 'CPU load 20.0/8'`). — The plan's Breaking changes (plan line 139) only says that `HIGH` "stays closed". It does not change the text, and Affected files has neither test file, so the full suite fails in the run. — Add both files to Affected files and Breaking changes. Change the expected text to `/4` (the default budget of 8 cores), or write `budget.json` `{"cores": 8}` into the test pool when the old text must stay. Run both files one at a time in How to verify.
- [Breaking changes] `GET /api/launch-gate` gets the new key `gate.budget`, but a watcher test asserts the exact key list. — `apps/dashboard/features/watcher/watcher-launch-queue.test.mjs:398` `assert.deepEqual(Object.keys(g.gate).sort(), ['cores', 'load', 'memFree', 'open', 'reason', 'running'])`. — This assertion fails after Step 7. The plan's consumer search covered `gateCheck`/`gateText` only, not the response shape. — Add `'budget'` to that list in the same change and list the file under Breaking changes.
- [Dashboard rule: a test dashboard proves it is its own before it writes] The Browser test starts a worktree dashboard with the real HOME (`DASH_PORT=<free port> DASH_NO_OPEN=1 DASH_WATCH_MS=0 CHECK_SLOT_DIR=<temp pool> node apps/dashboard/server.mjs`). It then clicks "Save changes" in ⚙ Settings. That save always posts `/api/registry` with every row (`apps/dashboard/features/settings/panel.js:322`), so it rewrites the owner's real `~/.claude/pipeline-projects.json`. — `apps/dashboard/AGENTS.md:28`; plan lines 228–229. — This breaks the rule that a test dashboard proves that every project root is in the test's own folder before a script posts. Also, with the real registry no `acme-web` project exists, so the made-up tickets cannot show their project names (the picker rule is not testable). — Start the browser-test dashboard with a throwaway `HOME` (and `CHECK_SLOT_DIR` under it) and register made-up `acme-web` and `demo-api` repos in it. Check `/api/state` roots before the first click (as `startServer()` in `features/conductor/conductor-helpers.mjs` does).

### Non-blocking concerns

- [Edge cases / wrong data] `waitedMs` = now − the lowest `at` is the age of the run, not its wait. After a run starts, the value keeps growing. Plan 1's tickets record no start time, so the wait of a run that already started is not known. The Goal example row 1 says `runs 4 of 12 parts … waits 0 s`, which the Step 9 formula cannot give. — Plan lines 23, 153, 183. — Show "waits <t>" only for runs with `running === 0`. For a run with a running part, show "in line for <t>" or nothing. Fix the example to match.
- [Consistency] `liveOldSlots` is in Contracts, Wiring and Step 2, but Affected files (line 94) says only "new export `lineTickets`". Step 4 (contracts.md) names only `lineTickets`. The template self-test cases (lines 172–173) have no `liveOldSlots` case (a live slot file → 1; a stale one → 0; a missing folder → 0). — Name it in all three places and add the case.
- [Step 1 check] `grep -n "^export function"` does not show the private consts `ticketFiles`, `ticketNumber`, `slotFiles` (arrow consts, worktree `check-slot.mjs:297-300`) or `readLock`/`lockIsStale` (plain `function`, lines 268, 303). Step 2 also uses `slotFiles`, which Step 1 does not name. — Use `grep -n "ticketFiles\|slotFiles\|readLock\|lockIsStale\|ticketNumber\|^export function" <file>`.
- [Leftover temp file] The budget temp file `.tmp-dash-<pid>-budget` does not match the reclaim cleanup pattern `^\.tmp-(\d+)-` (worktree `check-slot.mjs:442-443`), so the file stays forever after a crash between the write and the rename. — Name it `.tmp-<pid>-budget`. Then `reclaimLocked()` deletes it when the dashboard PID is dead. Or delete it in a `finally` of `saveBudget`.
- [Worktree folder lookup] `path.dirname(ctx.worktreeOf(p, 'x'))` depends on a fake slug and always gives `proj.worktrees`. It never finds the legacy folder (`routes/project-runs.mjs:41-44`). — Compare `root` with `p.worktrees` and `p.legacyWorktrees` directly. Compare real paths: the ticket `root` comes from `git rev-parse --show-toplevel` (a real path), while a registry root can be a symlinked or `~` path.
- [Settings card with no data] Step 14 does not say what the card shows when `/api/test-line` fails (`line` null, or the `test-line` feature is removed). — Hide the card when `line` is null, as the gate card hides when `gi` is null (`panel.js:219`). "🧪 Open the test line" from a dirty Settings form closes the form and loses the edits (Fleet does the same). Ask `settingsDirty()` first, as `addProj` does (`panel.js:298`).
- [Duplicate logic] `page/js/budget-card.js` must count "runs wait" by pid + root, but it may not import `features/test-line/line-rows.mjs` (`apps/dashboard/AGENTS.md:14`). So the grouping rule exists twice. — Let `GET /api/test-line` return `waitingRuns` (or the `lineRuns` result), and let the card read it.
- [Empty input = default] In Step 14, an empty `testBudget` field means null, so a cleared field deletes `budget.json` on save. This is the same as "↺ default", but the owner gets no sign of it. Also "the form says so before the save" (Decisions, setting range) has no step: Step 14 has no client message for a value over `cores`. — Either keep an empty field as "no change", or show the default as a placeholder. Add the range hint text to the card.
- [Overlap with another plan] `.plans/20261212-002636-launch-gate-answer-under-load.md` (#203) also changes `gateNow()`, the GET `/api/launch-gate` handler and `gateHint()` in `panel.js` (its lines 66, 68, 88–92). — Name the overlap under Context so the second run to merge expects conflicts in these blocks.
- [Plan 2 guard] After plan 2 lands and this repo is upgraded, the bare `node --test <file>` lines in How to verify are blocked by the test-line hook. Plan 2's validator text (its Step 7) also flags them. This is not a problem today: this repo gets the hook only with the owner's upgrade. — When this plan is launched after that upgrade, use `node .claude/scripts/check-slot.mjs one <file>`.
- [Small] The `hdmenuBtn` title lists the menu items ("Board, Scout, Checklist, Fleet, QA reports, …", `page/page.html:8`). Add "Test line". `machineCores()` uses `availableParallelism()`, but `machineNow()` uses `os.cpus().length` (`features/launch/routes.mjs:316`). These are the same on macOS, but say which one the gate uses.
- [Redundant env] The test servers already set `HOME` to a temp folder (`test/dashboard-helpers.mjs:213`, `features/watcher/watcher-helpers.mjs:119`), so `os.homedir()` already keeps the real pool out of reach. Step 15 is harmless, but its reason (line 118) overstates the risk. The in-process `fakeCtx` (`routes-launch.test.mjs:41`, `ENV: process.env`) is the case that can read the real `budget.json`. The new case overrides `ENV`, so this is fine.
- [File size] The template `check-slot.mjs` already has 970 lines (worktree), and the new exports add more. The 800-line rule binds only `apps/dashboard/`. Still, name it in the report.

### Edge cases the plan should address

- A run whose parts all run: the drawer must not say "waits <age>" (see above).
- A ticket whose `root` is a realpath (`/private/var/...` or a symlinked Workspace) while the registry root is not: the project mapping fails and the run shows as a folder.
- The pool folder exists but holds only `budget.json`: the line is empty, `used: 0`, and `saved` is set.
- `budget.json` with a value above the core count: the card shows `saved` > `cores` and the input `max`. Show the cut value (`budget`) and a note.
- A `POST /api/test-budget` body that is not an object (`[]`, `"x"`) gives 400, not 500.
- `/api/test-line` while a wrapper rewrites a ticket (rename): `readLock` sees a missing file, and the ticket must be skipped, not cause a 500.
- The Settings save order: the budget saves, then the gate or the registry save fails. Name what the form shows (the budget is saved; the form stays dirty only for the rest).

### Checklist

- [ ] All referenced files, lines, sections and symbols exist as stated (Step 1 grep misses the private names; the rest exist: `crossSiteReason` `server.mjs:199`, CTX keys `json`, `ENV`, `allProjects`, `worktreeOf`, `tilde` at `server.mjs:504/508`, `fleetBtn` `page.html:21`, palette `palette.js:159`, `initFleet` `main.js:366`)
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done): missing `watcher-hold.test.mjs:198`, `watcher-launch-queue.test.mjs:45,61,65,398`
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently (round-robin is left open; `Waits for` on plan 1 is present)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (local single-user server; 403 cross-site covered; no 404 resource)
- [x] Restart after dashboard changes respected (Step 20)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected (made-up `acme-web`, `demo-api`)
- [x] Global rules affect every project respected (template change is additive; upgrade named)
- [ ] Never stop processes by name respected (by PID, yes), but the browser-test dashboard writes the real registry (blocking 3)
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (no shared contract source)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node --test*)`, `Bash(node .claude/scripts/changelog-validate.mjs*)`, `Bash(node .claude/scripts/check-slot.mjs *)` in `.claude/settings.json`; the browser-test server matches `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` in `RUN_EXTRA_ALLOW`; no deny rule matches)

```
Update the plan at .plans/20261212-002542-test-line-shipyard.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. List apps/dashboard/features/watcher/watcher-hold.test.mjs and apps/dashboard/features/watcher/watcher-launch-queue.test.mjs under Affected files and Breaking changes. With the default budget of 8 load-file cores (4), the HIGH load reason becomes "CPU load 20.0/4". Update the expected texts (or write budget.json {"cores": 8} into the test pool), and add both files to How to verify (evidence: watcher-hold.test.mjs:198, watcher-launch-queue.test.mjs:45, :61, :65).
2. Add 'budget' to the exact gate key list that the watcher test asserts, and list it under Breaking changes (evidence: watcher-launch-queue.test.mjs:398).
3. In the Browser test, start the worktree dashboard with a throwaway HOME (CHECK_SLOT_DIR under it), with made-up acme-web and demo-api repos registered there. Check the /api/state roots before the first click: "Save changes" always posts /api/registry (evidence: apps/dashboard/AGENTS.md:28, features/settings/panel.js:322).

SHOULD FIX:
1. Define waitedMs only for runs with no running part (else show "in line for" or nothing), and fix the Goal example row "runs 4 of 12 parts … waits 0 s" (evidence: plan lines 23, 153).
2. Name liveOldSlots in Affected files, in Step 4 (contracts.md) and in the template self-test cases (evidence: plan lines 94, 148, 172-173).
3. Make Step 1 grep the private names too (ticketFiles, slotFiles, readLock, lockIsStale, ticketNumber are not "export function") (evidence: worktree check-slot.mjs:268, 297-303).
4. Name the budget temp file .tmp-<pid>-budget, so reclaimLocked cleans it after a crash, or delete it in a finally (evidence: worktree check-slot.mjs:442-443).
5. Map ticket roots by p.worktrees / p.legacyWorktrees and real paths, not path.dirname(ctx.worktreeOf(p, 'x')) (evidence: routes/project-runs.mjs:41-44).
6. Hide the Settings card when /api/test-line fails. Ask settingsDirty() before "Open the test line" closes the form (evidence: panel.js:219, :298).
7. Let GET /api/test-line give the waiting-run count, so page/js/budget-card.js does not repeat the grouping of line-rows.mjs (evidence: apps/dashboard/AGENTS.md:14).
8. Decide what an empty budget field means and add the range hint that the Decisions promise (evidence: plan lines 44, 158).
9. Name the overlap with .plans/20261212-002636-launch-gate-answer-under-load.md (gateNow, GET /api/launch-gate, gateHint) in Context.
10. Add "Test line" to the hdmenuBtn title (evidence: page/page.html:8).

ADD THESE EDGE CASES:
- A run whose parts all run: no "waits <age>" text.
- A ticket root as a realpath while the registry root is a symlink or ~ path.
- A pool with only budget.json: an empty line, saved set.
- budget.json above the core count: the card shows the cut budget and a note.
- A POST body that is not an object gives 400.
- A ticket renamed during the GET is skipped, with no 500.
- A Settings save where the budget saves and a later save fails.

Do not change anything the validation did not flag.
```
