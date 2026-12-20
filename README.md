# claude-config

<img src="apps/dashboard/page/icon.svg" alt="Shipyard icon" width="96">

**This is not a harness. It is one layer higher: an orchestrator that starts harnesses (Claude Code, Codex) and tells them what to do, step by step: plan, implement, test, review, open a PR.**

In one repo: a local dashboard (Shipyard) that runs plan files in the background, plus global rules and skills linked into `~/.claude/`.

## Why



https://github.com/user-attachments/assets/51867778-8650-4512-a50c-2b0b002580b3



Claude Code is good at implementing a well-written plan. Three things got in the way of using it that way:

| Problem                                                                                                                                               | What this repo does                                                                                                                                                                 |
| ----------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **You babysit it.** A task runs in your terminal, one at a time, and you sit there approving each step.                                               | The dashboard launches a plan in the background, with its permissions set up front, and runs several plans at once, each in its own git worktree. You come back to a finished diff. |
| **You lose track.** Plan files are spread across many repos and clients. Nothing shows which plans are running, finished, or waiting for your review. | One page lists the plans of every registered project, with what is running and what needs your review pinned to the top.                                                            |
| **Your setup drifts.** Rules and skills get copied by hand to each machine and slowly go out of sync.                                                 | `CLAUDE.md` and the skills live here, under version control, and are symlinked into `~/.claude/`. A `git pull` brings a change to every machine.                                    |

## Quick start

The three commands below download this repo and set it up. Setup asks which parts you want: the global rules and skills, the dashboard, or both. It asks again before each change, so nothing happens without your yes.

You need [Claude Code](https://claude.ai/code), git and Node 18 or newer. The dashboard part also needs macOS and [Homebrew](https://brew.sh). On Linux, you can still run the dashboard by hand: `node apps/dashboard/server.mjs`.

```bash
# Download this repo to ~/Workspace/claude-config
git clone https://github.com/orangeGoran/claude-config.git ~/Workspace/claude-config

# Go into it
cd ~/Workspace/claude-config

# Set it up: asks which parts you want and confirms each change (--yes skips the questions)
scripts/setup.sh
```

### After setup

That's it. Setup opens your dashboard at **[https://shipyard.test](https://shipyard.test)** (or the domain you typed), in Shipyard (the Mac app) when you built it, else in the browser. Next:

1. **Add your first project.** The guide on the dashboard finds your repos and walks you through it. Step by step with screenshots: [Add a project to the dashboard](docs/add-project.md).
2. **Write a plan.** Put a Markdown file in the project's plans folder (`.plans` by default) that says what to change and how to check it. It shows up on the dashboard.
3. **Launch it.** Open the plan and click **▶ Launch now**. Come back to a finished diff.
4. **Use the skills.** In Claude Code, in any project, type `/commit-message`, `/pr`, `/hand-review`, `/merge-review`, `/merge-parent`, `/browser-usability-test` or `/bootstrap-project`.

Skipped the dashboard part? Run `node apps/dashboard/server.mjs` and open [http://127.0.0.1:4899](http://127.0.0.1:4899).

To change your choices later, run `scripts/setup.sh` again. Every question it asks: [docs/setup.md](docs/setup.md).

## What's inside

- **Plans dashboard**: lists the plan files of your projects and runs them with Claude Code, several at once. [Guide](docs/plans-dashboard.md) · [Add a project](docs/add-project.md)
- **Shipyard** (optional Mac app): the dashboard in its own window, with the ⌘ keys that a browser keeps for itself (⌘1–9, ⌘W, ⌘K, ⌘L, ⌘B, ⌘,, and ⌘+ / ⌘− for the page size). The page's header row is the window's title bar. Closing the window only hides it, so runs and chats keep going. Setup asks to build it; `npm run build-app` builds it again. [Guide](docs/plans-dashboard.md#mac-app)
- **Scout**: looks for work every morning (red CI, flaky tests, stuck PRs, security alerts, production errors, slow endpoints) and proposes it on the dashboard. You confirm before anything is planned. [Guide](docs/scout.md)
- **`CLAUDE.md`**: global rules, loaded in every project.
- **Skills**: each one is optional. A project skill with the same name wins over the global one.

| Skill                                               | What it does                                                           |
| --------------------------------------------------- | ---------------------------------------------------------------------- |
| [`/commit-message`](skills/commit-message/SKILL.md) | Writes a Conventional Commits message for your changes. Never commits. |
| [`/pr`](skills/pr/SKILL.md)                         | Opens a pull request from one branch into another.                     |
| [`/hand-review`](skills/hand-review/SKILL.md)       | Walks you through a diff one stop at a time.                           |
| [`/merge-review`](skills/merge-review/SKILL.md)     | Explains a merge: what users see, what to check, what changed inside.  |
| [`/merge-parent`](skills/merge-parent/SKILL.md)    | Merges the parent branch (usually `develop`) in, fixes conflicts, checks and pushes. |
| [`/browser-usability-test`](skills/browser-usability-test/SKILL.md) | Tests a page of your local app in a real browser and reports bugs with evidence. Needs `npm install --prefix skills/browser-usability-test` once. |
| [`/bootstrap-project`](skills/bootstrap-project/SKILL.md) | Sets up a repo for the plans dashboard in one go: AGENTS.md, the numbered skill chain, the pipeline scripts, `.plans/` and the registration. Asks a short interview first. `--upgrade` shows what changed in the templates. |

To install a skill that was added after your setup, run `scripts/setup-claude.sh` again, or link it by hand: `ln -s ~/Workspace/claude-config/skills/<name> ~/.claude/skills/<name>`. Start a new Claude Code session after that.

## Working on this repo

This repo uses its own plan pipeline. The rules for each change are in [AGENTS.md](AGENTS.md), and the parent plan is [docs/roadmap.md](docs/roadmap.md) (with links to the parent plans of big work).

The stack: Node.js 18+ ES-module scripts with no dependencies (`npm test` needs Node 20.11+ for `--test-timeout`), Bash, and a plain JS/CSS browser page. Package manager: npm.

1. `/skill-1-plan <what>` writes the plan in `.plans/` and validates it.
2. Push the plan to `main` and launch it in the plans dashboard.
3. The run implements, tests and verifies the plan in its own worktree, then opens a draft PR.
4. Review and merge the PR, then run `bash .claude/scripts/auto-pipeline.sh --cleanup <slug>`.

| What | Command |
| --- | --- |
| Test (full) | `node .claude/scripts/check-slot.mjs full` (runs `npm test` in the test line) |
| Test (one file) | `node .claude/scripts/check-slot.mjs one <file>` (runs `node --test <file>` in the test line) |
| Restart the dashboard service | `npm run restart` (the live chats keep running) |
| Build and install the Mac app (Shipyard) | `npm run build-app` |
| Run usage (one pipeline run) | `node .claude/scripts/run-usage.mjs <run .log>` |
| Run a test dashboard by hand | `DASH_PORT=4911 DASH_NO_OPEN=1 DASH_WATCH_MS=0 node apps/dashboard/server.mjs` (stop it by its PID) |

`AGENTS.md`, section **Commands**, has the full list.

## Development

- Plans live in `.plans/`. The rules for plans are in the **Plans** section of [AGENTS.md](AGENTS.md#plans).
- Run reports live in `.plans/auto-runs/`. Git ignores this folder, so the reports stay on your machine.

## Author

Goran Tubic ([@orangeGoran](https://github.com/orangeGoran))

## License

[FSL-1.1-ALv2](LICENSE) (Functional Source License 1.1, Apache 2.0 future license, a [Fair Source](https://fair.io/) licence). You can read, use, change and share the code for any purpose except a competing commercial product or service. Each version becomes available under Apache 2.0 two years after its release. Versions published before 2026-12-08 stay available under the MIT licence.
