**Validation round:** 1

## Plan validation: 20261215-132248-test-workers-linux-pc.md

**Verdict:** APPROVE WITH CHANGES

TLDR: The design is sound and almost every named symbol exists as stated. Three blocking gaps: (1) the existing worker tests send jobs with no `os`, so with the new check they fail on the Linux PC, and the plan sends exactly that unmarked file to the PC; (2) `git grep` (How to verify and step 6) has no allow rule for a headless run; (3) about 50 test cases skip when `jq` is missing, and Ubuntu Server has no `jq` by default, so a spill to the PC gives a green run that hides failures. That is the same problem the mark is meant to stop. The guide's two-terminal check will probably not show a spill, because `book.test.mjs` ends in about a second.

### Blocking issues

- [Breaking changes / Tests] The existing `worker.test.mjs` jobs have no `os`, and the plan's new check refuses them on Linux. Evidence: `apps/test-worker/test/worker.test.mjs:117` (`const job = (sha, over = {}) => ({ id, origin, sha, suite: 'full', part: 1, parts: 1, args: [], ...over })`, with no `os`) and `:105-112` (the `worker()` helper passes no `platform`). Plan step 5 (plan line 117): `if (job.os !== 'any' && process.platform !== 'darwin')`, with `platform` default `process.platform`. `worker.test.mjs` has no mark, so after this plan `one apps/test-worker/test/worker.test.mjs` goes to the PC as `os: 'any'`. There, every job test after the origin and args checks (`:119-151`, `:176-199` and later) gets `refused: 'needs macos'` and fails. Why it breaks: the first real spill of this file to the PC is red. Step 4 updates only `book.test.mjs` and `routes-test-workers.test.mjs`, and Breaking changes does not list this consumer. Fix: in step 5 (and Breaking changes), make the test helper `worker()` pass `platform: 'darwin'` by default (or make `job()` set `os: 'any'`). Then the existing tests keep checking what they checked, on any OS. Add a test that runs the helper with no `platform` override on a non-darwin value only through the new cases.
- [Commands / headless allow rule] `git grep` has no allow rule. Evidence: How to verify (plan line 178) and step 6 (plan line 118) run `git grep -n -E ...`. `.claude/settings.json:7-21` allows only specific git verbs (`git status*`, `git diff*`, `git log*`, `git show*`, `git ls-files*`, ...); there is no `git grep*`. `RUN_EXTRA_ALLOW` (`.claude/scripts/auto-pipeline.sh:81`) and the fixed run rules (`auto-pipeline.sh:456-462`: `git add*`, `git commit*`, `git restore*`, `git mv*`, `git rev-parse*`, `git hash-object*`) have none either. Why it breaks: the run stops as BLOCKED at step 6 or at the verify. Fix: use `grep -rnE '^[[:space:]]*(//|#)[[:space:]]*test-worker:[[:space:]]*macos-only[[:space:]]*$' apps test scripts skills` (`Bash(grep *)` at `.claude/settings.json:25`), and say what output passes: exactly the 4 test files, each at a line of 10 or less.
- [Edge case / hidden failures on Linux] Many tests skip when `jq` is missing, and the guide does not install it on the PC. Evidence: `test/bootstrap-project-helpers.mjs:57` (`NO_JQ = HAS_JQ ? false : 'jq is not on PATH ...'`), `test/big-file-guard.test.mjs:22` and `test/compact-hooks.test.mjs:22`. About 50 cases use `{ skip: NO_JQ }`, for example `test/bootstrap-project-run-rules.test.mjs:20`, `test/bootstrap-project-chain.test.mjs:16` and `test/ship-script.test.mjs:37`. Guide outline item 1 (plan line 132) installs only git and Node on Ubuntu. Ubuntu Server has no `jq` by default. Why it breaks: a `one` run of such a file (unmarked, so `os: 'any'`) is green on the PC with its tests skipped. That hides a failure, which is the problem the plan names in Context (plan line 34). Fix: in guide item 1, install `jq` too (`sudo apt install git jq`), and say that a test that skips on a missing tool must have that tool on every worker. Also add the rule to the Mac-only mark bullet: "a test that skips or fails only on Linux gets the mark".

### Non-blocking concerns

- [Guide / check that a part was sent] The two-terminal check will probably not show a spill. Evidence: guide outline item 10 (plan line 141). `book.test.mjs` is a pure fake-clock test and ends in about a second. With `CHECK_SLOT_BUDGET=1` (honoured by `budgetOf()`, `check-slot.mjs:252-261`; `need` for `one` with 1 path is 1, `:278-279`), the first run takes the only core at once. The second run offers only while its ticket waits (`spillStep()`, `:1312-1339`). After the first run ends, `withdraw()` fails and the part runs locally. Suggestion: make the first terminal hold the core for longer (a slow unmarked test file), or use one deterministic command. For example, a `one` run of 21 or more unmarked files with `CHECK_SLOT_BUDGET=1`: `splitArgs()` (`check-slot.mjs:238-243`, `MAX_PATHS = 20` at `:138`) makes 2 parts, part 1 runs here, and part 2 waits and is offered.
- [Guide / origin match] The worker and the clone must use the origin URL in its exact form. `normalizeOrigin()` makes only the host lowercase (`check-slot-remote.mjs:83-84`). `projectHas()` compares the clone's origin with the origin of the registered checkout (`routes.mjs:169-175`), and the worker compares it with `--repo` (`worker.mjs:301`). If the owner types `orangegoran` and the checkout has `orangeGoran`, the dashboard answers 204 and gives no reason. Suggestion: tell the owner to copy the URL from `git remote get-url origin` of the laptop checkout (and to change `git@github.com:` to `https://github.com/`).
- [Guide / worker name] Guide item 7 says the worker prints `test worker pc: ...`, but the name is the host name by default (`worker.mjs:86`, `:106`). Suggestion: add `--name pc` to the command and to the systemd `ExecStart`, or say that the name is the host name.
- [Guide / systemd PATH] `ExecStart=/usr/bin/env node` finds Node only on the systemd PATH (`/usr/bin`, `/usr/local/bin`, ...). A Node from nvm is not found, and the unit restarts every 10 s. Suggestion: one line, "`command -v node` must give `/usr/bin/node` or `/usr/local/bin/node`; else put its full path in `ExecStart`".
- [Guide / workers.json] The `printf ... > workers.json` command replaces an existing file and its token. Suggestion: say "on a first setup; when the file exists, add only `bind`".
- [Steps / step 6 check vs docs] Steps 8–10 may add the mark line alone in a fenced block of `docs/plans-dashboard.md` or `contracts.md`. The match check of step 6 and How to verify then shows more than 4 files: those lines are after line 10, so they are not marked, but the "exactly these 4 files" rule fails. Suggestion: write the mark in docs only inline (in backticks inside a sentence), or check only matches at a line of 10 or less.
- [Contracts / git grep output] `markedFiles()` parses `path:line:text`. A path with `:`, or a path with non-ASCII characters (quoted when `core.quotePath` is on), parses wrong. A user `color.grep=always` setting adds colour codes to the output. Suggestion: `git grep -z --no-color -n -I --untracked -E ...`, and parse NUL-separated fields.
- [Context / measurement] Context (plan line 34) says the 4 files were "found with" `grep -rln "darwin\|process.platform"`. That command lists 9 files (also `worker.test.mjs`, `dashboard-app-build.test.mjs` and the 3 test-workers tests). Suggestion: say that the 4 files are those of the 9 that skip or return early on another OS, and name why the other 5 are not marked (for example, `dashboard-app-build.test.mjs:191` only reads source text).
- [Docs] `docs/roadmap.md:44` still says "Four plans; ... plans 2 to 4 are not written yet", but the parent has 5 plans and plans 2–5 are written. Suggestion: step 11 rewrites the whole sentence, not only the plan 3 status.
- [Contracts] `maxBuffer` of the new `execFile` in `markedFiles()` is not named. The default is 1 MB. Suggestion: use the same 4 MB as the `git` helper (`check-slot-remote.mjs:56`). A buffer overflow is an error, so the rule already falls back to `'darwin'`, which is safe.

### Edge cases the plan should address

- A Linux worker without a tool that a test needs (`jq` today; later others) gives a green run with skipped tests. The guide should name the tools for the PC.
- `one` with an option value as a separate argument (`--test-name-pattern foo`): `foo` counts as a path. It is not marked, so the result is `'any'`. This is correct, but add one test so that the rule stays.
- A glob-only `one` run never reaches the spill: `splitArgs()` treats a pattern that is not a file as an option and gives "one: give at least one test file" (`check-slot.mjs:234-237`). With more than 20 paths, the glob goes into every part (`:242`), so each part is `'darwin'`. This is fine; the doc bullet can say it.
- A `darwin` part with only Linux workers polling gets 204 every 5 s for the whole wait (plan 1 gap rule). The cost is low, but plan 5's `match()` must use the same `fits()` rule, as Context says.
- A worker that changes its OS between polls (tested in the plan): keep it.
- Unmarked tests that fail on Linux for another reason (BSD vs GNU tools in shell tests) give a red run, not a hidden failure. The first runs on the PC will show them. The guide's "a test that fails only on Linux gets the mark" covers this.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (`offer()`, `payload()`, `seen()` in `book.mjs:70-73`, `:101-139`; `offerOf()` in `routes.mjs:84-97`; `runJob()`, `REFUSED`, `makeWorker()` in `worker.mjs:31-34`, `:204-367`; `spillable()`, `argsAllowed()` in `check-slot-remote.mjs`; `spillStep()`, `spillNow()` in `check-slot.mjs:1249`, `:1287-1346`; `.claude/scripts/check-slot-remote.mjs` is not present, as stated)
- [x] Reference implementation mirrored, deviations justified (its own exit-code check for `git grep` exit 1)
- [ ] Breaking changes for changed symbols listed (consumer search done): `worker.test.mjs` jobs with no `os` are missing
- [x] Wiring & registration matches the code (no new wiring; `check-slot.mjs:1245` imports the remote module)
- [x] Scope stays inside the goal; no open decision is taken silently (the suite split and launchd stay open, as the parent says)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no new endpoint; the 400 for a bad `os` is tested)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected (made-up names and addresses)
- [x] Global rules affect every project respected (the template code runs only inside the spill)
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected: the tests exist, but the existing worker tests break on Linux
- [x] Docs: current state only respected
- [x] Contracts respected (no shared contract source)
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run: `git grep` has no allow rule

```
Update the plan at .plans/20261215-132248-test-workers-linux-pc.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In step 5 and in Breaking changes, make the test helper worker() of apps/test-worker/test/worker.test.mjs pass platform: 'darwin' by default (or make job() set os: 'any'). Its jobs have no os, so after the new check every existing job test is refused with 'needs macos' on Linux, and this unmarked file is sent to the PC. (evidence: apps/test-worker/test/worker.test.mjs:105-117; plan step 5)
2. Replace git grep in step 6 and in How to verify with a grep command that has an allow rule, for example: grep -rnE '^[[:space:]]*(//|#)[[:space:]]*test-worker:[[:space:]]*macos-only[[:space:]]*$' apps test scripts skills. Say that it passes when exactly the 4 test files match, each at line 10 or less. (evidence: .claude/settings.json:7-25 has no git grep rule; .claude/scripts/auto-pipeline.sh:81 and :456-462 have none)
3. In guide item 1, install jq on the Linux worker (sudo apt install git jq). Say that a tool which a test skips without must be on every worker, and add to the mark bullet: a test that skips or fails only on Linux gets the mark. (evidence: test/bootstrap-project-helpers.mjs:57, test/big-file-guard.test.mjs:22, test/compact-hooks.test.mjs:22, about 50 { skip: NO_JQ } cases)

SHOULD FIX:
1. Make the guide's "check that a part was sent" reliable. book.test.mjs ends in about a second, so the second terminal rarely spills. Use a slow unmarked file in the first terminal, or one `one` run of 21+ unmarked files with CHECK_SLOT_BUDGET=1, so that part 2 waits and is offered. (evidence: check-slot.mjs:138, :238-243, :1312-1339)
2. In the guide, tell the owner to copy the origin URL exactly from `git remote get-url origin` of the laptop checkout (in the https form) for --repo and for the check clone. The path part is compared with its case. (evidence: check-slot-remote.mjs:83-84; routes.mjs:169-175; worker.mjs:301)
3. Add --name pc to the worker command and to the systemd ExecStart, or say that the name is the host name. (evidence: worker.mjs:86, :106)
4. Add a line to the systemd part: `command -v node` must give /usr/bin/node or /usr/local/bin/node, else put the full path in ExecStart.
5. Say that the printf of workers.json is for a first setup only (it replaces the token).
6. Write the mark in the docs only inline (in backticks inside a sentence), so that the mark check of step 6 and How to verify lists only the 4 test files.
7. In markedFiles(), run git grep with -z and --no-color, and give execFile a maxBuffer of 4 MB. (evidence: check-slot-remote.mjs:56)
8. In Context, say that the grep lists 9 files and why only 4 of them get the mark. (evidence: apps/dashboard/test/dashboard-app-build.test.mjs:191)
9. In step 11, rewrite the whole Test workers line of docs/roadmap.md (5 plans, plans 2 to 5 written). (evidence: docs/roadmap.md:44)

ADD THESE EDGE CASES:
- A `one` run with an option value as its own argument (--test-name-pattern foo) gives 'any' (unit test).
- A Linux worker without a tool that a test needs gives a green run with skipped tests (guide prerequisite).
- A darwin part with only Linux workers polling: 204 every 5 s while it waits; plan 5's match() must use fits().

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.
