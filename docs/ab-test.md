# A/B test harness

The A/B test harness compares our pipeline (side A) with a plain Claude session (side B) on tickets that are already merged.

This version prepares the sandbox of a ticket, runs side B and writes the metrics of each run. Plans 2 to 4 of the parent plan (.plans/20261216-113912-pipeline-ab-test-parent.md) add side A, the judge and the report.

The harness is hand-run only. A pipeline run never starts it.

## Commands

All commands are in `apps/ab-test/ab.mjs`. `--dir <path>` sets the harness root (default: `AB_TEST_DIR`, else `~/.cache/claude-ab-test`).

`prepare --ticket <n> --pr <n> [--repo <path>]` builds the sandbox of a ticket from the merge commit of its PR. Example: `node apps/ab-test/ab.mjs prepare --ticket 311 --pr 335`.

`run-b --ticket <n> [--n <k>] [--model <id>] [--max-minutes <m>]` runs side B once in a new clone (default: the next free run number, the `model` key of `~/.claude/settings.json` or the CLI default, 180 minutes). Example: `node apps/ab-test/ab.mjs run-b --ticket 311`.

`status [--ticket <n>]` prints one line per run: side, number, status, wall minutes, tokens, cost, prompts, CPU seconds, changed files and the leak result. Example: `node apps/ab-test/ab.mjs status --ticket 311`.

`cleanup --ticket <n>` removes the sandbox of a ticket. Example: `node apps/ab-test/ab.mjs cleanup --ticket 311`.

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

The hidden test files are not on disk. Plan 3 reads them from the merge commit at judge time.

`prepare` refuses a ticket that has a sandbox, a PR that is not merged, a merge commit that the checkout does not have (run `git fetch origin`), and a PR that changes the agent config.

## Isolation of side B

Each run gets its own clone, so a run never sees the result of another run.

A strip commit removes the agent config from the clone: `.claude/settings.json`, `.claude/settings.local.json`, `.claude/skills/`, `.claude/agents/`, `.claude/commands/`, `.codex/` and every `CLAUDE.md`. `.claude/scripts/` stays, because the app code imports it.

Side B starts as `claude -p` with `--permission-mode acceptEdits`, `--strict-mcp-config` and a deny list (git push, gh, curl, wget, ssh, scp, sudo, pkill, killall, web tools, and reads of the main checkout, of its other worktrees (`git worktree list`), of side A runs and of the sandbox's `ticket.json`).

Side B gets only an env allowlist: `HOME` (the fresh home, with only a symlink to the keychains), `PATH`, the locale and shell values, `AB_RUN`, `CHECK_SLOT_NO_REMOTE=1` and `CHECK_SLOT_DIR`. Tokens and dashboard values never reach it.

The prompt is the issue title and body only, read at `prepare` time.

Side B can still read files outside its clone with Bash. The leak scan flags a tool call that names the main checkout or one of its other worktrees, a sandbox path outside the run's own folder (for example `ticket.json`), the folder of another run, `../..` or the PR number, and `status` shows the run as `leak suspected`.

## The quota stop

Before a run, the harness reads `GET http://127.0.0.1:<DASH_PORT or 4899>/api/usage`.

The limit is the dashboard quota percent (or 90) minus 10. A Claude or Codex window at or over the limit, or no fresh Claude reading, stops the run before it starts (exit 3).

During the run the harness reads the usage again every 5 minutes. A window at or over the limit stops the run (`stopped: quota`). A missing reading adds a note, and the run continues.

A stop sends SIGTERM to the process group of the session, then SIGKILL after 10 seconds. The harness never stops a process by name.

## metrics.json

`v`: the shape version (1).

`ticket`, `pr`, `side`, `n`, `base`: the run.

`models`: the models of the session's init lines.

`startedAt`, `endedAt`, `wallMin`: the time of the run.

`status`: `done`, `failed: <reason>`, `stopped: quota`, `stopped: time` or `stopped: signal`.

`claude`: `{ tokens: { input, cacheWrite, cacheRead, output }, total, cost }`, or null with no result line. `codex` is null for side B.

`errors`: `{ toolErrors, resultErrors, retries }`.

`interactions`: `{ count, rule }`: the count of tool calls that would ask the owner in a normal session, and the rule text.

`load`: `{ cpuSec, samples, missed, tickets, ticketCoreSec, workerJobs }`. These are sampled lower bounds; 0 load with `missed` above 0 means "not measured".

`diff`: `{ files, added, deleted }` from the strip commit to the result commit.

`reads`: `{ agentsMd }`: the reads of an `AGENTS.md` file.

`leak`: `{ suspect, lines }`.

`resultCommit`: the commit `ab: side result` in the run's clone, or null when the commit failed.

`notes`: the notes of the run (quota readings, a failed commit).

`quality`: null until plan 3 fills it.
