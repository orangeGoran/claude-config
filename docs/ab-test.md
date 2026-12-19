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

Without `--n`, `rescan` then measures the leak of the experiment 2 stages again: each `runs/x-<k>` and `runs/c<N>-<k>` run, each `reviews/` and `rechecks/` stage folder, and the judge v3 folders `judge/v3/claude`, `judge/v3/codex`, `judge/v3/<suite>-triage` and `judge/v3/<suite>-wording` (not a `.try-<k>` folder). It rewrites only `leak` and `leakBefore`. It prints one line per stage, with the old result when the result changed, for example `reviews/b-1-codex: no leak (before: leak suspected)`. A stage with no `metrics.json`, no engine or no log is skipped with a line, for example `rechecks/c1-1-codex: skipped (no metrics.json)`. A sandbox with no B run and no stage prints `no runs`.

A judge v3 stage is scanned from its recorded temp folder (`tree`). An old stage with no `tree` is scanned from a stand-in folder. The stand-in can only clear a flag: when it finds a hit and the old result is no leak, `rescan` writes nothing and prints `(kept: no tree recorded)` after the line.

After the judge v3 stages, `rescan` refreshes the leak flags that `judge/v3/kept.json` and the current `quality3` (the results with the same `keptId`) copy from the stages. It uses only stages that it can prove: the 2 writers of the `keptId`, the triage and wording stages that `kept.json` records (for an old `kept.json` with no triage record, a done triage of the same merge and suite), and the leak of `judge/v2/requirements.json`. It prints one line, for example `judge/v3/kept.json: claude no leak, codex no leak (before: leak suspected), quality3 of 2 results`. A suite that it cannot prove stays as it was, with `(kept: <reason>)`. When the writers do not match the `keptId`, it prints `judge/v3/kept.json: not refreshed (<reason>)` and writes nothing.

`cleanup --ticket <n>` removes the sandbox of a ticket. Example: `node apps/ab-test/ab.mjs cleanup --ticket 311`.

`--target <key>` on `prepare`, `run-b`, `side-a`, `judge`, `status`, `rescan` and `cleanup` uses a target of the targets file (see Targets). Example: `node apps/ab-test/ab.mjs prepare --target web --pr 1220`.

`report --targets <k1,k2> [--notes <file>]` writes the page of the targets to `<root>/report/phase-2.html`. Example: `node apps/ab-test/ab.mjs report --targets web,api`.

`targets --check 1` checks the targets file before a run. Example: `node apps/ab-test/ab.mjs targets --check 1`.

`variants --ticket <n> [--only <C1,C2>] [--codex-model <id>] [--codex-effort <e>] [--repo <path>]` runs experiment 2 on a ticket: the Codex implementation, the reviews, the fixes and the rechecks (see Experiment 2). The model and the effort come from `~/.codex/config.toml`; with no model there, the command exits 2 and asks for `--codex-model`. `--only` runs only the stages of the named variants. It prints one line per stage. Example: `node apps/ab-test/ab.mjs variants --ticket 290`.

`judge2 --ticket <n> [--variants <A,B,C1>] [--repo <path>]` runs the judge v2 on the results of A, B and C1 to C4 (default: all six). It prints one line per variant. Example: `node apps/ab-test/ab.mjs judge2 --ticket 290`.

`judge3 --ticket <n> [--variants <A,B,C1>] [--model <id>] [--codex-model <id>] [--codex-effort <e>] [--repo <path>]` runs the judge v3 on the results of A, B and C1 to C4 (default: all six; `A` is always added). It needs the requirement list of `judge2`. `--model` is the Claude model (default: the side B model); the Codex model and effort come from `~/.codex/config.toml`, and with no model there the command exits 2 and asks for `--codex-model`. It prints one line per stage and per result. Example: `node apps/ab-test/ab.mjs judge3 --ticket 290`.

`report --exp 2 [--notes <file>]` writes the page of experiment 2 to `<root>/report/exp-2.html` and prints the command that saves it. Example: `node apps/ab-test/ab.mjs report --exp 2 --notes ~/.cache/claude-ab-test/report/exp-2-notes.md`.

`report --exp 2 --targets <k1,k2> [--notes <file>]` writes the experiment 2 page of the targets to `<root>/report/exp2-targets.html` (see The target report). An unknown key exits 2. `report` takes exactly one of `--round <1|2>`, `--targets <k1,k2>`, `--exp 2` and `--exp 2 --targets <k1,k2>`. Example: `node apps/ab-test/ab.mjs report --exp 2 --targets api,web`.

`--target <key>` on `variants` and `judge3` runs them on a target ticket (see Experiment 2 on a target and The judge v3 on a target). `judge2` takes no `--target`. Example: `node apps/ab-test/ab.mjs variants --target api --ticket 383 --only C3,C4`, then `node apps/ab-test/ab.mjs judge3 --target api --ticket 383 --variants B,C3,C4`.

`status` also lists the runs `x-<n>` and `c1-<n>` to `c4-<n>` and the folders below `reviews/` and `rechecks/`, each with its status, its minutes, and its Claude and Codex tokens.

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

A shell option word with `c`, for example `-c`, `-lc` or `-ec`, gives shell text: Codex runs each command as `zsh -lc "<command>"`, and the scan reads that text as commands. Example: `zsh -lc "cat > notes.md <<'EOF' … EOF"` writes in the tree, so it is no hit; `zsh -lc 'cat ../../../ticket.json'` is a hit.

A Codex review or recheck stage may also start a call in its `code/` folder. That start clears only a `..` path to one of the stage's own input files directly below `reviews/` or `rechecks/`: `plan.md` and `change.patch` for a review, `findings.json`, `fixer-notes.md` and `fix.patch` for a recheck. Example: `cat ../change.patch` from `code/` is no hit; `cat ../../../ticket.json` is a hit from each start.

## The quota stop

Before a run, the harness reads `GET http://127.0.0.1:<DASH_PORT or 4899>/api/usage`.

The limit is the dashboard quota percent (or 90) minus 10. A Claude or Codex window at or over the limit, or no fresh Claude reading, stops the run before it starts (exit 3).

Before a start, a missing reading (no answer, a timeout, a status that is not 200, or an answer that is not JSON) is read again 3 times, after 5, 10 and 20 seconds (at most about 75 seconds with the 10 second timeouts). Only the last missing reading stops the start. A window over the limit and no fresh Claude reading are not read again. Example: a dashboard that restarts for 8 seconds gives a reading on the 3rd try, and the run starts.

During the run the harness reads the usage again every 5 minutes, with one try. A window at or over the limit stops the run (`stopped: quota`). A missing reading adds a note, and the run continues.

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

`judge` copies the result commit of B into `judge/b-<k>`, puts back the agent config that the strip commit removed, and writes the hidden test files of the merge commit into the copy. A write never goes through a symlink of the result that leads out of the copy: such a test path stops the judge with `not below the copy: <path>`, and a symlink at the test file itself is replaced by the file.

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
      "acceptance": { "framework": "Jest with ts-jest", "suffixes": [".spec.ts"] },
      "checks": [
        { "label": "lint", "command": ["pnpm", "lint"] },
        { "label": "migrations", "command": ["pnpm", "migration:check"], "paths": ["\\.entity\\.ts$", "^src/migrations/"], "needs": ["node", "-e", "require('net').connect(5432, 'localhost').on('connect', () => process.exit(0)).on('error', () => process.exit(1))"] }
      ],
      "rules": ["Every query is scoped to the tenant of the signed-in user."],
      "tickets": [{ "pr": 1220, "slug": "20261210-101500-cart-badge" }]
    }
  }
}
```

The key is lowercase letters, digits and `-`, and is not `report` or `judge`. `root` is required. The other fields have defaults: `node` and `store` null, `setup` none, `setupMinutes` 15 (at most 35791), `testPattern` the phase 1 test pattern, `judge` the phase 1 TAP rule (only the hidden `.test.mjs` and `.selftest.mjs` files run), `probe` `node -v`, `env`, `envKeys`, `deny`, `checks`, `rules` and `tickets` empty.

`env` adds values to the env of B, the setup and the judge. `envKeys` copies values of the harness env. A name that looks like a secret (`TOKEN`, `SECRET`, `PASSWORD`, `API_KEY`, `ACCESS_KEY`, a `KEY` or `AUTH` part and similar) or that the harness sets (`HOME`, `PATH`, `AB_RUN`, `npm_config_store_dir`, `CHECK_SLOT_*` and the shell values) is refused. `node` goes first in `PATH`, and `store` sets `npm_config_store_dir`.

`deny` adds paths that side B must not read, and the leak scan flags them.

`checks` lists the script checks of each result (see Script checks). Each item has a `label` (1 to 40 characters, unique) and a `command` (a non-empty list of strings). `paths` (optional) is a list of regular expressions: the check runs only when a changed file of the result matches one. `needs` (optional) is a command that must pass first, for example a check that the database answers.

`rules` lists the hard rules of the repo (texts of 1 to 500 characters). The review and recheck prompts of experiment 2 get them (see Experiment 2 on a target).

`acceptance` is optional and has no default. `framework` is a text of at most 300 characters that names the test framework of the repo. `suffixes` is a list of file endings; each one starts with `.`, has no `/` and has at most 20 characters. `judge3` needs it (see The judge v3 on a target).

The sandbox of a target is `<root>/<key>/<pr>/`, and the ticket number is the PR number. `prepare --target <key> --pr <n>` takes the repo from `root` and the title from `gh pr view`; it reads no issue.

`prepare` writes each submodule of the base as plain files and removes `.gitmodules`. `ticket.json` gets `target` and `submodules` (`[{ path, commit, moved }]`). A submodule commit that the local checkout does not have stops `prepare` with the fetch command.

The setup runs in each B clone before B's clock starts, and in each judge copy. It gets its own home (`runs/b-<n>/setup-home`, `judge/setup-home`), its output goes to `setup.log`, and it stops after `setupMinutes` (SIGTERM, then SIGKILL 10 seconds later). A setup that fails or changes a tracked file fails the run, and no session starts. New files of the setup that no `.gitignore` covers go into B's strip commit, so they do not count as changes of B.

A judge rule runs each hidden file that matches `match`, with `check-slot.mjs <suite> <args> <file>`. `{out}` in the args is the output file of that file (`judge/b-<k>-out/<index>.json`). The format is `jest-json` or `tap`. A hidden file that matches `testPattern` but no rule is a support file: it goes into the copy and does not run.

A file whose run writes no result is `unjudged`, with its exit code and first error line in `unjudgedFiles`. A TypeScript error (`error TS<n>`, `has no exported member`) or a bundler import error (`Failed to resolve import`, `is not exported by`) is a shape failure.

A failing hidden file runs once more on a control copy of the merge commit (`judge/merge`). A test that also fails there is not the fault of B: it moves to `excluded` (`[{ file, name }]`). When the control run of the file gives no result, or the file does not load in the control copy, the file is `unjudged` with the line `baseline unknown`.

`report --targets` has one section per target with the stop rule of that target (4 or more counted tickets, B better or equal in the review on 2 of 3 counted tickets), and one summary of all targets (8 or more counted tickets). It shows the setup minutes, the unjudged files and the excluded failures. The page names no target root.

`targets --check 1` prints per target: the root, `origin/HEAD`, the output of each `probe` command (run in the root with the env of B and a new temp home), and the counts of the judge rules, the tickets, the checks and the hard rules. A missing file, a bad file, a file with no targets or a failed item exits 2.

## Experiment 2

Experiment 2 compares side A with B and four light variants on the same tickets. Every variant gets the same validated plan, the same base commit and the same judge.

| Variant | Implementer | Reviewers |
| --- | --- | --- |
| B | Claude | none |
| C1 | Claude | Codex |
| C2 | Codex | Claude |
| C3 | Claude | Claude and Codex |
| C4 | Codex | Claude and Codex |

The Claude snapshot is the B run with the plan of round 1 (`runs/b-<k>`, the run that `judge` picks). No new Claude implementation runs.

The Codex snapshot is `runs/x-<n>`: one `codex exec` with the same plan prompt as B. The newest done `x-<n>` is the snapshot. A Codex run that ends with an empty diff stays `done` with the note `empty diff`.

After each snapshot, a script runs the changed test files of the snapshot through the test line (the retest), on a copy, never in the snapshot tree. The result is kept in `runs/<snapshot>/retest.json`, but not a result with an unjudged file: the next `variants` call runs it again. When the retest cannot run, the variants of that snapshot stop with `<snapshot> retest failed`, and the next `variants` call runs the retest again. There is no test loop inside the implementation.

A review is keyed by snapshot and reviewer engine: `reviews/<snapshot>-<engine>/`. It runs once, and each variant that needs it uses it. Example: C1 and C3 both use `reviews/b-1-codex/`.

A review is a fresh read-only session. Its folder holds `plan.md`, `change.patch` (strip commit to the snapshot result) and `code/` (a copy of the result with the agent config stripped and no `.git`). Claude runs with only `Read`, `Glob` and `Grep`; Codex runs with `-s read-only`. The answer has the shape of `apps/ab-test/schemas/findings.json`.

The script merges the findings of the reviewers of a variant into one list. Two findings of different reviewers are the same when they name the same file and their lines are at most 5 apart, or when half of the long words of the shorter title are in the other title. A merged item keeps the higher severity, both texts and `by: ['claude', 'codex']`. Each item gets an id `F<n>`.

The fix pass resumes a fork of the implementer's session: Claude with `--resume <session> --fork-session`, Codex with `codex exec resume <thread>`. The harness copies the snapshot transcript (or the Codex home) into the run folder of the variant and replaces the snapshot tree path with the variant tree path. The source transcript does not change.

The Codex state database of the copy (`state_<n>.sqlite`, table `threads`) holds the rollout path of each thread. The harness points it at the rollouts of the copy. Without that, `codex exec resume` reads and appends the rollout of the snapshot home: the fork then changes the snapshot rollout, and a sibling fork reads the history of the other fork.

The fix tree `runs/c<N>-<n>/tree` is a clone at the snapshot result commit. The fix prompt holds the merged findings, the failed tests of the retest and, for a target with checks, the failed script checks of the snapshot. It holds no hidden test, no judge output and no data of another variant. The fixer fixes each valid finding in one pass and says in one line why it rejects a finding.

A resume that fails makes the variant `failed: resume`. The harness never starts a fresh session in its place.

After each fix, the harness checks that the snapshot tree did not change (no change in `git status`, the same `HEAD`). A change makes every fix of that snapshot `failed: changed the snapshot tree`.

After the fix commit, the harness runs the changed test files of the fix (the retest of the fix). A fix with no result commit is `failed: result commit`. When the retest of the fix cannot run, the variant stops with `<fix> retest failed`, and the next call runs the retest again on the same fix. Then each reviewer of the variant checks the fix diff once more (the recheck, `rechecks/<cN>-<n>-<engine>/`): per finding `fixed`, `not-fixed` or `rejected-ok`, plus new defects. A finding is valid when a recheck says `fixed` or `not-fixed`, and fixed only when every recheck says `fixed`. There is no second fix pass.

Each answer must list each id once: a recheck lists every merged finding id. A missing, repeated or unknown id fails the stage with `failed: bad answer (<ids>)`.

A done stage is used again only when its `snapshot` and `snapshotCommit` are the current ones. A stage folder that is not done is renamed to `<folder>.try-<k>` before the stage runs again. The report shows such a folder as a lost try.

Each Codex session gets a fresh `CODEX_HOME` in its run folder. It holds only a link `auth.json` to the real `~/.codex/auth.json`. Codex gets `-c project_doc_max_bytes=0`, so it does not load `AGENTS.md`. The implementation and the fix use `workspace-write` (no network); the reviews and the rechecks use `read-only`.

After every Codex session, the harness checks that the `auth.json` link still points at the real file. When it does not, the chain stops with `failed: codex login changed in <run>`: run `codex login status`. The harness never writes the real file.

Every stage gets the leak scan of side B on its tool calls, with its own folder as the tree. A suspected leak marks the variant `leak suspected`, and the report does not count that ticket for the variant.

Time caps per stage: Codex implementation 180 minutes, review 30, fix 60, recheck 20. Each stage checks the quota first and every 5 minutes. A quota stop gives `stopped: quota` and exit 3; the next `variants` call continues from the first stage that is not done.

`variants` holds the sandbox lock for the whole chain. It runs the 4 reviews, then the 4 fixes, then the rechecks in parallel. Different tickets can run at the same time from different terminals.

Codex tokens come from the rollouts of the session's own Codex home: the last `total_token_usage.total_tokens` after the session start, minus the last total before it. With no rollout total, the harness uses the last `turn.completed` usage of `codex.jsonl`, with a note. With no total at all, `codex.total` is null with the note `codex tokens not measured`.

The `turn.completed` usage of a resumed thread is the total of the whole thread, so it holds the snapshot session too. Example: the snapshot `x-1` has 2015359 tokens, and the `turn.completed` of its fix says 4967659. The fix gets 4967659 − 2015359 = 2952300 tokens, with the note `codex tokens from turn.completed 4967659 minus the snapshot total 2015359 (no rollout token_count)`. When the snapshot total is unknown or above the `turn.completed` total, the fix tokens are not measured.

The harness removes only the scratch copies that it made in the same call (`retest-copy`, the retest outputs, the judge copies, the suite files of its manifest). It renames a stage that did not end done to `.try-<k>`. It never removes a run folder, a log, a `metrics.json`, a review, a recheck or an answer.

## Experiment 2 on a target

`variants --target <key>` runs the same chain on a target ticket below `<root>/<key>/<pr>/`. The variants C1 to C4 all work; the runbook runs only C3 and C4.

The setup of the target runs in every tree and copy that runs code:

- `runs/x-<n>`: after the clone and before the strip commit, as in `run-b`. Its home is below `runs/x-<n>`, the clock starts after it, and `metrics.json` has `setup`.
- Each fix tree `runs/c<N>-<n>/tree`: after the clone and before the forked session. Each file that the setup makes and that git does not ignore goes into `<tree>/.git/info/exclude` as an anchored line (`/gen.txt`, with `\` before `*`, `?`, `[`, `!`, `#` and `\`). So a setup file never counts in the fix diff, but a session file with the same name in another folder (`src/gen.txt`) still counts. The fix notes say `setup files excluded: <n>`.
- Each retest copy: the copy gets the sandbox base `.claude/bootstrap.json` back, then the setup.

The review and recheck `code/` folders get no setup, because no session runs code there.

A failed setup gives `failed: target setup <cmd> exit <code>` in a run, and `<snapshot> retest failed` in a retest. A setup stopped by a signal ends the chain with exit 130, 143 or 129.

Known failure: the strip commit of B and of `x-<n>` holds the setup files that git does not ignore. A setup in a tree or copy of such a result that writes one of these files with other content fails with `setup changed tracked files`. This is not an install failure.

The retest of a target runs each changed file (added, copied, changed or renamed) that matches `testPattern`, by the judge rules of the target. A changed file with no judge rule is a support file: it goes into the copy and does not run.

Every Claude session of the chain gets the deny paths of side B: the other worktrees and `target.deny`. Every stage, Claude and Codex, gets the leak scan of the same list. Codex has no path deny, so the leak scan is its only check.

The Codex sandbox gets no new writable root. A `pnpm install` inside a Codex session fails (no network, no write to the package store). The setup has already installed the packages.

`rescan --target <key> --ticket <n>` also measures the stages of a target again, with `target.deny` in the leak needles.

A target with `rules` adds one paragraph to the review and recheck prompts, before the answer line: `The project has these hard rules; a change that breaks one is a finding (kind bug):`, then one `- <rule>` line per rule. A target with no rules (and claude-config) keeps the prompts as they are, so the results stay comparable. A done review is used again also after the rules change: run a new ticket to measure the rules.

## Script checks

The script checks of a target (`checks`) are measurements of each result: A (the merge commit), B, `x-<n>` and each fix `c<N>-<n>`. `variants` runs them, one by one, while no session runs:

- A and each snapshot: after the snapshot retests, before the reviews.
- Each fix: after the fix retests, before the rechecks.

A result runs its checks on its retest copy (`runs/<run>/retest-copy`), with the target setup and the env of the retest (home `runs/<run>/checks-home`). The mark `runs/<run>/retest-copy.ok` tells that the copy has the result commit and a setup that passed; with no mark, the harness makes the copy and runs the setup first. A runs its checks on the control copy of the merge (`judge/merge`). The output of each check goes to `runs/<run>/checks/<index>-<label>.log`.

Each check gives `{ label, exit, errors, firstLine }` in `metrics.json` `checks`. `errors` is the count of a known summary line (ESLint, oxlint, tsc), else the count of the lines with `error` when the exit code is not 0. `firstLine` is the first line with `error`, else the first line, with the copy path removed.

A check that cannot start (a missing command, a failed setup), that runs longer than 20 minutes, that a signal stops, or whose `needs` command fails is `not run` (`notRun: <reason>`, `exit` null). It is never a pass, and the next `variants` call runs it again. A check with `paths` and no matching changed file is `skipped`. The changed files of A are base to merge; of B, `x-<n>` and a fix, the strip commit to the result commit.

The checks of a result run once per result commit (`checksCommit`). The fix prompt gets the failed checks of its snapshot: `- failed: <label> (<command>), exit <n>, <k> errors: <first line>`, or `all passed`.

A check setup that a signal stops ends the chain with `chain stopped: <run> checks stopped: signal`. Any other check error is a line of the output (or a note of the fix) and stops nothing.

## The judge v2

`judge2` judges the results of A, B and C1 to C4 against the same requirements. It holds the sandbox lock.

The requirement list is made once per ticket from the plan text only, by Codex in a folder that holds only `plan.md`. It is kept in `judge/v2/requirements.json` and never made again; delete the file to make it again.

Each result goes to a blind Codex judge in a new temp folder outside the sandbox: `plan.md`, `requirements.json`, `change.patch` and `code/` (the files of the result commit, with no `.git`). The folder leaves out `.plans/`, `changelog.d/`, the stripped agent config and every `CLAUDE.md`: `git archive` does not unpack them, and no path is deleted through a symlink. After the unpack, each symlink of the result commit that leads out of its folder is removed (the link only, never its target), so a judge never reads another result, the sandbox or the home folder through a link. The judge v3 `base/`, `code/` and `r<k>/` folders use the same rule. A variant folder holds no hidden test file of the merge. The prompt names no variant.

The judge gives each requirement `met`, `partial` or `missing`, and lists its findings as `defect` or `difference`. A `difference` never counts as a defect.

Each defect goes to an independent Claude confirm step (read-only). A defect counts only when the confirm step says `confirmed` with a file and a quote, and the quote is in that file of the result commit.

The hidden tests run on the merge commit (the control, `judge/merge`) and on the result of each variant. A hidden test is `new` when its name is not in the base version of its file, else `existing`. A name that the base holds only in another form, for example a template string, counts as `new`.

A variant failure that also fails on the merge commit moves to `excluded`. A file with no result, a file that fails before its first test, and a file whose control run has no result count as `unjudged`, never as passed.

Side A has no run tree: its hidden result is the control run, and its blind diff is the base to the merge commit. A failed hidden test counts as a confirmed defect of the `test` kind.

Time caps: requirements 30 minutes, judge 30, confirm 20. A quota stop ends `judge2` with exit 3; the other failures are listed and the command exits 1.

A `judge2` call with no `--variants` keeps a variant that it judged before: its line is `<V>: kept (judged before)`, and it starts no judge or confirm session for it. A variant is kept when `judge/v2/<V>.json` is done, with the same result commit, the same control run (`controlId`) and the same judge models and effort (`judgeBy`), its `quality2` has the same requirement list and no unjudged file, and today's control run has no unjudged file. The control run still runs on each call. A call with `--variants` judges the named variants again. Example: a quota stop after A and B, then `judge2 --ticket 344` again keeps A and B and judges C1 to C4.

## The judge v3

`judge3` measures the results of A, B and C1 to C4 with hidden acceptance tests that are written from the plan before any implementation is read. Reason: the hidden tests of `judge2` are A's own tests, so a test that checks A's exact names can fail on a correct variant.

It runs on claude-config tickets and on target tickets (see The judge v3 on a target). It holds the sandbox lock. No variant runs again.

Two writers, one per provider: Claude writes one suite, Codex writes the other, in parallel. Each writer is read-only and works in a new temp folder outside the sandbox with `plan.md` (the plan text of `runs/b-<k>`, the plan that every variant got), `requirements.json` (the `judge2` list) and `base/` (the files of the base commit, with no `.plans/`, no `changelog.d/`, no stripped agent config and no `CLAUDE.md`). The folder holds no result of A, B or C1 to C4.

The writer tests only the behaviour that the plan states, and uses only names (paths, exports, commands, options, output texts) that the plan states or that exist in `base/`. A requirement that the plan gives no name for goes to `untestable`, with the reason.

A test of prose (Markdown, skill and template text, messages) checks the rule, not the wording: the writer compares with no case and with runs of spaces made one space, and checks the key terms, their order or the presence of the rule. The writer never copies a whole sentence of the plan into an assertion. Code names, file names, commands, options and labels that the plan names exactly can be checked exactly.

The writer answers in JSON; the harness writes the files. Each file is `<folder>/ab-v3-<engine>-<n>.test.mjs`. The folder must be a normalized relative path, must exist in `base/` with its real path below `base/`, and must be a `test/` folder or lie below one; else the writer fails with `failed: bad answer`. Each requirement id must occur in a `covers` list or in `untestable`. An answer with no file is a done suite with 0 tests.

The suite of each engine is kept in `judge/v3/<engine>/tests/`. A later call reuses a done writer only when its `promptHash` (the SHA-256 of the writer prompt) is the current one; delete the folder to write it again. A writer that did not end done, or that has another or no `promptHash`, is renamed to `.try-<k>` and runs again. The triage and the wording check use the same rule with their own prompts. So a `judge3` call after a prompt change writes new suites, and the old stages count as tries in `cost.json`: the judge v3 cost line of the report about doubles.

The base run: both suites run on a copy of the base commit (`judge/v3/base`). A test that passes there is `regression`; a test that fails there is `new`; a test of a file with no result there is `unknown` (it counts in the pass rate, not in the new or regression sums).

The merge run: both suites run on a copy of the merge commit (`judge/v3/merge`). Each failing test goes to a triage of the other provider (Codex triages the Claude suite, Claude triages the Codex suite). The triage works read-only in a new temp folder with `plan.md`, `failures.json`, `tests/` and `code/` (the merge commit files). It marks each failure `a-defect`, `bad-test` or `wording-only`, with quotes. `wording-only` means: the code states the rule of the plan in other words, and the test fails only on the exact wording. A code name, file name, command, option or label that the plan names exactly must stay exact: a change of it is not wording.

The harness checks the quotes. An `a-defect` counts only when its plan quote is in `plan.md` and its code quote is in the named file of the merge commit (or the code quote is empty and the plan names a file that the merge commit does not have). A `bad-test` counts only when its test quote is in the failing suite file, and its plan quote is in `plan.md` (or the plan quote is empty and `why` names an assumed name in backticks that is in the test quote and is neither in `plan.md` nor in `base/`). A `wording-only` counts only when its plan quote is in `plan.md`, its test quote is in the failing suite file, its code quote is in the named file of the merge commit (never a suite file), and each backticked name of the plan quote that is in the failing suite file is also in the code quote as a whole name (no letter, digit, `_` or `-` right before or after it, and no `.`, `:` or `/` that joins it to more of these characters, so `npm run check-extra` and `npm run check:fix` do not keep `npm run check`). Any other answer is `unsure`.

A quote counts only when it has a letter or a digit and is whole lines of its file (leading and trailing spaces do not count), or a part of a line with at least 20 characters. Example: `a = 2` is no quote of the line `export const a = 2;`; the whole line is.

A file that fails before its first test on the merge commit is one triage item with the name `<load>`. As `a-defect`, the file is one kept unit: a result passes it when the file loads and none of its tests fails. As `bad-test` or `unsure`, the whole file leaves the kept set.

The kept set: each test that passed on the merge commit, plus each `a-defect`. These leave it: `bad-test`, `unsure`, `wording-only` (reason `wording only`, `source: triage`), a duplicate name in one file, a test with `# SKIP` or `# TODO` on the merge run (`skipped on merge`), and every test of a merge file with no result (`unjudged on merge`).

The name-guess check: a kept test that fails on a result with a missing export, function, constructor or module is checked by a script. When the missing name is neither in `plan.md` nor in `base/` (a file text, or for a module the whole repo path of a file: `src/new.mjs` is not `other/src/new.mjs`), the test leaves the kept set for every result as `name not in plan`. Reason: such a test passes on A (A used that name) but fails a correct variant for a name that the plan never gave.

The results: A is the merge run. B is `runs/b-<k>` of the judge; C1 to C4 are their newest done fix runs. Each result gets a copy `judge/v3/<V>-copy`, and both suites run there once. A flaky test can fail once.

The wording check: after the name-guess check, the harness collects per result the failures of the kept tests that are not `a-defect`: a named failure in a file that loaded, that is not a shape failure. A is never collected. Each result with a collected failure gets a label `r1`, `r2`, … in the order of the results; no variant name reaches a judge. Per suite, a wording check of the other provider works read-only in a new temp folder with `plan.md`, `failures.json` (each path of the result copy is `<result>`), `tests/` and one folder `r<k>/` per label (the files of that result, with its submodule files, with no `.plans/`, no `changelog.d/` and no `CLAUDE.md`). It marks each failure `wording-only` or `real`, with the same quotes and the exact-name rule, but the file and its quote come from `r<k>/`. The file must be a normalized relative path below `r<k>/`, with its real path below it, and never a suite file; else the item is `unsure` and no file is read.

A kept test leaves the kept set for every result (reason `wording only`, `source: wording`) only when each result that fails it has a collected failure with a counted `wording-only`. One failing result with no collected failure (a shape failure, a load failure, a skip, a missing name, a second failure of the same test name) or with `real` or `unsure` keeps the test. When a result of the call did not run, no wording check runs and no test leaves by wording: `judge3` prints `wording: not checked (<variants> did not run)`. Its `why` has `result r<k>: <the result quote>` per result. `judge3` prints `wording <suite>: <n> checked, <k> wording only` and, when tests left, `wording drops: <k> kept tests dropped (wording only)`. The `results` map of `judge/v3/<suite>-wording/metrics.json` gives the variant of each label. A done wording check is used again only with the same merge, suite hash, failures, prompt and results.

The score counts only the kept names of the TAP output. A kept name that a loaded file does not list counts as a fail. A `# SKIP` or `# TODO` test counts as a fail. A file that does not load counts each kept name as a fail. A file with no result counts its kept names in `unjudged`.

`kept.json` holds the kept and dropped tests of each suite, the leak of each suite (the writer, triage, wording and requirements leaks), the `triage` and `wording` records of each suite (`{ failuresHash, tree }` of the stage that the kept set used, or null; `rescan` counts a stage only with the same `failuresHash` and `tree`), the `writer` record of each suite (`{ tree }` of the writer session; `rescan` refreshes nothing when a writer has another `tree`, and an old `kept.json` with no `writer` record skips this check) and the `keptId` (the start of the SHA-256 of the lists and the suite hashes). Each `quality3` holds the `keptId` it was made with. A `--variants` call with a smaller list can change the `keptId`; the results that it did not score then show `v3 stale` until a call with the full list.
A listed result whose copy fails or whose suite run does not end gets no new score, and the call removes its older `quality3` (`<V>: older quality3 removed (no run in this call)`), so the report shows `not judged`, not an old score.

Hidden rule: the writers, the triages and the wording checks work outside the sandbox; the Claude sessions cannot read the sandbox, the main checkout or its other worktrees. Every writer, triage and wording check gets the leak scan: a read of the main checkout, of another worktree or of a sandbox path is `leak suspected`. A Codex session can start in a subfolder of its temp folder, so a Codex stage has start folders: the writer `base/`, the triage `code/` and `tests/`, the wording check `tests/` and `r1/` to `r5/`. A `..` path from the temp folder is cleared only when the path from each start folder stays inside, and the path goes to an input file of the stage (`plan.md`, `requirements.json` or `failures.json`) or into a start folder. Example: `cat ../plan.md` of the Codex writer is no leak. Limit: any other `..` path stays a hit, also when it is harmless. A Claude stage has no start folders. A suite with a suspected leak shows `leak suspected` in the report and the ticket does not count in v3 mode. The suites are in `judge/v3/`, which side B cannot read.

`variants` and `run-b` refuse with exit 2 when `judge/v3/` exists (`judge v3 tests exist: the implementers must run before judge3`). They check it under the sandbox lock.

File safety: the harness copies a suite file into a copy only when no file of that path exists there; else that copy fails with `failed: name collision <path>` and no file changes. It writes the manifest `<copy>/.ab-v3-installed-<engine>.json` before the copy and removes exactly its files after the run. A manifest that a stopped call left is used at the next call: its files are removed only when their text is unchanged; else the run fails with `failed: leftover changed <path>`. A symlink is never followed: a manifest path that is a symlink (also a dangling one) or not a plain file gives `failed: name collision .ab-v3-installed-<engine>.json`, and a listed file that is a symlink gives `failed: leftover changed <path>`.

Bias that stays: a test that compares an output text that the plan does not quote, and that A happens to match, passes on A and is never triaged. The writer prompt forbids it; the report shows the fails of the kept tests per result.

The cost of the 2 writers, the 2 triages and the 2 wording checks is in `judge/v3/cost.json` (`stage`: `writer`, `triage` or `wording`; a triage or wording check runs on the other engine than its suite), with every try (`try: true` for a stopped or failed stage). It is the same for every variant and is never added to a variant total. A stage with no usage reading of its own engine keeps `total: null` and counts in `unmeasured` of that engine. A stage with an unmeasured Codex session also counts there. The totals hold only the measured usage, so they are low when `unmeasured` is more than 0.

Time caps: writer 30 minutes, triage 20, wording check 20. A quota stop ends `judge3` with exit 3 and frees the lock; a failed writer, triage or wording check gives exit 1 and writes no `kept.json` and no `quality3`.

A `judge3` call that ends early (a quota stop, a failure) still leaves `judge/v3/`. From then on, `variants` and `run-b` refuse that ticket. Rule: run every variant of a ticket before `judge3`.

## The judge v3 on a target

`judge3 --target <key>` runs on a target ticket. A target with no `acceptance` field is refused with exit 2: `targets.json: <key>.acceptance is missing: judge3 needs it`.

`judge2` still refuses a target ticket: `judge2 does not judge target tickets: judge3 makes their requirement list`. When `judge/v2/requirements.json` is missing, `judge3` makes it first, with the same Codex session as `judge2`. That session gets the leak scan of the deny paths; a suspected leak there marks both v3 suites `leak suspected`. A failed list ends `judge3` with exit 1, and a quota stop with exit 3. Both end the call before `judge/v3/` exists, so `variants` and `run-b` still run on that ticket (the list reads only the plan text).

A requirement try that is not done moves to `judge/v2/requirements.try-<k>/` and gets one item in `judge/v2/requirements-tries.json`. When an earlier call ended during the session (its process stopped), the next call moves the files that it left to a `.try-<k>` folder first, with the status `stopped: left by an earlier call` and no measured tokens. A done try keeps its answer as `judge/v2/requirements.answer.done.json` and its Codex log as `judge/v2/requirements.codex.done.jsonl`, so a later call does not take it as left over. The first `judge3` call that makes the list writes the stage `requirements` of `judge/v3/cost.json`, and each later call writes it again from these files, so a try is never lost and never counted twice.

The writer answer has a `suffix` for each file. A target allows the suffixes of `acceptance.suffixes`; a claude-config ticket allows only `.test.mjs`. The file is `<folder>/ab-v3-<engine>-<n><suffix>`. For a target, the whole path must match `testPattern` and a judge rule with the format `jest-json`; the `test/` folder rule applies only to claude-config. Else the writer fails with `failed: bad answer (suffix <s>)` or `failed: bad answer (folder <f>)`. Example: when `testPattern` matches e2e files only below `test/`, the file `src/x.e2e-spec.ts` fails with `folder src`. A writer answer from before the `suffix` field is used again with no new check.

The writer prompt of a target names the allowed suffixes, the `testPattern` text, the `match` text of each judge rule, and the framework: "use only the test framework of the repo: <framework>; import only packages that `package.json` of `base/` names". The writer's `base/` and the triage's `code/` hold the submodules of the ticket.

Every copy that judge v3 runs (base, merge and each result) gets the sandbox base `.claude/bootstrap.json`, then the setup. So each copy runs the same base test command, never the one of a variant or of the merge. A failed setup of `judge/v3/base` or `judge/v3/merge` ends `judge3` with exit 1 and the line `judge3 setup failed: v3/<name> <cmd> exit <code>`, before any suite run or triage. A failed setup of a result copy counts every kept name of that result in `unjudged`. A setup stopped by a signal ends `judge3` with exit 130, 143 or 129.

The suites of a target run by the judge rules and give Jest JSON (the `jest-json` format). The harness reads the passed names (`fullName`), the skipped names (`pending`, `skipped`, `todo`, `disabled`; never a pass) and up to 20 error lines of each failure before its first stack line. A file that fails before its first test is the unit `<load>`.

A file whose tests are all skipped on the merge copy drops them as `skipped on merge`. A file that the Jest or Vitest config does not collect gives no result, so its tests drop as `unjudged on merge`.

The name-guess check also reads the TypeScript and bundler forms: `has no exported member '<x>'`, `has no exported member named '<x>'`, `"<x>" is not exported by`, `(0 , _<m>.<x>) is not a function`, `Failed to resolve import "<m>"` and `Cannot find module '<m>' from`. A relative module is resolved against the folder of the test file. A module path with no JavaScript or TypeScript extension (also a dotted name such as `src/orders.service`) is known when `plan.md` names it, or when `base/` has it with `.ts`, `.tsx`, `.js`, `.mjs`, `/index.ts` or `/index.tsx`.

Every Claude writer and triage of a target gets `target.deny` in its deny rules, and every session gets it in the leak scan.

## The target report

`report --exp 2 --targets <k1,k2>` writes `<root>/report/exp2-targets.html`. It reads files only. It shows hard numbers only: no money, no success rule and no winner.

Per target, the page has one table with one row per ticket and the columns A, B, C3 and C4. Each cell shows the Claude tokens, the Codex tokens, the active minutes (the totals of The report v2, planning included), the v3 rate (Claude suite, Codex suite, both) and, when the result has them, the script checks. A ticket with no metrics shows `not run`.

A ticket does not count for a variant when the tokens are not measured, a stage has a suspected leak, or the v3 result is `no v3 result`, `v3 stale`, `v3 unjudged` or `v3 leak suspected`. The cell shows the reason.

Per target and over all targets, a summary table shows per column the counted tickets, the medians of the Claude tokens, the Codex tokens, the active minutes and the v3 rate, and the sums of the Claude and Codex tokens. Below it, the judge v3 cost per ticket and its sum, in tokens, with the requirement list included. The page names no target root.

## The report v2

`report --exp 2` reads the tickets of round 1 and the metrics of each sandbox. It reads files only.

Per ticket, the page has one column for A, B and C1 to C4. The rows: total tokens, A ÷ variant, Claude cost, active minutes, the tokens per stage, requirements met, confirmed defects by severity, hidden new and existing results, findings, fixed findings, tokens per fixed finding, the leak result and the lost tries. When a result of the ticket has script checks, the row `Script checks` shows per check `pass`, `fail (exit <n>, <k> errors): <first line>`, `not run (<reason>)` or `skipped (<reason>)`.

The total of a variant is its planning (the rule of The report) plus the implementation, the reviews, the fix and the rechecks, Claude plus Codex. A review that two variants share counts in full in each, and is named as shared. A stage with no measured tokens makes the total `n/a`: also a missing recheck of one reviewer, and an A run with a Codex session that was not measured. The tokens of lost tries are listed, not added. A fix variant takes the implementation and the leak result of the snapshot that its fix run names; when that snapshot has another result commit now, the variant total is `n/a`.

The success rule. A ticket counts for a variant only when A and the variant have a judge v2 result, measured tokens, the same requirement list (a score made before the list was made again does not count), no unjudged hidden file and no suspected leak. A variant with fewer than 5 counted tickets is `not decided`.

A variant passes when, over its counted tickets: the median of A tokens ÷ variant tokens is 3 or more; the median requirement coverage is at least A's; the sum of confirmed high defects is not above A's; the median hidden new pass rate is at least A's minus 0.05 and at least 90 %; the median hidden existing pass rate is at least A's.

A ticket with no hidden new (or existing) test still counts; only that rate is left out, with a note. A median over no ticket is `n/a` and does not fail the rule.

The hidden tests are A's own tests, so a test that checks A's exact names can fail on a correct variant. This is why the new pass rate has the tolerance of 0.05.

The winner is the passing variant with the lowest median total tokens. With no passing variant, the page says `no winner` and lists the reasons.

The second reviewer adds value on a ticket when C3 has fewer confirmed defects or a higher coverage than C1, or C4 than C2 (only tickets where both variants of the pair count). The answer: `not decided` with fewer than 3 such tickets; `not needed` when it adds value on none; `always` when it adds value on half of them or more; `only for complex changes` when every ticket where it adds value has an A diff above the median; else `not needed`.

The page also shows the extra tokens and cost of the second reviewer (C3 − C1, C4 − C2).

The judge v3 rows (only for a ticket with a judge v3 result): `Acceptance v3 (claude suite)`, `Acceptance v3 (codex suite)`, `Acceptance v3 new / regression`, `A defects found by v3`, `v3 tests dropped (bad test, unsure, wording only, name not in plan, unjudged on merge)`, `v3 passes on dropped tests` (never added to the rate) and `v3 kept tests that fail` (per result, `<suite> <file> › <test>: <error line>`, at most 10, then `and <n> more (metrics.json)`). A result scored with an old kept set shows `v3 stale (run judge3 again)`; a suite with a suspected leak shows `leak suspected`.

Below each ticket table: `Judge v3 cost: claude <tokens> <dollars>, codex <tokens> (the same for every variant, not in the totals)`; an engine with unmeasured stages adds `(<n> stage unmeasured, the total is low)`. The summary shows the v3 cost over the tickets. Neither is added to a variant total or to A ÷ variant.

v3 mode: when at least one result has a judge v3 result, the hidden new term of the success rule is replaced by the v3 term. The median v3 pass rate of the variant (kept tests of both suites) must be at least A's, with no tolerance, and at least 90 %. Example: a variant with 95 % against A's 93 % passes the term; 92 % fails it. The hidden existing term stays.

In v3 mode a ticket does not count for a variant when A or the variant has `no v3 result`, a `v3 stale` result, a `v3 unjudged` file, or a suite with `v3 leak suspected`. A ticket with no kept v3 test still counts; only its v3 rate is left out, with a note. A v3 median over no ticket is `n/a` and fails the term.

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

Experiment 2 adds these keys:

`stage`: `impl`, `review`, `fix` or `recheck` (missing on `a-1` and `b-<k>`). `engine`: `claude` or `codex`. A Codex stage has `codex: { total, unmeasured, threadId }`; `claude` or `codex` holds the usage of that session only.

`snapshot` and `snapshotCommit`: the run that a review, a fix or a recheck started from, and its `resultCommit`.

`variant`: `C1` to `C4` on a fix run. `reviews`: the review folders that the fix used.

`findings`: the checked answer of a review or a recheck. `merged`: the merged findings of a fix run, with their ids. `recheck`: per finding id of a fix run, `{ statuses, valid, fixed }`.

`retest`: the result of the changed test files of a snapshot or a fix (the shape of the hidden result of `judge`).

`checks`: the script checks of A, a snapshot or a fix: `[{ label, exit, errors, firstLine }]`, plus `notRun` or `skipped` with the reason. `checksCommit`: the result commit of the checks (the merge commit for A). `side-a` keeps both.

`quality2`: written by `judge2`: `{ requirements: { met, partial, missing, total, coverage, listId }, findings, confirmed: { high, medium, low, test }, hidden: { new: { pass, fail }, existing: { pass, fail }, excluded, unjudged } }`. `listId` is the id of the requirement list of the score (the start of the SHA-256 of `judge/v2/requirements.json` items). `side-a` keeps it. A new `judge2` of the result removes it first, so a judgment that fails leaves no old score.

`quality3`: written by `judge3`: `{ keptId, suites: { claude, codex: { pass, fail, unjudged, kept, dropped, leak } }, new, regression, unknown: { pass, fail }, unjudged, aDefects, dropped: { pass, fail }, rate, failures: [{ suite, file, name, line }] }`. `rate` is pass ÷ (pass + fail) of the kept tests of both suites, or null with no kept test. `aDefects` counts the `a-defect` tests that the result fails. `dropped` counts the result's passes and fails on the dropped tests. `side-a` keeps it.

The judge v3 stage folders (`judge/v3/<engine>`, `judge/v3/<suite>-triage`, `judge/v3/<suite>-wording`) add these keys: `tree` (the temp folder of the session, for the leak scan), `promptHash` (the SHA-256 of the stage prompt) and `stage` (`writer`, `triage` or `wording`). A wording folder also has `suite`, `merge`, `suiteHash`, `failuresHash`, `verdicts` and `results` (`[{ label, variant, resultCommit }]`).

A reader treats a missing key as null.

## Runbook of experiment 2

1. The owner sees the cost estimate of the plan and says go. No run starts before that.
2. Run `git pull` in the main checkout. Check that `codex login status` and `claude --version` work, and that the dashboard answers `GET /api/usage` (the quota guard needs it).
3. For each round 1 ticket, run `node apps/ab-test/ab.mjs side-a --ticket <n> --slug <slug>` and `node apps/ab-test/ab.mjs rescan --ticket <n>`, so A has the active minutes and the full planning.
4. Smoke ticket: run `node apps/ab-test/ab.mjs variants --ticket 290`, then `node apps/ab-test/ab.mjs status --ticket 290`. Check: every stage is `done`, no `leak suspected`, `codex login status` still works, `~/.codex/auth.json` is still a file, the `c2-1` fix tokens are below the `x-1` tokens, and the `x-1` retest result is near B's (the `variants` output prints a `<snapshot>: retest …` line for each; the full result is in `runs/<snapshot>/retest.json`; a test that fails only under Codex points at the sandbox network rule). Then run `node apps/ab-test/ab.mjs judge2 --ticket 290`. On `failed: resume` or `failed: codex login changed`, stop and tell the owner.
5. The other 5 tickets, at most 3 at the same time (one terminal per ticket): `variants --ticket <n>`, then `judge2 --ticket <n>`, in the order of `tickets.json` (#344, #340, #343, #316, #311). A quota stop (exit 3) ends the chain: run the same command again after the window resets; done stages are skipped.
5a. After the `judge2` lines of all 6 tickets: run `node apps/ab-test/ab.mjs judge3 --ticket <n>`, first #290 as the smoke ticket. The owner reads `judge/v3/kept.json` of #290 (the dropped tests, the A defects, the name-guess drops) and the leak lines, then says go for the other 5 tickets, at most 3 at the same time.
6. Run `node apps/ab-test/ab.mjs report --exp 2 --notes <notes .md>`, then `node scripts/artifact-copies.mjs --save <page>`, and give the owner the link.
7. Later, only after the owner's go: run the winner on the 6 round 2 tickets of `tickets.json`: `prepare`, `side-a`, `run-b --plan` (the Claude snapshot, also for a Codex winner, because B is the baseline), `variants --ticket <n> --only <winner>` (nothing for B), `judge2 --ticket <n> --variants A,B,<winner>`. `report --exp 2` has no round 2 page yet: until then, read the `judge2` lines and `status`.
8. Later, with its own plan: one full unit suite run per result, when the test line has the hours for it.

## Runbook of the targets

Rules for the operator: never run `ab.mjs cleanup`; never delete or move anything below `~/.cache/claude-ab-test`; never push, open a PR or comment on GitHub in the target repos. Run one command per call. Exit 3 is a quota stop: wait for the window, then run the same command again.

1. In `~/.cache/claude-ab-test/targets.json`, add only `acceptance` to each key (web: the Vitest and jsdom text, suffixes `.test.ts` and `.test.tsx`; api: the Jest and ts-jest text, suffixes `.spec.ts` and `.e2e-spec.ts`). Then run `node apps/ab-test/ab.mjs targets --check 1`.
2. Smoke ticket: the first api ticket of the list. Its sandbox exists already: never run `prepare` for it again (it refuses, and cleanup is forbidden). Run `run-b --target api --ticket <p> --plan .plans/<slug>.md` only when `status --target api --ticket <p>` shows no done B run with a plan. Run `side-a --target api --ticket <p> --slug <slug>` only when `runs/a-1/metrics.json` is missing. Then run `variants --target api --ticket <p> --only C3,C4`, `judge3 --target api --ticket <p> --variants B,C3,C4` and `status --target api --ticket <p>`.
3. The owner reads `judge/v3/kept.json` of the smoke ticket (dropped tests, A defects, name-guess drops), the leak lines and the token lines, then says go for the other tickets: api first, then web, in the order of `tickets`; at most 2 tickets at the same time, one terminal each.
4. Run `node apps/ab-test/ab.mjs report --exp 2 --targets api,web --notes <notes .md>`, then `node scripts/artifact-copies.mjs --save ~/.cache/claude-ab-test/report/exp2-targets.html --project claude-config`, and give the owner the link.
