# Plan: Long sprints and their branches (conductor 3d-2)

- **Base**: main
- **Parent**: `.plans/20261129-172836-conductor-parent.md`
- **Tickets**: orangeGoran/claude-config#89
- **Sprint**: conductor-next
- **Waits for**: claude-config plan 20261207-205558-plan-base-drives-run merged
- **Lane**: full (off: pipeline.fastLane is not set)

## Goal

Plan 3d-1 makes the `- **Base**:` line of a plan the base of its run, and accepts `sprint/<name>`, but nothing makes that branch and nothing tells a plan to use it. This plan (3d-2 of item 4 of the conductor parent plan) adds the long sprint:

- **The sprint kind.** A sprint file gets an optional header line `- **Kind**: short | long`. No line means `short` (today's sprint, on the base branch). The conductor proposes the kind (`dash propose-sprint … --kind long`); the owner confirms the sprint as today.
- **The sprint branches.** For an active long sprint, the conductor runs `dash sprint-branch <group> <name>` (new, `POST /api/sprint/branch`). In every pipeline repo of the group the server makes `sprint/<name>` on origin from `origin/<base>` (the repo's `BASE_BRANCH`). A branch that is on origin already stays as it is. A branch name that is a deploy branch of the repo (`git.prod` or `git.staging` of its `.claude/bootstrap.json`) is refused.
- **The plans of a long sprint.** The conductor asks each lead chat for `- **Base**: sprint/<name>` next to `- **Sprint**: <name>`. `dash push`, `dash launch`, the watcher's go check and its Waits-for start refuse or hold a plan whose `Sprint:` and `Base:` lines do not agree with the sprint kind.
- **`dash push` stays on the base branch (owner decision 2026-12-09, 2A).** It pushes a sprint plan to `origin/<base>` only, as every plan. The plan reaches `sprint/<name>` through a merge of the base branch into it (3d-3).

Example: Ana (owner) pastes "demo on Friday, the contracts move". The conductor runs `dash propose-sprint acme lang-demo --kind long …`. Ana clicks Confirm. The conductor gets `sprint-confirmed`, runs `dash sprint-branch acme lang-demo` and gets `acme-api: made sprint/lang-demo from origin/develop` and `acme-web: made sprint/lang-demo from origin/main`. It sends `/skill-1-plan` to the acme-api lead with the header lines `- **Sprint**: lang-demo` and `- **Base**: sprint/lang-demo`. `dash push acme-api <plan>` pushes the plan to `origin/develop`. A plan with `- **Sprint**: lang-demo` and `- **Base**: develop` gets 409 `the plan is in the long sprint lang-demo: its Base line must be sprint/lang-demo`.

## Context

- Parent plan sections: `## Decisions` ("Sprint branches: chosen per sprint, default on the base branch", "A plan with no sprint works exactly as today"); `## Plans, in order` item 4 (3d) and its sub-item 3d-2, with the owner decisions of 2026-12-07 (deploy branches: staging from `staging`, production from `main`, a project setting can change them) and 2026-12-09 2A (`dash push` pushes a sprint plan to the base branch only).
- Decisions taken for this plan: D1 to D7 under `## Decisions taken for the owner`.
- Open decisions this plan does not take: the merge of the base branch into `sprint/<name>` and the contracts on a sprint branch (3d-3); the ordered merge-back (3d-4).
- Builds on 3d-1 (`.plans/20261207-205558-plan-base-drives-run.md`, not merged): its launcher accepts `sprint/<name>` as a run base and refuses a plan whose file is not the same on `origin/sprint/<name>` (its D1). Until 3d-3 exists, the owner merges the base branch into `sprint/<name>` by hand before a sprint plan can launch; this plan only makes the branch and keeps the header lines right. Before step 1, the run reads the merged 3d-1 code (the `Base:` parser of `auto-pipeline.sh`, the `## Sprints` text of `docs/plans-dashboard.md`) and matches step 2 and step 12 to it.
- What the owner can try after the merge: propose a long sprint in a test group, confirm it, run `dash sprint-branch`, see `sprint/<name>` on origin of each repo, and see the 409 of a plan with a wrong Base line.
- Old data: the sprint files of today have no `Kind` line. No line means `short`, so every old sprint keeps today's behavior; no file is rewritten. `sprintText()` writes the line only for `long` (D1), so a new short sprint file is byte for byte today's text.
- Deploy branches: the existing `.claude/bootstrap.json` keys `git.prod` (default `main`) and `git.staging` (default none) are the project setting of the owner's 2026-12-07 decision (`skills/bootstrap-project/references/contracts.md`, the `git.base, git.prod, git.staging` row). A `sprint/<name>` branch is a deploy branch only when one of those two keys names it.

## Decisions taken for the owner

- **D1 — The kind is an optional header line; no line means short.** `parseSprint()` reads `- **Kind**: short | long` (lower case, backticks taken off); any other value is the file error `the Kind line is not short or long`. `sprintText()` writes `- **Kind**: long` after the `Everything else` line only for a long sprint. Reason: old files and today's tests stay unchanged, and the parent decision says short is the default.
- **D2 — The conductor makes the branches with one idempotent command, after Confirm.** `POST /api/sprint/branch` (`dash sprint-branch <group> <name>`) works only for an active or paused long sprint with no errors, in the dashboard that owns the conductors, and for a group with at least one pipeline repo (else 409 `the group has no pipeline repo`). For each pipeline project of the group it gives one result: `made` (pushed from the fetched `origin/<base>`), `exists` (already on origin, never moved), or `failed` with a fixed cause. The push is create-only (`--force-with-lease=refs/heads/<branch>:`, an empty expected value: the push fails when the branch exists on origin), so a branch that another client makes between the check and the push is never moved; that case gives `exists` after a second read of origin. Running it again is safe. Reason: the parent plan says the conductor makes the branch; an idempotent command lets the conductor retry a failed repo, also while the owner pauses the sprint; Confirm stays a plain status change with no git work in the owner's click.
- **D3 — A deploy branch is never made.** When `sprint/<name>` equals `git.prod` or `git.staging` of the repo's `.claude/bootstrap.json` (compared in lower case, with a leading `refs/heads/` taken off), that repo gives `failed: sprint/<name> is a deploy branch of <project>` and nothing is pushed there. A missing file, a missing or `null` `git` key, or an empty value means no deploy branch. A file that exists but cannot be read or is not JSON, or a `git` value that is not an object, gives `failed: cannot read .claude/bootstrap.json of <project>` and no push: an unknown setting is never taken as safe. Reason: the parent plan rule "a sprint branch is never a deploy branch".
- **D4 — The Sprint and Base lines must agree.** A plan whose `Sprint:` line names a long sprint that is proposed, active or paused must have `- **Base**: sprint/<name>`; a plan whose `Base:` is `sprint/<x>` must name the sprint `<x>` and `<x>` must be a long sprint that is proposed, active or paused. `dash push` refuses a plan that breaks this (409); `dash launch`, the watcher's go check (`sprintHold()`) and the watcher's Waits-for start (next to `sprintPaused()`) hold it with the same reason. A parent plan (`hasMasterMarker()`) is exempt: it never runs, so its Base line has no effect. A plan with no sprint and no sprint base works exactly as today. When the owner changes a sprint from long to short with ✎ Edit, its plans with `Base: sprint/<name>` are held with the Base text until their Base line changes. Only the plan header counts (the lines before the first `## ` heading, outside ``` fences), as in `parseSprintLine()` and the 3d-1 launcher: a `Base:` example in the body does not count, and, for a plan that names a long sprint or has a `sprint/…` value, two header `Base:` lines with different values, or an empty value, give `the plan's Base header line is not one good value` (any other plan keeps today's behavior; the 3d-1 launcher judges its Base line). A held Waits-for plan shows the reason in its plan row (`slotReason()`), as a plan of a paused sprint does. The owner's ▶ Launch and the launch queue do not check D4, as they check no sprint rule today (`docs/plans-dashboard.md`: "you can still launch any plan by hand"). Reason: a plan of a long sprint on the base branch would land a breaking change where the other repos cannot follow, and a typo must not run on the wrong branch.
- **D5 — `dash push` keeps its one target (owner 2026-12-09, 2A).** No change to the push target: the commit goes to `origin/<base>`. A test proves that a sprint plan is pushed to `origin/<base>` and that `origin/sprint/<name>` does not move. Reason: the owner's decision.
- **D7 — `dash sprint-branch` prints every repo line, also on a failure.** The CLI uses `refused()` only for the "not the owner" answer (it has `output`); for an answer with `repos` it prints one line per repo and exits 1 when `ok` is false. Reason: `refused()` of `bin/dash.mjs` prints only `output || 'refused'` and exits, so the conductor would not see which repo failed.
- **D6 — The page shows the kind; it has no Kind switch.** A long sprint card shows `long · sprint/<name>` in its deadline line, and the Confirm info line of a proposed long sprint says that the conductor then makes `sprint/<name>` in each repo of the group and that its plans run and open PRs there. The owner changes the kind with ✎ Edit, as every other header line. Reason: the parent decision is "the conductor proposes the kind; the owner confirms"; the existing Edit covers a change.

## Hard rules

- Restart after dashboard changes: the change touches `apps/dashboard/features/` and `apps/dashboard/bin/dash.mjs`. The run is in a worktree, so its report lists `npm run restart` under Open items.
- No npm dependencies: Node built-ins only; nothing is added to `package.json`.
- Public repo: no private data: tests and docs use made-up names (`acme`, `lang-demo`, `sprint/demo`, `Ana Example`, `ana@example.test`).
- Global rules affect every project: no change to the root `CLAUDE.md`, to `skills/` or to the bootstrap templates. The conductor text in `apps/dashboard/features/conductor/conductor.mjs` is the dashboard's own prompt, not a global rule.
- Never stop processes by name: the tests use the existing server helpers (`startServer()`, `stop()`), which stop by PID.
- Tests for logic changes: pure cases in `apps/dashboard/features/sprints/sprints.test.mjs`, route cases in `apps/dashboard/features/sprints/routes-sprints.test.mjs`, server cases with real local git origins in `apps/dashboard/features/sprints/watcher-sprints.test.mjs` and `apps/dashboard/features/conductor/watcher-dash-push.test.mjs`, page cases in `apps/dashboard/features/sprints/dashboard-page-sprints-a.test.mjs`, the conductor text in `apps/dashboard/features/conductor/conductor-pure-conductor.test.mjs`.
- Docs: current state only: `docs/plans-dashboard.md` (`## The conductor` command table, `## Sprints`) gets current-state lines in ASD-STE100, one line per paragraph.

## Endpoint access

| Endpoint | Method | Access |
| --- | --- | --- |
| `/api/sprint/branch` | POST | The local dashboard, as every `/api/sprint…` row (the server listens on 127.0.0.1 only; no sign-in exists). Only the dashboard that owns the conductors does git work (`conductorNow().ownsConductors()`, else `{ ok: false, output: NOT_OWNER }`, as `dash push`). No rate limit: the root git lock refuses a second git step on the same repo at the same time. |

## Contracts

- Sprint file header line `- **Kind**: short | long` (new, optional). Readers: `parseSprint()` and everything that reads its result (`sprintsState()` passes it to the page as `kind`).
- `POST /api/sprint` (`dash propose-sprint`) takes the new optional field `kind` (`"short"` or `"long"`; else 400 `bad kind`).
- `POST /api/sprint/branch` (new): body `{ group, name }`; answers 400 `bad group`, 400 `bad name`, 404 `sprint not found`, 409 `sprint <name> is <status or 'without a good Status line'>: only an active or paused sprint gets its branches`, 409 `sprint <name> is short: only a long sprint gets a branch`, 409 `the sprint has errors: <first>`, 409 `the group has no pipeline repo`, 200 `{ ok: false, output }` for a dashboard that does not own the conductors, and 200 `{ ok, branch, repos: [{ project, base, result, cause? }] }` (`ok` false when a repo failed).
- The plan header pair `- **Sprint**:` / `- **Base**:` gets the D4 rule; readers: `dash push` (`conductorPush()`), `sprintHold()` (`dash launch`, the watcher's go check).
- `dashPushRoutes()` gives one more key, `pushCause`, for the sprint branch push.

## Reference implementation

- Closest existing pattern: `conductorPush()` in `apps/dashboard/features/conductor/dash-push.mjs` (git in a main checkout under the root lock, explicit fetch refspec, fixed failure texts, `pushCause()`), and the sprint POST handlers of `apps/dashboard/features/sprints/routes.mjs` (`sprintStatus()`, `sprintDeadline()`: group and name checks, `loadSprints()`, `{ code, body }`).
- Files read end to end: `apps/dashboard/features/sprints/sprints.mjs`, `apps/dashboard/features/sprints/routes.mjs`, `apps/dashboard/features/conductor/dash-push.mjs`, `apps/dashboard/features/conductor/index.mjs`, `apps/dashboard/AGENTS.md`; read in part: `apps/dashboard/features/conductor/routes.mjs` (`sprintHold()`, `sprintPaused()`, its return object), `apps/dashboard/features/watcher/watcher.mjs` (the start check with `sprintHold()` and `sprintPaused()`), `apps/dashboard/routes/worktrees.mjs` (`gitIn()`: `{ ok, out, err }`, no exit code), `apps/dashboard/features/conductor/conductor.mjs` (the sprint lines of the intro text), `apps/dashboard/bin/dash.mjs` (`push`, `proposeSprint`, `SPRINT_FLAGS`, `COMMANDS`), `apps/dashboard/features/sprints/sprints.js` (`sprintConfirmHtml()`, the deadline line), `apps/dashboard/features/plans/project-plans.mjs` (`planBase()`), `apps/dashboard/features/watcher/watcher-helpers.mjs` (`pushRepo()`, `writeSprint()`), `apps/dashboard/features/conductor/watcher-dash-push.test.mjs` (first test), `apps/dashboard/features/sprints/routes-sprints.test.mjs` (the NEEDS tests), `apps/dashboard/test/features.test.mjs` (`KNOWN_USES`), `apps/dashboard/server.mjs` (`CTX`: `dashPushNow`, `conductorNow`, `sprintsLoad`; `pipelineBase()`, `gitIn`).
- Mirror: `conductorPush()` → `sprintBranch()` in the new `apps/dashboard/features/sprints/sprint-branch.mjs`; `sprintHold()` → `sprintBaseHold()` next to it; the `Everything else` header of `parseSprint()` / `sprintText()` → the `Kind` header; `push` of `bin/dash.mjs` → `sprintBranchCmd`.
- Deviations: `sprintBranch()` works on every pipeline repo of the group in one request, one repo after the other, and gives one result per repo instead of one answer — reason: the branch must exist in every repo, and a failed repo must not stop the others. The pure rule `sprintBaseProblem()` goes into `sprints.mjs` and is used through the existing import of `features/conductor/routes.mjs`, so no new `KNOWN_USES` pair is needed; `dash-push.mjs` reaches it through `conductorNow().sprintBaseHold`.

## Affected files

- `apps/dashboard/features/sprints/sprints.mjs` — modified: `Kind` in `HEADER_RE`, `parseSprint()` gives `kind`, `sprintText()` takes `kind`, new `KINDS`, `sprintBranchName()`, `sprintBaseProblem()`.
- `apps/dashboard/features/sprints/sprint-branch.mjs` — new: `sprintBranch()` factory, the git work of `POST /api/sprint/branch`.
- `apps/dashboard/features/sprints/routes.mjs` — modified: the `POST /api/sprint/branch` row, four keys in SPRINTS_NEEDS, `sprintPropose()` passes `kind`.
- `apps/dashboard/features/conductor/routes.mjs` — modified: `sprintBaseHold()`, called in `sprintHold()` and given in the return object; `sprintBaseProblem` added to the existing import from the sprints module.
- `apps/dashboard/features/watcher/watcher.mjs` — modified: the Waits-for start check also asks sprintBaseHold.
- `apps/dashboard/routes/project-runs.mjs` — modified: the row field sprintBaseHold.
- `apps/dashboard/page/js/slot-wait.js` — modified: slotReason() shows the sprintBaseHold reason.
- `apps/dashboard/features/launch/slot-wait.test.mjs` — modified: the reason case.
- `apps/dashboard/test/routes-project-runs.test.mjs` — modified: the row field case.
- `apps/dashboard/features/conductor/dash-push.mjs` — modified: the D4 refusal in `conductorPush()`; `pushCause` in the return object.
- `apps/dashboard/features/conductor/conductor.mjs` — modified: the intro lines of propose-sprint, a new sprint-branch line, and the long sprint rule in the Sprints line.
- `apps/dashboard/bin/dash.mjs` — modified: `--kind` of propose-sprint, the sprint-branch command, both usage blocks.
- `apps/dashboard/features/sprints/sprints.js` — modified: the kind in the deadline line and in `sprintConfirmHtml()`.
- `apps/dashboard/features/watcher/watcher-helpers.mjs` — modified: `writeSprint()` takes `kind`.
- `apps/dashboard/features/sprints/sprints.test.mjs` — modified: new pure cases.
- `apps/dashboard/features/sprints/routes-sprints.test.mjs` — modified: the route row list, the NEEDS scan also reads the new file, `kind` of propose.
- `apps/dashboard/features/sprints/watcher-sprints.test.mjs` — modified: sprint branch server cases.
- `apps/dashboard/features/conductor/watcher-dash-push.test.mjs` — modified: the D4 and D5 cases.
- `apps/dashboard/features/conductor/routes-dash-push.test.mjs` — modified: the fake context gives sprintBaseHold.
- `apps/dashboard/features/conductor/conductor-pure-conductor.test.mjs` — modified: the intro text holds the new lines.
- `apps/dashboard/features/sprints/dashboard-page-sprints-a.test.mjs` — modified: the long sprint card.
- `docs/plans-dashboard.md` — modified: the sprint-branch row of the command table, the Kind line and the sprint branch paragraph in Sprints.
- `changelog.d/20261212-long-sprint-branches.yaml` — new: the release note.

## Wiring & registration

| Thing | Declared in | Exported by | Imported by the consumer | Registration points |
| --- | --- | --- | --- | --- |
| `sprintBranch()` | `features/sprints/sprint-branch.mjs` | `export function sprintBranch` | `features/sprints/routes.mjs` (same feature) | one row `POST /api/sprint/branch` in the `routes` of `sprintsRoutes()`; the `sprints` entry of `features/index.mjs` spreads it (no change there) |
| ctx keys `gitIn`, `gitRaw`, `pipelineBase`, `dashPushNow`, `conductorNow` | `server.mjs` `CTX` (all five exist; `gitRaw` gives `code`, `gitIn` does not) | `CTX` | `sprintsRoutes(ctx)` → `sprintBranch(ctx, …)` | added to `SPRINTS_NEEDS`; `contextProblems()` checks them at start |
| `sprintBaseProblem()` | `features/sprints/sprints.mjs` | named export | `features/conductor/routes.mjs` (existing import line) | none |
| `sprintBaseHold` | `features/conductor/routes.mjs` | the return object of `conductorRoutes()` | `features/conductor/dash-push.mjs` through `conductorNow()` (in `DASH_PUSH_NEEDS` already); `features/watcher/watcher.mjs` through its `conductor` object (`conductorNow()`, in `WATCHER_NEEDS` already); `routes/project-runs.mjs` through its `conductor` object (`conductorNow()`, in `PROJECT_RUNS_NEEDS` already) | none |
| `pushCause` | `features/conductor/dash-push.mjs` | the return object of `dashPushRoutes()` | `sprint-branch.mjs` through `ctx.dashPushNow()` | none |
| `sprint-branch` command | `bin/dash.mjs` | `COMMANDS` | the conductor chat | `COMMANDS` and both usage texts |

`dashPushNow` and `conductorNow` are getters of the live feature objects, so `sprintBranch()` calls them inside the handler, not when the module is built (the conductor feature is built after the sprints feature in `FEATURES`).

## Breaking changes

- `parseSprint()`: a file with a `Kind` line that is not `short` or `long` now has an error (before: the line was ignored). No sprint file of today has such a line (`Kind` is new).
- `dash push`, `dash launch`, the watcher's go check and its Waits-for start: a plan whose `Sprint:` line names a long sprint, or whose `Base:` is `sprint/<x>`, is refused or held when the lines do not agree (D4). Before this plan no sprint is long, so no plan with a base-branch Base changes. A plan that 3d-1 allows with `- **Base**: sprint/<x>` on a hand-made branch and no long sprint `<x>` (the 3d-1 try-out, for example `sprint/conductor-next`) is now refused by `dash push` and held by `dash launch`, the watcher's go check and its Waits-for start; the owner's ▶ Launch and a hand launch with `auto-pipeline.sh` still run it. The owner makes such a sprint long (a sprint file with `- **Kind**: long`) to use the dashboard paths. `docs/plans-dashboard.md` says so.
- `sprintsRoutes()` reads five more ctx keys: `server.mjs` gives them all; the fake context of `routes-sprints.test.mjs` fills missing keys with `never(k)`, so it keeps working.
- `dashPushRoutes()` return object gets one more key: its consumers (`features/conductor/index.mjs`, `routes/worktrees.mjs`) read only the keys they name.

## Steps

1. `features/sprints/sprints.mjs`: add `Kind` to `HEADER_RE`; add `export const KINDS = ['short', 'long']`; `parseSprint()` sets `out.kind = 'short'` and, for a `Kind` line, its lower-case value when it is in `KINDS`, else the error `the Kind line is not short or long`. `sprintText()`: `kind` (null or empty → `short`, else must be in `KINDS`, else `{ error: 'bad kind' }`); for `long` add `- **Kind**: long` after the `Everything else` line. Doc comments name the new field.
2. Same file: add `sprintBranchName(name)` → `'sprint/' + name` (doc: the branch of a long sprint). Add `sprintBaseProblem(sprints, planText)` (`sprints` = `loadSprints()` items `{ name, sprint }`): reads `parseSprintLine(planText)` and the plan's `Base:` header values with a header walk like `parseSprintLine()` (lines before the first `## `, outside ``` fences; the line form of `planBase()` of `features/plans/project-plans.mjs`, optional backticks taken off; every such line, not only the first). Two different values or an empty value give `the plan's Base header line is not one good value` when the plan names a long sprint or one value is `sprint/…`; else the D4 texts: `the plan is in the long sprint <s>: its Base line must be sprint/<s>` or `Base sprint/<x> needs a Sprint line that names <x>, a long sprint that is proposed, active or paused`; else null. A sprint counts as long when its `sprint.kind` is `long` and its status is in `LIVE_STATUSES`.
3. `features/sprints/sprint-branch.mjs` (new): `export function sprintBranch(ctx, { load })` gives `async (b) => { code, body }`. It reads each context key as `ctx.<key>` (no destructuring), so the NEEDS scan of `routes-sprints.test.mjs` sees it. Checks in order, with the texts of the sibling handlers: `group = String(b.group || '').toLowerCase()` and `ctx.groupChatProj(group)` (400 `bad group`), `safeSprintName` (400 `bad name`), the sprint from `load(group)` (404), status `active` or `paused` (409, the status or `without a good Status line`), `kind === 'long'` (409), no errors (409), at least one project of `ctx.allProjects()` with `p.group === group && p.hasPipeline` (409 `the group has no pipeline repo`), `ctx.conductorNow().ownsConductors()` (else 200 `{ ok: false, output: ctx.conductorNow().NOT_OWNER }`). Then for each such project, one after the other: `base = ctx.pipelineBase(p)`, `branch = sprintBranchName(name)`; D3 check: the module imports `existsSync` and `readFileSync` from `node:fs` and reads `<root>/.claude/bootstrap.json` itself (not `ctx.loadJson()`, which gives the fallback for a bad file too): no file → no deploy branch; a read or `JSON.parse` error, or a `git` value that is not an object, `null` or missing → `failed: cannot read .claude/bootstrap.json of <project>`; `git.prod` / `git.staging` compared as D3 says; take the root lock as `conductorPush()` does (`const held = ctx.dashPushNow().busyOf(root)`; `held.push` or `held.pulls > 0` → `failed: a git step of <project> runs: try again`; `busySet(root, { ...held, push: true })` with no `await` between; in a `finally`, `busySet(root, { ...busyOf(root), push: false })`); `ctx.gitIn(root, ['fetch', '-q', 'origin', '+refs/heads/<base>:refs/remotes/origin/<base>'])` (failure, also a base that is not on origin → `failed: cannot fetch origin/<base>`); the read `look = () => ctx.gitRaw(root, ['ls-remote', '--exit-code', '--heads', 'origin', 'refs/heads/<branch>'])` (`code` 0 → `exists`; `code` 2 → missing; anything else → `failed: cannot read origin`); `ctx.gitIn(root, ['rev-parse', 'refs/remotes/origin/<base>'])` → sha; the create-only push `ctx.gitIn(root, ['push', '--force-with-lease=refs/heads/<branch>:', 'origin', '<sha>:refs/heads/<branch>'])` (D2). A failed push reads origin again with `look()`: `code` 0 → `exists` (another client made it); else `failed: ` + `ctx.dashPushNow().pushCause(err, branch)`. After `made` or `exists`, `ctx.gitIn(root, ['fetch', '-q', 'origin', '+refs/heads/<branch>:refs/remotes/origin/<branch>'])` (a failure here does not change the result). No git output goes into the answer or the log (the AGENTS.md rule "Git work in a main checkout"); the log line is `sprint branch <project>: <step> failed (<fixed cause>)`. Answer `{ ok: repos.every(r => r.result !== 'failed'), branch, repos }`. Doc comment with the acme example.
4. `features/sprints/routes.mjs`: import `sprintBranch`; add `'gitIn', 'gitRaw', 'pipelineBase', 'dashPushNow', 'conductorNow'` to `SPRINTS_NEEDS`; build `const branch = sprintBranch(ctx, { load: loadSprints })`; add the row `{ method: 'POST', path: '/api/sprint/branch', handler: async ({ res, b }) => { const r = await branch(b); return ctx.json(res, r.code, r.body); } }`; give `branch` in the return object; `sprintPropose()` already passes `...b` into `sprintText()`, so `kind` flows through; update the header comment and the `routes` doc line (today they say "eight"; the module has nine rows today and ten after this step).
5. `features/conductor/dash-push.mjs`: return `pushCause` in the object of `dashPushRoutes()`. In `conductorPush()`, after the `ownerQuestions` check of each plan: `const why = conductorNow().sprintBaseHold(proj.group, t.out); if (why) return no(409, why + ': ' + slug);`.
6. `features/conductor/routes.mjs`: add `sprintBaseProblem` to the import from `../sprints/sprints.mjs`; add `sprintBaseHold(group, text, list)` → null for a parent plan (`hasMasterMarker(text)`, imported there already), else `sprintBaseProblem(list || sprints.load(group), text)`, with a doc comment (`list` lets a caller that reads many plans load the sprint files once); `sprintHold()` returns `sprintBaseHold(group, text)` first when it is not null; add `sprintBaseHold` to the return object. In `features/watcher/watcher.mjs`, the Waits-for branch of the start check (next to `conductor.sprintPaused(proj.group, nowText)`) also returns `true` when `conductor.sprintBaseHold(proj.group, nowText)` gives a reason, so a Waits-for plan with a wrong Base line does not start (the go branch already gets it through `sprintHold()`). In `routes/project-runs.mjs`, next to `pausedSprints`, load the group's sprint list once (`sprints.load(proj.group)` in the same `try`) and give each row `sprintBaseHold: proj.group ? conductor.sprintBaseHold(proj.group, content, list) : null`; in `page/js/slot-wait.js` `slotReason()`, right before the `p.sprintPaused` line, `if (p.sprintBaseHold) return p.sprintBaseHold;`.
7. `features/conductor/conductor.mjs`: the propose-sprint line gets `[--kind short|long]` and "kind long only when the sprint has a breaking change that the other repos cannot follow at once (a contract moves, the frontend follows later); say the kind in your confirm ask". New line `- sprint-branch <group> <name> — makes sprint/<name> from the base branch in every repo of the group, for an active or paused long sprint; safe to run again.` The rule line "The only push is dash push of plan files." becomes "The only push is dash push of plan files, plus dash sprint-branch for the branches of a long sprint." (it keeps the phrase that `conductor-pure-conductor.test.mjs` pins). The intro budget assertion of that test (`big.length < 10500`) rises by at most 900, with one more comment line that names this plan, as the earlier plans did. The Sprints line adds: "At a sprint confirmed event of a long sprint, run sprint-branch first; send no plan request for it before every repo says made or exists, and put a failed repo into your owner message. In each plan request of a long sprint, also ask for the header line - **Base**: sprint/<name>. dash push puts the plan on the base branch; it runs only after the base branch is merged into sprint/<name>: when dash launch or the run says the plan is missing on origin/sprint/<name>, put that into your owner message."
8. `bin/dash.mjs`: `SPRINT_FLAGS` gets `'--kind': 'kind'` (value must be `short` or `long`, else `bad()`); new `sprintBranchCmd(rest)` (`[group, name]`, exactly 2 args) calls `POST /api/sprint/branch`; an answer with no `repos` goes through `refused()` (the "not the owner" answer); an answer with `repos` prints one line per repo: `<project>: made <branch> from origin/<base>`, `<project>: <branch> exists`, `<project>: failed: <cause>`, and then exits 1 when `ok` is false (D7). Add `'sprint-branch': sprintBranchCmd` to `COMMANDS` and the usage line to both usage blocks.
9. `features/sprints/sprints.js`: the deadline line of a card adds ` · long · sprint/<name>` when `s.kind === 'long'`; `sprintConfirmHtml()` adds, for a long sprint, "It is a long sprint: the conductor then makes the branch sprint/<name> in each repo of the group, and its plans run and open PRs there." (escaped with `ctx.esc`).
10. `features/watcher/watcher-helpers.mjs` (795 lines today, measured with `wc -l`): `writeSprint()` takes `kind` (default none) and writes `- **Kind**: <kind>` after the Everything else line when it is set, inside its existing lines (no new line in the file). The test repo with a `develop` base and the other sprint-branch setup live in `watcher-sprints.test.mjs`, not in the helpers.
11. Tests (see **Tests**).
12. `docs/plans-dashboard.md`: in `## The conductor`, a table row for `node apps/dashboard/dash.mjs sprint-branch <group> <name>`; in `## Sprints`, replace the line that says sprints run on the base branch (today "Sprints run on the base branch only."; after 3d-1 "Sprints run on the base branch. A plan runs on a sprint branch when …") with "A short sprint runs on the base branch. A long sprint runs on the branch `sprint/<name>` in each repo of the group; its plans have `- **Base**: sprint/<name>`."; the `Kind` line in the example file and in the header-lines paragraph ("`Kind` is `short` (default, on the base branch) or `long` (on `sprint/<name>`)"), one line that a plan with `Base: sprint/<x>` needs a long sprint `<x>` for `dash push`, `dash launch`, the go check and the Waits-for start (▶ Launch stays free); the line "The watcher still starts `Waits for:` plans" (under the everything-else-waits paragraph) gets "unless their Sprint and Base lines do not agree (a long sprint)", one paragraph for `POST /api/sprint/branch` (D2, D3, the results), and one for the D4 rule of `dash push`, `dash launch` and the go check, with the note that `dash push` pushes a sprint plan to the base branch only.
13. `/changelog-entry`: `changelog.d/20261212-long-sprint-branches.yaml`.

## Tests

### Unit tests

In `features/sprints/sprints.test.mjs`:

- `parseSprint()`: no Kind line → `kind: 'short'`, no error; `- **Kind**: long` and `` - **Kind**: `Long` `` → `long`; `- **Kind**: medium` → the Kind error.
- `sprintText()`: without `kind` and with `kind: 'short'` the text has no Kind line and equals today's text (a fixed field set compared with the text built without `kind`); with `kind: 'long'` the line `- **Kind**: long` is right after `- **Everything else**:` and `parseSprint()` of it gives `long`; `kind: 'x'` → `{ error: 'bad kind' }`.
- `sprintBaseProblem()` with sprints `demo` (long, active), `old` (long, ended), `quick` (short, active): `Sprint: demo` + `Base: sprint/demo` → null; `Sprint: demo` + `Base: main` and `Sprint: demo` with no Base → the long-sprint text; `Sprint: quick` + `Base: main` → null; `Base: sprint/quick` + `Sprint: quick` → the Base text; `Base: sprint/demo` + `Sprint: quick` → the Base text; `Base: sprint/old` + `Sprint: old` → the Base text; no Sprint line and `Base: sprint/demo` → the Base text; no Sprint line and no Base → null; `Sprint: demo` + `Base: sprint/demo` while `demo` is paused → null (paused is live); `Sprint: demo` with no header Base and a `- **Base**: sprint/demo` line after the first `## ` heading, or inside a ``` fence of the header → the long-sprint text (the body line does not count); two header lines `Base: sprint/demo` and `Base: main` with `Sprint: demo` → `the plan's Base header line is not one good value`; an empty header `Base:` with `Sprint: demo` → the same text.

In `features/sprints/routes-sprints.test.mjs`:

- The route list has `POST /api/sprint/branch`; `routeProblems()` is empty.
- The NEEDS scan reads `routes.mjs` and `sprint-branch.mjs`, and every `ctx.<key>` of both is in `SPRINTS_NEEDS`.
- `propose` with `kind: 'long'` writes a file whose `parseSprint()` kind is `long`; `kind: 'x'` → 400 `bad kind`.
- `branch` refusals with a fake context: bad group 400, `ACME` is read as `acme`, bad name 400, missing sprint 404, proposed long sprint 409, ended long sprint 409, active short sprint 409, active long sprint with errors 409, a group with no pipeline repo 409 `the group has no pipeline repo`, not the owner → `{ ok: false, output: NOT_OWNER }`; no `gitIn` or `gitRaw` call in any of them (the fake ones throw).
- `branch` with fake `gitIn` / `gitRaw` that record their calls: the push call holds `--force-with-lease=refs/heads/sprint/demo:`; the race case (first `ls-remote` gives code 2, the push fails, the second `ls-remote` gives code 0) → `exists`; `ls-remote` code 128 → `failed: cannot read origin` and no push call; a busy root (`busyOf` gives `pulls: 1`) → `failed: a git step of <project> runs: try again` and no git call; after each case `busyOf(root)` is free again; a paused long sprint is accepted.

In `features/conductor/conductor-pure-conductor.test.mjs`: the intro text holds `--kind short|long`, `sprint-branch <group> <name>`, `- **Base**: sprint/<name>` and still `only push is dash push`; the budget assertion passes with its new limit.

In `features/launch/slot-wait.test.mjs`: a row with `sprintBaseHold: 'the plan is in the long sprint demo: …'` gives that text from `slotReason()`; a row with `hold` still gives `⏸ held by you` first.

In `test/routes-project-runs.test.mjs`: a plan row of a group project with `Sprint: demo` (long) and `Base: main` has `sprintBaseHold` with the long-sprint text; a plan with no sprint has `null`.

In `features/sprints/dashboard-page-sprints-a.test.mjs`: a proposed sprint with `kind: 'long'` shows `long · sprint/<name>` and the long-sprint sentence of the Confirm info; a short sprint shows neither.

### End-to-end tests

In `features/sprints/watcher-sprints.test.mjs` (real test server, `pushRepo()` repos with local bare origins, `writeSprint(…, { kind: 'long' })`):

- Group with two pipeline repos (one with `BASE_BRANCH` `main`, one whose `auto-pipeline.sh` says `develop` and whose origin has `develop`), active long sprint `demo`: `POST /api/sprint/branch` → 200, `ok: true`, both repos `made`; each origin has `sprint/demo` at the sha of its base branch; each main checkout has `refs/remotes/origin/sprint/demo`.
- The same call again → both `exists`; the origin `sprint/demo` shas do not change.
- One repo whose origin already has `sprint/demo` at another commit → `exists`, and its sha does not move; the other repo → `made`.
- A repo whose `.claude/bootstrap.json` says `"git": { "staging": "sprint/demo" }` → `failed: sprint/demo is a deploy branch of <project>`, no `sprint/demo` on its origin; the other repo → `made`; `ok: false`. A repo with `"staging": ""`, with `"git": null` or with no `bootstrap.json` → `made`. A repo with `"prod": "refs/heads/Sprint/Demo"` → the deploy-branch failure. A repo whose `bootstrap.json` is `{ not json` → `failed: cannot read .claude/bootstrap.json of <project>` and no `sprint/demo` on its origin.
- Race with real git: a `pre-push` hook in one repo (the `hook` helper of `pushRepo()`) pushes another commit to `origin` as `sprint/demo` with `--no-verify` and exits 0; the call gives `exists` for that repo, and the origin `sprint/demo` keeps the hook's sha (the create-only push did not move it).
- A repo whose origin path is gone (fetch fails) → `failed: cannot fetch origin/main`, the answer holds no path of the origin; the other repo → `made`.
- `dash sprint-branch <group> demo` prints one line per repo and exits 0; with one failed repo it prints both repo lines (the `made` line and the `failed:` line) and exits 1.

In `features/conductor/watcher-dash-push.test.mjs` (with `writeSprint()` in the push repo's group):

- D5: active long sprint `demo`, `origin/sprint/demo` made from `main`; a validated plan with `Sprint: demo` and `Base: sprint/demo` → `dash push` 200, the commit is on `origin/main`, and `origin/sprint/demo` keeps its sha.
- D4: a plan with `Sprint: demo` and `Base: main` → 409 `the plan is in the long sprint demo: its Base line must be sprint/demo: <slug>`, `origin/main` does not move; a plan with `Base: sprint/demo` and no Sprint line → 409 with the Base text; `dash launch` of a pushed plan whose Sprint line names `demo` while its Base says `main` (pushed before the sprint became long) → 409 with the same text.
- A plan of a short active sprint with `Base: main` → pushed as today.
- A parent plan (`> **Master plan.**`) with `Sprint: demo` and no Base line → pushed (D4 exempts it).
- A pushed plan with a `Waits for:` line that is true, `Sprint: demo` and `Base: main` → the watcher does not start it (no launch after `settle()`), while the same plan of a short sprint `quick` with `Base: main` starts as today (the control case).

### Harness constraints

- No GitHub: the origins are local bare repos, so a remote that refuses a push for branch protection is not tested; `pushCause()` already maps that text, and `watcher-dash-push.test.mjs` covers it for `dash push`.
- The launch of a sprint plan on `sprint/<name>` belongs to 3d-1 and its tests; this plan does not start a run on the sprint branch.
- The conductor chat is not run: its text is checked by `conductor-pure-conductor.test.mjs`, not by a real chat that runs `sprint-branch`.

### AI output

None.

## Browser test

- Routes: the checklist of a test group, `/?checklist=<group>`, with a proposed long sprint and an active long sprint (sprint files written by hand in the test HOME, as the browser-test profile allows).
- Siblings: the Next card and the "Needs you now" Confirm row (they use `sprintConfirmHtml()`); a short sprint card in the same group must look as today.
- Same in every place: None.
- Widths: 1440 px and 390 px with touch.
- Account and data: no sign-in; a test dashboard on a free port with a throwaway HOME and a group `acme` with two made-up repos.
- What to compare: the old app on http://127.0.0.1:4899 against the new code: the long sprint card shows `long · sprint/<name>` in its deadline line and the long-sprint sentence in its Confirm info; the short sprint card has no change.

## How to verify

```bash
node --test apps/dashboard/features/sprints/sprints.test.mjs
node --test apps/dashboard/features/sprints/routes-sprints.test.mjs
node --test apps/dashboard/features/sprints/watcher-sprints.test.mjs
node --test apps/dashboard/features/conductor/watcher-dash-push.test.mjs
node --test apps/dashboard/features/conductor/routes-dash-push.test.mjs
node --test apps/dashboard/features/conductor/conductor-pure-conductor.test.mjs
node --test apps/dashboard/features/sprints/dashboard-page-sprints-a.test.mjs
node --test apps/dashboard/features/launch/slot-wait.test.mjs
node --test apps/dashboard/test/routes-project-runs.test.mjs
node --test apps/dashboard/test/features.test.mjs
node .claude/scripts/check-slot.mjs full
```
