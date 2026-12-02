# Contracts

TLDR: the plans dashboard (`apps/dashboard/server.mjs` in claude-config) and the files this skill writes depend on each other through fixed names, file paths and text formats. This file lists each one. A template change that breaks a row here breaks the dashboard for every new repo. Line numbers are from 2026-11-11 and move with each dashboard change: search for the quoted text.

## Fixed names

| Name | Where the dashboard or a script needs it | What breaks when it differs |
| --- | --- | --- |
| skill `skill-auto-pipeline`, prompt `/skill-auto-pipeline <slug>.md …` | `apps/dashboard/server.mjs` `pipelineLive` (≈ line 389): `pgrep -f "skill-auto-pipeline <slug>.md"`; `vscode-session-copy.mjs`: `'/skill-auto-pipeline '` | A live run shows as not running; headless sessions do not show in VS Code |
| skill `skill-auto-validate-plan` | `apps/dashboard/server.mjs` `lanesHtml` (≈ line 6199) copies `/skill-auto-validate-plan <file>` | The copied command fails |
| `.claude/skills/skill-auto-pipeline/SKILL.md` on `origin/<base>` | `auto-pipeline.sh` launch preflight | The launch refuses: "push the pipeline system first" |
| `implement` (launcher) | `apps/dashboard/server.mjs` `WRAPPER_LAUNCHER` (≈ line 850) and its fix prompts (≈ 925, 946) | Only for generic mode. The `run-skill` module maps `implement` to `skill-2-implement` |
| branch `auto/<slug>` | `apps/dashboard/server.mjs` (≈ 312, 488, 1369): PR detection | The PR button does not appear. A plan can override it with `- **Branch**: <name>` |
| plan header line `- **Base**: <branch>` (skill-1-plan template) | `apps/dashboard/server.mjs` `planBase`: the `submodule … contains …` condition of a `- **Waits for**:` line | That condition gets the error "no Base line" and the plan never starts by itself |
| plan header line `- **Contracts jump**: <path>` (written by the plans dashboard) | `apps/dashboard/server.mjs` `jumpBlockers()` (`parseJumpLine()`) | The dashboard offers a second jump while one waits |
| worktree `<parent>/worktrees/<repo>/<slug>` | `apps/dashboard/server.mjs` `worktreeOf` | The dashboard does not find the run |
| `.plans/`, `.plans/done/`, `.plans/auto-runs/`, `.plans/.validations/<base>-validation-claude-<n>.md`, `<base>-validation-codex-<n>.md` (older names that still count: `<base>-validation-<n>.md`, `<base>-codex-raw-<n>.md`; the decision log `<base>-validation-round-<n>.md` does not count). `<n>` is 1 plus the highest number at the end of any validator report or decision log of the plan, so a new run never overwrites an earlier round; a file of a longer plan name (`<base>-validation-…`) belongs to that plan, and a writer never takes a name that exists | registry `plansDir` default; `validationRounds` (counts distinct `<n>`; an empty report does not count) | `auto-pipeline.sh` and `plan-lanes.mjs` use `.plans` as fixed text: keep `plansDir` at `<root>/.plans` |
| `/merge-parent <base>` | dashboard conflict button | Global skill; nothing to write |
| `~/.claude/pipeline-dashboard/state/<registry name>/watch.json` fields `met` (slug → true; removed when the plan's `Waits for:` lines change), `waits` (slug → `[{ text, met, error }]`) and `checkedAt` (last PR read that worked) | `plan-lanes.mjs` `waitStateOf()` | Every plan with a `Waits for:` line shows as waiting, also after its condition is met |
| env `DASH_RELATED_REPOS` (JSON `{ group, self, related: [{ repo, project, short }] }`, or `''`) → file `.plans/auto-runs/<slug>-related.json` → prompt argument `--related=<abs path>` after `--base=<branch>` | the dashboard `runLauncher()` sets the variable on each pipeline launch and resume; `auto-pipeline.sh` `write_related()` writes the file (a hand resume keeps it, a bad or empty value removes it) and `--cleanup` removes it; `skill-auto-pipeline` Step 0 reads it | The run gets no list of the group's repos: it opens no ticket in another repo and writes `no list` on each defect line |
| `~/.claude/pipeline-projects.json` `projects[].name` and `projects[].root` | `plan-lanes.mjs` `projectName()`: the state folder name (the entry whose root is the repo or, in a linked worktree, its main checkout) | plan-lanes reads `plan-meta.json`, `runs.json` and `watch.json` of the folder name, which is wrong when the registry name differs |
| `.claude/decision-policy.md` (decision-sheet module); the sheet sections `## Needs you`, `## Decided by policy`, `## Checked by machines` (in that order, inside the markers); the 13 kinds `open decision`, `ticket against plan`, `decided in the plan`, `access or security`, `production data`, `oscillating loop`, `deferred finding`, `product choice`, `backend gap`, `older defect`, `release coupling`, `choice nobody planned`, `no rule`; the Timeline lines `policy: <kind>: A (<question title>)`, `policy: <kind>: <question title>`, `policy: decided in the plan: <question title>`, `policy: file missing (.claude/decision-policy.md)` and `needs you: <kind>: <question title>`; the plan line `- <question title>: option A (<choice>). Decided by policy: <kind>.` and the owner answer line `- <question title>: option <letter> (<choice>), from the owner's PR comment. Decided by the owner.` In the PR body the sheet is in two marked parts: `<!-- decision-sheet:start v1 -->` holds `## Needs you`, `<!-- decision-sheet:start v1 part=2 -->` holds the other sections inside the `Checks and details` block; both end with `<!-- decision-sheet:end -->`. | the decision-sheet skill; `skill-auto-pipeline` Needs decision; `/pr-feedback` Step 5; the dashboard PR tab (`splitPrBody()` shows the first `##` section of the sheet) | The dashboard shows the wrong section, a policy question stops the run, a rebuild ticks a box the owner unticked |
| PR body sections (`skill-5-ship` Step 5), in this order: `## Summary` (the `changelog.d/` entry, after the hidden line `<!-- changelog-entry: changelog.d/<file> -->`), `## Screens`, `## Needs you` (inside sheet part 1), `## Findings`, `## Architecture`, `## After merge`, the line `Checks: …`, then `<details><summary>Checks and details</summary>` (plan, commits, verification, code review, test review, sheet part 2); `skill-auto-pipeline` item 7.5 adds the `<!-- defects-other-repos:start -->` block after it, and a rewrite keeps that block | the decision-sheet Step 1 read of the body; the Step 5.5 browser-test gate; `/pr-feedback` Step 5 and Step 6; the commit-mode body of `skill-auto-pipeline`; the dashboard PR tab (`prSections()` finds the `Checks and details` block; `splitPrBody()` for an older body) | A rewrite puts a section in the wrong place, the gate does not find `## Screens`, the dashboard shows no decisions box |

Rule: the templates follow these names. Do not rename a skill in a template. To change a name, change the dashboard first and then this table.

## `--describe` JSON

`bash .claude/scripts/auto-pipeline.sh --describe` prints one JSON object, read with a 5-second timeout and cached by the file's mtime:

```json
{"default":"pr","modes":[
  {"id":"verify","flag":"--stop-at-verify","label":"stop at verify — I review by hand"},
  {"id":"commit","flag":"--full","label":"full — through local commit"},
  {"id":"pr","flag":"--to-pr","label":"to PR — push auto/* and open a draft PR"}]}
```

- `id`: letters, digits, `.`, `_`, `-`. It is the value of the report's `- **Mode**:` line.
- `flag`: `^--[a-z0-9-]+$`. Launch runs `auto-pipeline.sh <flag> <slug>.md`; resume runs `--resume <slug> <flag>`; cleanup runs `--cleanup <slug>` (60-second timeout).
- `label`: a string; the dashboard cuts it to 80 characters.
- A launch fails on a non-zero exit, or on an output line that starts with `SKIP:` and names the slug.

## Run report

`.plans/auto-runs/<slug>.md`. The script writes the header lines; the skill writes the status and the sections.

- `## Status: <text>`: shown as written. Without an Outcome line, the words decide: `VERIFIED|REVIEWED|COMMITTED|FINISHED|PR OPEN` → needs you, `BLOCKED|FAILED|ENDED` → failed, else running.
- `- **Outcome**: running|needs-you|failed` — only `auto-pipeline.sh` writes it (`sync_report_outcome`).
- `- **Mode**: <id> (<label>)` — Resume preselects this mode.
- `- **Link**: <label> | <https url>` — max 5 buttons. The script adds `Open PR | <url>` from the `PR: <url>` line.
- Timeline lines `- <time> — <text>`.
- `## Defects in other repos`: one line per defect whose cause is in another repo: `- D<n>. <owner/repo | unclear (<owner/repo>, <owner/repo>) | no list> — <one line> — source: <verify F<n> | browser test | decision sheet (Codex)> — evidence: <file:line, request and answer> — ticket: <open | <issue url> | would open in <repo> | none (no list) | failed (<reason>)>`.
- Ticket Timeline lines: `ticket creating: D<n> <repo>` and `ticket opened: D<n> <url>` (crash recovery), `pr body: defects section written` or `pr body: defects section not written (<reason>)`, and `Would open a ticket in <repo>: <one line>` (verify and commit modes).
- A ticket has the label `from-pipeline` (and `needs-triage` when the owner repo is unclear), and its body ends with `Source PR: <url>` and the line `<!-- from-pipeline source-pr=<url> defect=D<n> -->`. The PR body holds the block between `<!-- defects-other-repos:start -->` and `<!-- defects-other-repos:end -->`, replaced on each pass.
- After each session the script adds one compaction line: `compacting session <id> (<n>k) before the VS Code copy`, then `session compacted <before>k -> <after>k (session <id>)`, `compaction failed (exit code <n>): …` or `compaction skipped: <reason>`. It never changes the status.
- Statuses the skill uses: `RUNNING`, `IMPLEMENTED`, `TESTED`, `VERIFIED`, `VERIFIED — AWAITING REVIEW`, `DOCUMENTED`, `COMMITTED — READY TO PUSH`, `PR OPEN — <url>`, `FAILED: <phase>`, `BLOCKED: <reason>`, `BLOCKED — browser test (<reason>)` (the ship gate: no PR), `NEEDS DECISION — <n> questions`. The script adds `ENDED — …`, `CLEANED — …` and `BLOCKED: preflight — see Diagnosis`.

## plan-lanes JSON

`node .claude/scripts/plan-lanes.mjs --json` (cwd = repo root, 30-second timeout) prints:

- `schedulableCount`, `laneCount`, `maxParallel`: numbers
- `recommendedBatch`: `[{ slug, file, areas: [string], validation: { claude, codex, rounds } }]`
- `lanes`: `[{ lane, label, members: [slug] }]`
- `inFlight`: `[{ slug, autoRunStatus }]`
- also `awaitingReview`, `needsCleanup`, `staleReports` (read by `auto-pipeline.sh --status`), `excluded` (`[{ slug, reason, unresolvedNames }]`, read by the launch preflight) and `configWarnings` (CONFIG roots and files with no tracked file)
- `waitingCount` and `waiting` (`[{ slug, file, conditions, checkedAt, stale, note, results }]`), `plans[].waits` (`null` or `{ conditions, met, checkedAt, stale, note, results }`) and `recommendedBatch[].sharesWithWaiting` (`[{ slug, conditions, files }]`): a plan whose `Waits for:` line the watcher has not seen met is never in `recommendedBatch`. `results` is `null` or the watcher's `[{ text, met, error }]` when its texts are the plan's conditions now.

The dashboard's "⚡ All" refuses until every registered project has this script.

## Registry entry

`~/.claude/pipeline-projects.json` is `{ "projects": [entry] }`. `register.mjs` merges one entry and never drops another.

| Field | Required | Value from this skill |
| --- | --- | --- |
| `name` | yes | `project.name` (letters, digits, `.`, `_`, `-`; unique) |
| `root` | yes | the repo path, with `~` |
| `client` | no | `project.client` (sidebar group, max 40, default `Default`) |
| `plansDir` | no | `<root>/.plans` |
| `launchers` | no | `[]` (pipeline mode ignores launchers) |
| `short` | no | `project.short` (max 12) |
| `color` | no | `registry.color` (CSS hex) |

## browser-usability-test profile

`register.mjs` prints `node <claude-config>/skills/browser-usability-test/scripts/profile.mjs init <name> <role>` (`<name>` is `registry.browserTestProject`, default `project.name`), run in the repo. It writes `~/.claude/browser-usability-test/projects/<name>/project.json` with the repo's path and normalized remote. `artifact-copies.mjs --save` and `/browser-usability-test` find the project by it. When the profile exists, it prints `add-repo` instead.

## bootstrap.json

`<repo>/.claude/bootstrap.json`. Committed with the repo, so `--upgrade` can render again. Full example: `bootstrap.example.json`. `render.mjs` (`checkParams`) checks it.

| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `version` | `1` | yes | Format version |
| `project.name` | string | yes | Registry name and worktree folder; safe name |
| `project.title`, `project.summary` | string | summary yes | Title (default: name) and one sentence |
| `project.client`, `project.short`, `project.remote`, `project.visibility` | string | no | Dashboard group, short tag (max 12), `owner/repo`, `private`/`public` |
| `stack.summary`, `stack.packageManager`, `stack.manifest`, `stack.manifests[]`, `stack.lockfiles[]` | string / list | no | `manifest` default `package.json` |
| `stack.installCmd` | string | no | Worktree install step; empty = none |
| `stack.commands.{test,testScoped,testE2e,lint,lintCheck,format,typecheck,build}` | string | no | One bare command each; `<file>` allowed; empty = "not available yet". `lintCheck` (for example a `lint:check` script) adds a "Lint (check only)" row only when set, names it in `skill-2-implement`, `skill-3-test` and `skill-4-verify` (`HAS_LINT_CHECK`), and is the check-only command of the verify audit's lint row |
| `stack.extraCommands[]` | `{label, cmd, note?, run?}` | no | The repo's own rows of the AGENTS.md and README Commands table (dev server, services, contract export), kept on every upgrade. `cmd` shows as code, `note` as plain text after it. `run: true`: a headless run may use the command; it gets the run rule `Bash(<cmd>*)`, and the launch preflight checks that rule (it never runs the command). The command must be one bare command, with no `<…>` or `{…}` placeholder and no `*`. Leave `run` out for a command that a run must never use (a restart of a real service, a deploy) |
| `stack.httpApi` | boolean | no | `false`: the project has no HTTP API, so the plan template, the plan check and the validators leave out the Endpoint access section and the per-endpoint end-to-end mandate, and the verify audit leaves out its E2E type safety row (`HAS_HTTP_API`). Unset or `true` = today's text ("when the project has an HTTP API") |
| `stack.migrations` | boolean | no | `false`: no database migrations, so the Migrations plan section, its checklist line, the validators' schema checks, the Codex migration audit and the verify audit's Migrations and Migration drift rows are left out (`HAS_MIGRATIONS`). Unset or `true` = they stay |
| `stack.nodeVersionFile` | string | no | For example `.nvmrc`: the Node version of the changelog gate's setup steps (with `changelog.validateCmd`). Empty = `lts/*` |
| `stack.postEditLint.{fix,format,extensions[]}` | string / list | no | The post-edit hook, and the per-file lint and format commands that `/test-review` runs on the test files it changed (`FILE_LINT_HINT`). An `oxfmt` or `prettier` format command gets `--no-error-on-unmatched-pattern` (an ignored file otherwise fails the hook) |
| `stack.postEditLint.typecheck` | string | no | One bare command that type checks the whole project (for example `pnpm exec tsc --noEmit`). The post-edit hook runs it after the lint and format steps, on each edit of a file of `extensions` (`TYPECHECK_CMD`). Empty = no type check in the hook |
| `git.base`, `git.prod`, `git.staging`, `git.mergeStyle` | string | no | Defaults `develop`, `main`, none, `squash` |
| `git.tickets.evidence` | boolean | no | `true`: plans carry a **Tickets** line, and `skill-5-ship` posts an evidence comment on each ticket and writes a `To be closed after staging QA: #<n>` or `Refs #<n>` line per ticket (never a GitHub closing keyword, so tickets stay open until QA closes them after the staging check) |
| `git.tickets.board.{owner,number,status}` | string / number / string | no | GitHub project board: `skill-5-ship` moves every ticket of the PR to `status` and reopens a ticket that is already closed. Also turns on the Tickets line |
| `policy.po.assignee` | string | no | The PO's GitHub login (for example `ana-po`). The decision policy names the PO for product questions. Empty = the question stays in the decision sheet |
| `policy.backend.{repo,labels[],assignee,board,status}` | string / list / string / `{owner, number}` / string | no | Where a backend gap goes: `repo` is `self` or `owner/repo`; `labels`, `assignee`, `board` (default `git.tickets.board`) and `status` (`same-as-ticket` or a column name) need `repo`; `status` needs a board, and `same-as-ticket` needs `git.tickets.board`. Empty `repo` = the gap stays in the decision sheet. Only the decision-sheet module renders them (`.claude/decision-policy.md`) |
| `pipeline.services[]` | `{name, url}` or `{name, container}` | no | Local services a run needs; `skill-auto-pipeline` checks them first (`curl -sf -o /dev/null <url>`, `docker inspect -f {{.State.Running}} <container>`) and stops with `BLOCKED: start <name>` |
| `rules.hard[]` | `{title, rule, check?, details?[], tests?[]}` | at least 1 | Hard rules. `details`: the project's own checks (validator, plan check, verify audit, apply-validation). `tests`: the tests a change that touches the rule needs (skill-3-test) |
| `rules.validatorLimits[]` | list | no | Extra limits for the plan validators (`plan-validator`, Codex `validate-plan`), extras only (for example "load a page", "start a capture"). Each validator keeps its own generic "Never" and secrets lines (in an `@@IFNOT HAS_VALIDATOR_LIMITS@@` block). The render drops an extra that is a duplicate or whose words those lines already hold, then appends the rest to them as "Also never: …": a secret, token, password, key or credential limit to the secrets line, the others to the "Never" line. So each validator prints one list of two lines, with or without extras |
| `rules.parentPlan` | string | yes | Path of the parent plan (an existing `.plans/*-parent.md` first; never `docs/ARCHITECTURE.md`, which holds the stack and folders) |
| `rules.rulesDocs[]` | list | no | More rule documents the validator reads |
| `rules.planSections.{goal,context,steps,tests,verify}` | string | no | The plan headings that the plan template, the step skills, the validators and `plan-lanes.mjs` use. Default: `Goal`, `Context`, `Steps`, `Tests`, `How to verify`. In adopt and upgrade mode, copy them from the repo's `skill-1-plan` plan template, so an upgrade does not rename them |
| `rules.planSections.{reference,wiring,migrations,endpointAccess}` | boolean | no | `false`: the repo's plans have no Reference implementation, Wiring & registration, Migrations or Endpoint access section, so the plan template, its self-check and the validators (`plan-validator`, Codex `validate-plan`) leave that section and its checks out (`PLAN_HAS_REFERENCE`, `PLAN_HAS_WIRING`, `PLAN_HAS_MIGRATIONS`, `PLAN_HAS_ENDPOINT_ACCESS`). Unset or `true` = the section stays. Migrations and Endpoint access also need `stack.migrations` and `stack.httpApi` |
| `rules.contracts.{source,direction}` | string | no | Contract source path and direction |
| `rules.testData`, `rules.exampleActor` | string | no | Empty = generic default |
| `rules.protectedPaths[]`, `rules.extraAllow[]` | list | no | Deny `Edit`/`Write` paths; extra allow rules (never push/PR) |
| `layout.folders[]` | `{path, what}` | no | AGENTS.md Layout and plan-lanes roots |
| `layout.rootFiles[]`, `layout.softFiles[]`, `layout.envFiles[]` | list | no | plan-lanes CONFIG; env files copied into worktrees (default `.env`). `softFiles` is also the list of shared registration files in `skill-2-implement` Step 3.5 (`SOFT_FILES_MD`) |
| `layout.testHarnessDoc` | string | no | The `AGENTS.md` of the end-to-end test harness (for example `apps/api/test/AGENTS.md`). `skill-1-plan`, `skill-3-test` and the `test-reviewer` agent name it; unset = "the nested `AGENTS.md` of the test folder, if there is one" |
| `layout.lanes.{scopeSections,skipSections}[]` | list | no | plan-lanes `SCOPE_SECTIONS` and `SKIP_SECTIONS`: the heading starts (any case) of the plan sections that name the files a plan changes, and of the sections that only name files it reads. Empty = the default lists from `rules.planSections` |
| `layout.lanes.{ignorePatterns,labelPatterns}[]` | list | no | plan-lanes `IGNORE_PATTERNS` (paths that are never a plan's footprint) and the lane label patterns (`areaOf`: the first capture group of the first pattern that matches), as regular expression texts, for example `"^(tests/[^/]+)/"`. A label pattern needs a capture group. Empty = the default patterns (build output; `<container>/<name>`, else the top folder) |
| `layout.migrationHints[]` | list | no | plan-lanes `MIGRATION_HINTS`: words in a plan's text that mark it as adding a migration whose file a generator writes (default `["migration:generate"]`) |
| `modules.<name>` | boolean | no | Missing = on, except `contracts-jump` (missing = off). Names: `codex`, `changelog`, `decision-sheet`, `test-review`, `step-gate`, `post-edit-lint`, `plans-parallel`, `pr-feedback`, `run-skill`, `contracts-jump` |
| `changelog.locales[]` | list | no | Languages of the customer note (default `["en"]`). Every entry that customers see has all of them |
| `changelog.versionFile` | string | no | The file whose `version` each PR raises by one step (for example `package.json`). Empty = no version check |
| `changelog.validateCmd` | string | no | The project's own changelog validator, one bare command (for example `pnpm changelog:validate`). When set: no `.claude/scripts/changelog-validate.mjs` (an existing one shows as orphan), the gate, `changelog.d/README.md`, `changelog.d/AGENTS.md` and `/changelog-entry` run this command, and the allow list gets `Bash(<cmd>)`. The gate runs it on every PR, also with the `no-changelog` label, with `CHANGELOG_BASE_REF=origin/<base>` and `CHANGELOG_SKIP=true` when the label is on. A `pnpm`/`npm`/`yarn` command gets setup steps first (package manager, `actions/setup-node`, the frozen install). Empty = the rendered script |
| `changelog.extraLists[]` | list | no | Repo fields of an entry next to the shared ones (for example `["specs"]`). Each is a YAML list of `- item` lines (an item is a text or a map of one-line values); `[]` or no lines is an empty list. The rendered validator accepts them (`EXTRA_LISTS`) and fails a field that is not a list. Empty = none |
| `changelog.noEntry` | `label`/`body` | no | How a PR says it needs no entry: `label` (default) = the `no-changelog` label; `body` = a `Changelog: none — <reason>` line in the PR body (the AGENTS.md rule, `changelog.d/AGENTS.md`, `/changelog-entry` and `/skill-5-ship`). The rendered gate reads only the label, so `body` needs `changelog.validateCmd` (a project gate that reads the body); the render fails without it |
| `changelog.summary` | boolean | no | `true`: every new entry has `summary` (one plain paragraph for the team), and `changelog.d/README.md`, `changelog.d/AGENTS.md` and `/changelog-entry` say so. Missing = `true` without `validateCmd`, `false` with it. Set `true` with `validateCmd` only when the project validator accepts `summary`, or it rejects every new entry |
| `pipeline.defaultMode` | `verify`/`commit`/`pr` | no | Default `pr` |
| `pipeline.codexInVerify` | boolean | no | Unset or `true` (with `modules.codex` on): each `/skill-4-verify` round also runs the Codex review, and the decision sheet reuses its report (`CODEX_IN_VERIFY`). `true` needs `modules.codex`. `false`: Codex checks the plan, and the code only in the decision sheet ("to PR" mode). With `modules.decision-sheet` off and `false`, no Codex review of the code runs |
| `pipeline.reposUnderTest[]` | `{name, path, branch?, branchEnv?}` | no | Repos that the runs test as they are in their folders (for example the app of an end-to-end test repo). `/skill-4-verify` records their branch, short hash and uncommitted files as a **Versions** header of the report, and warns when a branch is not `branch` or the value of `branchEnv` in `layout.envFiles` (`HAS_REPOS_UNDER_TEST`). The allow list gets the three `git -C <path>` read commands. Empty = no Versions header |
| `pipeline.runAllow[]` | list | no | Extra allow rules for every headless run |
| `pipeline.preflight[]` | list | no | Bare commands every run needs (for example `pnpm theme:generate`, a generator whose output is gitignored). Each gets an allow rule, and the launch preflight runs each once in the new worktree |
| `registry.browserTestProject` | string | no | The browser-usability-test profile name (safe name). Default `project.name`. Set it when the repo already has a profile under another name (`~/.claude/browser-usability-test/projects/<name>/`): `BROWSER_TEST_PROJECT` in `auto-pipeline.sh` and the `register.mjs` profile commands use it |
| `registry.{dashboard,color,browserTest,role,appUrl}` | mixed | no | Registrations. `browserTest: true` with a role other than `backend` and an `appUrl` (the app the owner runs, the "old code" side) also turns on the browser-test step (`skill-1-plan` section, `skill-3-test` Step 2.5), the ship gate (`skill-5-ship` Step 5.5), the run allow rules for the skill's scripts by full path (`$HOME`, expanded by bash) and `curl -s -o /dev/null -w *`, and the profile check of the launch preflight. Without `appUrl` all of it stays off |
| `renderHash` | string | no | Written by `render.mjs --apply` or `render.mjs --rehash`, never by hand: a fingerprint of the template output for these answers. The plans dashboard compares it with `render.mjs --status` and shows "bootstrap update" when the templates or the answers changed since the last apply. Missing = the dashboard counts the files that differ instead. After a hand edit of `bootstrap.json` whose effect is already in the repo files, run `render.mjs <repo> --rehash` in the same commit, or the dashboard shows "bootstrap update" again |

## Upgrade run status

`scripts/upgrade-run.mjs <repo>` writes these files in `<repo>/.plans/auto-runs/` (gitignored). The plans dashboard reads them.

- `bootstrap-upgrade.lock`: one line `<pid>`, made with `openSync(…, 'wx')`. Only the lock holder writes the status file. The script removes only its own lock. The dashboard removes a stale lock (a dead PID, a PID in a lock older than 2 hours, or a file with no PID that is older than 60 s) right before it starts a run.
- `bootstrap-upgrade.json`: the run status, `{ state, step, hash, base, branch, worktree, runDir, pid, pr, error, startedAt, endedAt, replaces, session, templatesHash, runId }`.
  - `templatesHash`: `templatesHash()` of `render.mjs` (the template files only, the same for every project), the key of the wave list. `runId`: a random id of this run (`randomUUID()`), the `run` of its wave lines.
  - `session`: `{ id, runDir, hash }` of the last Claude session, or `null`. The script starts Claude with `--session-id <id>` and keeps the run folder after the session, so `mkdir -p <runDir> && cd <runDir> && claude --resume <id>` continues it. A retry that only pushes or opens the PR keeps the session of the earlier run.
  - `replaces`: `{ number, hash }` of the PR of an earlier run, or `null`. A run keeps it across failed runs. With `--no-push`, a PR for another hash gets the owner checkbox "close #<number> without a merge".
  - Older upgrade PRs: without `--no-push`, the run lists the open PRs of the repo whose head branch is `auto/bootstrap-upgrade-<other hash>` (not from a fork). The new PR body names them, and the run closes each one with the comment "Replaced by #<new>" right after the new PR opens (or when it finds the PR for this hash already open). A PR that gh cannot close goes into the `error` note.
  - `state`: `running` | `pr` | `committed` | `same` | `failed`.
  - `step`: the last step that started: `prepare`, `render`, `claude`, `apply`, `verify`, `install`, `checks`, `commit`, `push`, `pr`. `install` runs `stack.installCmd` in the worktree before the apply and before the first `verify`, so the checks and the project's git hooks find their tools; it is skipped when `installCmd` is empty or the worktree has no `stack.manifest`.
  - `checks`: the repo's own lint check and type check (`stack.commands.lintCheck`, `stack.commands.typecheck`, never `stack.commands.lint`) before and after the apply, each one bare command with no shell, in its own process group, with a time limit of 10 minutes. An empty command, or one with a placeholder such as `<file>`, is skipped. A check that fails after the apply and did not fail before it does not stop the run: it goes to the top of the PR body (`## ❌ Checks that fail after the upgrade`, the last 40 lines of its output, at most 4000 characters, with `<worktree>` and `<home>` for the local paths, redacted) and gets the owner checkbox "Fix the failing checks before the merge". A timeout is a failure ("timed out"). After the check process stops, the run waits at most 5 seconds for its output to close (a daemon that the check started can hold it open). A command that cannot start is "could not start", not a failure. A check that fails before and after is "already failing"; the body shows its output after the apply when it differs. When the apply can write no file (every changed file is a keep, no new file, the same template hash, and `bootstrap.json` already in the layout that render.mjs writes), the run has no install and no checks.
  - `pr`: `{ number, url }` or `null`. `error`: redacted, at most 500 characters; a failure in the render to commit steps starts with the run folder path. In state `pr`, `error` is `null`, or a note when the owner must do a step by hand: add the label `no-changelog` (gh could not add it, and could not put the checkbox into the PR body), or close an older upgrade PR (gh could not close it).
- `bootstrap-upgrade-pr-body-<hash>.md`: the PR body, one file per hash, written right before the commit. Its first line is `<!-- bootstrap-upgrade <hash> -->`. A resumed run uses it only for the same hash. The text from Claude is redacted.
- `bootstrap-upgrade-updates-<hash>.json`: the wave lines of a run, `{ runId, runAt, templatesHash, branch, commit, lines }`, saved right before the commit; `commit` (the SHA) is added right after it. `lines` are one `run` line and the `update` lines (see "Wave list"). A run appends the lines that the wave lacks, into the saved `templatesHash`, and then deletes the file, only with proof of the commit: the saved `commit` exists locally or is the tip of the remote branch; with no `commit`, the branch tip has the upgrade commit message of the hash and a commit time not before `runAt`. A file with no proof whose branch has no worktree is deleted. A fresh worktree and a run that fails before its commit delete the file of the hash. A run that ends in `same` after the Claude step ("nothing to commit") appends its lines at once, with no saved file. A run that ends in `same` before it ("nothing to upgrade") appends no line: it did not look at the repo's features again, so the lines of an earlier run of the wave stay.
- `bootstrap-upgrade.log`: the output of the script and of the Claude session.
- `bootstrap-upgrade-<hash>.md`: the run report, written when a run with a hash ends: the result, the branch, the worktree, the command that continues the Claude session (only when `session.hash` is this hash), and the saved PR body. The dashboard reads it through `GET /api/report?slug=bootstrap-upgrade-<hash>`.
- The worktree is `<parent of repo>/worktrees/<repo name>/bootstrap-upgrade-<hash>` on the branch `auto/bootstrap-upgrade-<hash>`, so `auto-pipeline.sh --cleanup bootstrap-upgrade-<hash>` removes it after the merge.
- The dashboard adds `bootstrapRun` (this status, with `prState` from its PR cache for state `pr`, and `failed` for a `running` run whose PID is gone or that started more than 2 hours ago) and `bootstrapHash` (the `--status` hash) to each project in `/api/state`. `POST /api/bootstrap-upgrade { project }` starts a run.

## Upgrade task and decisions

The run folder (`runDir`, a temp folder) is the only working folder of the Claude session. It holds only `task.json`, `current/<n>`, `stage/<n>`, `refs/unattended.md`, `refs/lessons.md`, and what Claude writes: `merged/<n>` and `decisions.json`. `<n>` is the 1-based index of the file in `task.json` `changed`. The render stages stay in a separate work folder that Claude does not see.

- `task.json` (written by the script): `{ changed: [{ n, path, current: 'current/<n>', stage: 'stage/<n>', merged: 'merged/<n>', note, diff }], orphans: [path] }`. All its paths are relative to the run folder; `path` is the repo path.
- Before the Claude session, the script stops the run when a file it would write (changed, new or merge) is a symlink or lies under a symlinked folder: a write through a symlink can land outside the worktree.
- `decisions.json` (written by Claude): `{ files: [{ path, decision: 'merge' | 'keep' | 'replace', added: [string], kept: [string], dropped: [string] }], templateUpdates: [{ path, feature, why, repoPath?, excerpt? }], questions: [string] }`. `repoPath` (the changed path that has the feature) is kept only when it is a changed path, else `''`; `excerpt` (the lines that make the feature) is cut to 8000 characters.
- The script refuses the decisions (and writes nothing) when the file is missing or not JSON, the `files` paths are not exactly the `changed` paths, a decision is unknown, `merged/` or a `merged/<n>` is a symlink, a `merge` entry has no `merged/<n>`, `merged/` holds another file, or a merged file has a `@@NAME@@` placeholder.

## Wave list

`~/.claude/pipeline-dashboard/bootstrap-waves/<templatesHash>.jsonl` (`scripts/waves.mjs`), local, never committed. One JSON line per item, append-only: several upgrade runs of one wave can write at the same time. A reader skips a line that is not JSON, has an unknown `kind`, or has a missing or wrongly typed field, and a second line with the same `id` (a second `collected` line of the same `branch`).

- `run` line: `{ v: 1, kind: 'run', id: '<run>#0', run, runAt, of, at, templatesHash, repo, project, renderHash, branch }`. `of` is the number of update lines of the run (also 0).
- `update` line: `{ v: 1, kind: 'update', id, run, runAt, at, templatesHash, repo, project, names, renderHash, branch, path, repoPath, feature, why, excerpt }`. `run` is the upgrade run's `runId`; `id` is `<run>#<i>` (`i` from 1); `project` is the folder name of `repo`; `names` are the private names of the project (folder name, `project.name`, `project.title`, `project.client`, `project.short`, the two parts of `project.remote`) for the generic check of the collector. `path`, `repoPath`, `feature`, `why` and `excerpt` went through `redactText()`.
- `collected` line: `{ v: 1, kind: 'collected', at, templatesHash, round, branch, collectId, pr: { number, url } | null, ids: [id] }`, one line per `branch`. The ids of a closed PR count as collected; to take them back, set `ids` of that line to `[]` (the `round` stays).
- Per repo the reader keeps only the update lines of the complete run (its `run` line and all `of` update lines) with the newest `runAt`; a newer complete run with `of: 0` leaves none. An update is pending when no `collected` line lists its `id`. The next round of a wave is its highest `round` + 1. The upgrade PR of an update is read from `<repo>/.plans/auto-runs/bootstrap-upgrade.json` when its `hash` is the line's `renderHash` and its `state` is `pr`.

## Collector run status

`scripts/collect-run.mjs <repo> [--hash <h>] [--no-push]` writes these files in `<repo>/.plans/auto-runs/` of the collector repo (gitignored). `<slug>` is `bootstrap-collect-<hash>` (round 1) or `bootstrap-collect-<hash>-<round>`; the branch is `auto/<slug>` and the worktree `<parent of repo>/worktrees/<repo name>/<slug>`.

- `bootstrap-collect.lock`: one line `<pid>`, the same rules as `bootstrap-upgrade.lock`.
- `bootstrap-collect.json`: `{ state, step, hash, templatesHash, base, branch, worktree, runDir, pid, pr, error, startedAt, endedAt, session, collectId, ids, round }`. `state`: `running` | `pr` | `committed` | `same` | `failed`. `step`: `prepare`, `claude`, `apply`, `verify`, `commit`, `push`, `pr`. `hash` is the wave, `templatesHash` the hash of the worktree templates. A run keeps `hash`, `branch`, `collectId`, `ids` and `round` of the last run, and first resumes that branch in its own wave when the wave has no `collected` line for it: an open, merged or closed PR gets the `collected` line with the saved `ids`; a committed branch is published; a branch with no commit is dropped. While any collector PR is open, a new run stops in state `pr` with that PR and the note "collector PR #n is open: merge or close it first".
- `bootstrap-collect.log`: the output of the script and of the Claude session.
- `<slug>-pr-body.md`: the PR body, first line `<!-- bootstrap-collect <hash> -->`. It names the projects only by alias (`P1`, `P2`, …).
- `<slug>.md`: the run report (`GET /api/report?slug=<slug>`): the result, the wave and template hashes, the alias table (alias, project folder, upgrade PR), the updates left out, the names left out of the generic check, how to take back the ids of a closed PR, the command that continues the Claude session, and the PR body.
- The commit adds the template files and `changelog.d/<YYYYMMDD>-<slug>.yaml` (`kind: changed`, `audience: internal`, `scope: bootstrap-project`). Before every push the run checks `node .claude/scripts/changelog-validate.mjs --base origin/<base>`.
- The dashboard adds `bootstrapCollect` (`{ wave: { hash, updates, projects, at, round } | null, run, resume }`, the newest pending wave, this status, and `resume`: true when the last run left a branch that its wave has no `collected` line for and is not running) to the project of the collector repo in `/api/state` (`DASH_COLLECT_REPO`, default the dashboard's own checkout), else `null`. `POST /api/bootstrap-collect { hash? }` starts a run when a wave is pending, when the status needs a resume, or when the last run failed: `{ ok: true }` or `{ ok: false, output }`; 400 for a `hash` that is not 16 hex characters.

## Collector task and output

The run folder (`runDir`, a temp folder) is the only working folder of the collector session.

- `task.json` (written by the script): `{ hash, updates: [{ ids, projects, path, repoPath, feature, why, excerpt }] }`. Exact duplicates (the same `path` and `feature`, lower case, spaces folded) are one entry with all their ids. `projects` are aliases. Each private name is replaced by `<project>`, each home path by `<home>`, and each text goes through `redactText()`.
- `templates/` (a copy of the worktree templates), `refs/collect.md`, `refs/lessons.md`.
- Claude writes `out/<template path>` (whole files, paths relative to `templates/`) and `collect.json`: `{ features: [{ title, why, ids, files }], skipped: [{ ids, reason }], questions: [string] }`.
- The script refuses the run (and writes nothing) when the session changed the worktree or the `templates/` copy, `collect.json` is not this shape, an id is missing, twice or unknown, a feature has no file, a listed file is not in `out/` or an `out/` file is not listed, a path has `..`, is absolute, is not under `core/`, `partials/` or `modules/<module>/`, or has a symlink part, or a public text is not generic. The generic check runs on each `out/` path, each added line of an `out/` file (a line that the same template does not have) and each `title`, `why`, skipped `reason` and question: a private name of the wave (whole name, case-insensitive), an email, `/Users/`, `/home/`, a redaction marker (`<project>`, `<home>`, `<redacted>`, `<email>`, `<id>`, `<ip>`; in an `out/` line, a marker that the same template already has is placeholder text and passes) or a secret (an assignment of `token`, `key`, `secret` or `password` with a value of 12+ characters, the prefixes `sk-`, `ghp_`, `gho_`, `xoxb-`, `xoxp-`, `AKIA`, or credentials in a URL). A name shorter than 3 characters, `Default` and a value of the collector repo's own `.claude/bootstrap.json` are not checked.
- A session that skips every update ends in state `same`, with a `collected` line (`pr: null`, all ids) and no commit.

## Template syntax

Only in `templates/`. `render.mjs` fails on an unknown name, an unclosed block, or any leftover `@@…@@` in the output.

- `@@NAME@@`: a value. `node scripts/render.mjs --vars` lists every name.
- `templates/partials/`: shared blocks, rendered once and used as a value. `reporting-rules.md` → `@@REPORTING_RULES@@` (in `skill-3-test`, `skill-4-verify`, `skill-5-ship`, `decision-sheet`, `pr-feedback`). `reporting-rules-after-pr.md` → `@@REPORTING_RULES_AFTER_PR@@` (in `skill-5-ship`, `decision-sheet`, `pr-feedback`: the skills that run after a PR opened).
- `@@IF NAME@@` / `@@IFNOT NAME@@` … `@@END@@`: whole-line blocks on switches (`MOD_*`, `HAS_*`, `CODEX_IN_VERIFY`). The directive line may start with `#`, `//` or `<!--`.
- Paths: a `dot-` segment prefix becomes `.` (`dot-claude` → `.claude`); a `.tmpl` suffix is removed (`AGENTS.md.tmpl` → `AGENTS.md`). This stops Claude Code from loading the templates as live skills or instructions inside claude-config.
- `gitignore.fragment` (core and each module) merges into `.gitignore`. `editorconfig` → `.editorconfig` (the `[Makefile]` block only when the repo has a Makefile: `HAS_MAKEFILE`). `dot-plans/first-plan.md` → `.plans/<timestamp>-check-the-pipeline-end-to-end.md`, only when the repo has no plan. `parent-plan.md` → the `rules.parentPlan` path, a skeleton written only when that file does not exist.
- `.claude/settings.json` is rendered, then parsed: invalid JSON fails the render.
- A repo with a `.gitmodules` file gets allow rules in `.claude/settings.json` for each submodule path: `git -C <path>` with `fetch`, `status`, `rev-parse`, `log`, `show`, `diff`, `merge-base`, `cat-file`, `ls-tree`, `checkout` (with or without `--detach`) and `switch --detach`. A path with a space or another special character gets no rules.
- The shared allow list also has the read-only `git remote get-url` and `git rev-list`, and no `git grep` (`-O` starts a program); the deny list refuses `--output` (also shortened) of `git log`, `diff`, `show` and `rev-list`, `--ext-diff`, `git difftool` and `--upload-pack`. The run overlay gets, at each launch, read-only `git -C <absolute path>` rules: ref verbs (`merge-base`, `rev-parse`, `ls-tree`, `branch --show-current`) for the main checkout, the other projects of the dashboard group (`DASH_LOCAL_REPOS`) and the main checkout's submodules, and also `rev-list`, `log`, `show`, `cat-file`, `status`, `diff` and `ls-files` for the run worktree and its submodules; with a browser test, `lsof -i` rules; in "to PR" mode, the push and the fast-forward of `auto/<slug>` exactly. `auto-pipeline.sh --chat-rules <slug>` prints these rules for the plans dashboard chat of an open "to PR" run, and every plan chat and run session gets the deny rules as `--disallowedTools`.
- `@@IFNOT HAS_VALIDATOR_LIMITS@@` in a validator holds its generic limit lines; the render reads them from the template and merges `rules.validatorLimits` into `@@VALIDATOR_LIMITS@@` (see the table above).
- The `skill-4-verify` audit leaves out the generic Contracts row when a hard-rule title matches `/contract/i`, and the generic Secrets row when one matches `/secret/i`.
- In the output, the project spots are marked the way the repo scripts mark them: a `CONFIG (<project>)` block with `EDIT n` comments.
- A re-render keeps the CONFIG block of a script that already exists in `.claude/scripts/` (the owner may have tuned it) and replaces only the generic code. A setting that the template has and the kept block lacks (a template update added it) is added at the end of the block, with its comments. `--reset-config` renders the block from the answers again. `verify.mjs` shows a kept block that differs from the answers as the tip `config-drift`.
