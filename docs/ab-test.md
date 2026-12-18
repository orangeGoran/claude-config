# A/B test harness

The A/B test harness compares our pipeline (side A) with a plain Claude session (side B) on tickets that are already merged.

Side A is the pipeline run that already happened for the ticket; the harness reads its records and does not run it again. Side B is a plain `claude -p` that gets the same validated plan text (or only the ticket text).

The harness prepares the sandbox of a ticket, runs side B, measures side A, judges both outputs and writes one HTML report per round. The parent plan is `.plans/20261216-113912-pipeline-ab-test-parent.md`.

The harness is hand-run only. A pipeline run never starts it.

## Commands

All commands are in `apps/ab-test/ab.mjs`. `--dir <path>` sets the harness root (default: `AB_TEST_DIR`, else `~/.cache/claude-ab-test`).

`prepare --ticket <n> --pr <n> [--repo <path>]` builds the sandbox of a ticket from the merge commit of its PR. Example: `node apps/ab-test/ab.mjs prepare --ticket 311 --pr 335`.

`run-b --ticket <n> [--plan <repo path>] [--n <k>] [--model <id>] [--max-minutes <m>] [--repo <path>]` runs side B once in a new clone (default: the next free run number, the `model` key of `~/.claude/settings.json` or the CLI default, 180 minutes). Example: `node apps/ab-test/ab.mjs run-b --ticket 311`.

With `--plan`, side B gets the plan text in place of the ticket text. The harness reads it with `git show <base>:<path>` from the checkout that `prepare` read, so B gets the plan as it was launched, not the `.plans/done/` copy. A path that is not in the base commit exits 2. Example: `node apps/ab-test/ab.mjs run-b --ticket 290 --plan .plans/20261216-230014-revert-checks-no-full-suite.md`.

`side-a --ticket <n> --slug <slug> [--repo <path>]` measures side A: the real pipeline run with that slug. It writes `runs/a-1/metrics.json` with the status `merged`. Example: `node apps/ab-test/ab.mjs side-a --ticket 290 --slug 20261216-230014-revert-checks-no-full-suite`.

`judge --ticket <n> [--n <k>] [--repo <path>]` runs the hidden tests on B run `b-<k>` and the blind review of A and B (default: the highest B run with the status `done` and a plan). Example: `node apps/ab-test/ab.mjs judge --ticket 290`.

`report --round <1|2> [--notes <file>]` writes the HTML page of a round to `<root>/report/round-<n>.html` and prints the command that saves it. Example: `node apps/ab-test/ab.mjs report --round 1 --notes ~/.cache/claude-ab-test/report/round-1-notes.md`.

`status [--ticket <n>]` prints one line per run: side, number, status, minutes (`active <m> min (wall <w>)`, or the wall minutes of an old metrics file), tokens, cost, prompts, CPU seconds, changed files and the leak result. After a `rescan` that changed the leak result, the line also shows the old result, for example `no leak (before: leak suspected)`. Example: `node apps/ab-test/ab.mjs status --ticket 311`.

`rescan --ticket <n> [--n <k>] [--repo <path>]` measures the B runs again from their logs, with the current rules: it rewrites `activeMin`, `leak` and `leakBefore` in each `metrics.json` and keeps the other keys. It holds the sandbox lock. Without `--n` it rescans each `runs/b-<k>` folder and skips a run with no `log.jsonl` or no `metrics.json`; with `--n`, such a run exits 2. It prints one line per run, for example `b-1: active 42.5 min, no leak`. Example: `node apps/ab-test/ab.mjs rescan --ticket 344`.

`cleanup --ticket <n>` removes the sandbox of a ticket. Example: `node apps/ab-test/ab.mjs cleanup --ticket 311`.

`--target <key>` on `prepare`, `run-b`, `side-a`, `judge`, `status`, `rescan` and `cleanup` uses a target of the targets file (see Targets). Example: `node apps/ab-test/ab.mjs prepare --target web --pr 1220`.

`report --targets <k1,k2> [--notes <file>]` writes the page of the targets to `<root>/report/phase-2.html`. Example: `node apps/ab-test/ab.mjs report --targets web,api`.

`targets --check 1` checks the targets file before a run. Example: `node apps/ab-test/ab.mjs targets --check 1`.

Exit codes: 0 done, 1 the run failed or hit the time cap, 2 bad arguments or a refused command (also "sandbox busy"), 3 a quota stop, 130, 143 or 129 a stop by SIGINT, SIGTERM or SIGHUP.

## The sandbox

`prepare` reads the merge commit of the PR, and takes its first parent as the base.

It builds the sandbox in a temp folder and renames it to `<root>/<ticket>/` only when it is complete. A failure leaves no sandbox.

| Path | What |
| --- | --- |
| `repo/` | A new git repo with one commit: the base tree without the `.plans/` files that the PR moved, changed or deleted, and without their validation files |
| `origin.git` | A local bare repo, the only remote; it holds only `main` |
| `ticket.json` | `{ number, pr, title, body, base, merge, hidden, repo }`; `hidden` lists the test files that the PR added or changed; `repo` is the checkout that `prepare` read, and `run-b` denies and scans it unless `--repo` names another one |
| `runs/<side>-<n>/tree` | The clone of one run, on the branch `ab/<ticket>/<side>-<n>` |
| `runs/<side>-<n>/home` | The fresh home of side B |
| `runs/<side>-<n>/log.jsonl` | The stream-json log of the session; `stderr.txt` holds its error output |
| `runs/<side>-<n>/metrics.json` | The metrics of the run (`metrics-error.txt` when the write failed) |
| `.lock` | The lock of the sandbox: `{ pid, start, run, own }`; `own` names the owner file `.lock.own-<pid>-<random>`, which stays while the lock is held, so only one caller can remove a stale lock |

The hidden test files are not on disk. `judge` reads them from the merge commit.

`prepare` refuses a ticket that has a sandbox, a PR that is not merged, a merge commit that the checkout does not have (run `git fetch origin`), and a PR that changes the agent config.

## Isolation of side B

Each run gets its own clone, so a run never sees the result of another run.

A strip commit removes the agent config from the clone: `.claude/settings.json`, `.claude/settings.local.json`, `.claude/skills/`, `.claude/agents/`, `.claude/commands/`, `.codex/` and every `CLAUDE.md`. `.claude/scripts/` stays, because the app code imports it.

Side B starts as `claude -p` with `--permission-mode acceptEdits`, `--strict-mcp-config` and a deny list (git push, gh, curl, wget, ssh, scp, sudo, pkill, killall, web tools, and reads of the main checkout, of its other worktrees (`git worktree list`), of side A runs, of the sandbox's `judge/` folder (the hidden test files) and of the sandbox's `ticket.json`).

Side B gets only an env allowlist: `HOME` (the fresh home, with only a symlink to the keychains), `PATH`, the locale and shell values, `AB_RUN`, `CHECK_SLOT_NO_REMOTE=1` and `CHECK_SLOT_DIR`. Tokens and dashboard values never reach it.

The prompt is the issue title and body only, read at `prepare` time. With `--plan`, the prompt is the line `Implement this plan in the repository in the current folder. Do not commit.` and then the plan text, with no ticket text.

Before the result commit, the harness puts back the clone's `.git/config` and `.git/info/attributes` as they were before the session. So a git setting of side B (a clean filter, a diff driver, an fsmonitor command) never runs in a harness git call. Each harness git call also sets `core.fsmonitor=false`, and each harness diff uses `--no-ext-diff --no-textconv`.

Side B can still read files outside its clone with Bash. The leak scan flags a tool call that names the main checkout or one of its other worktrees, a sandbox path outside the run's own folder (for example `ticket.json`), the folder of another run or the PR number, and `status` shows the run as `leak suspected`.

The leak scan resolves each path with a `..` segment against the run's clone. Each call starts in the clone root; a `cd` inside the clone stays for the next calls (a `cd` in a subshell, `( … )` or `$( … )`, stays only in that subshell), and after a `cd` that the scan cannot resolve (for example `cd $X`) the folder is unknown until the next absolute `cd`. A path that resolves outside the clone, or a `..` path while the folder is unknown, is a hit with the line `<tool> (path outside the tree): <command>`. The scan follows symlinks, and also checks `ln -s` targets, the Read, Glob and Grep paths and the Glob pattern.

The scan skips text that is no path: the search text of `grep`, `egrep`, `rg` and `git grep` (also after `-e`, `--regexp`, `-f` and `--file`, and after an option with a value such as `-A 3`), the program text of `python -c` and `node -e`, a heredoc body that is not fed to `bash`, `sh` or `zsh`, the Grep pattern, and absolute paths outside the sandbox. Example: `cd apps/test-worker && ls ../../changelog.d` stays in the clone, so it is no hit; `cat ../../../ticket.json` from the clone root reads the sandbox, so it is a hit.

## The quota stop

Before a run, the harness reads `GET http://127.0.0.1:<DASH_PORT or 4899>/api/usage`.

The limit is the dashboard quota percent (or 90) minus 10. A Claude or Codex window at or over the limit, or no fresh Claude reading, stops the run before it starts (exit 3).

During the run the harness reads the usage again every 5 minutes. A window at or over the limit stops the run (`stopped: quota`). A missing reading adds a note, and the run continues.

A stop sends SIGTERM to the process group of the session, then SIGKILL after 10 seconds. The harness never stops a process by name.

## Side A

`side-a` reads the records of the real run: the run log `.plans/auto-runs/<slug>.log` and the report of the main checkout, the Claude transcripts in `~/.claude/projects/`, the Codex rollouts in `~/.codex/sessions/` and the background output files in the temp folder.

The output of side A is the merged PR. Side A gets no hidden test run: the merged PR passed its own tests, so the report counts it as all hidden tests passed.

The cost rule: `claude.cost` is the exact cost of the run (its result lines) plus an estimate for the plan session. The estimate is the run's own price per weighted token times the weighted tokens of the plan session. The report marks the plan cost with `≈`.

The planning cost is the sum of every session that wrote or edited `.plans/<slug>.md` or one of its validation round files before the run start. Each such session gets one window:

- The session with the first plan Write: from the last user line that names `skill-1-plan` before that Write to its last Write or Edit of the plan or a round file before the run start.
- Each other session: from its last Skill call or user line that names `skill-auto-validate-plan` or `skill-1-plan` before its first such Write or Edit, to its last such Write or Edit before the run start. A line before the slug time is not a mark for it (it belongs to another plan).

When a mark is missing, the window starts at the last typed user line (not a `<task-notification>`, `<system-reminder>` or session message line), else at the slug time (the first session) or the first timestamp of the transcript but not before the slug time (each other session), and the harness adds a note. Only the lines in a window count, plus the subagent lines of that session and the Codex rollouts that start in the window and name `<slug>.md`. A message id counts once over all windows, and a rollout counts once. `split.plan.sessions` lists each window, and the report shows them under the ticket table.

The minutes come from the log events, not from the file change time. The active minutes sum the gaps between the timestamps; a gap counts in full when an open tool call (from its `tool_use` line to its `tool_result` line, cut at the next `init` line) or a Codex rollout of the run covers it, else it counts at most 10 minutes. So a pause (a quota hold, a night) does not count, but a long test run or Codex step does.

Example: a run log with events at 10:00 and 14:00 and no open call between them has 240 wall minutes and 10 active minutes, so `split.run.pausedMin` is 230.

`split.run` holds `wallMin` (first to last event), `activeMin` and `pausedMin` (wall minus active). The planning windows that overlap are merged; the plan minutes are the active minutes of the merged windows, and a gap between 2 windows counts nothing. `wallMin` of side A is the run wall minutes plus the length of the planning windows, and `activeMin` is the run active minutes plus the plan active minutes.

A second `side-a` keeps the `quality` and the `tests` (when not null) of the earlier A metrics file, because the background output files of the test time split can be gone.

The test time split reads each `check-slot.mjs full|one|e2e` call of the run. The queue wait is the `started after <s>s` number. The run time is the end time minus the start time minus the queue wait.

A call whose queue wait is not known is `unsplit`: its whole time counts as unsplit, never as run time. A call that went to a test worker counts as `remote`, and a call with more than one part counts in `multiPart`.

The background output files are in `/tmp`, and a restart of the Mac removes them. Then more calls are unsplit, and the report shows the unsplit share and the count of calls of unknown time.

## The judge

`judge` copies the result commit of B into `judge/b-<k>`, puts back the agent config that the strip commit removed, and writes the hidden test files of the merge commit into the copy.

Each hidden test file runs in the test line: `node <repo>/.claude/scripts/check-slot.mjs one --test-reporter=tap <file>`, with `CHECK_SLOT_NO_REMOTE=1`. The TAP output goes to `judge/b-<k>-tap/`.

The hidden tests run the code of B, so they get the env allowlist of side B, with the fresh home `judge/b-<k>-tap-home`. Tokens and dashboard values never reach them.

Only the `.test.mjs` and `.selftest.mjs` files run. The other hidden files (helpers and fixtures of a test folder) go into the copy, but do not run.

A failed test is a shape failure when the file fails before its first test, or when its error holds a load or name error (`does not provide an export named`, `Cannot find module`, `ERR_MODULE_NOT_FOUND`, `is not a function`, `is not a constructor`, `Cannot read properties of undefined`). All other failures are behaviour failures.

A file with no TAP plan line, a check-slot error or a run longer than 30 minutes (the harness stops it with SIGTERM; the wait in the test line counts in the 30 minutes) is `unjudged`, not a failure. The result is kept in `judge/b-<k>-hidden.json`, and a later `judge` of the same result commit uses it again.

The blind review is one `codex exec -s read-only` in a new temp folder outside the sandbox. It gets the ticket text and the two diffs as `diff 1` and `diff 2`, in a random order. The diffs leave out `.plans/` and `changelog.d/`, because these files name the pipeline.

The review answer is in `judge/review-b-<k>.json`, with the order of the two diffs. Side A keeps one review per B run, so a second `judge` does not remove the first.

The review has the same quota guard as side B: a check before the start and every 5 minutes, and a stop at 30 minutes. A stopped review writes no metrics; the next `judge` starts it again.

`judge` refuses a sandbox with no side A metrics and a B run that is not `done` (exit 2).

## The report

`report` reads the tickets of the round from `apps/ab-test/tickets.json` and the metrics of each sandbox. The page has the stop rule result, one table per ticket, the time table, the list of the failed hidden tests with their first error line, and the notes.

The stop rule: a ticket counts only when both sides have complete data (side A metrics, a done B run with a plan, the review, the token totals, and judged hidden tests). Round 2 runs only when 5 or more tickets count, the median of A tokens ÷ B tokens is 10 or more, the median behaviour pass rate of B is 90 % or more, and B has no more `high` findings than A on 4 or more tickets.

The behaviour pass rate is passed ÷ (passed + behaviour failures). Shape failures do not count in it.

Every run that started from the plan has the same planning cost as side A. So the report adds the planning of the ticket (`split.plan` of side A: the Claude tokens, the Codex tokens, the estimated cost and the active minutes) to each variant column of a run with a plan, shown as `flow + planning`. A run with no plan (the ticket text) gets no planning. The A column shows its own totals, which already hold its planning. A missing planning field makes that total `n/a`, never the flow number alone.

Example: side A of #290 has 31.7M tokens, B has 0.9M flow tokens and the planning has 7.5M tokens, so the ratio is 31.7M ÷ 8.4M = 3.8x. The ratio row, the stop rule and the targets summary use these totals.

The Minutes row shows the active minutes with the wall minutes in brackets; an old metrics file with no `activeMin` shows its wall minutes, marked `(wall)` in a column with planning. The time table shows the active run minutes, the paused minutes and the plan minutes. The Leak row shows the leak result of each B run, and the old result when a `rescan` changed it. A cost sum of the targets summary with one missing value shows `n/a (<k> of <n> measured)`.

With fewer than 5 counted tickets, the result is `not decided`, with the missing parts. Else the result is `stop` or `go`.

`--notes <file>` is a Markdown file with the analysis (what works, what does not, the bottlenecks). The page shows it below the tables.

Save the page with `node scripts/artifact-copies.mjs --save <page.html>`. The command prints the `http://localhost:4898/...` link.

## Round 1

`apps/ab-test/tickets.json` lists the tickets of round 1 and round 2, shortest run first.

Run `prepare` and then `side-a` for all tickets of the round first, while `/tmp` still holds the background output files (`side-a` needs the sandbox of `prepare`). Then run `run-b --plan` and `judge` for each ticket, and `report` at the end.

## Targets

A target is another repo that the harness runs on. The targets file is `<root>/targets.json`, outside the repo, because it holds real paths.

Example:

```json
{
  "targets": {
    "web": {
      "root": "/Users/ana/Workspace/shop-web",
      "node": "/Users/ana/.nvm/versions/node/v20.20.2/bin",
      "setup": [["pnpm", "install", "--frozen-lockfile"]],
      "testPattern": "\\.spec\\.ts$",
      "judge": [{ "match": "\\.spec\\.ts$", "suite": "one", "args": ["--json", "--outputFile={out}"], "format": "jest-json" }],
      "env": { "TZ": "UTC" },
      "deny": ["/Users/ana/Workspace/shop-api"],
      "tickets": [{ "pr": 1220, "slug": "20261210-101500-cart-badge" }]
    }
  }
}
```

The key is lowercase letters, digits and `-`, and is not `report` or `judge`. `root` is required. The other fields have defaults: `node` and `store` null, `setup` none, `setupMinutes` 15 (at most 35791), `testPattern` the phase 1 test pattern, `judge` the phase 1 TAP rule (only the hidden `.test.mjs` and `.selftest.mjs` files run), `probe` `node -v`, `env`, `envKeys`, `deny` and `tickets` empty.

`env` adds values to the env of B, the setup and the judge. `envKeys` copies values of the harness env. A name that looks like a secret (`TOKEN`, `SECRET`, `PASSWORD`, `API_KEY`, `ACCESS_KEY`, a `KEY` or `AUTH` part and similar) or that the harness sets (`HOME`, `PATH`, `AB_RUN`, `npm_config_store_dir`, `CHECK_SLOT_*` and the shell values) is refused. `node` goes first in `PATH`, and `store` sets `npm_config_store_dir`.

`deny` adds paths that side B must not read, and the leak scan flags them.

The sandbox of a target is `<root>/<key>/<pr>/`, and the ticket number is the PR number. `prepare --target <key> --pr <n>` takes the repo from `root` and the title from `gh pr view`; it reads no issue.

`prepare` writes each submodule of the base as plain files and removes `.gitmodules`. `ticket.json` gets `target` and `submodules` (`[{ path, commit, moved }]`). A submodule commit that the local checkout does not have stops `prepare` with the fetch command.

The setup runs in each B clone before B's clock starts, and in each judge copy. It gets its own home (`runs/b-<n>/setup-home`, `judge/setup-home`), its output goes to `setup.log`, and it stops after `setupMinutes` (SIGTERM, then SIGKILL 10 seconds later). A setup that fails or changes a tracked file fails the run, and no session starts. New files of the setup that no `.gitignore` covers go into B's strip commit, so they do not count as changes of B.

A judge rule runs each hidden file that matches `match`, with `check-slot.mjs <suite> <args> <file>`. `{out}` in the args is the output file of that file (`judge/b-<k>-out/<index>.json`). The format is `jest-json` or `tap`. A hidden file that matches `testPattern` but no rule is a support file: it goes into the copy and does not run.

A file whose run writes no result is `unjudged`, with its exit code and first error line in `unjudgedFiles`. A TypeScript error (`error TS<n>`, `has no exported member`) or a bundler import error (`Failed to resolve import`, `is not exported by`) is a shape failure.

A failing hidden file runs once more on a control copy of the merge commit (`judge/merge`). A test that also fails there is not the fault of B: it moves to `excluded` (`[{ file, name }]`). When the control run of the file gives no result, or the file does not load in the control copy, the file is `unjudged` with the line `baseline unknown`.

`report --targets` has one section per target with the stop rule of that target (4 or more counted tickets, B better or equal in the review on 2 of 3 counted tickets), and one summary of all targets (8 or more counted tickets). It shows the setup minutes, the unjudged files and the excluded failures. The page names no target root.

`targets --check 1` prints per target: the root, `origin/HEAD`, the output of each `probe` command (run in the root with the env of B and a new temp home), the judge rules and the ticket count. A missing file, a bad file, a file with no targets or a failed item exits 2.

## metrics.json

`v`: the shape version (1).

`ticket`, `pr`, `side`, `n`, `base`: the run.

`models`: the models of the session's init lines.

`startedAt`, `endedAt`, `wallMin`: the time of the run.

`activeMin`: the active minutes of the run (see Side A), or null with fewer than 2 timestamps.

`status`: `done`, `failed: <reason>`, `stopped: quota`, `stopped: time` or `stopped: signal`.

`claude`: `{ tokens: { input, cacheWrite, cacheRead, output }, total, cost }`, or null with no result line. `codex` is null for side B.

`errors`: `{ toolErrors, resultErrors, retries }`.

`interactions`: `{ count, rule }`: the count of tool calls that would ask the owner in a normal session, and the rule text.

`load`: `{ cpuSec, samples, missed, tickets, ticketCoreSec, workerJobs }`. These are sampled lower bounds; 0 load with `missed` above 0 means "not measured".

`diff`: `{ files, added, deleted }` from the strip commit to the result commit.

`reads`: `{ agentsMd }`: the reads of an `AGENTS.md` file.

`leak`: `{ suspect, lines }`.

`leakBefore`: the `leak` before the first `rescan` (only after a rescan).

`resultCommit`: the commit `ab: side result` in the run's clone, or null when the commit failed.

`notes`: the notes of the run (quota readings, a failed commit).

`plan`: `{ path, sha }` of the plan text; side B with `--plan` only, else null.

`tests`: side A only: `{ calls, queueSec, runSec, unsplitSec, unsplit, noEnd, remote, multiPart, fullRuns, scope: [{ k, n }], unitFiles }`. `noEnd` counts the unsplit calls with no known end time; their time is not in `unsplitSec`.

`split`: side A only: `{ plan: { claude: { tokens, total, cost, costSource }, codex, min, activeMin, sessions: [{ sessionId, from, to, notes }], notes }, run: { claude, codex, wallMin, activeMin, pausedMin, min } }`. `costSource` is `estimate`; `min` is the active minutes.

`target`: the target key, or null for claude-config.

`setup`: `{ sec, ok, cmd, endedAt }` of the target setup, or null when no setup ran.

`quality`: written by `judge`. For side B: `{ hidden: { files, pass, fail, shape, behaviour, unjudged, failures: [{ file, name, cls, line }], unjudgedFiles: [{ file, code, line }], excluded, support }, review: { findings, better }, diff }`. `excluded` lists the failures that also fail on the merge commit; `support` counts the support files. For side A: `{ hidden: null, review: { "b-<k>": { findings, better } }, diff }`. `diff` leaves out `.plans/` and `changelog.d/`.

A reader treats a missing key as null.
