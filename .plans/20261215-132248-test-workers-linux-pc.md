# Plan: test workers 3 — the PC on Linux and the Mac-only mark

- **Base**: main
- **Parent**: `.plans/20261213-231135-test-workers-parent.md`
- **Tickets**: #297
- **Sprint**: test-workers
- **Lane**: full (off: pipeline.fastLane is not set)

## Goal

Plan 3 of the parent plan. The PC (Ubuntu Server) becomes a second test worker, and a test part that needs macOS goes only to a Mac. Three parts:

1. **The Mac-only mark.** A test file that needs macOS has the line `// test-worker: macos-only` (or `# test-worker: macos-only`) in its first 10 lines. The wrapper (template `check-slot-remote.mjs`, new `macOnlyOf()`) finds the marked files with one `git grep`, and sends `os: 'darwin'` or `os: 'any'` in each offer.
2. **The OS filter in the coordinator.** `offerOf()` of `features/test-workers/routes.mjs` takes `os` (`'darwin'` or `'any'`; a missing `os`, from a wrapper of plan 1, counts as `'darwin'`). `offer()` of `book.mjs` gives a `darwin` part only to a worker whose last poll said `os=darwin`. The worker refuses a `darwin` job on another OS (`needs macos`), as a second check.
3. **The guide.** `docs/plans-dashboard.md` "Test workers" gets the part "Add a test worker computer": paste-ready steps from the registry key to a check that a part was sent, for a Mac and for the Linux PC.

The worker already reports its OS (`process.platform` in the `/worker/next` poll) and already has `--budget` (plan 1). This plan keeps both.

Example (made-up values: the laptop `laptop` at `100.64.0.10`, the Mac mini `mini`, the PC `pc` at `100.64.0.30`, budget 6 each):

1. The PC polls `GET /worker/next?name=pc&budget=6&os=linux`; the Mac mini polls with `os=darwin`. Both wait.
2. A pipeline run starts `check-slot.mjs one apps/dashboard/test/restart.test.mjs` on a clean commit of `main`. The line is full, so the part waits.
3. The wrapper runs `git grep` once: `apps/dashboard/test/restart.test.mjs` has the mark in line 1. So the offer has `os: 'darwin'`.
4. The coordinator skips `pc` (its OS is `linux`) and reserves `mini`. The wrapper prints `[check-slot] part 1/1 sent to worker mini`.
5. A second run `check-slot.mjs one apps/dashboard/features/test-workers/book.test.mjs` waits too. The file has no mark, so the offer has `os: 'any'`. `mini` has no free cores, so the coordinator reserves `pc`. The PC runs the part and sends the result back.
6. The branch suite `check-slot.mjs full` of claude-config waits. The repo has marked files, and a suite part runs every file, so the offer has `os: 'darwin'`: only `mini` can take it.

## Context

- Parent plan sections: Goal, Owner decisions (spillover for every run, pull workers, 1A, 2A, 3A), Machines (the PC: Ubuntu Server, budget 6 by hand), Plans item 3, Open decisions (the Mac-only mark and the shard cut; the worker as a service).
- Decisions taken for this plan: see `## Decisions taken for the owner` (the mark in the file, the suite rule, the old-wrapper default, the guide's systemd unit).
- Open decisions this plan does not take: a suite part with Mac-only files that runs on Linux while the marked files run on a Mac (a split of the part; see Decisions); the worker as a launchd service on the Mac mini; the cloud move.
- Plan 1 is merged ([PR #309](https://github.com/orangeGoran/claude-config/pull/309)). Its code, read for this plan: `makeBook()` of `features/test-workers/book.mjs` (`seen(name, { budget, os })` keeps `os`; `offer(spec)` picks the worker with a live poll and the most free cores; `payload()` gives `{ id, origin, sha, suite, part, parts, args }`), `offerOf()` and the `POST /api/workers/offer` route of `features/test-workers/routes.mjs`, `startWorkerPort()` of `worker-port.mjs` (reads `os` from the query, at most 40 characters), `makeWorker()` and `runJob()` of `apps/test-worker/worker.mjs` (polls with `os=${process.platform}`; `REFUSED`; `--budget` writes `budget.json` of the worker's pool), and the spill in `main()` of the template `check-slot.mjs` (`spillStep()` builds the offer body; `spillNow()` calls `spillable()` once per run).
- Today the Mac-only tests of claude-config skip themselves on Linux: `apps/plans-mac/test/build.test.mjs` (`IS_MAC`, `canCompile`), `apps/dashboard/test/restart.test.mjs` (`skip: process.platform !== 'darwin'`), `test/setup-paths.test.mjs` (`isMac`) and `apps/scout/test/scout.test.mjs` (returns early before `plutil`), found with `grep -rln "darwin\|process.platform" --include=*.test.mjs apps test` (9 files on 2026-12-15). The other 5 files of that list name `darwin` only in a fixture, an assert on source text or a fake poll (for example `os=darwin` in the test-workers tests, `process.platform !== 'darwin'` inside a regex in `dashboard-app-build.test.mjs`), and run the same on Linux, so they get no mark. A run on Linux is green with these tests skipped, so a spill to the PC would hide a Mac failure. The mark stops that.
- The rendered `.claude/scripts/check-slot.mjs` of claude-config has no spill yet: `.claude/scripts/check-slot-remote.mjs` does not exist (`ls .claude/scripts/`), and AGENTS.md has no row for the worker command (plan 1 step 15, owner by hand, is still open). A worker refuses such a commit with `old wrapper`. Step 13 of this plan (owner, by hand) does the upgrade for plan 1 and this plan together; the guide names it as its first step.
- Old data: none. The mark is a new line in test files; `os` is a new offer key; an offer with no `os` is handled (Contracts).
- Parallel plans: plan 2 (`.plans/20261214-145213-test-workers-uncommitted-changes.md`), plan 4 (`.plans/20261214-145138-test-workers-shipyard-view.md`) and plan 5 (`.plans/20261215-124858-test-workers-offer-queue.md`) change `offer()` of `book.mjs`, `offerOf()`, `spillStep()` and `runJob()` too. The plan that merges second runs `/merge-parent`; the OS filter of this plan is one condition in the worker pick, and it stays next to the patch caps (plan 2), the off switch (plan 4) and the queue match (plan 5: its `match()` must apply the same `fits()` rule). `macOnlyOf()` uses `git grep --untracked`, so it also sees a new marked file of a run with changes (plan 2).

## Hard rules

- **Restart after dashboard changes.** The plan changes `features/test-workers/book.mjs` and `routes.mjs`. The run is in a worktree, so the report lists `npm run restart` under Open items.
- **No npm dependencies.** Node built-ins and git only.
- **Public repo: no private data.** The guide and the tests use made-up values: `laptop`, `mini`, `pc`, `100.64.0.10`, `100.64.0.20`, `100.64.0.30`, `https://github.com/example/claude-config.git`, the user `<user>`, a token `sk-test-0000`. No real host, address, user name or token.
- **Global rules affect every project.** The template `check-slot-remote.mjs` and `check-slot.mjs` reach every project at its next upgrade. The new code runs only inside the spill (a valid `remote.json`), so a project with no test workers behaves as today. No change to the root CLAUDE.md or a global skill text.
- **Never stop processes by name.** Tests use `server.close()` and the PIDs of their children. The guide stops the worker with `systemctl stop` of its unit or Control-C, never with `pkill`.
- **Tests for logic changes.** Unit tests for `macOnlyOf()`, the `os` key of the offer, the OS filter of the book, the worker refusal and the wrapper (Tests).
- **Docs: current state only.** `docs/plans-dashboard.md` "Test workers" gets the mark rule and the guide; `skills/bootstrap-project/references/contracts.md` "Test line" gets the mark and the `os` key; ASD-STE100, one line per paragraph.

## Endpoint access

| Endpoint | Method | Access |
| --- | --- | --- |
| `/api/workers/offer` | POST | Unchanged: main dashboard port, loopback only and the cross-site check of `server.mjs`. The body gets the optional key `os`. |
| `/worker/next` | GET | Unchanged: worker port, `Authorization: Bearer <token>`. The job in the answer gets the key `os`. |

## Contracts

- The mark: a line that is exactly `// test-worker: macos-only` or `# test-worker: macos-only` (spaces before and after are allowed), in the first 10 lines of a file that git tracks or that is untracked and not ignored. The regex of `git grep -E`: `^[[:space:]]*(//|#)[[:space:]]*test-worker:[[:space:]]*macos-only[[:space:]]*$`. Exported as `MAC_ONLY_RE` (a JS RegExp of the same rule) and `MAC_ONLY_LINES` (10) from `check-slot-remote.mjs`.
- The offer body gets `os`: `'darwin'` or `'any'`. `offerOf()`: a missing `os` → `'darwin'` (a wrapper of plan 1 does not know the mark, so its part may need a Mac); any other value → 400.
- The job of `/worker/next` gets `os` (`'darwin'` or `'any'`).
- The book checks the OS at the reservation and again when it hands a job to a poll. A `darwin` job whose worker now polls with another OS ends as `lost` (the job answer of plan 1), and the wrapper runs the part in its line again.
- The worker refusal reason `needs macos` (`REFUSED.os`): a job with `os: 'darwin'` on a worker whose `process.platform` is not `darwin`. The wrapper prints it as every refusal and runs the part locally.
- The rule of the wrapper (`macOnlyOf(root, suite, args)` → `'darwin'` or `'any'`):
  - No marked file in the repo → `'any'`.
  - `full` or `e2e` (with or without a filter) → `'darwin'` when the repo has a marked file: a suite part runs files that are known only after the cut.
  - `one` → `'darwin'` when a path argument of the part (relative to the root, with a test selector `::<name>` or `:<line>` cut off) is a marked file, or is a folder that holds a marked file, or holds a glob character (`*`, `?`, `[`); else `'any'`. Option arguments (they start with `-`) do not count. The value of an option given as its own argument (`--test-name-pattern apps`) counts as a path: that errs on the safe side (`'darwin'` when it names a folder with a marked file).
  - A `git grep` error (any exit code other than 0 and 1) → `'darwin'` (the safe side).
- Consumers: `features/test-workers/routes.mjs` and `apps/test-worker/worker.mjs` import the template `check-slot-remote.mjs` already (`argsAllowed`, `normalizeOrigin`); no new importer.

## Reference implementation

- Closest existing pattern: plan 1's checks on the same path. `spillable()` and `argsAllowed()` in the template `check-slot-remote.mjs` (a git call with `execFile` and a 5 s timeout; the `<path>::<name>` / `<path>:<line>` cut; relative paths against the root); `offerOf()` in `features/test-workers/routes.mjs` (one check per key, null → 400); the free-core pick in `offer()` of `book.mjs`; the `REFUSED` checks before the clone in `runJob()` of `apps/test-worker/worker.mjs`.
- Files read end to end: `apps/dashboard/features/test-workers/book.mjs`, `apps/dashboard/features/test-workers/routes.mjs`, `apps/test-worker/worker.mjs`, `skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot-remote.mjs`, `main()` and `spillStep()` of the template `check-slot.mjs`, the "Test workers" part of `docs/plans-dashboard.md`.
- Mirror:
  - `spillable(root, suite, args)` → `macOnlyOf(root, suite, args)` (the same path cut and root rule; one git call).
  - The `argsAllowed()` check in `offerOf()` → the `os` check in `offerOf()`.
  - The free-core condition in `offer()` → one `fits(w, spec)` helper with the free-core and the OS condition.
  - `if (!argsAllowed(job.args ?? [])) { await finish({ refused: REFUSED.args }); return; }` in `runJob()` → the same line for `REFUSED.os`, before the clone.
- Deviations:
  - `macOnlyOf()` runs `git grep` with its own exit-code check (exit 1 = no match), not the shared `git` helper of the file, which gives null on every non-zero exit — a missing match must not count as an error.

## Affected files

- `skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot-remote.mjs` — modified: MAC_ONLY_RE, MAC_ONLY_LINES, markedFiles(), macOnlyOf(); header comment.
- `skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs` — modified: spillStep() sends os in the offer; header comment.
- `apps/dashboard/features/test-workers/routes.mjs` — modified: offerOf() checks and keeps os.
- `apps/dashboard/features/test-workers/book.mjs` — modified: osFits() and fits() in offer(); the OS check again in hand(); confirm() keeps a lost job lost; wait() tries every waiting job; payload() gives os; doc comment.
- `apps/test-worker/worker.mjs` — modified: REFUSED.os and the check in runJob(); header comment.
- `apps/dashboard/features/test-workers/book.test.mjs` — modified: the OS filter cases.
- `apps/dashboard/features/test-workers/routes-test-workers.test.mjs` — modified: the os key of offerOf() and the route.
- `apps/test-worker/test/worker.test.mjs` — modified: the needs macos refusal.
- `test/check-slot-remote.test.mjs` — modified: macOnlyOf() and the os key of the offer.
- `apps/plans-mac/test/build.test.mjs` — modified: the mark line.
- `apps/dashboard/test/restart.test.mjs` — modified: the mark line.
- `test/setup-paths.test.mjs` — modified: the mark line.
- `apps/scout/test/scout.test.mjs` — modified: the mark line.
- `docs/plans-dashboard.md` — modified: "Test workers": the mark rule, the OS filter, the refusal, and the new part "Add a test worker computer".
- `skills/bootstrap-project/references/contracts.md` — modified: "Test line": the mark, the os key, the needs macos refusal.
- `docs/roadmap.md` — modified: the Test workers line says plan 3 is built.
- `changelog.d/20261215-test-workers-linux-pc.yaml` — new: the release note.

## Wiring & registration

No new wiring — no model, module, route, queue or cross-module provider. `macOnlyOf()` is a new export of a file that `check-slot.mjs` loads already with `import()`; the routes, the book and the worker keep their imports.

## Breaking changes

- `offerOf()` gives one more key (`os`); its only caller is the offer route. `book.offer(spec)` reads `spec.os`; a spec with no `os` (a test of plan 1) counts as `'darwin'` in the book too, so an old test that offers to a `darwin` worker keeps passing, and one that offers to a worker with `os: ''` gets null (step 4 updates such tests).
- A wrapper of plan 1 (no `os`) now spills only to Mac workers. Intended (Contracts).
- A worker of plan 1 (no `needs macos` check) gets only jobs that the new coordinator filtered by its `os`, at the reservation and again at the handoff (`hand()`). No change needed.
- `makeWorker()` gets the option `platform`; its callers are `main()` of `worker.mjs` (default) and `worker.test.mjs` (the `worker()` helper passes `'darwin'`, step 5).

## Steps

1. In the template `check-slot-remote.mjs`: add `MAC_ONLY_RE`, `MAC_ONLY_LINES = 10` and `markedFiles(root)`: run `git grep -z -n -I --no-color --untracked -E <the regex of Contracts>` in `root` with `execFile`, a 5 s timeout, a 4 MB `maxBuffer` and `GIT_TERMINAL_PROMPT=0` (`-z` puts a NUL after the path and after the line number, so a path with `:` splits right); exit 0 → the set of paths (relative to the root, `/` separators) whose match has a line number of at most `MAC_ONLY_LINES`; exit 1 → an empty set; any other error → null. Add `macOnlyOf(root, suite, args = [])` by the rule of Contracts (null from `markedFiles()` → `'darwin'`; a folder argument matches a marked path that starts with `<folder>/`; `.` and `./` match every marked path). Doc comments in ASD-STE100. Update the header comment (the mark).
2. In `main()` of the template `check-slot.mjs`, in `spillStep()`: compute the OS of the run once, after the first `spillNow()` gives a spill (`os` for `full`/`e2e`; for `one` per part from `p.args`, kept on the part as `p.os`), and add `os` to the body of `offerPart()`. Update the header comment of the test-worker part (the mark and `os`).
3. In `features/test-workers/routes.mjs` `offerOf()`: read `os`; `undefined` → `'darwin'`; `'darwin'` or `'any'` → keep it; else null. Return it in the spec. Update the doc comment of `offerOf()`.
4. In `features/test-workers/book.mjs`: add `osFits(w, spec)` (`spec.os === 'any'`, or `w.os === 'darwin'`; a spec with no `os` counts as `'darwin'`) and `fits(w, spec)` (the live poll, the free cores ≥ min(need, budget), and `osFits()`), and use `fits()` in `offer()`; `payload()` gives `os` (`spec.os ?? 'darwin'`). In `hand(j)`: when `osFits(w, j.spec)` is false (the worker polled again under the same name with another OS after the reservation), end the job as `lost` (the wrapper reads `lost` and puts the part in its line again, the plan-1 path; the job no longer holds cores), keep the poll for the next job, and give false. Change `confirm()`: after a false `hand()` of a reserved job, give null when the job state is now `lost` (today it sets `waiting` for every false `hand()`, which would bring the lost job back and keep its cores); only a job that is still `reserved` becomes `waiting`. The wrapper gets 410 and puts the part in its line again. Change `wait()`: it tries the waiting jobs of the worker oldest first until one is handed (today it tries only the oldest), so a fitting job is not held back by one that ended `lost`. `seen()` runs before `wait()` in `worker-port.mjs`, so `w.os` is the OS of the poll that gets the job. Update the doc comment of `makeBook()` (`offer()` and the job shape). Update each existing test of `book.test.mjs` and `routes-test-workers.test.mjs` whose fake worker polls with no `os` or another `os` than `darwin` and expects a reservation: give its offer `os: 'any'`, so the test still checks what it checked before.
5. In `apps/test-worker/worker.mjs`: add `os: 'needs macos'` to `REFUSED`, and in `runJob()`, next to the `argsAllowed()` check and before the clone: `if (job.os !== 'any' && platform !== 'darwin') { await finish({ refused: REFUSED.os }); return; }` (a job with no `os`, from a coordinator of plan 1, needs a Mac too). `platform` is a new option of `makeWorker()` (default `process.platform`), so the tests run the same branch as production. It is used only by this check: the `/worker/next` poll keeps sending `os=${process.platform}` (the assert of the poll query in `worker.test.mjs` stays as it is). The `worker()` helper of `apps/test-worker/test/worker.test.mjs` passes `platform: 'darwin'` by default, so its job tests (jobs with no `os`) still run on the Linux PC; the new refusal tests pass `platform: 'linux'`. Update the header comment.
6. Add the mark as the first line after the existing header comment (within the first 10 lines) of `apps/plans-mac/test/build.test.mjs`, `apps/dashboard/test/restart.test.mjs`, `test/setup-paths.test.mjs` and `apps/scout/test/scout.test.mjs`: `// test-worker: macos-only`. A unit test (Tests: "the repo's own marks") proves that `markedFiles()` of the repo root gives exactly these 4 paths. No other file holds the mark as a full line: the docs write it only inline in backticks, and a test fixture builds it with `'\n'` in a one-line string, never as a line of a multi-line template literal.
7. Write the tests of the Tests section. Run each file with the "Test (one file)" row.
8. Docs, `docs/plans-dashboard.md` "Test workers": add a **The Mac-only mark** bullet (the mark line, the first 10 lines, the suite rule, the `one` rule, `needs macos`, "a test that needs macOS (a macOS tool such as `plutil`, `launchctl` or `swiftc`, or a skip on another OS) gets the mark", and "a test that skips because a tool is missing on the worker (for example `jq`) needs that tool on the worker, not the mark"); the mark in the docs is written only inline, in backticks; add `os` to the example poll text where it shows; change the **The limits** bullet (a suite of a repo with a marked file runs only on Macs; the worker is a hand-run command on macOS, and a systemd unit on Linux by the guide below). In **The refusals**, add `a job that needs macOS on a worker of another OS`.
9. Docs, the same section: add the part `#### Add a test worker computer` after the bullets, by the guide outline below. Every command is in its own fenced block, paste-ready, with the made-up values of Hard rules as the only parts to change, and each such part named in the line before the block.
10. In `skills/bootstrap-project/references/contracts.md` "Test line": the mark, the `os` key of the offer and the job (a missing `os` counts as `darwin`), the refusal `needs macos`.
11. In `docs/roadmap.md`: rewrite the whole Test workers line (it says "Four plans" and "plans 2 to 4 are not written yet"): five plans; plan 1 and plan 3 (the Linux PC and the Mac-only mark) are built; plans 2, 4 and 5 with the state that the parent plan gives them at that time (written, or built when their plan file is in `.plans/done/`). The parent plan already names this plan and its decisions.
12. Add the release note with `/changelog-entry` (`changelog.d/20261215-test-workers-linux-pc.yaml`).
13. (owner, by hand, on the PR branch before the merge) Run `/bootstrap-project --upgrade` so `.claude/scripts/check-slot.mjs` and `.claude/scripts/check-slot-remote.mjs` carry plan 1 and this plan; add the Layout row `apps/test-worker/` and the Commands row "Run a test worker by hand" (`node apps/test-worker/worker.mjs --url <url> --token-file <file> --repo <origin>`, no `run: true`) to `.claude/bootstrap.json` before the upgrade (open from plan 1 step 15). The run report lists this step under Open items.
14. (owner, by hand, after the merge) Follow "Add a test worker computer" for the PC.

### The guide outline (step 9)

`#### Add a test worker computer`, in this order. One line of plain text before each block says what it does and which values to change.

1. **Before you start.** The project's `.claude/scripts/check-slot-remote.mjs` is on `main` (else every worker refuses with `old wrapper`: run `/bootstrap-project --upgrade` first). Tailscale runs on the laptop and on the worker. The worker has Node 20.11+, git and jq (Ubuntu: `sudo apt install git jq` and Node from the NodeSource or the official Node packages). Without jq, the tests that need it skip and look green on the worker.
2. **Turn on the project (laptop).** Set `"testWorkers": true` on the project's entry in `~/.claude/pipeline-projects.json` (a JSON example of one entry with `name`, `root` and `testWorkers`).
3. **Turn on the worker port (laptop).** `tailscale ip -4` gives the laptop's address. First setup only (no `workers.json` yet): `printf '{"bind": "100.64.0.10"}\n' > ~/.claude/pipeline-dashboard/workers.json` then `chmod 600 ~/.claude/pipeline-dashboard/workers.json` (two lines; no `&&`). Then `npm run restart` in the claude-config checkout. A second worker computer needs no change of `workers.json`: skip this step. Never write the file again with `printf` when it has a `token`: that drops the token, the restart makes a new one, and every worker gets 401 until it has the new token; to change `bind` or `port`, edit only that key in an editor.
4. **Check the worker port (laptop).** `curl -s http://127.0.0.1:4899/api/workers` gives `{"port":4897,"workers":[]}`. `"port":null` → the server log has the reason (the bad bind line of the setup bullet).
5. **Copy the token to the worker.** On the laptop: `node -e "console.log(JSON.parse(require('fs').readFileSync(require('os').homedir()+'/.claude/pipeline-dashboard/workers.json','utf8')).token)"` prints it. On the worker: `mkdir -p ~/.config/claude-test-worker`, then `nano ~/.config/claude-test-worker/token` (paste, save), then `chmod 600 ~/.config/claude-test-worker/token`. The token never goes into a chat, a ticket or a repo.
6. **Get claude-config on the worker.** `git clone https://github.com/example/claude-config.git ~/claude-config` (the worker command `apps/test-worker/worker.mjs` lives in this repo; the worker needs no GitHub login for a public repo). Later: `git -C ~/claude-config pull` to update it.
7. **Start the worker.** `cd ~/claude-config` then `node apps/test-worker/worker.mjs --url http://laptop:4897 --token-file ~/.config/claude-test-worker/token --repo https://github.com/example/claude-config.git --name pc --budget 6`. `--repo` is always the HTTPS URL, also when the laptop's checkout uses an SSH origin (`git@github.com:…`): the dashboard compares both in the HTTPS form, and the worker clones without a login. Take the owner and repo part from `git remote get-url origin` on the laptop with the same capital and small letters (only the host is compared without case): `git@github.com:example/claude-config.git` becomes `https://github.com/example/claude-config.git`. `--name` is the name in the dashboard (default: the host name). `--budget 6` on the PC (Node counts 12 threads on 6 cores). `laptop` is the laptop's Tailscale name (or `100.64.0.10`). The worker prints `test worker pc: asks laptop:4897 for work`.
8. **Let only the workers reach the port (Tailscale admin console).** Open the Access controls (the Policies screen). Add one rule per worker before you delete anything: source the worker's Tailscale address typed as an IP (for example `100.64.0.30`), destination the laptop's address (`100.64.0.10`), port and protocol `tcp:4897`. Add the rules for every other access you use (for example your own devices to each other) too. Only then delete the default allow-all rule: deleting it first cuts every connection that no rule allows, also the worker's. The same rule in the policy file (a JSON block): `{"src": ["100.64.0.30"], "dst": ["100.64.0.10"], "ip": ["tcp:4897"]}` in `grants`. Check from the worker: `curl -s -o /dev/null -w '%{http_code}\n' http://laptop:4897/worker/next` gives `401` (reached, no token); a timeout means the rule is missing.
9. **Keep the worker awake.** macOS: System Settings → Energy → "Prevent automatic sleeping when the display is off" on, and start the worker as `caffeinate -i node apps/test-worker/worker.mjs …`. Linux: `sudo systemctl mask sleep.target suspend.target hibernate.target hybrid-sleep.target`, and run the worker as a systemd unit so it starts again after a reboot: the full text of `/etc/systemd/system/claude-test-worker.service` (`[Unit]` with `After=network-online.target tailscaled.service` and `Wants=network-online.target`; `[Service]` with `User=<user>`, `WorkingDirectory=/home/<user>/claude-config`, `ExecStart=/usr/bin/node apps/test-worker/worker.mjs --url http://laptop:4897 --token-file /home/<user>/.config/claude-test-worker/token --repo https://github.com/example/claude-config.git --name pc --budget 6` (first `command -v node` on the worker: write the path it prints in place of `/usr/bin/node`; a Node of nvm is not on the PATH of a systemd unit), `Environment=PATH=/usr/local/bin:/usr/bin:/bin` with the folder of that node path first when it is another folder (the test command `npm test` and its `node` need it: without it each part ends with exit 127, and the laptop reads that as a failed test), `Restart=always`, `RestartSec=10`; `[Install]` with `WantedBy=multi-user.target`), then stop the worker of step 7 with Control-C (one worker per home folder: the unit cannot start while it runs), then `sudo systemctl daemon-reload`, `sudo systemctl enable --now claude-test-worker`, and `journalctl -u claude-test-worker -f` for its log. Stop it with `sudo systemctl stop claude-test-worker`.
10. **Check that a part was sent (laptop).** `curl -s http://127.0.0.1:4899/api/workers` lists the worker with `"polling":true`, its `budget` and its `os`. To check one worker, stop the other workers for the check (Control-C, or `sudo systemctl stop claude-test-worker` on them): the coordinator gives a part to the worker with the most free cores, so the named worker is then the only one that can take it. Then make a part wait in a clean clone at a commit that origin has: `git clone -q https://github.com/example/claude-config.git /tmp/tw-check` and `cd /tmp/tw-check`. The check needs `testWorkers: true` (step 2) and no other test run on the laptop (a run with a bigger budget can start the waiting part here). In terminal 1, hold the line with the full suite, kept on the laptop (it runs for minutes, and with budget 1 it holds the one core): `CHECK_SLOT_BUDGET=1 CHECK_SLOT_NO_REMOTE=1 node .claude/scripts/check-slot.mjs full`. In terminal 2, when terminal 1 shows that its suite runs: `CHECK_SLOT_BUDGET=1 node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-workers/book.test.mjs`. It waits behind the suite, and within about 5 s prints `[check-slot] part 1/1 sent to worker pc`, then the test output from the worker. While it runs, `/api/workers` shows `"held"` above 0 for `pc`. Stop terminal 1 with Control-C, start the other workers again, and remove the clone: `rm -r /tmp/tw-check`.

## Tests

### Unit tests

- `test/check-slot-remote.test.mjs`, `macOnlyOf()` and `markedFiles()` (a temp git repo): no marked file → `'any'` for `full`, `e2e` and `one`; a file with `// test-worker: macos-only` in line 1 → `full` and `e2e` (also with a `--test-name-pattern` filter) give `'darwin'`; `one` of that file → `'darwin'`, also as `<file>::<name>` and `<file>:12`; `one` of another file → `'any'`; `one` of the folder that holds the marked file → `'darwin'`, of a sibling folder → `'any'`; `one` with `test/*.test.mjs` → `'darwin'`; the `# test-worker: macos-only` form → marked; the mark in line 11 → not marked; the mark inside a line with other text (`const x = '// test-worker: macos-only'`) → not marked; an untracked, not ignored marked file → marked; an ignored marked file → not marked; `markedFiles()` in a folder that is not a git repo → null and `macOnlyOf()` → `'darwin'`; an option argument `--test-name-pattern=macos-only` does not count as a path; a path with a `:` in its name is split right (`-z`); `one` with `--test-name-pattern apps` (two arguments) in a repo whose `apps/` holds the marked file → `'darwin'`. The repo's own marks: `markedFiles(<repo root>)` gives exactly `apps/plans-mac/test/build.test.mjs`, `apps/dashboard/test/restart.test.mjs`, `apps/scout/test/scout.test.mjs` and `test/setup-paths.test.mjs` (so a new full-line mark elsewhere, also in a fixture or a doc, fails this test).
- `test/check-slot-remote.test.mjs`, the wrapper (the fake coordinator of plan 1's tests records each offer body): a waiting `one` part of a marked file sends `os: 'darwin'`; of an unmarked file `os: 'any'`; a `full` run in a repo with a marked file sends `os: 'darwin'`; a `one` run of 25 paths (2 parts) where only part 1 holds the marked file: the offer of part 2 has `os: 'any'`.
- `book.test.mjs` (fake clock): an offer `os: 'darwin'` with only a `linux` worker polling → null; with a `linux` worker (6 free) and a `darwin` worker (2 free, need 2) → reserved on the `darwin` worker; an offer `os: 'any'` with both free → the one with more free cores (plan 1 rule); an offer with no `os` and only a `linux` worker → null; a worker that polled with `os=darwin` and then with `os=linux` takes no `darwin` offer; the job handed to the poll has `os`; a `darwin` job reserved on `mini` (no live poll, confirm → `waiting`), then `mini` polls again with `os=linux` → the poll gets no job, `job(id)` gives `lost`, the poll stays open for a fitting job, and the cores are free; the same for a reservation whose confirm comes after the OS change → `confirm()` gives null, `job(id)` stays `lost`, and `workers()` shows `held` 0 for `mini`; two waiting jobs of `mini` (the older `darwin`, the newer `any`) and a poll with `os=linux` → the older ends `lost` and the poll gets the newer one.
- `routes-test-workers.test.mjs`: `offerOf()` with `os: 'any'` and `'darwin'` keeps it, with no `os` gives `'darwin'`, with `'linux'`, `''`, `1` or `null` gives null; the route answers 400 to `os: 'linux'`; an offer `os: 'darwin'` with only a `linux` worker polling on the worker port answers 204; the job that the `darwin` worker's poll gets has `os: 'darwin'`.
- `apps/test-worker/test/worker.test.mjs` (the `worker()` helper passes `platform: 'darwin'` unless a test sets it): with `platform: 'linux'`, a job with `os: 'darwin'` → done with `refused: 'needs macos'`, and no clone folder appears; a job with no `os` → refused the same way; a job with `os: 'any'` runs as before; with `platform: 'darwin'`, a job with `os: 'darwin'` runs.

### End-to-end tests

- None: the project has no end-to-end suite ("Test (end to end)" is not available yet). The wrapper and worker tests run real git repos, real HTTP servers and real child processes.

### Harness constraints

- A real Linux computer, Tailscale and its policy cannot run in `npm test`. The tests set the worker's OS through the poll query (`os=linux`) and the `platform` option of `makeWorker()`. The real run on the PC is the owner's step 14, with the guide.
- The guide's commands (Tailscale console, systemd, `caffeinate`) are not run by the pipeline. Its `curl` and `check-slot.mjs` commands use the routes and messages that the tests check.

### AI output

None.

## Browser test

None — the plan changes no screen (the worker view is plan 4).

## How to verify

```bash
node .claude/scripts/check-slot.mjs one test/check-slot-remote.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-workers/book.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-workers/routes-test-workers.test.mjs
node .claude/scripts/check-slot.mjs one apps/test-worker/test/worker.test.mjs
node .claude/scripts/check-slot.mjs one test/bootstrap-project-pipeline-skill.test.mjs
grep -n "Add a test worker computer" docs/plans-dashboard.md
node .claude/scripts/check-slot.mjs full
```

## Decisions taken for the owner

- **The mark lives in the test file, not in a list in `.claude/bootstrap.json`.** A headless run cannot write `.claude/`, so a list there needs the owner for each new Mac-only test; a mark in the file ships in the same PR as the test and works for any comment syntax (`//` or `#`).
- **A `full` or `e2e` part of a repo with a marked file goes only to a Mac.** A suite part runs files that are known only after the cut, and a Linux run skips the Mac tests and is still green, so a spill to Linux would hide a Mac failure. The PC still takes the `one` runs and flaky checks (most of the pipeline load, by the owner decision "Spillover for every run"). A later plan can split such a part (Linux runs the unmarked files, a Mac the marked ones).
- **An offer or a job with no `os` counts as `darwin`.** A wrapper of plan 1 (the rendered copy of every project until its upgrade) does not know the mark; the safe side is a Mac.
- **The worker checks the OS again (`needs macos`).** A second check costs one line and stops a Mac-only part on Linux if a coordinator does not filter (plan 1 code, or a merge mistake with plans 2, 4 and 5).
- **The guide has the systemd unit for the PC, as docs only.** The request asks for it, and it answers the parent's open decision for Linux without new code; launchd on the Mac mini stays open.
