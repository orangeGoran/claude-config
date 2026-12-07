# Plan: Bootstrap fleet upgrade (every project upgrades by itself) — parent plan

> **Master plan.** This file holds no implementation steps. Each phase below gets its own child plan through `/skill-1-plan`, and only those child plans are implemented. Each child plan names this file in its `- **Parent**:` line.

- **Base**: main

## Goal

The owner stops running `/bootstrap-project --upgrade` by hand in each project. When the templates in `skills/bootstrap-project/templates/` change, every registered project gets an unattended upgrade run in its own worktree, and each run ends in a draft PR. Features that a project has and the template lacks come back to claude-config as one collector PR per wave. The owner only merges PRs; a later phase lets safe follower PRs merge by themselves.

## Findings (2026-11-24)

- The dashboard already sees drift: `bootstrapStatus()` in `apps/dashboard/server.mjs` runs `render.mjs <repo> --status` and marks a project `outdated` when `renderHash` in `bootstrap.json` differs from the template hash. The chip only copies the prompt "Run /bootstrap-project --upgrade in this repository" (`bootstrapCheck()`).
- `render.mjs --status` on the 5 registered projects (run on 2026-11-24): 2 have a saved hash that differs (25 and 26 changed files), 1 is up to date (its 7 changed files are merged project text), 2 have no saved hash (30 and 31 changed files).
- The skill is interactive: Step 2 asks per changed file (merge, keep or replace), it never commits, and it prints git commands.
- A headless run cannot write `.claude/` with Edit or Write (`references/lessons.md`, lesson 10a), and most upgrade files are under `.claude/`. So an unattended run lets Claude write merged files outside the repo, and a plain Node script writes them into the worktree.
- The project's own `auto-pipeline.sh` is not the right runner: it is one of the outdated files, and it needs the plan file on `origin/<base>` (an automated run never pushes `main`).
- The Orchestrator parent plan (`.plans/20261123-100855-orchestrator-parent.md`) phase 1 adds a server event watcher. Phase 3 here can use it to see a template change on claude-config `main`.

## Decisions taken by the owner (2026-11-24, in chat)

- 1A — canary first: one template change upgrades one project first; the other projects start only after that PR is merged.
- 2A — template updates found in a project go to claude-config as a draft PR, not as a Board proposal. They are collected: one collector PR per wave, with duplicates removed (the owner checks 1 claude-config PR per wave, not one per project).
- 3A — when a run needs a value only the owner can give, it opens the PR without that part and asks in the PR (decision sheet). The other files still ship.
- The owner wants to be in the flow as little as possible. Auto-merge comes last and is off at first.

## Phases

1. **Unattended upgrade of one project** — done: merged as [PR #8](https://github.com/orangeGoran/claude-config/pull/8) (`.plans/20261124-123513-bootstrap-upgrade-run.md`). A new script `skills/bootstrap-project/scripts/upgrade-run.mjs`: worktree on `auto/bootstrap-upgrade-<hash>`, Claude merges the changed files into a run folder (`/bootstrap-project --upgrade --unattended`), the script applies them, runs `verify.mjs`, commits, pushes the branch and opens a draft PR. The PR body lists the questions and the template updates. The dashboard chip "bootstrap update" starts it and shows the run and the PR. The owner can try it on one project the same day.
2. **Template updates collector** — `.plans/20261127-230103-template-updates-collector.md`. Each run writes its `templateUpdates` to a wave list instead of only the PR body. One collector run removes duplicates, writes each feature once in `templates/` (generic, no project names), and opens one draft PR to claude-config. Owner decisions (2026-11-27):
   - 9A — the wave list is a local file per template hash, `~/.claude/pipeline-dashboard/bootstrap-waves/<template-hash>.jsonl`, one JSON line per update, never committed.
   - 10A — the owner starts the collector with a "Collect template updates" chip on the dashboard; the start is a server function (`startBootstrapCollect(hash)`) that phase 3 calls after the last run of a wave.
   - The collector works in a claude-config worktree on `auto/bootstrap-collect-<hash>` and mirrors `upgrade-run.mjs`. The new endpoint has the same access as every other `/api/*` route.
   - The plan's own defaults are in its section "Decisions taken for the owner". The main one: the wave key is a new templates-only hash (`templatesHash()`), because the `--status` hash differs per project.
3. **Waves** — done: `.plans/done/20261130-100003-fleet-waves.md` (guide: `docs/plans-dashboard.md`, "Fleet waves"). The owner wishes for phase 3 below are not in it yet. A template change on claude-config `main` (a new template hash) starts a wave: the canary project first, the others when the canary PR is merged. A fleet view on the dashboard: one row per project with its state and PR. Decided in that plan (the owner said "decide by yourself"): the canary is the member with the fewest changed files (no setting); the trigger is the existing watcher tick, which compares `templatesHash()` of the main checkout's templates (committed on the base branch and pushed) with the newest wave; the first tick only records a baseline.
4. **Owner values in the PR** — planned: `.plans/20261130-130004-fleet-owner-values.md`. A new answer that the templates need and `bootstrap.json` lacks no longer stops the render: that part stays off, the PR asks for the value, and the upgrade chat adds it after the owner's reply.
5. **Auto-merge for followers** — plan not written yet, off by default. A follower PR merges by itself only when the canary of the same wave was merged, `verify.mjs` passes, the PR has no open question, and it changes only tooling files.

## Fixes after the first runs (2026-11-30)

Three runs on 2026-11-29 each needed several owner follow-ups. Owner decisions: the template decides the workflow, project commands are never a question, questions are grouped by default, and an answer ships to the upgrade PR at once.

- a. **Impact report and answers at once** — `.plans/done/20261130-120000-bootstrap-upgrade-impact-report.md`.
- b. **The run checks lint** — `.plans/20261130-120100-bootstrap-upgrade-ends-clean.md`: the run checks the repo's lint and type check before and after the apply, and a new failure shows at the top of the PR. (Saving the kept CONFIG values into `bootstrap.json` was dropped: no exact reverse map; a CONFIG difference is never a question.)
- c. **Template updates from the end-to-end test repo** — `.plans/done/20261130-120200-bootstrap-e2e-template-updates.md`: the 12 features and the new answer fields.

## Fixes after the wave of 2026-12-01 (not planned yet)

Four upgrade PRs on 2026-12-01 needed owner follow-ups in a chat outside the dashboard. Each item below gets a child plan (one plan can carry d–h).

- d. **A ticked answer is not applied.** Not planned yet. The PR body says "The recommended answer is ticked" (`upgrade-run.mjs`), but no step applies it: two PRs shipped option B while A was ticked. The text must say that a tick is the recommendation only, and the owner's answer must ship to the PR (the upgrade chat).
- e. **The run misses the repo's own checks.** Not planned yet. `verify.mjs` runs only `lintCheck` and `typecheck`. It missed an unused constant in `plan-lanes.mjs` (the repo's `pnpm lint` failed; `lintCheck` was empty) and a root `AGENTS.md` over its 30,000-byte limit (the repo's instruction-file test failed). The run must also run the full lint script when `lintCheck` is empty, and the repo's instruction-file test when it has one.
- f. **An edit of `bootstrap.json` needs `--rehash`.** Not planned yet. A follow-up that changes an answer (for example `testScoped`) changes the render hash, and the dashboard shows "bootstrap update" again for a project that is up to date. Every step that edits `bootstrap.json` (the upgrade chat) runs `render.mjs . --rehash` after the edit.
- g. **The collector error says too little.** Not planned yet. A failed check shows only the last assertion line (`expected: true … diff: 'simple'`), with no test name. The chip must name the failing test and say in plain words what the collector does.
- h. **The dashboard repo shows no upgrade state.** Not planned yet. `server.mjs` gives no bootstrap status for its own repo (`root === DASH_REPO`), so an outdated claude-config looks up to date. Show a hint chip: "upgrade by hand: `/bootstrap-project --upgrade`, after the collector PR".
- Done 2026-12-01: the **upgrade PR #n** chip opens the upgrade chat (PR view beside the run's Claude session) instead of GitHub, when the run has a chat.

## Follow-ups of phase 4 (owner decisions 2026-12-02, on PR #36)

Two child plans, not written yet:

- i. **`--set` edge cases** Not planned yet. (decision 3A, one plan). (1) A retry of a changed value after a stop: when `AGENTS.md` waits for a hand merge and the session stops, the same `--set` again says `outdated: true` and `rehash: false`, so nobody runs `--rehash` and the dashboard shows "bootstrap update" (F15, `render.mjs` `setValues()`). The script cannot see that the setup was current before the first `--set`: store that fact in `bootstrap.json` (a format change). (2) A test for the `config` result of `--set` (a CONFIG-only change of a `.claude/scripts/` file), with a test template that uses an owner value in a CONFIG block (B11).
- j. **The dashboard shows missing owner values** Not planned yet. (decision 4A). A project whose templates are current but whose answers lack a value ends "nothing to upgrade", so no PR asks for it (F16). `bootstrapStatus()` in `apps/dashboard/server.mjs` already runs `render.mjs --status`, which returns `pending`. Show it on the project: "1 value missing: `changelog.validateCmd`", with the `render.mjs . --set '<key>=<value>'` command.
- Decided on PR #36: F12 stays (the "before" render of `--set` keeps the old value of a key that has one, against plan D6; decision 1A). F8, F17 and F18 are fixed in PR #36 (decision 2A).

## Owner wishes for phase 3 (2026-12-01)

- **Upgrade all or selected projects.** Not planned yet. The Fleet drawer lets the owner pick projects, not only "all outdated, canary first".
- **The Fleet drawer explains itself** (#87, owner report 2026-12-07) — `.plans/20261207-202948-fleet-drawer-explain.md`: an intro and a "How it works" fold, the wave line says if it is for the current templates and what it waits for (who acts), tooltips on each button, role and state, and the hidden-projects line says how to show them. Why an old wave stayed while the current templates were ready is #88, outside that plan.
- **The drawer says what a new wave waits for** (#88, 2026-12-07) — `.plans/20261207-204621-fleet-new-wave-wait.md`: no stuck wave was found (the new wave started 4 min after the templates push, after the fresh status checks); the drawer now names the projects that still wait for a check, says when the watcher runs in another dashboard or is off, and hides Start wave while a new wave starts by itself. The wave rules do not change.
- **The conductor tracks the upgrades.** Not planned yet. Upgrade events (run started, PR opened, PR has N questions, check failed) go to the conductor chat. The conductor tells the owner, takes the answer (A or B) and sends it to the upgrade chat with `dash send` (conductor plan 3b), which applies it, checks it and pushes. The owner talks only to the conductor in Shipyard.

## Related, outside this parent

- **Test slot instead of one run at a time.** A repo whose runs share one app, one database and one rate limit (the end-to-end test repo) locks the whole pipeline run. Lock only the steps that run the end-to-end tests against the app (the test step, the repeat runs in verify, the ship gates), so implement and review run in parallel. Probably a template change for every project with a shared local app.

## Open decisions

- Phase 3: which project is the canary — decided (2026-11-30, phase 3 plan): the project with the fewest changed files, no setting.
- Phase 3: the trigger — decided (2026-11-30, phase 3 plan): the Orchestrator phase 1 watcher tick (no timer of its own), on a new `templatesHash()` of the main checkout's templates.
- Phase 5: the exact list of "tooling files" that an auto-merge may touch. Decided in the phase 5 plan.
