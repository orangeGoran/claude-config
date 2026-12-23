**Validation round:** 2

## Plan validation: 20261223-023126-plan-start-defects.md

**Verdict:** APPROVE WITH CHANGES

No blocking issue. The round 1 fixes (F1 to F12) are in the plan and agree with the code. The three tickets are open and the three defects are still in the code: `watcher.mjs:383-384` checks only that the file exists, and `launch/routes.mjs:544-555` checks no sprint hold, merge wait or PO question. `sprint/night-1223` is now at `44c252fc`; it differs from `main` in 3 files, and the plan's code files are not among them (`docs/plans-dashboard.md` is).

### Blocking issues

None.

### Non-blocking concerns

- [Robustness] `gone()`, `reasonNow()` and `atLaunch()` have no rule for a throw; only `check()` has one (Step 8). `gone()` runs in the first loop of `startFromLine()`, where a throw goes to the catch of `queueTick()` (`apps/dashboard/features/launch/routes.mjs:623`) and stops the whole line at each check. A throw in `atLaunch()` gives a 500 after a part of the batch is in line (`routes.mjs:694-697`). `loadSprints()` catches most read errors (`features/sprints/routes.mjs:95-122`), so the risk is small. — Say that `gone()` gives null on a throw, `reasonNow()` gives `a hold check failed`, and `atLaunch()` gives empty lists.
- [Start lock] Step 5 adds a fetch to every watcher start inside `withStartLock()`, with `gitIn()`, whose limit is 120 s (`apps/dashboard/routes/worktrees.mjs:128`). The line gets 15 s. With a hanging network, **Start now** (`routes.mjs:666`) and the line can wait up to 2 minutes for this fetch. Context names only the 15 s limit. — Use the same 15 s limit (`gitRaw` with a timeout) for this fetch, or name the 120 s in Context.
- [File size] D9 names only `launch/routes.mjs` (804 lines). `watcher.mjs` has 795 lines (`wc -l`) and also gets new logic, so it can go over about 800 too (`apps/dashboard/AGENTS.md:18`). — Name it in D9: when it ends over 800 lines, the split is an open item of the report.
- [Verify] `changelog-validate.mjs --base origin/main` compares with `origin/main...HEAD` (`.claude/scripts/changelog-validate.mjs:222`). When another plan of the sprint has merged its entry into `sprint/night-1223`, the command passes with no entry of this plan. — Also run it with `--base origin/sprint/night-1223`; the allow rule `Bash(node .claude/scripts/changelog-validate.mjs*)` matches.
- [Browser test] The fixture needs a git repo with a bare origin, and no allow rule matches `git init`, `git push` to a test origin or `git -C <tmp> …` (`.claude/settings.json:4-58`, `.claude/scripts/auto-pipeline.sh:466-475,574-585`). The section names no command, so it is not blocking. The server rule matches only a command that starts with `DASH_PORT=` (`auto-pipeline.sh:83`). — Say how the run makes the fixture with allowed commands, and write the start command with `DASH_PORT=<port>` first, plus `DASH_LAUNCH_GAP_MS=0`, `DASH_BRANCH_SUITE=0` and a `DASH_GATE_HOLD_FILE` to keep the plan in line. Keep the throwaway folder outside `.claude` (`apps/dashboard/AGENTS.md:42`).
- [Comments] Three comments say that `pushWait` means only "not on origin yet": `page/js/slot-wait.js:35`, `slot-wait.js:50` and `routes/project-runs.mjs:332`. — Update them in Steps 4 and 15; add `routes/project-runs.mjs` to Affected files.
- [Row text] When the owner answered a PO question locally and did not push, the line holds the plan with `waits for the PO` because the origin copy still has the question (Step 9). The owner then sees a wrong reason. — Use another text when only the origin copy has the question, for example `the plan on origin/<base> has a question for the PO: push or pull it`.

### Edge cases the plan should address

- The saved sprint reason changes its text while the same pause stays: the sprint is paused at ▶ Launch, then the plan's Base line is wrong for one check and is corrected. `sprintHold()` gives the Base problem first (`features/conductor/routes.mjs:583-584`), so `gone()` drops `the plan's sprint demo is paused`, and that old pause then holds the plan. The same happens when the sprint file has a short read error. The result is safe (a hold, and a new ▶ Launch clears it), but it is against D3. Accept it in Context, or keep the named pause reason while `sprintPaused()` is true.
- `git rev-parse` of `origin/<base>` times out in Step 8 (no exit code): the plan reads it as "no ref" and skips the origin copy. D8 holds a copy that git cannot read. Give `cannot read the plan on origin/<base>` when the result has no numeric exit code.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no new endpoint)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real, and each has an allow rule for a headless run (the changelog check can pass without this plan's entry, see above)
- [x] Release note step present

Not verified (needs a run): that the existing server tests stay green with the new content check and the new fetch. By reading, the repos of `watcher-waits.test.mjs` with no `origin/main` ref are not affected. The lane line (`full`, R1) was not run through `lane-check.mjs`.

```
Update the plan at .plans/20261223-023126-plan-start-defects.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In Steps 7 and 9, say what a throw gives: gone() null, reasonNow() "a hold check failed", atLaunch() empty lists, so one plan never stops the line. (evidence: apps/dashboard/features/launch/routes.mjs:623, 694-697)
2. In Step 5, give the new fetch a 15 s limit, or name the 120 s limit of gitIn() in Context. (evidence: apps/dashboard/routes/worktrees.mjs:128)
3. In D9, also name watcher.mjs (795 lines): when it ends over 800 lines, its split is an open item of the report. (evidence: apps/dashboard/AGENTS.md:18)
4. In How to verify, add: node .claude/scripts/changelog-validate.mjs --base origin/sprint/night-1223. (evidence: .claude/scripts/changelog-validate.mjs:222)
5. In Browser test, say how a headless run makes the git fixture with allowed commands, and write the start command with DASH_PORT first, plus DASH_LAUNCH_GAP_MS=0, DASH_BRANCH_SUITE=0 and DASH_GATE_HOLD_FILE; keep the folder outside .claude. (evidence: .claude/scripts/auto-pipeline.sh:83, .claude/settings.json:4-58, apps/dashboard/AGENTS.md:42)
6. In Steps 4 and 15, update the pushWait comments too, and add routes/project-runs.mjs to Affected files. (evidence: apps/dashboard/page/js/slot-wait.js:35, 50; apps/dashboard/routes/project-runs.mjs:332)
7. In Step 9, use another row text when only the origin copy has the PO question. (evidence: apps/dashboard/page/js/slot-wait.js:39-44 shows the reason as it is)

ADD THESE EDGE CASES:
- A pause that was there at the launch, hidden for one check by a Sprint and Base problem or a read error: accept the hold in Context, or keep the named pause reason while sprintPaused() is true.
- A rev-parse of origin/<base> with no exit code (a timeout) in Step 8 holds the plan; it does not count as "no ref".

Do not change anything the validation did not flag.
```
