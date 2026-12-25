# Checklist: target state, interview, hand-off

TLDR: this file says what a bootstrapped repo contains, which questions the skill asks (and where each answer goes in `bootstrap.json`), and the exact hand-off message.

## Target state

After the bootstrap, the repo has these files. "Module" files exist only when the module is on (all modules are on by default, except contracts-jump).

| Path | Source | Notes |
| --- | --- | --- |
| `AGENTS.md`, `CLAUDE.md` (`@AGENTS.md`) | core | Hard rules, Layout, Code rules, Plans, Workflow, Git, Commands. No Status or change history. When the root `CLAUDE.md` has another job (for example global rules linked into `~/.claude/`), the shim is `.claude/CLAUDE.md` with `@../AGENTS.md`, and the render leaves the root file alone |
| `README.md` | core | Lean, ASD-STE100 |
| `.editorconfig` | core | Kept when the repo has one. The `[Makefile]` block only when the repo has a Makefile |
| `.gitignore` | core + modules | Merged: missing lines are appended, nothing is removed |
| `.claude/settings.json` | core | `$schema`, allow (repo read/edit, read-only git, real commands), deny (destructive only), hooks (the core test-line hook, then modules), attribution `""` |
| `.claude/bootstrap.json` | interview | The answers, for `--upgrade` |
| `.claude/agents/plan-validator.md` | core | With `## Limits` |
| `.claude/skills/skill-1-plan`, `skill-validate-plan`, `skill-auto-validate-plan`, `apply-validation`, `skill-2-implement`, `skill-3-test`, `skill-4-verify`, `skill-5-ship`, `skill-auto-pipeline` | core | Fixed names (contracts.md) |
| `.claude/scripts/auto-pipeline.sh`, `plan-lanes.mjs`, `vscode-session-copy.mjs` | core | CONFIG blocks with `EDIT n` comments |
| `.claude/scripts/run-usage.mjs`, `run-usage.selftest.mjs` | core | Per-phase tokens and cost of one run; `--top [N]` adds the tool results and skill texts that the sessions carried longest in their context; reads the run log and `~/.claude/projects`, writes nothing |
| `.claude/scripts/suite-mark.mjs`, `suite-mark.selftest.mjs` | core | Records and checks the files of a green full test run, matches the changed files against `pipeline.e2ePaths` (`covers e2e`), decides whether the unit suite sees the change (`covers full`, `pipeline.unitPaths`), picks the scoped unit tests of the change since the green full run, or since the merge base when there is none (`scope full`, `pipeline.unitTestFiles`) and the failed files that may run again alone (`flaky full`); writes only `<slug>-suite-<suite>.json` and its pending file next to the report |
| `.claude/scripts/check-slot.mjs`, `check-slot-remote.mjs`, `check-slot.selftest.mjs` | core | Runs the three test rows in the machine-wide test line with a core budget; writes only the ticket, counter and budget files in `~/.cache/claude-check-slots/` and part output in the temp folder. With a `remote.json` of the local plans dashboard in the pool, a waiting part can go to the dashboard's test workers (`check-slot-remote.mjs`); a run with changes sends its base commit and a patch, or goes as a snapshot of its files; a run with submodule edits goes only as a snapshot |
| `.claude/scripts/lane-check.mjs`, `lane-check.selftest.mjs` | core | Checks the fast-lane rules R1–R6 on a plan (`plan`) or on the change of a branch (`diff`) against `pipeline.fastLane`; writes nothing |
| `.claude/scripts/run-report.mjs`, `run-report.selftest.mjs` | core | Writes the Timeline and `## Finish` lines and the `## File map` lines of a run report with the real time and file hashes, and rebuilds the finish PR body from the live body, the decision sheet and the report; writes only the report and the `--out` file |
| `.claude/scripts/ship.mjs`, `ship.selftest.mjs` | core | Prints the git facts of the ship, takes the tree mark and the "which case" of the decision sheet, makes the one commit of the plan and merges the base, for pipeline runs on `auto/<slug>` only |
| `.claude/scripts/codex-step.mjs`, `codex-step.selftest.mjs` | core | The tree mark, the hook checks and the bookkeeping of a Codex implement or test step, and the sort of the tests that still fail (`sort`: base failure, flaky or failed) and the open files after a Codex test fallback (`open`), and the scoped gate after a Codex test session (`gate`: scope, run, sort); `auto-pipeline.sh` calls mark, check, stays, gate and finish only with the codex module, and the Claude test sessions call `sort` and `open` in every repo |
| `.claude/scripts/compact-hooks.mjs`, `compact-hooks.selftest.mjs` | core | The compaction hooks of a pipeline run (`pre`: the summary instructions; `post`: the plan, the report, the phase, the `Step` lines and the handoff file after the compaction); write only Timeline lines of the report |
| `.claude/scripts/big-file-guard.mjs`, `big-file-guard.selftest.mjs` | core | The Read hook of a pipeline run: refuses a whole read of a file over 800 lines and a range over 200 lines, gives the File map line of the report, and logs each read of such a file to the machine-wide big-file read log |
| `.claude/scripts/test-line-guard.mjs`, `test-line-guard.selftest.mjs` | core | The Bash hook of every session: blocks a test runner command outside the test line and names the check-slot row |
| `.claude/skills/staging-review` | core | Only with `git.tickets.board.reviewStatus`, `git.staging` and `project.remote`: moves a ticket from `board.status` to `board.reviewStatus` when all its PRs are on staging |
| `.plans/.gitkeep`, `.plans/done/.gitkeep`, `.plans/.validations/.gitkeep` | core | |
| `.plans/<timestamp>-check-the-pipeline-end-to-end.md` | core | Only when the repo has no plan yet |
| the parent plan (`rules.parentPlan`) | core | A skeleton (Goals, Architecture, Phases, Open decisions), only when the file does not exist |
| `.codex/skills/validate-plan`, `validate-implementation`, `pipeline-implement`, `pipeline-test` | codex | |
| `changelog.d/{README,AGENTS,CLAUDE}.md`, `.claude/skills/changelog-entry`, `.claude/scripts/changelog-validate.mjs`, `.github/workflows/changelog-gate.yml` | changelog | The gate checks each entry (`summary` and `internal` always, `customer` in every language when customers see it) and the one-step version raise. With `changelog.validateCmd`, the project's own validator replaces `changelog-validate.mjs`. With `changelog.versionBy: "release"`, a PR leaves the version alone and the release sets it |
| `.claude/skills/decision-sheet`, `.claude/skills/skill-6-finish`, `.claude/decision-policy.md`, `.github/workflows/decision-sheet.yml` | decision-sheet | The policy file comes from `policy` in bootstrap.json; a run reads it, never edits it |
| `.claude/skills/test-review`, `.claude/agents/test-reviewer.md` | test-review | |
| `.claude/scripts/workflow-guard.sh`, `workflow-complete-step.sh` | step-gate | PreToolUse hook in settings.json |
| `.claude/scripts/post-edit-lint.sh` | post-edit-lint | PostToolUse hook in settings.json |
| `.claude/skills/plans-parallel` | plans-parallel | |
| `.claude/scripts/run-skill.sh` | run-skill | Manual launcher; the dashboard uses auto-pipeline.sh |
| `.claude/skills/contracts-jump` | contracts-jump | Off by default. The rules of a jump plan that the plans dashboard writes for a watched submodule |

Outside the repo (through `register.mjs`, after the owner's yes):

- `~/.claude/pipeline-projects.json`: one entry `{name, client, root, plansDir, launchers: [], short?, color?}`.
- `~/.claude/browser-usability-test/projects/<name>/project.json` (when `registry.browserTest` is true).

Not made by the skill (the owner adds them in the first plans): CI workflow, dependabot, husky, `.nvmrc`, the content of the parent plan, nested `AGENTS.md` per folder.

## Interview

The owner is not a template expert. Ask only what the owner alone can decide. Find everything else yourself and show it once, at the end, in plain words.

### How to ask

- **Max 5 questions.** Skip a question when the repo already answers it (say so in the summary instead).
- **Start each question with one plain sentence: what you need and why.** Example: "I need to know which rules every change in this project must follow, so the reviewer can check them."
- **No internal words in a question.** Never write field names (`rules.hard`, `stack.manifest`), or words like "manifest", "root files", "append-only", "CONFIG block", "hunt list", "audit rows", "parent plan", "post-edit lint". Say what it does for the owner instead ("the big plan of the project", "the command that runs the tests").
- **A real choice uses the decision format** (`## Question N of M`, the facts, one example step by step with real values, Option A (recommended) and Option B, why A; "Please reply with A or B"). Write it for this project, with real names from the repo.
- **Upgrade and adopt: show before and after in a table.** When the repo already has a value for the question (rules in `AGENTS.md` and the old skills, modules that are on, the base branch), put one table under "The facts" with one row per item: `| Item | Now (where it is today) | After | Change |`. "Now" quotes the current text in short and names the file; "After" is the proposed text; "Change" is one of `same`, `new`, `reworded`, `stricter`, `removed`, `moved`. Example row: `| Tenant scoping | AGENTS.md: "filter by tenant" | + item queries also filter by owner; e2e from another tenant | stricter |`. List removed items too, with "After" empty. Each option then says which rows it changes. In new mode there is no "Now", so a plain list is enough.
- **A confirmation is not a question.** Do not ask "confirm or change" for values you found. Put them in the summary.
- If the owner says "explain", "what?" or "I do not know": explain in 3 plain sentences with one example, give your recommendation, and offer "reply OK to take my recommendation".
- Save each answer to `.claude/bootstrap.json` at once.

### The questions (in this order, skip when the repo answers them)

| # | Ask in plain words | Fields | Ask only when |
| --- | --- | --- | --- |
| 1 | "Which rules must every change follow? I found these in your files: <list>. Add, remove or OK." (3–8 rules, each a short title + one sentence). Upgrade and adopt: the before/after table, one row per rule, including the checks and tests copied from the old skills | `rules.hard[]` | Always. It is the most important answer: the reviewer and the checks use these rules. |
| 2 | Modules (decision format): which extra parts to add. Default: all on except contracts-jump, Codex on (plan validation and each verify round; `pipeline.codexInVerify: false` keeps it out of verify). One line per module, in plain words (what it does for the owner) | `modules.*` | Always |
| 3 | Branches and merge (decision format): which branch the work goes to, and squash or merge commit | `git.*` | The repo has no `develop` + `main`, or the merge style is unclear. Mention that a free private GitHub repo cannot protect branches (403). |
| 4 | Contracts (decision format): where shared data shapes come from | `rules.contracts.*` | The repo has more than one app or package that shares data, and the files do not show the answer |
| 5 | Public or private, when the repo has no remote yet | `project.visibility` | No remote. Check the big plan for names of people, machines or clients first: history cannot be un-leaked. |

### Find these yourself (never ask; show in the summary)

| What | Fields | Where to find it |
| --- | --- | --- |
| Name, title, one-sentence summary, dashboard group, short label, GitHub remote | `project.*` | folder name, `origin`, README first line, the dashboard registry (same root) |
| Stack and the real commands (install, test, test one file, lint, lint check only, format, type check, build, refresh) | `stack.*` | the scripts in `package.json` / `Package.swift` / `pyproject.toml`. A command that does not exist is empty ("not available yet"). `lintCheck` only when a check-only script exists (for example `lint:check`). `refresh`: a command that rebuilds what a merge can make stale: a shared package build, `git submodule update --init --recursive`; empty when there is none. `nodeVersionFile`: `.nvmrc` or `.node-version` when it exists. Put `<workers>` into `test`, `testScoped` and `testE2e` where the runner takes a worker count (`jest --maxWorkers=<workers>`, `vitest run --maxWorkers=<workers>`, `node --test --test-concurrency=<workers>`, `playwright test --workers=<workers>`, `pytest -n <workers>`); leave it out when the project limits its workers itself. `pipeline.shards`: only when the runner has a shard flag (`<shard>/<shards>`). `render.mjs <repo> --gaps` lists the empty values with a suggestion; the upgrade saves and proves them (`SKILL.md` Step 2). |
| The paths the end-to-end suite covers | `pipeline.e2ePaths` | only when "Test (end to end)" is set: the files that the end-to-end tests reach (for an API: controller, DTO, guard, repository, entity, migration) and the suite's own files (the end-to-end test folder, its config and fixtures, the manifest and the lockfiles, the submodules the suite uses), as regular expressions; never an empty pattern (it matches every path); empty keeps the full end-to-end run after every change |
| The fast lane: risky paths and size limits | `pipeline.fastLane` | read `FAST_LANE_DEFAULTS` in `skills/bootstrap-project/scripts/render.mjs` and propose the list of the role (`registry.role`; an end-to-end test repo: `e2e`; a monorepo: `backend` plus `frontend`), add the project's own risky folders (payments, tenancy, crypto), and show the list in the summary for the owner's OK; `maxFiles` and `maxLines` only when the owner names other limits (defaults 4 and 150); leave it out when the owner does not want the fast lane (every plan is then full) |
| The paths the unit suite covers | `pipeline.unitPaths` | only when "Test (full)" is set: the folders the unit test runner reads (its `rootDir`, `roots`, `include` or `testMatch`), its config file, the manifest and the lockfiles, the build config it uses (for example `tsconfig.json`), as regular expressions; never an empty pattern (it matches every path); when in doubt, list the path (a missing path skips a needed run); a lockfile that the version bump changes (for example `package-lock.json`) makes every run covered, which is safe but never skips; a pattern that names `.plans/` or `changelog.d/` counts there too (one that names `changelog.d/` makes every run covered, because each run adds a release note); start each pattern with `^` (an unanchored one, for example `\.ya?ml$`, also matches the release notes in `changelog.d/` and makes every run covered); a pipeline run does not use it now (the full suite runs as a batch) |
| The test files the unit runner finds | `pipeline.unitTestFiles` | only when "Test (one file)" is set: the rule of the runner config as regular expressions over the repo path: Jest `rootDir` or `roots` with `testRegex` or `testMatch`, Vitest `include`, the files or globs of the `node --test` script, pytest `testpaths` with `python_files`. Example: Jest `rootDir: src` with `testRegex: .spec.ts$` → `^src/.*\.spec\.ts$`. Start each pattern with `^`; never an empty pattern; check the patterns against the runner's own list (for example `jest --listTests` or `vitest list`): a pattern that matches no test file gives `scoped: 0 test files`, and nothing warns; leave it empty when the runner finds every test-shaped file of the repo |
| The submodules the repo writes itself | `pipeline.generatedSubmodules` | the submodules (`.gitmodules`) that a repo command fills, for example an OpenAPI export script that writes into `contracts/`; empty when there is none. Never a submodule whose code the repo imports or tests |
| The repo's own command rows | `stack.extraCommands[]` | upgrade and adopt: the rows of the current AGENTS.md Commands table that the standard rows lack (dev server, services, contract export, preview), one `{label, cmd, note?, run?}` each. The two `run-usage` rows, the eight `suite-mark` rows, the `check-slot` row, the two `run-report` rows, the two `ship` rows, the three `lane-check` rows, the `compact-hooks` row, the `big-file-guard` row and the `test-line-guard` row are standard rows: never copy them. A merge takes the template's "Test (full)", "Test (one file)" and "Test (end to end)" rows (the `check-slot.mjs` wrapper), never the repo's raw rows. Without them an upgrade drops these rows. Set `run: true` on a row that a plan's How to verify or Browser test runs (a dev server, a test server), never on a row that restarts or deploys a real service; name each `run: true` row in the summary |
| The lint-on-edit commands and file types | `stack.postEditLint.*` | the lint and format tools in the scripts; empty when there is none. The render adds `--no-error-on-unmatched-pattern` to an `oxfmt` or `prettier` format command. `typecheck`: only when the repo's own hook already runs a project type check after each edit (upgrade and adopt), else empty |
| The big plan of the project | `rules.parentPlan` | an existing `.plans/*-parent.md` first (the newest), then `PLAN.md`, `docs/PLAN.md`. Never `docs/ARCHITECTURE.md`: it holds the stack and folders, not the plan (add it to `rules.rulesDocs` instead). None → `docs/PLAN.md` (the skill writes a skeleton). Never move or rename the owner's files. |
| Test data rule, example person for decision questions | `rules.testData`, `rules.exampleActor` | the hard rules and the roles in the code; else the defaults |
| Folders, files that plans touch, files many plans only append to, env files for worktrees, migration generator words, the test harness rules | `layout.*` | top-level folders, `plan-lanes.mjs` CONFIG when it exists, `.env.example`. `softFiles`: also the registration lists (entity list, error codes, module registry, i18n). `migrationHints`: the migration generator script (for example `migration:generate`); default `["migration:generate"]`. `testHarnessDoc`: the `AGENTS.md` of the end-to-end test folder (for example `test/AGENTS.md`), when it exists |
| The lane settings of `plan-lanes.mjs` | `layout.lanes.*` | upgrade and adopt: the `SCOPE_SECTIONS`, `SKIP_SECTIONS` and `IGNORE_PATTERNS` lists and the `areaOf` patterns of the repo's `plan-lanes.mjs` CONFIG block, when they differ from the rendered defaults. Else leave them empty |
| Plan sections the repo's plans do not have | `rules.planSections.{reference,wiring,migrations,endpointAccess}` | upgrade and adopt: `false` for each of Reference implementation, Wiring & registration, Migrations and Endpoint access that the plan template of the repo's `skill-1-plan` does not have. Else leave them out |
| Repos the runs test as they are | `pipeline.reposUnderTest[]` | a test repo whose skills record the branch and commit of other repos (for example an end-to-end repo that tests a local app). `branchEnv`: the env variable that names the expected branch, when the repo has one. Else leave it out |
| HTTP API and database migrations | `stack.httpApi`, `stack.migrations` | `false` only when the repo clearly has none (no routes or controllers; no migrations folder or migration script). Unset keeps the generic text |
| Default run mode, extra run rules | `pipeline.*` | default `pr`; leave `codexInVerify` unset (on); write `false` only when the owner says no; never write `true` when the Codex module is off; extra rules from docker compose and migration scripts |
| Commands every run needs first | `pipeline.preflight[]` | a generator whose output is gitignored and that the checks or the browser test read (for example a `theme:generate` script that `predev` / `prebuild` runs, but `vite` alone does not). Never a command that changes tracked files (`generate:types` on committed types): the preflight stops when the tree is not clean |
| The project's own checks per hard rule, the tests each rule needs, the validator's extra "never" limits | `rules.hard[].details`, `rules.hard[].tests`, `rules.validatorLimits` | In adopt and upgrade mode: copy them from the repo's existing `plan-validator.md`, `skill-1-plan`, `skill-3-test`, `skill-4-verify` and `apply-validation` (one short line each). Then the render keeps them, and no file needs a hand merge. `validatorLimits`: only what the generic validator limits lack (for example "load a page", "change a storage object"); never restate the generic lines, which stay in every validator |
| The plan headings | `rules.planSections.{goal,context,steps,tests,verify}` | In adopt and upgrade mode: the `##` headings of the plan template in the repo's `skill-1-plan` (for example `Requirement`, `Implementation steps`, `Tests to write`, `Final verification`). Leave it out when they are the defaults (`Goal`, `Context`, `Steps`, `Tests`, `How to verify`). Without it, an upgrade renames the headings, and `plan-lanes.mjs` and the skills no longer find the sections of the existing plans |
| Changelog languages, version file, who sets the version, validator, summary, extra list fields and the no-entry form | `changelog.locales`, `changelog.versionFile`, `changelog.versionBy`, `changelog.validateCmd`, `changelog.summary`, `changelog.extraLists`, `changelog.noEntry` | the existing `changelog.d/README.md` or validator (`LOCALES`), else the product's launch languages in the big plan or SoW, else `["en"]`. `versionFile`: the manifest when it has a `version` (`package.json`, `Cargo.toml`, `pyproject.toml`), else empty. `versionBy`: `release` when a release command of the project sets the version from the entries and the project has its own validator, else `pr`. `validateCmd`: the project's own validator when it has one (a `changelog:validate` script or similar in the manifest, or the command the current gate runs); else empty, and the render writes `.claude/scripts/changelog-validate.mjs`. `summary`: `true` when the project validator accepts a `summary` field (it is in its allowed-field list); leave it out without `validateCmd` `extraLists`: the list fields of the existing entries that the shared fields lack (for example `specs`). `noEntry`: `body` when the repo's own gate (`validateCmd`) reads a `Changelog: none — <reason>` PR body line, else leave it out (the `no-changelog` label). |
| Registrations | `registry.*` | dashboard yes; browser-usability-test yes when there is a web UI or an API. Check `~/.claude/browser-usability-test/projects/` for an existing profile of this repo (its `project.json` lists the repo path or remote): when its name differs from `project.name`, set `registry.browserTestProject` to it, so runs and `register.mjs` use that profile and no second one is made. A web UI with `browserTest` also gets the browser-test step, the ship gate and the run allow rules for the skill's scripts (full path and `QA_*=` forms, `curl -s -o /dev/null -w *`): the render adds them, never write them by hand. `appUrl` is the dev server the owner runs; how to start the new code beside it belongs in the profile's `notes.md` |
| Ticket evidence and board | `git.tickets.*` | the old skills or scripts that comment on issues or move them on a project board (`gh issue comment`, `gh project item-edit`); else leave it out. `board.status` is the column `/skill-5-ship` sets. With a staging branch, ask whether QA tests only what is on staging: then `board.status` is the "waits for staging" column (for example "Next review") and `board.reviewStatus` is the QA column (for example "In review"); this adds `/staging-review` |
| The PO and where backend gaps go | `policy.po.assignee`, `policy.backend.*` | the person who answers product questions on the open issues (`gh issue list`, their comments) or in the old skills; a backend label from `gh label list` (for example `backend`); `repo` is `self` when backend issues stay in this repo; else leave it out. Show it in the summary for the owner's OK |
| Services a run needs | `pipeline.services[]` | the old skills' preflight checks, docker compose, the ports in `.env.example`; else leave it out |
| Protected files, extra allow rules | `rules.protectedPaths`, `rules.extraAllow` | generated files; the old `settings.json` allow rules that are still useful |
| MCP servers | `rules.enabledMcpServers`, `rules.disabledMcpServers`, `rules.enableAllMcpServers` | adopt and upgrade: `enabledMcpjsonServers`, `disabledMcpjsonServers` and `enableAllProjectMcpServers` of the current `.claude/settings.json` (render.mjs copies each one by itself when its field is missing); else leave the field out (never write an empty list for a repo that has a list) |
| Run-state folders the project commits | `git.keepTracked` | the old skills stage them (for example `skill-5-ship` stages `.plans/.code-reviews/`), or the owner says so. Allowed: `.plans/.workflow-state/`, `.plans/.test-review/`, `.plans/.decision-sheets/`, `.plans/.code-reviews/`. The `.gitignore` merge leaves out their lines, and verify does not ask for them |

### The summary (one message, after the questions)

Before the render, after the answers are saved and the `render.mjs <repo>` check passed, show what you found as a short list in plain words. It lists the values saved from the repo (`--take`, `SKILL.md` Step 1), and the shard value as "after the proof". For example:

```
What I found (reply OK, or name what is wrong):
- Project: Acme Notes, private, GitHub acme/acme-notes, dashboard group "Personal"
- Commands: none yet (no package.json). I fill them in later with /bootstrap-project --upgrade.
- Big plan: docs/PLAN.md
- Folders: native/, packages/, apps/, scripts/, docs/
- Runs copy apps/api/.env into each worktree (when the file exists)
```

## Dashboard readiness checks

`verify.mjs` part 1 copies `projectHealth()` of `apps/dashboard/server.mjs` (pipeline mode). The dashboard level is red when a required check fails, amber when only tips fail, and green when all pass. A bootstrapped repo must be green.

| id | Required (dashboard) | Pass when |
| --- | --- | --- |
| `git` | yes | `<root>/.git` exists |
| `plansDir` | yes | `.plans/` exists |
| `plans` | tip | `.plans/` has at least one `*.md` (the first plan) |
| `launch` | yes | `.claude/scripts/auto-pipeline.sh` exists |
| `modes` | tip | the script has a `--describe)` case |
| `allow` | tip (pipeline) | `permissions.allow` has at least one rule |
| `skills` | tip | at least one `.claude/skills/*/SKILL.md` |
| `claudemd` | tip | `CLAUDE.md` exists |

Part 2 adds what the dashboard does not check, but a run needs: valid `--describe` JSON, the plan-lanes JSON, the fixed skill names, no deny rule over the "to PR" overlay, no push rule in the shared allow list, the `.gitignore` lines, executable bits, `bash -n`, `node --check`, no leftover placeholder, "bare commands" in every skill, the `CLAUDE.md` shims, a valid `bootstrap.json`, and (tips) the layout paths and env files of `bootstrap.json`, CONFIG blocks that differ from it, the tools, the push to `origin/<base>` and the registry entry.

## Upgrade report

Step 2 shows the result of an upgrade or adopt render in the chat as rendered Markdown (headings, a table, short bullets), never in a fenced block: a fenced block shows as one grey wall of monospace text. The summary comes first, the per-file details last. Use plain words. Never write "stage", "take the stage" or a status name from `render.mjs`.

**Short names.** In the summary, name a file by its skill or script name (`verify`, `ship`, `auto-pipeline.sh`), not by its full path. The per-file details have the full paths.

**Icons**, one per action: ➕ add, 🔄 replace, 🔀 merge, ✋ keep yours, 🗑️ remove, ⚙️ settings (`config`).

### Summary

1. **Title line**: `## 🔧 Upgrade: <n> files to update` and one line under it with the counts: `➕ 1 new · 🔄 12 replace · 🔀 1 merge · ✋ 5 keep · 🗑️ 0 remove · ✔️ 22 unchanged`.
2. **TLDR**: 1–2 sentences. What the upgrade gives, and what the owner must decide.
3. **⚠️ What changes in your current setup** (leave out when empty): max 6 bullets: what the upgrade overwrites or changes in how the repo works today, and could break. One sentence each, with the cause in plain words.
   A project section of `AGENTS.md` that is only about how to write code (for example 'Frontend conventions') moves word for word into `docs/code-conventions.md`; `AGENTS.md` keeps the Code rules pointer. List it here.
4. **✨ What changes for you**: max 5 bullets about new behavior (what a run, a review or a ship now does), not files. One short line each. Add "(before: …)" only when a step changes.
5. **✋ Left out on purpose** and **🛠️ Fixed without asking** (leave out when empty): one bullet each, with the reason or the cause.
6. **🧭 Your decision**: one table with only the files where the recommendation is not "take the template": merge, keep and remove. Columns: `#`, `File`, `I recommend`, `Why` (max 12 words). Number the rows, so the owner can reply with numbers. The recommendation follows the template unless the template breaks a project fact. CONFIG values are never a row; only a changed base branch is: `base branch: yours main, answers develop`. Join related questions into one, max 6.
7. **💡 Values saved from the repo** (leave out when no value was saved or suggested): one table. Columns: `#` (the numbers go on after the decision rows), `Value`, `Before`, `Saved` (or "put back: <reason>", or "no suggestion: <reason>"), `Proof` ("after the apply" in the report). The final message of the upgrade repeats the table with the result in `Proof`: the test count and the times, "speed not judged: <why>", or "put back: <reason>".
8. **✅ Safe to take**: one line each, short names separated by `·`:
   - `🔄 Replace (no project text lost): verify · ship · decision-sheet · …`
   - `➕ New: security-checklist.md · .gitignore (3 lines)`
9. **📋 Per-file details**: see below.
10. **Reply line** (the last line of the message, after the details): `Reply **all** to accept the recommendations and the saved values, or numbers to change, for example "2 replace, 5 undo, 6 undo and decline".`

Example:

```markdown
## 🔧 Upgrade: 19 files to update
➕ 1 new · 🔄 12 replace · 🔀 1 merge · ✋ 5 keep · 🗑️ 0 remove · ✔️ 22 unchanged

**TLDR:** Verify gets a secrets scan and a security pass, and ship gets safer. 12 files can take the template as they are; 6 files need your decision.

### ⚠️ What changes in your current setup
- The dashboard does not see the Codex results of runs: verify writes `-codex-round-<n>.md`, but plan-lanes reads `-codex.md`. The upgrade fixes this.

### ✨ What changes for you
- Verify scans for secrets and runs a security pass (new audit row 14).
- Ship commits the work before it merges the base branch.
- A new worktree checks that the contracts submodule is ready.
- Commit mode gives the exact push and `gh pr create` commands.

### 🧭 Your decision
| # | File | I recommend | Why |
|---|---|---|---|
| 1 | 🔀 verify | Merge | keeps your 8 hard-rule rows |
| 2 | ✋ ship | Keep yours | template drops your release-notes step |
| 3 | ✋ auto-pipeline.sh | Keep yours | template drops your run lock |

### 💡 Values saved from the repo
| # | Value | Before | Saved | Proof |
|---|---|---|---|---|
| 4 | `stack.commands.test` | `pnpm test` | `pnpm exec jest --maxWorkers=<workers> --shard=<shard>/<shards>` | after the apply |

### ✅ Safe to take
- 🔄 Replace (no project text lost): decision-sheet · skill-1-plan · skill-2-implement · plan-lanes.mjs · …
- ➕ New: security-checklist.md

### 📋 Per-file details
#### 🔀 `.claude/skills/skill-4-verify/SKILL.md`
- ➕ secrets scan and security pass (row 14)
- ➕ fixed Codex report name `-codex.md`
- 🟰 your 8 hard-rule rows and their checks
- ➖ nothing lost

#### ✋ `.claude/skills/skill-5-ship/SKILL.md`
- ➕ commits the work before the merge
- ➖ your release-notes step (template has none)

Reply **all** to accept the recommendations and the saved values, or numbers to change, for example "2 replace, 5 undo, 6 undo and decline".
```

### Per-file details

One `####` heading per file: `#### <icon> \`<full path>\``, grouped in the order merge, keep, replace, add, remove, settings (decisions first). Under it, one short bullet per change, with one sign:

- ➕ a template feature that moves in (section, step, flag, check, failure path)
- ➖ something the repo file has that will be lost (write `➖ nothing lost` when that is the case)
- 🟰 project content that stays

A settings file lists its differing CONFIG lines (➖ yours, ➕ from the answers). A kept file gives the evidence that the template adds nothing. A removed file names the module that is off; ask, never delete. A file of a retired module (removed from the templates) is deleted with no question, except a path that is a symlink or lies under one: tell the owner to delete it by hand.

## Hand-off

Write the hand-off in this order. Use real paths and values.

1. **TLDR** (1–3 sentences): what was set up and the one next action.
2. **Files**: an ASCII tree of the written files, each marked `(new)`, `(changed)`, `(kept)` or `(merged)`. Under each `(merged)` file, one line with the template features that moved in. Under each `(kept)` file, the reason the template adds nothing.
2a. **Template updates**: the project features that went back into `templates/` (file and feature), or "none". These are claude-config changes, so they get their own `git add` line and commit message, run in the claude-config repo.
3. **Verify**: the dashboard level and the count of passed required checks. List any tip that is still open.
4. **Git and GitHub commands**, one copy-paste block, in this order. Leave out the lines that are already done (remote exists, branch exists):

   ```bash
   gh repo create <owner>/<repo> --private --source . --remote origin
   git add -- <every written file, one path each; never "git add .">
   git commit -m "<message below>"
   git push -u origin <prod branch>
   git switch -c <base branch>
   git push -u origin <base branch>
   gh repo edit <owner>/<repo> --default-branch <base branch>
   ```

   **Lock file first.** When the repo has a manifest (`stack.manifest`) but no lock file, run the install command (`stack.installCmd`) once before this block and add the lock file to `git add`. Without it, each worktree install creates an untracked lock file, and `/skill-5-ship` stops with `BLOCKED` because the tree is not clean.

   When the repo already has commits on the base branch, the block is only `git add`, `git commit` and `git push origin <base branch>` (on the base branch). Note: branch protection on a private repo needs GitHub Pro (the API returns 403 on a free account).

5. **Commit message**: `chore(claude): bootstrap the project workflow` + a short body that lists the parts (skills, pipeline, dashboard, modules). No AI attribution.
6. **Reload**: "New skills and agents load only after a session reload. Reload VS Code or start a new Claude Code session before `/skill-1-plan`."
7. **Next steps**:
   1. Push (step 4). The pipeline refuses to start until `.claude/skills/skill-auto-pipeline/SKILL.md` and the plan are on `origin/<base>`.
   2. Open the plans dashboard, find the project, launch "Check the pipeline end to end" in "to PR" mode. Review and merge the draft PR, then run `bash .claude/scripts/auto-pipeline.sh --cleanup <slug>`.
   3. Run `/skill-1-plan <first small task>` (suggest one from the parent plan).
8. **Not used**: the numbered list from `render.mjs <repo> --unused`, grouped as it prints, one line per item in plain words (what it does for the owner, not the field name). Under it, the template features that a **Keep** decision left out (file and feature), numbered after the script's list. Leave out a group with no items. When nothing is unused, write one line: "Everything the skill can set up is in use." End with: "Reply with the numbers you want to add, or 'none'." Example:

   ```text
   Not used (reply with the numbers you want to add, or "none"):
   Modules that are off
     1. Codex: a second check of the plan, and of the finished code in each verify round, with another AI
   Commands not found
     2. End-to-end tests: the skills say "not available yet"
   Settings left empty
     3. Issue comment: a comment with the run evidence on the GitHub issue of each PR
   Not made by this skill (I suggest a plan)
     4. CI workflow that runs the tests and lint on each PR
   ```
