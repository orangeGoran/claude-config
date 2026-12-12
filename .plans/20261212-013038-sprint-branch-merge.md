# Plan: The base branch merges into each sprint branch (conductor 3d-3a)

- **Base**: main
- **Parent**: `.plans/20261129-172836-conductor-parent.md`
- **Tickets**: orangeGoran/claude-config#89
- **Sprint**: conductor-next
- **Waits for**: claude-config plan 20261212-011209-long-sprint-branches merged
- **Lane**: full (off: pipeline.fastLane is not set)

## Goal

3d-1 runs a plan on `sprint/<name>` only when the same plan file is on `origin/sprint/<name>` (its D1). 3d-2 makes the branch, and it pushes every sprint plan to the base branch only (owner decision 2026-12-09, 2A). Nothing brings the base branch into the sprint branch yet, so a sprint plan cannot launch without a merge by hand. This plan is the first half of 3d-3 of the conductor parent plan, and it adds that merge:

- **Once a day**, the watcher merges `origin/<base>` into `sprint/<name>` in each repo of each active long sprint. It runs the fixed script of `/merge-parent` (`merge-parent.mjs`, no AI) in a sprint worktree `<worktrees>/sprint-<name>`. A clean merge is pushed to `origin/sprint/<name>`.
- **At once, when a sprint plan waits for its plan file.** A go plan or a Waits-for plan with `- **Base**: sprint/<name>` is held with the reason `waits for the merge of origin/<base> into sprint/<name>` while its file on `origin/sprint/<name>` is missing or differs from `origin/<base>`. The same merge then starts for that repo.
- **A conflict goes to the owner, and the worktree stays clean.** The server reads the conflict file names, then runs `git merge --abort`. The group gets one `sprint-merge-conflict` event (with the files and the worktree path) and one notification, and the conductor tells the owner. The owner (or a Claude session that the owner opens in that worktree) runs `/merge-parent <base>`. That skill does the merge again, resolves the files, commits and pushes.
- **`dash sprint-merge <group> <name>`** starts the merge now. The conductor runs it again after the owner fixed a conflict.

Example: sprint `lang-demo` (long, active) in group `acme`.
1. At 09:00 on 2026-12-14, the first watcher tick of the day starts the merge for `acme-api` (base `develop`): 4 new commits, no conflict, pushed.
2. For `acme-web` (base `main`), `src/i18n.ts` conflicts. The server aborts the merge, and the conductor writes: "acme-web: the merge of origin/main into sprint/lang-demo has a conflict in src/i18n.ts. Open a Claude session in ~/Workspace/worktrees/acme-web/sprint-lang-demo and run /merge-parent main."
3. At 10:15, Ana pushes the plan of #42 (`Base: sprint/lang-demo`) to `develop` with `dash push`, and the conductor runs `dash launch`.
4. The watcher holds the go with `waits for the merge of origin/develop into sprint/lang-demo` and starts the merge for `acme-api`. The merge pushes, and at a later tick the plan starts on `sprint/lang-demo`.

## Context

- Parent plan sections: `## Plans, in order` item 4 (3d) and its sub-item 3d-3 (now 3d-3a and 3d-3b), with the owner decisions 2026-12-09 1A and 2A. 1A: the backend CI publishes `sprint/**` (the contracts). 2A: `dash push` pushes a sprint plan to the base branch only, and the plan reaches the sprint branch through this merge.
- Split (lead decision, D1): this plan is 3d-3a (the merge). 3d-3b (contracts on a sprint branch) is the next plan, not written yet.
- Decisions taken for this plan: D1 to D10 under `## Decisions taken for the owner`.
- Open decisions this plan does not take: the contracts on a sprint branch (3d-3b); the ordered merge-back (3d-4).
- Builds on 3d-1 (`.plans/20261207-205558-plan-base-drives-run.md`) and 3d-2 (`.plans/20261212-011209-long-sprint-branches.md`). Neither is merged. From 3d-2 this plan uses:
  - the sprint kind (`sprint.kind`);
  - `sprintBranchName()`;
  - the `- **Base**:` header read of `sprintBaseProblem()`;
  - the conductor push rule line;
  - the sprint-branch module `sprint-branch.mjs`.
- Before step 1, the run reads the merged code of 3d-1 and 3d-2 and matches the names below to it.
- Old data: none. A new state file `groups/<group>/sprint-merge.json` starts empty. A missing file means that no merge ran yet.
- Pipeline tickets read: 14 open (`gh issue list --label from-pipeline --state open`). None is about sprint branches or merges.

## Decisions taken for the owner

- **D1 — 3d-3 is two plans: first the merge (3d-3a, this plan), then the contracts (3d-3b).** Reason: the two parts touch different code. The merge touches the sprint feature and the watcher start check; the contracts touch the submodule watcher and `features/contracts-jump/`. The owner can try the merge alone. One PR for both would have more than 15 files. The parent plan has a line for each.
- **D2 — The server runs the fixed `merge-parent.mjs` script; only a conflict needs a person or a chat.** The server runs `node <DASH_REPO>/skills/merge-parent/merge-parent.mjs <base>` in the sprint worktree and reads the last `RESULT:` line (`pushed`, `up-to-date`, `conflicts` or `stopped`). Reason: the script already does the fetch, the fast-forward, the version rule and the changelog check, and its push never forces. A clean merge needs no AI and no tokens. The server starts no chat for a conflict: an AI merge of a whole sprint is the owner's call.
- **D3 — One sprint worktree per repo and sprint: `<proj.worktrees>/sprint-<name>`, on the local branch `sprint/<name>`.**
  - When the folder is missing, the server makes it under the root lock, after `git worktree prune` and a fetch of `origin/sprint/<name>`: `git worktree add -B sprint/<name> <path> refs/remotes/origin/sprint/<name>`, then `git branch --set-upstream-to=origin/sprint/<name>`.
  - `-B` is used only when the local branch `sprint/<name>` is missing or is an ancestor of `origin/sprint/<name>`. Otherwise the result is `stopped` (`the local branch sprint/<name> of <project> has commits that are not on origin`), so unpushed work is never reset.
  - An existing folder must be on the branch `sprint/<name>` of the same repo (`git rev-parse --git-common-dir` is the same as in the main checkout). Otherwise the result is `stopped` (`<path> is not the sprint worktree of <project>`).
  - Reason: the script needs a checkout of the branch. Plan worktrees use timestamp slugs, so `sprint-<name>` never collides with them, and a fixed path lets the owner find the worktree.
- **D4 — The worktree is clean after each server run.**
  - Before the script runs: `MERGE_HEAD` is there (an owner's merge in progress), or the tree has changes, or the local branch is ahead of `origin/sprint/<name>` (a push that failed) → result `stopped` with a fixed reason. No script run.
  - After the script: when `MERGE_HEAD` is there for any reason (a conflict, a stop in the version step, a timeout kill), the server reads the conflict files and runs `git merge --abort`.
  - The result is `conflicts` only when the script printed `RESULT: conflicts` and the file list is not empty; every other case is `stopped`.
  - Reason: this mirrors the PR update, which aborts too. The owner then runs `/merge-parent <base>` on a clean branch. That skill stops at once on an open merge (`merge-parent.mjs` `start()`), and `--finish` needs the state file of its own run.
- **D5 — One event per distinct problem.** The repo state saves `noted`, a key of the problem:
  - for `conflicts`: `conflicts:<origin/sprint tip sha>:<sorted file list>` (the tip is read with `git rev-parse refs/remotes/origin/sprint/<name>` after the script run);
  - for `stopped`: `stopped:<reason>`.
  - An event goes out only when the new key differs from the saved `noted`. A `pushed` or `up-to-date` result clears `noted`. So a second, different conflict after the owner fixed the first one gives a new event, and the same conflict on the next day gives none.
  - Reason: one message per problem, also across days.
- **D6 — The events hold file names and fixed texts, never script output.** After a conflict, the server reads `git diff --name-only --diff-filter=U` with `ctx.gitRaw` (no optional lock) and keeps at most 20 names. The script's stdout and stderr go nowhere (not into an answer, an event or the log). Reason: the AGENTS.md rule "Git work in a main checkout" (git or hook output can hold a secret). A file name is repo data.
- **D7 — When the merge runs.**
  - Once a day per repo: the first watcher tick on a local date `YYYY-MM-DD` that has no run for that repo. Every run (daily, `dash sprint-merge` or a waiting plan) writes the repo's `day` when it starts, so a command run is not followed by a daily run at the next tick, and a run that crosses midnight does not skip the next day. A dashboard restart during a run loses that day's run; the next day runs as usual.
  - At once for a waiting sprint plan, at most once per 10 minutes per repo. When a merge of that repo runs, the request reuses it.
  - A busy root lock is no result: the repo tries again at the next tick, with no event.
  - Only the dashboard that holds the watcher lock merges.
  - A merge never starts for an ended sprint. A merge that runs when the sprint ends finishes.
  - Reason: "once a day" is the parent plan's rule; a waiting plan must not wait until the next day; the 10-minute floor stops a loop when the merge keeps failing.
- **D8 — One owner per worktree run, and one writer per group for the state file.**
  - A run takes the lock file `<worktree>.merge-lock` (`writeFileSync(…, { flag: 'wx' })` with `{ pid, at }`) before its first git step in the worktree, and removes it in a `finally` after the cleanup. A lock file of a process that is gone (`ctx.pidAlive(pid)` false) is removed and taken again. A held lock is no result (the repo tries again at the next tick). So two dashboards never work in the same worktree, also after a watcher lock swap.
  - The script runs in its own process group (`spawn(process.execPath, [script, base], { detached: true, … })`). On the timeout the server kills the group (`process.kill(-child.pid, 'SIGKILL')`, by PID, never by name) and waits for the child's `close` event before the cleanup and before it removes the lock file, so no git child of the script still runs.
  - All writes of `sprint-merge.json` go through one promise chain per group (`stateChain`). Each write reads the file again and changes only its own sprint and repo, and keeps the other keys of the repo entry (`day`, `planTry`, `baseTip`).
  - Only the lock holder writes (`ctx.holdsLock()` and `ctx.fence()` right before the write). A dashboard that lost the lock during a merge does not write its result.
  - Reason: the daily run and the plan runs can end at the same time for different repos.
- **D9 — The plan file check reads tree entries, and an error keeps the hold.**
  - The check fetches `origin/<base>` and `origin/sprint/<name>` once per watcher tick per repo. It reads `git ls-tree <ref> -- .plans/<file>` for both refs, and `.plans/done/<file>` on the sprint ref.
  - The plan waits while the sprint entry is missing or has another blob. It does not wait when the done entry exists.
  - A failed fetch or `ls-tree` keeps the plan held with the same reason and starts no merge.
  - A plan file that is not on `origin/<base>` gives no merge reason: the launcher and `dash push` already handle a plan that is not pushed.
  - The reason is computed again at every tick, from the current plan text. Each entry of the reason Map holds its group and the tick that wrote it; `mergeTick(group)` (which runs after all project checks of the tick) deletes only the entries of that group that this tick did not write. So a plan that changed, started or is gone loses its reason, and one group never deletes the reasons of another group.
  - Each run saves `baseTip`, the `origin/<base>` sha that it merged. The `differs` reason is given only when the repo's last result is `pushed` or `up-to-date`, its `baseTip` equals the current `origin/<base>` tip, and the sprint entry still has another blob (the plan file was edited on the sprint branch only): `the plan file on origin/sprint/<name> differs from origin/<base>: make them the same`, and no merge starts. In every other waiting case (a new plan, a changed blob, a new base commit), the merge starts, with the 10-minute floor.
  - Reason: the same rule as 3d-1 D1, so the dashboard holds exactly the plans that the launcher refuses.
- **D10 — `dash sprint-merge` starts the merges and answers at once.** `POST /api/sprint/merge` starts the merge of each repo of the sprint (or reuses a running one). It answers with `{ ok: true, started, running, last }`, where `last` is the saved result of each repo. Problems come later as events. Reason: a merge with a changelog check can take minutes, which is longer than one conductor Bash call should wait.
- **Accepted limits:**
  - A missing `origin/sprint/<name>` gives `stopped` (`origin/sprint/<name> is missing: run dash sprint-branch`), so the script's push never makes the branch again.
  - Only the lock holder shows the merge hold reason; another dashboard starts no plans anyway.
  - A dashboard that lost the watcher lock during a run finishes that run (it holds the worktree lock file) but does not write the result; the next holder runs the repo again at its next due time.

## Hard rules

- Restart after dashboard changes: the change touches `apps/dashboard/features/`, `apps/dashboard/routes/`, `apps/dashboard/page/js/` and `apps/dashboard/bin/dash.mjs`. The run is in a worktree, so its report lists `npm run restart` under Open items.
- No npm dependencies: Node built-ins only (`node:child_process` `spawn` for the script). Nothing is added to `package.json`.
- Public repo: no private data: tests and docs use made-up names (`acme`, `lang-demo`, `sprint/demo`, `Ana Example`, `ana@example.test`). No real path goes into a doc.
- Global rules affect every project: `skills/merge-parent/` does not change; the server only runs its script. No root `CLAUDE.md` change.
- Never stop processes by name: the script runs as a child process in its own process group; on its timeout the server kills that group by its PID (`process.kill(-child.pid, 'SIGKILL')`), never by name. The tests use `startServer()` / `stop()`, which stop by PID.
- Tests for logic changes: the cases go in these files:
  - pure cases: `apps/dashboard/features/sprints/sprints.test.mjs`;
  - route and module cases: `apps/dashboard/features/sprints/routes-sprints.test.mjs`;
  - server cases with real local git origins and the real script: `apps/dashboard/features/sprints/watcher-sprints.test.mjs`;
  - the page reason: `apps/dashboard/features/launch/slot-wait.test.mjs`;
  - the conductor texts: `apps/dashboard/features/conductor/conductor-pure-conductor.test.mjs`.
- Docs: current state only: `docs/plans-dashboard.md` (`## The conductor` and `## Sprints`) gets current-state lines in ASD-STE100.

## Endpoint access

| Endpoint | Method | Access |
| --- | --- | --- |
| `/api/sprint/merge` | POST | The local dashboard, as every `/api/sprint…` row (127.0.0.1 only; no sign-in exists). Only the dashboard that holds the watcher lock starts merges (`ctx.holdsLock()`, else `{ ok: false, output: 'this dashboard does not run the watcher' }`). No rate limit: a merge that runs for the same repo is reused, never started twice. |

## Contracts

- `POST /api/sprint/merge` (new): the body is `{ group, name }`. Answers:
  - 400 `bad group` or `bad name`;
  - 404 `sprint not found`;
  - 409 for a sprint that is short, or not active or paused (the texts of the sibling handlers);
  - 409 `the sprint has errors: <first>`;
  - 409 `the group has no pipeline repo`;
  - 200 `{ ok: false, output }` without the watcher lock;
  - 200 `{ ok: true, sprint, started: [<project>], running: [<project>], last: { <project>: { result, at, files?, reason? } } }`.
- New events:
  - `sprint-merge-conflict` `{ sprint, repo, base, files, worktree }`;
  - `sprint-merge-stopped` `{ sprint, repo, base, reason, worktree }`.
  - The field is `repo`, not `project`: `addEvents()` sets `project` to the group chat project (`features/watcher/watcher-notify.mjs`).
  - `worktree` is the tilde path. Reader: the conductor (`eventLine()` in `features/conductor/conductor.mjs`).
- New state file `~/.claude/pipeline-dashboard/groups/<group>/sprint-merge.json`: `{ <sprint>: { <project>: { day, result, at, baseTip?, files?, reason?, noted?, planTry? } } }`. Only the sprint merge module reads it (`routes.mjs` gets `last` through `merge.lastOf()`).
- New lock file `<worktrees>/sprint-<name>.merge-lock` (`{ pid, at }`), present only while a run works in that worktree.
- New hold reasons, on the go list `held` and on the plan row field `sprintMergeWait`:
  - `waits for the merge of origin/<base> into sprint/<name>`;
  - `the plan file on origin/sprint/<name> differs from origin/<base>: make them the same`.
  - Readers: the checklist go list and `slotReason()`.
- `skills/merge-parent/merge-parent.mjs` is used as is: argument `<parent>`, last line `RESULT: <word>`. Its exit code is not read.

## Reference implementation

- Closest existing patterns:
  - the watcher sprint step `sprintTick()` of `apps/dashboard/features/sprints/routes.mjs` (a state file, events, one notification per event, only with the watcher lock);
  - `goCheck()` / `goSeen` / `notNow()` of `features/watcher/watcher.mjs` (an async check fills a Map before the synchronous start check);
  - `conductorMergeParent()` of `features/conductor/dash-push.mjs` (a busy set, checked and added with no `await` between);
  - the root lock of `conductorPush()`;
  - 3d-2's `sprintBranch()` (one result per repo, `ctx.<key>` reads).
- Files read end to end: `skills/merge-parent/SKILL.md`, `skills/merge-parent/merge-parent.mjs` (`readPr()`, `start()`, `publish()`, `commitAndPublish()`, `finish()`, the RESULT line), `apps/dashboard/features/sprints/routes.mjs`, `apps/dashboard/features/sprints/sprints.mjs`, `apps/dashboard/features/conductor/dash-push.mjs`.
- Files read in part:
  - `features/watcher/watcher.mjs` (`goCheck()`, `notNow()`, the calls of `goCheck()` and `sprints.tick`);
  - `features/conductor/routes.mjs` (`goList()` `held`, `conductorLaunch()`);
  - `features/conductor/conductor.mjs` (the sprint cases of `eventLine()`, the sprint lines of the intro);
  - `routes/project-runs.mjs` (`worktreeOf()`, the row fields);
  - `page/js/slot-wait.js` (`slotReason()`);
  - `features/watcher/watcher-helpers.mjs` (`FAKE_GH`, `pushRepo()`, `writeSprint()`);
  - `test/merge-parent-script.test.mjs` (its no-PR `gh` stub);
  - `apps/dashboard/AGENTS.md`.
- Mirror:
  - `sprintTick()` → `mergeTick()`;
  - `goCheck()` / `goSeen` → `mergeCheck()` / `mergeSeen`;
  - the busy set of `conductorMergeParent()` → `mergeBusy`;
  - `sprintBranch()` → `sprintMerge()`.
- Deviations:
  - Only `git worktree add` takes the root lock — reason: the merge runs in the worktree, it can take minutes, and it must not block `dash push` and the pulls.
  - The merge of a waiting plan runs in the background while the plan is held — reason: the watcher tick must not wait for a merge.
  - `POST /api/sprint/merge` answers at once (D10) — reason: the merge can take minutes.

## Affected files

- `apps/dashboard/features/sprints/sprints.mjs` — modified: mergeDue(), mergeNoted() and mergeEvents(), all pure.
- `apps/dashboard/features/sprints/sprint-merge.mjs` — new: the worktree, the script run, the state chain, the events, the plan file check.
- `apps/dashboard/features/sprints/routes.mjs` — modified: the POST /api/sprint/merge row, the merge step at the start of sprintTick, the new ctx keys, the return object.
- `apps/dashboard/features/watcher/watcher.mjs` — modified: mergeCheck next to goCheck, and the hold in notNow.
- `apps/dashboard/features/conductor/routes.mjs` — modified: the goList held reason.
- `apps/dashboard/routes/project-runs.mjs` — modified: the row field sprintMergeWait.
- `apps/dashboard/page/js/slot-wait.js` — modified: slotReason() shows sprintMergeWait.
- `apps/dashboard/features/conductor/conductor.mjs` — modified: two eventLine() cases, the sprint-merge command line, the conflict rule, the push rule line.
- `apps/dashboard/bin/dash.mjs` — modified: the sprint-merge command and both usage blocks.
- `apps/dashboard/features/watcher/watcher-helpers.mjs` — modified: FAKE_GH answers "no pull requests found" for pr view when its no-pr flag file exists.
- `apps/dashboard/features/sprints/sprints.test.mjs` — modified: pure cases.
- `apps/dashboard/features/sprints/routes-sprints.test.mjs` — modified: the route list, the NEEDS scan reads sprint-merge.mjs, refusals, the module cases with fakes.
- `apps/dashboard/features/sprints/watcher-sprints.test.mjs` — modified: server cases with real git and the real script.
- `apps/dashboard/features/launch/slot-wait.test.mjs` — modified: the reason cases.
- `apps/dashboard/features/conductor/conductor-pure-conductor.test.mjs` — modified: the event lines, the intro text, the budget.
- `docs/plans-dashboard.md` — modified: the command table row, the merge paragraphs in Sprints, and the conductor push line.
- `changelog.d/20261212-sprint-branch-merge.yaml` — new: the release note.

## Wiring & registration

| Thing | Declared in | Exported by | Imported by the consumer | Registration points |
| --- | --- | --- | --- | --- |
| `sprintMerge()` | `features/sprints/sprint-merge.mjs` | `export function sprintMerge` | `features/sprints/routes.mjs` (same feature) | the row `POST /api/sprint/merge` in the `sprintsRoutes()` routes; `mergeTick` called at the start of `sprintTick()`; `mergeCheck` and `mergeWait` given in the sprints return object |
| ctx keys `DASH_REPO`, `ENV`, `gitIn`, `gitRaw`, `pipelineBase`, `worktreeOf`, `dashPushNow`, `pidAlive` | `server.mjs` `CTX` (all exist) | `CTX` | `sprintsRoutes(ctx)` → `sprintMerge(ctx, …)` | added to `SPRINTS_NEEDS` (each key once, also with the keys of 3d-2) |
| `sprints.mergeCheck` / `sprints.mergeWait` | the return object of `features/sprints/routes.mjs` | the sprints feature object | `features/watcher/watcher.mjs` (`sprintsNow()`, in `WATCHER_NEEDS`), `features/conductor/routes.mjs` (`sprintsNow()`, in `CONDUCTOR_NEEDS`), `routes/project-runs.mjs` (`sprintsNow()`, in `PROJECT_RUNS_NEEDS`) | none |
| `sprint-merge` command | `bin/dash.mjs` | `COMMANDS` | the conductor chat | `COMMANDS` and both usage texts |

No new import across features: the consumers reach the module only through the existing `sprintsNow()` getter. `redact` is imported in `routes.mjs` from `core/watch.mjs` today; `sprint-merge.mjs` imports it the same way, and does not take it from ctx (`redact` is then not added to `SPRINTS_NEEDS`).

## Breaking changes

- The watcher start check holds a go or Waits-for plan with `Base: sprint/<name>` whose file is not the same on `origin/sprint/<name>`. Before this plan, the launcher refused such a plan with the 3d-1 D1 SKIP line. Plans with a base-branch Base do not change.
- `goList()` `held` can give the new reasons. Reader: the checklist go list, which shows the text as it is.
- `sprintsRoutes()` reads more ctx keys. `server.mjs` gives them all, and the fake context of `routes-sprints.test.mjs` fills missing keys with `never(k)`.
- The plan rows of `routes/project-runs.mjs` get the field `sprintMergeWait`. A page that does not know the field ignores it.
- `FAKE_GH` changes only when its new flag file exists, so the other tests do not change.

## Steps

1. `features/sprints/sprints.mjs` (pure; doc comments with examples):
   - `mergeDue(repoState, day)` → true when `!repoState || repoState.day !== day`.
   - `mergeNoted(result)` → the D5 key, or null for `pushed` and `up-to-date`.
   - `mergeEvents(name, repo, base, worktree, before, after)` → `[]`, or one event (with the field `repo`) when `mergeNoted(after)` is not null and differs from `before?.noted`.
2. `features/sprints/sprint-merge.mjs` (new), part 1:
   - `export function sprintMerge(ctx, { load, run = runChild })`. The module reads each context key as `ctx.<key>` (no destructuring). `run(script, base, wt, timeoutMs)` gives `Promise<{ stdout, timedOut }>`; the default `runChild` does the D8 spawn (own process group, `process.execPath`, `cwd: wt`, `env: { ...ctx.ENV, GIT_TERMINAL_PROMPT: '0' }`, stdout kept up to 16 MB, stderr dropped, the group kill on the timeout, and it resolves only on `close`). The module tests import `sprint-merge.mjs` directly and pass a fake `run`. The return object is `{ mergeTick, mergeSprint, mergeRepo, fileWait, mergeWait, lastOf }`.
   - The worktree lock (D8): `takeWtLock(wt)` / `dropWtLock(wt)` around everything that `mergeRepo()` does in the worktree (step 4).
   - `wtOf(proj, name)` → `ctx.worktreeOf(proj, 'sprint-' + name)`.
   - `ensureWorktree(proj, name)` follows D3:
     1. `ctx.gitRaw(root, ['ls-remote', '--exit-code', '--heads', 'origin', 'refs/heads/<branch>'])`: `code` 2 → `stopped`, `origin/<branch> is missing: run dash sprint-branch`.
     2. For a folder that exists: the branch check and the common-dir check.
     3. For a missing folder: take the root lock as `conductorPush()` does (`ctx.dashPushNow().busyOf` / `busySet`, no `await` between the check and the take, given back in a `finally`). A busy lock → `{ busy: true }` (no result, D7). Then `worktree prune`, the fetch, the ancestor check of the local branch (`git merge-base --is-ancestor sprint/<name> refs/remotes/origin/<branch>`, run only when `git rev-parse -q --verify refs/heads/<branch>` works), `worktree add -B`, and `branch --set-upstream-to`.
   - Every failure gives `stopped` with a fixed text and no git output.
3. Same file, part 2: `runScript(proj, name, base, wt)`:
   - All reads in the worktree use `ctx.gitRaw` (it sets `GIT_OPTIONAL_LOCKS=0`, `server.mjs` `gitRaw`), so a check takes no index lock while the owner works there.
   - Before the script (D4): `ctx.gitRaw(wt, ['rev-parse', '-q', '--verify', 'MERGE_HEAD'])` with `code` 0 → `stopped`, `a merge is open in <tilde(wt)>: finish it with /merge-parent --finish or git merge --abort, then run dash sprint-merge`. `ctx.gitRaw(wt, ['status', '--porcelain', '--untracked-files=no'])` not empty → `stopped`, `<tilde(wt)> has changes: commit or drop them, then run dash sprint-merge`. `ctx.gitRaw(wt, ['rev-list', '--count', 'refs/remotes/origin/<branch>..HEAD'])` above 0 → `stopped`, `<tilde(wt)> has commits that are not on origin/<branch>: push them or drop them, then run dash sprint-merge`.
   - `baseTip` = `ctx.gitRaw(root, ['rev-parse', 'refs/remotes/origin/<base>'])` after the script (the script fetched it).
   - The script: `await run(path.join(ctx.DASH_REPO, 'skills/merge-parent/merge-parent.mjs'), base, wt, 10 * 60000)`.
   - The word: the last `RESULT: <word>` line of stdout, also when the child exited with 1 or 2 or was killed, when it is one of the four words; else `stopped`.
   - After the script (D4): when `MERGE_HEAD` is there, `files` = up to 20 lines of `ctx.gitRaw(wt, ['diff', '--name-only', '--diff-filter=U'])`, then `ctx.gitIn(wt, ['merge', '--abort'])`.
   - The result: the words `pushed` and `up-to-date` stay as they are. `conflicts` only for the word `conflicts` with files. Every other case is `stopped` with `the merge script stopped; run /merge-parent <base> in <tilde(wt)> to see why`. A failed abort gives `stopped` with `<tilde(wt)> is not clean: the merge abort failed`, and the next run's pre-check refuses the worktree until the owner cleans it.
4. Same file, part 3:
   - `stateChain`: a Map of group → promise. `updateState(group, fn)` chains a function that reads `sprint-merge.json` again, applies `fn`, and writes with a temp file and a rename. It writes only when `ctx.holdsLock()`, and calls `ctx.fence()` right before the write (D8).
   - `mergeRepo(group, name, proj, why)` with the busy set `mergeBusy`: key `<group>/<name>/<project>`, a Map of promises, checked and set with no `await` between, so a second caller gets the running promise.
     1. `base = ctx.pipelineBase(proj)`. In `updateState`, the repo entry gets `day` = today (every `why`, D7), and `planTry` = now when `why === 'plan'`.
     2. `takeWtLock(wt)`; a held lock → `{ busy: true }`. Then `ensureWorktree`, then `runScript`, then `dropWtLock(wt)` in a `finally`.
     3. `{ busy: true }` writes nothing more.
     4. Else, in `updateState`: the repo entry gets `result`, `at`, `baseTip`, `files`, `reason` and `noted = mergeNoted(result)`, and keeps its other keys. The events of `mergeEvents()` go out with `ctx.addEvents(ctx.groupChatProj(group), events)`, then one `ctx.notifyMac(voice, …)` per event, with the `voice` rule of `sprintTick()`.
   - `mergeSprint(group, name, why)` starts `mergeRepo()` for each pipeline project of the group (`ctx.allProjects()`, `p.group === group && p.hasPipeline`), one after the other in one background chain. It gives `{ started, running }` at once.
   - A rejected promise is logged as `sprint merge <group>/<name>: failed (` + `redact(String(e.message || e))` + `)`.
5. Same file, part 4:
   - `mergeTick(group, cache)`: for each active long sprint with no errors, and `day = local YYYY-MM-DD`, start `mergeRepo(group, name, proj, 'daily')` in the background for each repo whose `mergeDue()` is true and that has no running merge.
   - `fileWait(proj, slug, text, cache)` (D9):
     1. Null unless the plan header names a long sprint `<x>` (active or paused) and has `Base: sprint/<x>`, with 3d-2's header reader.
     2. Once per tick per repo (through `cache`): fetch `origin/<base>` and `origin/sprint/<x>` with explicit refspecs.
     3. `ctx.gitRaw(root, ['ls-tree', <ref>, '--', '.plans/<file>'])` on both refs, and `.plans/done/<file>` on the sprint ref. An error → the merge wait reason, and no merge start. No entry on `origin/<base>` → null (D9).
     4. A waiting plan whose repo's last result is `pushed` or `up-to-date` and whose saved `baseTip` equals the current `origin/<base>` tip → the `differs` reason, and no merge start (D9).
     5. Else, a waiting plan → the merge wait reason. It starts `mergeRepo(group, x, proj, 'plan')` when the repo has no running merge and its `planTry` is missing or more than 10 minutes old.
     6. The result goes into the Map `waits`: `<project>/<slug>` → `{ reason, group, tick }`, with `tick` from the watcher's tick `cache` (one id per tick, set on first use). A plan that no longer waits is deleted from the Map.
   - `mergeTick(group, cache)` (it runs after all project checks of the tick, step 6) first deletes the `waits` entries of `group` whose `tick` is not this tick's id (D9).
   - `mergeWait(project, slug)` gives the saved reason or null, sync. `lastOf(group, name)` gives the saved repo entries of the sprint.
6. `features/sprints/routes.mjs`:
   - Import `sprintMerge`. Add `'DASH_REPO', 'ENV', 'gitIn', 'gitRaw', 'pipelineBase', 'worktreeOf', 'dashPushNow', 'pidAlive'` to `SPRINTS_NEEDS` (`tilde` is there already), each key once together with the keys of 3d-2.
   - Build `const merge = sprintMerge(ctx, { load: loadSprints })`.
   - At the start of `sprintTick()`, before its first `return`, when `ctx.holdsLock()`: `merge.mergeTick(group, cache)`.
   - Add the row `POST /api/sprint/merge`. The checks follow the Contracts section (the group in lower case, the status texts of the sibling handlers), then `merge.mergeSprint(group, name, 'command')`, and the answer of D10 with `last` from `merge.lastOf(group, name)`.
   - Give `mergeCheck: merge.fileWait, mergeWait: merge.mergeWait` in the return object. Update the header comment and the row count.
7. `features/watcher/watcher.mjs`:
   - Next to `goCheck()`, add `mergeCheck(p)` (async). For a plan of a group project, it reads the plan text and sets `mergeSeen.set(p.slug, await sprints.mergeCheck(proj, p.slug, text, cache))`.
   - Call it at both places where `goCheck(p)` is called.
   - In `notNow()`, the go branch and the Waits-for branch return `true` when `mergeSeen.get(p.slug)` is set, after the 3d-2 `sprintBaseHold` check.
8. Hold reasons on the page:
   - `features/conductor/routes.mjs` `goList()`: the `held` chain gets `|| sprints.mergeWait(proj.name, slug)` after `sprintHold(…)` and before `goContentHold(…)`.
   - `routes/project-runs.mjs`: each row gets `sprintMergeWait: proj.group ? sprints.mergeWait(proj.name, slug) : null`.
   - `page/js/slot-wait.js` `slotReason()`: in the go branch, the reason goes after `p.go.held`: `(p.go && p.go.held) || p.sprintMergeWait || orderWhy(p) || …`. For the other rows, `if (p.sprintMergeWait) return p.sprintMergeWait;` goes right before the `p.sprintPaused` line.
9. `features/conductor/conductor.mjs`:
   - `eventLine()` gets two cases:
     - `sprint-merge-conflict` → `<p> sprint <s>: the merge of origin/<base> into sprint/<s> has a conflict in <repo>: <files> (worktree <worktree>)`;
     - `sprint-merge-stopped` → `<p> sprint <s>: the merge of origin/<base> into sprint/<s> stopped in <repo>: <reason>`.
     - `<p>` is the existing group prefix of `eventLine()`; `<repo>` is the event's `repo` field.
   - The intro gets the command line `- sprint-merge <group> <name> — starts the merge of the base branch into sprint/<name> in every repo now (the watcher does it once a day); problems come as events.`
   - The Sprints line gets: "At a sprint merge conflict event, tell the owner the files and the worktree, and that a Claude session there runs /merge-parent <base>. After the owner says it is done, run sprint-merge again. A plan that waits for the merge needs nothing from you."
   - The push rule line of 3d-2 becomes "The only push is dash push of plan files, plus dash sprint-branch and dash sprint-merge for the branches of a long sprint." (it keeps the pinned phrase).
   - The intro budget assertion of `conductor-pure-conductor.test.mjs` goes up by at most 600, with one comment line that names this plan.
10. `bin/dash.mjs`:
    - `sprintMergeCmd(rest)` takes exactly 2 arguments, `[group, name]`, and calls `POST /api/sprint/merge`.
    - An answer with `ok: false` goes through `refused()`.
    - Otherwise it prints `started: <projects>` or `running: <projects>`, and one line per repo with the last result: `<project>: last pushed at <time>`, `<project>: last conflict in <files>`, `<project>: last stopped: <reason>`, `<project>: no merge yet`. It exits 0.
    - Add the command to `COMMANDS` and to both usage blocks.
11. `features/watcher/watcher-helpers.mjs` (795 lines today, `wc -l`): in `FAKE_GH`, one branch before the last `else`: `a[0] === 'pr' && a[1] === 'view' && fs.existsSync(f('no-pr'))` → write `no pull requests found` to stderr and exit 1. This is the stub of `test/merge-parent-script.test.mjs`. The file stays under 800 lines.
12. Tests (see **Tests**).
13. `docs/plans-dashboard.md`:
    - In `## The conductor`: a table row for `node apps/dashboard/dash.mjs sprint-merge <group> <name>`, and the push line ("The only push is dash push…") gets the two sprint commands.
    - In `## Sprints`, one paragraph each for:
      - the daily merge and the sprint worktree (`<worktrees>/sprint-<name>`, always clean after a server run);
      - the two hold reasons;
      - a conflict: the event, the notification, `/merge-parent <base>` in that worktree, then `dash sprint-merge`;
      - the stops (an open merge, changes, unpushed commits, a missing branch).
14. `/changelog-entry`: `changelog.d/20261212-sprint-branch-merge.yaml`.

## Tests

### Unit tests

In `features/sprints/sprints.test.mjs`:

- `mergeDue()`: no entry → true; the same `day` → false; another day → true.
- `mergeNoted()`: `pushed` and `up-to-date` → null; `conflicts` → a key with the tip and the sorted files (the same files in another order give the same key); `stopped` → `stopped:<reason>`.
- `mergeEvents()`:
  - none → `conflicts` gives one `sprint-merge-conflict` with `files` and `worktree`;
  - the same conflict again → none;
  - the owner fixed it (`pushed`, `noted` cleared), then a new conflict → one event;
  - a conflict in other files on the same day → one event;
  - none → `stopped` gives one `sprint-merge-stopped`;
  - the same stop again → none.

In `features/sprints/routes-sprints.test.mjs`:

- The route list has `POST /api/sprint/merge`, and `routeProblems()` is empty. The NEEDS scan reads `routes.mjs`, `sprint-branch.mjs` and `sprint-merge.mjs`.
- `merge` refusals with a fake context, each with no git call and no child process: bad group 400, bad name 400, a missing sprint 404, a short sprint 409, a proposed long sprint 409, an ended long sprint 409, errors 409, no pipeline repo 409, no watcher lock → `{ ok: false, output }`.
- The module, imported directly (`./sprint-merge.mjs`), with fake `gitIn` / `gitRaw` and a fake `run` (the `run` option of `sprintMerge()`):
  - `RESULT: pushed` → `pushed`, `noted` cleared, `baseTip` saved; `RESULT: up-to-date` → `up-to-date`; neither gives an event.
  - The child exits with 2 and prints `RESULT: conflicts` → the word is still read.
  - The script prints `RESULT: conflicts`, and `MERGE_HEAD` is there with 2 files → `conflicts` with the 2 files, and one `merge --abort` call.
  - A failed abort → `stopped` with the not-clean text.
  - A worktree lock file of a live PID → no run, no result; one of a dead PID (`pidAlive` false) → taken, and removed after the run.
  - A state write keeps the repo's other keys (`planTry`, `day`).
  - The script prints `RESULT: stopped`, and `MERGE_HEAD` is there with no files → `stopped`, and one abort call.
  - The runner times out → `stopped`, and an abort call when `MERGE_HEAD` is there.
  - `MERGE_HEAD` is there before the run → `stopped` with the open-merge text, and no runner call.
  - Unpushed commits → `stopped`, and no runner call.
  - A busy root lock with a missing folder → no result, no state write, and the next call tries again.
  - Two `mergeRepo()` calls for the same repo → one runner call.
  - Two repos that end at the same time → both entries are in the state file (`stateChain`).
- `fileWait` with fakes:
  - `Base: main` → null and no git call.
  - A missing sprint entry → the merge wait reason and one merge start; a second call within 10 minutes → the reason, and no second start.
  - The same blob → null.
  - The done entry → null.
  - A failed `ls-tree` → the merge wait reason, and no merge start.
  - After a `pushed` state whose `baseTip` equals the current base tip, the blob still differs → the `differs` reason, and no start.
  - The Goal example: a `pushed` state from an earlier run with an older `baseTip`, then a new plan → the merge wait reason and one merge start (not `differs`).
  - A plan file that is not on `origin/<base>` → null.
  - The plan text changed to `Base: main` → null, and the Map entry is gone.
  - Two groups: `fileWait` writes a reason for a plan of group `acme` and one of group `beta` in the same tick; `mergeTick('acme', cache)` and then `mergeTick('beta', cache)` keep both; at the next tick, `mergeTick('acme', cache2)` deletes the `acme` entry that this tick did not write, and keeps the `beta` entry.
- The default `runChild` with a real child: a script that starts a `sleep 30` child and never ends, with a timeout of 500 ms → `timedOut: true`, the promise resolves only after `close`, and the `sleep` child is gone (its PID, written by the script to a file, no longer answers `process.kill(pid, 0)`).

In `features/launch/slot-wait.test.mjs`:

- A go row with `go.held` and `sprintMergeWait` → the `go.held` text.
- A go row with only `sprintMergeWait` → that text.
- A Waits-for row with `sprintMergeWait` → that text.
- `hold` still wins.

In `features/conductor/conductor-pure-conductor.test.mjs`: `eventLine()` of both events gives the texts of step 9, with the worktree. The intro holds `sprint-merge <group> <name>`, `/merge-parent <base>` and `only push is dash push`. The budget assertion passes with its new limit.

### End-to-end tests

In `features/sprints/watcher-sprints.test.mjs`. Setup:
- a real test server with `DASH_TEST_TICK=1`;
- `pushRepo()` repos with local bare origins;
- `writeSprint(…, { kind: 'long' })`, and `sprint/demo` made on origin;
- the `FAKE_GH` flag file `no-pr` in the folder of the sprint worktree (`<FAKE_GH_DIR>/sprint-demo/no-pr`), so `gh pr view` finds no PR;
- the real `skills/merge-parent/merge-parent.mjs` of the repo under test;
- a calm launch gate (`envFor()` with the calm load file, `DASH_LAUNCH_GAP_MS: '0'`), so the start loop reaches `goCheck()` and `mergeCheck()`;
- a small helper in the test file that commits a file change on `origin/sprint/demo` itself (a clone checked out at `origin/sprint/demo`), because `otherCommit(…, 'sprint/demo')` of the helpers branches from `main`.

Cases:
- **Daily merge, clean, on a tick with no checkpoint change.** A new commit on `origin/main` after `sprint/demo` was made. One asked tick, then `settle()`:
  - `origin/sprint/demo` contains the new commit (`git merge-base --is-ancestor`);
  - `sprint-merge.json` has today's `day` and `pushed`;
  - the worktree `<worktrees>/sprint-demo` exists and is clean;
  - there is no `sprint-merge-*` event.
  - A second tick on the same day starts no merge: the origin sha and the entry's `at` stay the same.
- **Conflict.** The same file changed on `origin/main` and on `origin/sprint/demo`. `dash sprint-merge <group> demo` prints `started: <project>`. After `settle()`:
  - one `sprint-merge-conflict` event with the file and the worktree, and one notification line;
  - the worktree has no `MERGE_HEAD` and no changes;
  - `origin/sprint/demo` did not move.
  - A second `dash sprint-merge` → after `settle()`, no second event; `dash sprint-merge` prints `last conflict in <file>`.
  - The conflict is fixed by hand in the worktree (merge, edit, commit, push, with the git commands of the test), then a new conflicting commit goes on `origin/main`, then `dash sprint-merge` → one new event.
- **Waiting plan.** A pushed go plan with `Sprint: demo` and `Base: sprint/demo`, on `origin/main` only. `dash launch` → 200. One tick:
  - the go list `held` is `waits for the merge of origin/main into sprint/demo`, and the merge starts.
  - After `settle()`, `origin/sprint/demo` has the plan file with the same blob, and the next tick's go list no longer holds the plan for this reason.
- **Unpushed commit.** A commit made in the worktree and not pushed → `dash sprint-merge` → one `sprint-merge-stopped` event with the unpushed text. The worktree commit is still there (nothing was reset).
- **No watcher lock.** A second test server started with `startServer()` on the main test HOME (not `tickServer()`, which makes its own HOME), which does not hold the watcher lock: `POST /api/sprint/merge` → `{ ok: false }`, and no state file write. The test stops it by its PID in a `finally`.

### Harness constraints

- No GitHub: `gh` is `FAKE_GH` with the `no-pr` flag. The script's PR check takes the "no PR" path. Its changelog check runs only when the test repo defines one, and the test repo does not; the module cases cover a `stopped` word with fakes.
- A real AI fix of a conflict is not tested. The plan aborts the merge and reports it; the test fixes the conflict with plain git commands.
- The daily trigger uses the local date. The test asks a tick and checks the entry's `day`; it does not wait for a real day change. The pure `mergeDue()` case covers a day change.
- A watcher lock swap between two dashboards during a merge is not tested end to end. The module cases cover the worktree lock file (a live PID blocks, a dead PID is taken) and "no watcher lock → no write".

### AI output

None.

## Browser test

- Routes: the checklist of a test group, `/?checklist=<group>`, with a go plan held by `waits for the merge of origin/main into sprint/demo`; the plan list row of the same plan.
- Siblings: the go list of a plan held by a paused sprint (the same `held` field); the reason of a Waits-for row (`slotReason()`).
- Same in every place: None.
- Widths: 1440 px and 390 px with touch.
- Account and data: no sign-in. A test dashboard on a free port, with a throwaway HOME and a group `acme` that has one made-up repo with a local bare origin.
- What to compare: the old app on http://127.0.0.1:4899 against the new code. The held go plan shows the merge reason in the go list and in its plan row. A plan with no sprint shows no change.

## How to verify

```bash
node --test apps/dashboard/features/sprints/sprints.test.mjs
node --test apps/dashboard/features/sprints/routes-sprints.test.mjs
node --test apps/dashboard/features/sprints/watcher-sprints.test.mjs
node --test apps/dashboard/features/launch/slot-wait.test.mjs
node --test apps/dashboard/features/conductor/conductor-pure-conductor.test.mjs
node --test apps/dashboard/test/features.test.mjs
node .claude/scripts/check-slot.mjs full
```
