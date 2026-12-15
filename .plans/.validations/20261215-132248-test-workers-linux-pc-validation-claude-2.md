**Validation round:** 2

## Plan validation: 20261215-132248-test-workers-linux-pc.md

**Verdict:** APPROVE WITH CHANGES

The round-1 fixes landed and agree with the code. One guide gap gives wrong test results on the PC (an nvm Node under systemd has no `npm` on its PATH). The rest are clarity and edge-case items.

### Round-1 fixes checked

- F1 (worker test helper): `worker()` at `apps/test-worker/test/worker.test.mjs:105-114` spreads `...over` into `makeWorker()`, so a `platform: 'darwin'` default fits there. `job()` (line 117) has no `os`, so with the default each old job test still runs on Linux. OK. See the concern below about line 300.
- F2 (no `git grep` in How to verify): How to verify now has only `check-slot.mjs` rows and one `grep -n`. All of them match `Bash(node .claude/scripts/check-slot.mjs *)` (`.claude/settings.json:38`) or `Bash(grep *)` (line 25), and no deny rule matches. The repo-marks unit test replaces the old check. Right now no file in the repo holds the mark as a full line (a `grep -rnE` for the regex found none), so after step 6 the "exactly 4 paths" test can pass, and it fails when a fifth mark appears. OK.
- F4 (`printf` overwrites `workers.json`): guide step 3 now says "first setup only" and "edit only that key". This matches `routes.mjs:129-133`: a missing token gets a new one. OK.
- F5 (OS recheck in `hand()`): the idea is right. `seen()` runs before `wait()` (`worker-port.mjs:69-71`), so `w.os` is the OS of the poll that gets the job. But `confirm()` needs its own change (see Non-blocking 1), and `wait()` hands only one waiting job (Edge cases).
- F6 (two-terminal check): with `CHECK_SLOT_BUDGET=1`, `suiteBudgetOf(1)` = 1 − min(2, 0) = 1 and `needOf(full)` = 1 (`check-slot.mjs:269-283`). So `full` holds the one core. The `one` ticket (need 1) then does not fit in `startHead()` (`check-slot.mjs:768`, used 1 and cores 1 > 0) and waits. Its first offer goes out at once (`nextOffer = 0`, line 1241) with `os: 'any'`. The message `part 1/1 sent to worker pc` matches `confirmStep()` (line 1278). Correct, with the limits listed in Edge cases.
- F9/F10: `normalizeOrigin()` lowercases only the host (`check-slot-remote.mjs:84`). `main()` logs `test worker ${o.name}: asks ${host} for work` (`worker.mjs:450`), so `--name pc` gives the line that the guide shows. OK.
- F11 (systemd ExecStart path): the absolute node path is right. But the unit still has no PATH for `npm`. See Blocking 1.
- F15 (roadmap line): `docs/roadmap.md:44` still says "Four plans … plans 2 to 4 are not written yet", and step 11 rewrites it. OK.

### Blocking issues

- [Edge cases / wrong results] The systemd unit of guide step 9 invites an nvm Node ("write the path it prints in place of `/usr/bin/node`; a Node of nvm is not on the PATH of a systemd unit"), but it sets no `Environment=PATH=`. The worker starts `check-slot.mjs` with `process.execPath` (`apps/test-worker/worker.mjs:344`), which works. But `check-slot.mjs` runs the suite command through `/bin/sh -c` (`check-slot.mjs:64`), and claude-config's command is `npm test` (`.claude/bootstrap.json:99`). The `test` script of `package.json:9` then calls `node`. Under systemd's default PATH, an nvm install has neither `npm` nor `node`. The part exits 127 and comes back as a failed test part (`endRemote()` uses the worker's exit code, `check-slot.mjs:1257`), not as a refusal. So the pipeline run sees a red suite that is not real. — Fix: in the unit text add `Environment=PATH=<the folder of command -v node>:/usr/local/bin:/usr/bin:/bin`, and tell the owner to take the folder from `command -v node`. Or say: "install Node from NodeSource (then `/usr/bin/node` and `/usr/bin/npm`); with nvm, add the Environment=PATH line". In the guide's last check, add one line: `systemctl show claude-test-worker -p Environment` names the folder of node.

### Non-blocking concerns

1. [Discrepancy / implementation detail] Step 4 changes only `hand()`, but says "`confirm()` of such a job gives null". With the code as it is today, `confirm()` (`book.mjs:145-150`) calls `hand(j)`. When `hand()` returns false, `confirm()` sets `j.state = 'waiting'` and returns `'waiting'`, so it writes over the `lost` that the new `hand()` just set. — Suggestion: in step 4 and in the Affected files line of `book.mjs`, say that `confirm()` returns null when `hand()` ended the job (`j.state === 'lost'` after the call). The route then answers 410, and the wrapper cancels and puts the part in the line (`confirmStep()`, `check-slot.mjs:1281-1284`).
2. [Consistency] Step 5 adds `platform` to `makeWorker()`, but the poll still sends `os=${process.platform}` (`worker.mjs:384`). If the implementer also uses `platform` in the poll (the natural choice: what the worker reports and what it checks should be the same value), the existing assert `c.calls.next[0].os === process.platform` (`worker.test.mjs:300`) fails on the Linux PC, because the helper passes `'darwin'`. — Suggestion: say which way is meant. Recommended: the poll uses `platform`, and line 300 expects the helper's platform (`'darwin'`).
3. [Estimates vs measurements] Context says `grep -rln "darwin\|process.platform" --include=*.test.mjs apps test` finds 12 files, with "the other 8". Today it finds 9 files: the 4 that get the mark, plus `worker.test.mjs`, `dashboard-app-build.test.mjs`, `routes-test-workers.test.mjs`, `book.test.mjs` and `worker-port.test.mjs`. — Suggestion: write 9 and 5. The conclusion (only 4 files get the mark) stays right. A wider grep for `plutil|launchctl|swiftc|osascript|xcrun` finds only comments and fake text outside those 4 files.
4. [Guide] Step 10 runs the check in a clone of claude-config, but guide step 2 turns on "the project". The offer route answers 204 when no project with `testWorkers: true` has that origin (`routes.mjs:182`). — Suggestion: say that the check needs `testWorkers: true` on claude-config's entry, or let the check use the owner's own project with one of its unmarked test files.
5. [Guide] The **The limits** bullet (`docs/plans-dashboard.md:234`) says "The worker is a hand-run command, not a service". After this plan, the guide has a systemd unit for Linux. — Suggestion: step 8 also changes that sentence ("on Linux, the guide's systemd unit starts it after a reboot; on a Mac it is a hand-run command").
6. [Edge case of the `one` rule] A test-runner option with its value in a separate argument (`--test-name-pattern apps`) has a value that does not start with `-`. So `macOnlyOf()` takes it as a path. That only errs on the safe side (`'darwin'`, for a folder or a glob character). `splitArgs()` (`check-slot.mjs:234`) counts such a value as a path only when it exists. — Suggestion: one sentence in Contracts so the implementer does not "fix" it the other way, plus a test case.

### Edge cases the plan should address

- `wait()` hands only the oldest waiting job of the worker (`book.mjs:119-120`). When the new `hand()` check ends that job as `lost` (OS change), a second waiting job (`os: 'any'`) of the same worker is not tried on this poll. It goes out only on the next poll, and this poll can stay open up to 50 s while `WAITING_MS` is 60 s. Let `wait()` try the next waiting job after one ended `lost`, and add a book test for it.
- The step 10 check of the guide fails when another test run uses the laptop's line at the same time. `startHead()` starts any waiting ticket with the budget of the process that calls it (`check-slot.mjs:726-772`). So a pipeline run or the dashboard's branch suite with budget 6 starts the `one` ticket locally, and the owner sees no "sent to worker" line. The guide should say: run the check while no other test run or pipeline run is active on the laptop.
- Terminal 1 runs the full suite inside `/tmp/tw-check`, and terminal 2 offers from the same clone. If a test writes a file that git does not ignore into the tree, `spillable()` finds changes (`check-slot-remote.mjs:103-104`), and the `one` run does not spill. Not verified (it needs a full run). A second clone for terminal 1 removes the risk.
- `markedFiles()` with a user git config `grep.fallbackToNoIndex=true` gives exit 0 or 1 outside a repo, not an error. In that case "not a git repo → null" does not hold. Pass `-c grep.fallbackToNoIndex=false`, or check the root with `rev-parse` first. This is a rare config: low risk.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (except the 12/8 count, Non-blocking 3)
- [x] Reference implementation mirrored, deviations justified (the `git grep` exit-code helper)
- [x] Breaking changes for changed symbols listed (consumer search done: `makeBook`/`offerOf`/`.offer(` only in `features/test-workers/`; `worker-port.test.mjs` polls with `os=darwin` and offers with no `os`, so it is not affected)
- [x] Wiring & registration matches the code (no new wiring; `check-slot.mjs` loads `check-slot-remote.mjs` with `import()` at line 1245)
- [x] Scope stays inside the goal; no open decision is taken silently (the parent's open decisions 39-40 match the plan's decisions)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no new endpoint; `os` 400 and 204 cases listed; token access unchanged)
- [x] Restart after dashboard changes respected (Open items)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected (example values only in the guide)
- [x] Global rules affect every project respected (template change active only with a valid `remote.json`)
- [x] Never stop processes by name respected (`systemctl stop`, Control-C)
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (no contract source)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`check-slot.mjs` rows and `grep -n`; no test runner outside the line; step 13 `.claude/` edits marked owner by hand)

```
Update the plan at .plans/20261215-132248-test-workers-linux-pc.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In guide step 9, make the systemd unit set a PATH that holds node and npm: add `Environment=PATH=<folder of command -v node>:/usr/local/bin:/usr/bin:/bin` to [Service] (or say "Node from NodeSource; with nvm add this line"). Without it an nvm Node runs check-slot.mjs, but `/bin/sh -c "npm test"` exits 127, and the part comes back as a failed test, not as a refusal. (evidence: apps/test-worker/worker.mjs:344, skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:64 and :1257, .claude/bootstrap.json:99, package.json:9)

SHOULD FIX:
1. In step 4 (and the Affected files line of book.mjs), say that confirm() returns null when hand() ended the job as lost. Today confirm() sets 'waiting' after a false hand() and would write over the lost state. (evidence: apps/dashboard/features/test-workers/book.mjs:145-150)
2. In step 5, say whether the /worker/next poll sends `platform` or `process.platform`. Recommended: `platform`, and update the assert at apps/test-worker/test/worker.test.mjs:300 to the helper's platform. (evidence: apps/test-worker/worker.mjs:384, apps/test-worker/test/worker.test.mjs:300)
3. In Context, correct the grep count: 9 files, 4 marked plus 5 others (not 12 and 8). (evidence: grep -rln output today)
4. In guide step 10, say that the check needs `testWorkers: true` on claude-config's registry entry (or use the owner's project and one of its unmarked test files). (evidence: apps/dashboard/features/test-workers/routes.mjs:182)
5. In step 8, also change "The worker is a hand-run command, not a service" in The limits bullet, because the guide now has a systemd unit for Linux. (evidence: docs/plans-dashboard.md:234)
6. In Contracts, say that a value of an option given as a separate argument (for example `--test-name-pattern apps`) counts as a path for the `one` rule (the safe side), and add a test case for it.

ADD THESE EDGE CASES:
- wait() tries the next waiting job of the worker when hand() ended the oldest one as lost (OS change); add a book test for it.
- Guide step 10: run the check only while no other test run or pipeline run uses the laptop's test line (another process with a bigger budget starts the waiting `one` ticket locally).
- Guide step 10: hold the line from a second clone, so files that the full suite writes cannot make the `one` run's tree look changed.
- markedFiles(): a git config grep.fallbackToNoIndex=true outside a repo gives exit 0 or 1, not an error; pass `-c grep.fallbackToNoIndex=false` or check rev-parse first.

Do not change anything the validation did not flag.
```
