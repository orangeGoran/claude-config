# Plan: Contracts on a sprint branch (conductor 3d-3b)

- **Base**: main
- **Parent**: `.plans/20261129-172836-conductor-parent.md`
- **Tickets**: orangeGoran/claude-config#89
- **Sprint**: conductor-next
- **Waits for**: claude-config plan 20261212-013038-sprint-branch-merge merged
- **Lane**: full (off: pipeline.fastLane is not set)

## Goal

Today the submodule watcher and the Contracts jump card compare only one thing for each watched submodule (registry `watchSubmodules`): the pin on the frontend's `origin/<base>` against the upstream branch of `.gitmodules` (`checkSubmodule()` in `features/watcher/watcher-conditions.mjs`). In a long sprint, the backend works on `sprint/<name>`, and the backend CI publishes those contracts to the branch `sprint/<name>` of the contracts repo (owner decision 2026-12-09, 1A). The frontend's `sprint/<name>` needs a way to follow them. This plan (the second half of 3d-3 of the conductor parent plan) adds that:

- **One more check per watched path and active long sprint.** The watcher compares the pin on the frontend's `origin/sprint/<name>` with the tip of `origin/sprint/<name>` in the submodule. It keeps the result in `watch.json` `subs` under the key `<path>@sprint/<name>`, next to today's `<path>` record, and gives the same `submodule-behind` and `submodule-error` events, with a `sprint` field.
- **One more Contracts jump card per watched path and active long sprint.** The card shows the sprint. Its Confirm writes a jump plan with `- **Base**: sprint/<name>` and `- **Sprint**: <name>`, which moves the pin to the tip of the contracts `origin/sprint/<name>` at run time.
- **No `.gitmodules` change, no push to another repo.** The jump plan moves only the pin on the frontend's `sprint/<name>`. The `.gitmodules` branch stays the contracts base branch on every branch, so nothing has to be set back before the merge-back. The dashboard pushes nothing to the backend repo or the contracts repo (1A).

Example: sprint `lang-demo` (long, active) in group `acme`; `acme-web` watches the submodule `contracts` (base `main`).
1. The backend lead's plan lands on `acme-api` `sprint/lang-demo`. The backend CI publishes the new contracts to the contracts repo branch `sprint/lang-demo` (an owner step in the backend repo, outside this repo).
2. The next watcher tick finds the pin `a1b2c3d` on `acme-web` `origin/sprint/lang-demo` behind the contracts `origin/sprint/lang-demo` tip `e4f5a6b`. It writes `subs["contracts@sprint/lang-demo"]` and gives one `submodule-behind` event with `sprint: "lang-demo"`.
3. The checklist shows a second Contracts jump card: "acme-web contracts · sprint lang-demo · a1b2c3d → e4f5a6b (origin/sprint/lang-demo)". The card for `main` stays as it is.
4. Ana clicks Confirm. The server writes `.plans/20261214-101500-contracts-jump-contracts.md` with `- **Base**: sprint/lang-demo`, `- **Sprint**: lang-demo` and `- **Contracts jump**: contracts`.
5. The push text says to push the plan to `origin/main` (2A). The 3d-3a merge brings it to `sprint/lang-demo`. Then the plan runs on `sprint/lang-demo` and moves the pin there.

## Context

- Parent plan sections: `## Plans, in order` item 4 (3d) and its sub-item 3d-3 (3d-3a is planned and pushed, not merged; this is 3d-3b and waits for it), the contracts facts (the contracts are a git submodule in a separate contracts repo; the backend CI publishes them), and the owner decisions 2026-12-09: 1A (the backend CI also publishes the contracts of `sprint/**`; the dashboard runs no manual sync) and 2A (`dash push` pushes a sprint plan to the base branch only; the 3d-3a merge brings it to the sprint branch).
- Decisions taken for this plan: D1 to D9 under `## Decisions taken for the owner`.
- Open decisions this plan does not take:
  - Who moves the frontend's contracts pin from the contracts `sprint/<name>` line to the contracts base line before the merge-back. That is Q1 of the 3d-4 plan (`.plans/20261212-013252-ordered-merge-back.md`, not pushed yet), an owner question. This plan does not change the frontend's base card, and it offers no sprint card after End (D4), so it adds no third way.
  - The ordered merge-back itself (3d-4).
- Note from the 3d-4 lead, (1): 3d-3a's `dash sprint-merge` refuses an ended sprint. So after End, the merge of the base branch into `sprint/<name>` is done by hand. A sprint jump plan that has not run at End does not start after that merge either: 3d-2 D4 holds every plan whose `Base: sprint/<name>` names a sprint that is not live. It stays in the base branch's `.plans/` until the owner archives it or the merge-back moves it. The docs paragraph of step 11 says both.
- Note from the 3d-4 lead, (2): this plan never points `.gitmodules` or the submodule's branch at `sprint/<name>` (D1). So no step has to set it back before the merge-back, and 3d-4 D5's `.gitmodules` hold never fires because of this plan. The pin is the only thing that this plan moves on `sprint/<name>`; who moves it back is 3d-4 D11 (the owner moves the pin by hand).
- Builds on 3d-1, 3d-2 and 3d-3a. From 3d-2 it uses the sprint kind (`sprint.kind`) and `sprintBranchName()`; 3d-2 D4 needs the `- **Sprint**:` line next to a `sprint/<name>` Base, so the jump plan writes both. From 3d-3a it uses the merge that brings the plan file to the sprint branch. Before step 1, the run reads the merged code of the three and matches the names below to it.
- Owner step outside this repo (1A): in each backend repo, the contracts sync workflow also runs on a push to `sprint/**`, so the contracts repo gets `sprint/<name>`. Until then, the sprint record gives the error of D5 and no card offers a jump.
- Old data: the `watch.json` `subs` records of today keep their `<path>` keys and shape; new records use new keys. No old record is rewritten.
- Pipeline tickets read: 14 open (`gh issue list --label from-pipeline --state open`); none is about submodules or contracts.

## Decisions taken for the owner

- **D1 — No `.gitmodules` change; only the pin moves on the sprint branch.** The sprint jump plan checks out `origin/sprint/<name>` of the submodule by an explicit refspec (as today's jump plan does for its branch), and it does not edit `.gitmodules`. Reason: a `.gitmodules` change on `sprint/<name>` must be set back before the merge-back (3d-4 D5 holds the frontend PR on it); with no change, nothing has to be set back, and the base card and every other reader of `.gitmodules` keep working.
- **D2 — One sprint record per watched path and active long sprint, next to the base record.** The key is `<path>@sprint/<name>` (`subKey()` of `contracts-jump.mjs`). The pin comes from the frontend's `refs/remotes/origin/sprint/<name>` tree; the upstream branch is `sprint/<name>` of the submodule. Everything else is today's `checkSubmodule()`: the relation, the upstream project, its open PRs on that branch, and the open jump PRs, now filtered by their base branch (`baseRefName`: the repo base for the base record, `sprint/<name>` for the sprint record). Reason: one shared check function, so the base card and the sprint card cannot drift apart.
- **D3 — The sprint jump plan.** `jumpPlanText()` gets an optional `sprint`. With it, the header has `- **Base**: sprint/<name>`, `- **Sprint**: <name>` and `- **Contracts jump**: <path>`, and the steps use the branch `sprint/<name>`. The push text and the `pushed` check still use the repo base (2A). The jump plan record (`jump-plans.json`, plan 3e D6) works as today, so `dash push` and `dash launch` trust the unchanged text. Reason: 3d-2 D4 needs both header lines, and 2A puts every plan on the base branch first.
- **D4 — Only an active long sprint gets a sprint record and a card; the event memory stays until the sprint ends.** A paused sprint gets no new work (the conductor rule of the Sprints line), and its plans are held by `sprintPaused()`; an ended sprint is merged back (3d-4). Neither gets a record or a card. The tip that an event already named (`notedTip`) is kept apart from the records, in `watch.json` `subNoted` (`{ <key>: tip }`): a key goes only when its sprint is conclusively over, by the rule of `sprintTick()` — the file was read with the status `ended`, or the sprint file and its `.note-old` recovery file are both confirmed absent (`fileState()` gives `none`). A file that is paused, cannot be read, is over 64 KB, has errors, or is out of the directory listing for a moment keeps its key (the helper `sprintGone()` of D7). So a resume with the same upstream tip gives no second `submodule-behind` event. Reason: a jump plan for a paused or ended sprint would wait or race the merge-back; the event memory must survive a pause, as `sprintTick()` keeps its state across a file that is out of sight for a moment.
- **D5 — A missing branch is an error of the sprint record only, read from the remote.** Before each sprint fetch, `ctx.gitRaw(<dir>, ['ls-remote', '--exit-code', '--heads', 'origin', 'refs/heads/<branch>'])` runs through `once()` (key `lsremote <dir> <branch>`), in the frontend root and in the submodule. Code 2 in the frontend → `no origin/sprint/<name> on <project>: run dash sprint-branch`; code 2 in the submodule → `no origin/sprint/<name> in the submodule: the backend CI makes it on the first push to sprint/<name>`; any other non-zero code → `cannot read the origin of <project>` or `cannot read the submodule origin`; a failed fetch after code 0 → `cannot fetch origin/sprint/<name>`. A stale remote-tracking ref is never trusted, because the remote is asked first. All use today's `submodule-error` event (one per new reason). The base record is not touched. Reason: 1A makes the contracts branch an owner step outside this repo; `gitIn` gives no exit code, so a fetch alone cannot tell a missing branch from a network failure.
- **D6 — The blockers of a card are the jump plans and jump PRs of its own base, and a merged sprint jump stops blocking.** A jump plan blocks the sprint card only when its `- **Base**:` is `sprint/<name>`, and blocks the base card only when its Base is the repo base or missing (`planBase()`). A jump plan with a sprint Base stops blocking when its PR (`allByBranch['auto/<slug>']`) is `MERGED`: the plan file stays in the base branch's `.plans/` until the 3d-4 merge-back, so the base rule "the file leaves after the pull" does not apply. A jump PR blocks the card whose base branch is its `baseRefName`, and only while its `state` is `OPEN`; the filter runs before the rows are mapped (the map drops both fields). Reason: a sprint jump on its way must not hide a needed base jump, and a done sprint jump must not block the card for the rest of the sprint.
- **D7 — The sprint list comes from one new server helper.** `longSprints(group, cache)` (in `CTX`, from the sprints feature) gives `[{ name, branch, active }]` for each long sprint file of the group that is not `ended` (`active`: status `active` and no errors), with `branch` from `sprintBranchName()`. It reads the files once per tick through the tick `cache`, as `activeSprints()` does. A second helper `sprintGone(group, name)` (also in `CTX`) gives true only when the sprint is conclusively over (D4). The watcher conditions and the contracts jump routes read them through `ctx`. Reason: no new import between features (`apps/dashboard/AGENTS.md`, `KNOWN_USES`), the branch name comes from one place, and D4 needs the not-ended sprints for the event memory.
- **D8 — The conductor and `dash` know the sprint card.** `contractsLine()` adds ` (sprint <name>)` for a sprint card; `dash jump <project> <path> [--pr n]… [--sprint <name>]` sends `sprint`; the intro line of `jump` names `--sprint` for a contracts line with a sprint. Reason: the intro tells the conductor to run `jump` when the ledger calls for it; two lines that look the same for one path would make it write the wrong jump plan.
- **D9 — The notification of a sprint record has its own group key.** The `submodule-behind` notification uses `sub=<project>/<path>@sprint/<name>` for a sprint record (today `sub=<project>/<path>`), so the base and the sprint notification of one path do not replace each other. Reason: they ask for different jumps.

## Hard rules

- Restart after dashboard changes: the change touches `apps/dashboard/server.mjs` (one `CTX` key), `apps/dashboard/features/` and the page file `features/contracts-jump/jump-card.js`. The run is in a worktree, so its report lists `npm run restart` under Open items.
- No npm dependencies: Node built-ins only; nothing is added to `package.json`.
- Public repo: no private data: tests and docs use made-up names (`acme`, `lang-demo`, `sprint/demo`, `contracts`, `Ana Example`, `ana@example.test`).
- Global rules affect every project: no change to the root `CLAUDE.md`, `skills/` or the bootstrap templates. The jump plan text is written by the dashboard into the project's own `.plans/`.
- Never stop processes by name: the tests use the existing server helpers (`startServer()`, `stop()`), which stop by PID.
- Tests for logic changes: pure cases in `apps/dashboard/features/contracts-jump/contracts-jump.test.mjs`; server cases with real local git origins in `apps/dashboard/features/contracts-jump/watcher-contracts-jump.test.mjs`; the card in `apps/dashboard/test/chat-pr-checklist-modules.test.mjs`; the helper in `apps/dashboard/features/sprints/routes-sprints.test.mjs`; the event line in `apps/dashboard/features/conductor/conductor-pure-conductor.test.mjs`.
- Docs: current state only: `docs/plans-dashboard.md` (`## Contracts jump`, `## Sprints`) gets current-state lines in ASD-STE100.

## Endpoint access

| Endpoint | Method | Access |
| --- | --- | --- |
| `/api/contracts/jump` | POST (changed: optional body field `sprint`) | Unchanged: the local dashboard (127.0.0.1 only; no sign-in exists), for a project of the registry (`proj` of the route). No rate limit: the card check and the `wx` write refuse a second Confirm, as today. |

## Contracts

- `watch.json` `subs`: new records under the key `<path>@sprint/<name>`, with one more field `sprint` (the name); the base records keep the key `<path>` and get `sprint: null`. Readers: `jumpCard()` / `jumpCards()` of `features/contracts-jump/routes.mjs`.
- `watch.json` `subNoted` (new): `{ <path>@sprint/<name>: <tip> }`, the event memory of the sprint records (D4). Reader: `checkWatchedSubs()` only.
- `dash ledger` contracts line: ` (sprint <name>)` for a sprint card. `dash jump`: the option `--sprint <name>`.
- Events `submodule-behind` and `submodule-error` get the field `sprint` (null for the base record). Reader: `eventLine()` of `features/conductor/conductor.mjs`.
- `GET /api/ledger` `contracts` items get the field `sprint` (null for a base card) and `runBase` (`sprint/<name>`, or the repo base). Reader: `jumpCardHtml()` of `features/contracts-jump/jump-card.js`.
- `POST /api/contracts/jump` takes the optional field `sprint` (a good sprint name of an active long sprint of the project's group, else 400 `bad sprint`).
- The jump plan header of a sprint jump: `- **Base**: sprint/<name>`, `- **Sprint**: <name>`, `- **Contracts jump**: <path>`, and the `Waits for` lines as today.
- New `CTX` keys `longSprints(group, cache)` → `[{ name, branch, active }]` and `sprintGone(group, name)` → boolean.

## Reference implementation

- Closest existing pattern: the base record and card themselves: `checkSubmodule()` / `checkWatchedSubs()` of `features/watcher/watcher-conditions.mjs`, `jumpBlockers()` / `jumpCard()` / `jumpCards()` / `jumpConfirm()` of `features/contracts-jump/routes.mjs`, `jumpPlanText()` / `recommendJump()` of `features/contracts-jump/contracts-jump.mjs`, `jumpCardHtml()` / `bindJumpCard()` of `features/contracts-jump/jump-card.js`. The `sprintsLoad` key of `CTX` is the pattern for `longSprints`.
- Files read end to end: `apps/dashboard/features/contracts-jump/contracts-jump.mjs`, `apps/dashboard/features/contracts-jump/routes.mjs`, `apps/dashboard/features/contracts-jump/jump-card.js`; read in part: `apps/dashboard/features/watcher/watcher-conditions.mjs` (`WATCHER_CONDITIONS_NEEDS`, `once()`, `openPrsOf()`, `isJumpBranch()`, `checkSubmodule()`, `checkWatchedSubs()`), `apps/dashboard/features/watcher/watcher.mjs` (step 5b), `apps/dashboard/features/checklist/routes.mjs` (`contracts: await jumpCards(projs)`), `apps/dashboard/features/conductor/conductor.mjs` (`eventLine()` submodule cases), `apps/dashboard/server.mjs` (`CTX`: `sprintsLoad`, `planBase`, `jumpCards`), `apps/dashboard/test/chat-pr-checklist-modules.test.mjs` (the jump card test), `.plans/20261212-013252-ordered-merge-back.md` (D5, Q1), `.plans/20261212-013038-sprint-branch-merge.md` (the merge of a waiting plan).
- Mirror: the base record → the sprint record (same function, one more `sprint` argument); the base card → one card per record; `jumpPlanText({ … })` → `jumpPlanText({ …, sprint })`.
- Deviations: the jump PRs of `checkSubmodule()` are now filtered by `baseRefName` — reason: with two cards, a PR to `sprint/<name>` must not block the base card (D6). The push text of a sprint jump names the repo base, not the run base — reason: 2A.

## Affected files

- `apps/dashboard/features/contracts-jump/contracts-jump.mjs` — modified: subKey(), and the sprint option of jumpPlanText().
- `apps/dashboard/features/watcher/watcher-conditions.mjs` — modified: checkSubmodule() takes a sprint object, the jump PR filter by state and base, checkWatchedSubs() adds the sprint records and subNoted, longSprints and sprintGone in WATCHER_CONDITIONS_NEEDS.
- `apps/dashboard/features/contracts-jump/routes.mjs` — modified: jumpBlockers() by base, jumpCards() per record, jumpConfirm() with sprint, longSprints and planBase in CONTRACTS_JUMP_NEEDS.
- `apps/dashboard/features/contracts-jump/jump-card.js` — modified: the sprint label, the card key with the sprint, Confirm sends sprint.
- `apps/dashboard/features/sprints/routes.mjs` — modified: longSprints(group, cache) and sprintGone(group, name) in the return object.
- `apps/dashboard/server.mjs` — modified: the CTX keys longSprints and sprintGone.
- `apps/dashboard/features/watcher/watcher.mjs` — modified: the sub= query of a sprint notification.
- `apps/dashboard/features/conductor/conductor.mjs` — modified: the sprint part of the two submodule event lines, contractsLine(), the intro line of jump.
- `apps/dashboard/bin/dash.mjs` — modified: the --sprint option of jump and both usage blocks.
- `apps/dashboard/features/watcher/routes-watcher-conditions.test.mjs` — modified: the NEEDS list with longSprints.
- `apps/dashboard/features/checklist/dashboard-page-checklist.test.mjs` — modified: a sprint card next to the base card in its jump card harness.
- `apps/dashboard/features/contracts-jump/contracts-jump.test.mjs` — modified: pure cases.
- `apps/dashboard/features/contracts-jump/watcher-contracts-jump.test.mjs` — modified: server cases.
- `apps/dashboard/test/chat-pr-checklist-modules.test.mjs` — modified: the sprint card.
- `apps/dashboard/features/sprints/routes-sprints.test.mjs` — modified: longSprints cases.
- `apps/dashboard/features/conductor/conductor-pure-conductor.test.mjs` — modified: the event lines.
- `docs/plans-dashboard.md` — modified: the sprint card in Contracts jump, the contracts paragraph in Sprints.
- `changelog.d/20261212-sprint-contracts-jump.yaml` — new: the release note.

## Wiring & registration

| Thing | Declared in | Exported by | Imported by the consumer | Registration points |
| --- | --- | --- | --- | --- |
| `longSprints(group, cache)` | `features/sprints/routes.mjs` (inside `sprintsRoutes()`) | the sprints return object | `server.mjs` `CTX` as `longSprints: (group, cache) => features.sprints.longSprints(group, cache)` (as `sprintsLoad`) | `WATCHER_CONDITIONS_NEEDS` (and the destructure line of `watcherConditionsRoutes()`), `CONTRACTS_JUMP_NEEDS` |
| `sprintGone(group, name)` | `features/sprints/routes.mjs` (inside `sprintsRoutes()`; uses `fileState`, in `SPRINTS_NEEDS` already) | the sprints return object | `server.mjs` `CTX` as `sprintGone: (group, name) => features.sprints.sprintGone(group, name)` | `WATCHER_CONDITIONS_NEEDS` (and the destructure line) |
| `planBase` | `features/plans/project-plans.mjs` (exists) | `CTX` (exists) | `features/contracts-jump/routes.mjs` | `CONTRACTS_JUMP_NEEDS` |
| `subKey()` | `features/contracts-jump/contracts-jump.mjs` | named export | `features/watcher/watcher-conditions.mjs` (existing import line from that module), `features/contracts-jump/routes.mjs` | none |

No new import across features: `watcher-conditions.mjs` already imports from `contracts-jump.mjs` (the existing pair), and the sprint list comes through `ctx`. The contracts-jump feature is built before the first watcher tick; `longSprints` is a getter-style arrow, so it reads `features.sprints` at call time.

## Breaking changes

- `checkSubmodule()` takes one more optional argument, the `sprint` object `{ name, branch }`; its one caller is `checkWatchedSubs()` (same file). With no arguments it reads the pin on `origin/<base>` and the branch from `.gitmodules`, as today.
- The jump PR filter of `checkSubmodule()` now also checks `baseRefName`. A jump PR to the repo base still blocks the base card; a jump PR to another branch (none exists today: every jump plan has the repo base) no longer blocks it.
- `jumpBlockers()` skips a jump plan whose Base is not the card's base. Every jump plan of today has the repo base, so the base card does not change.
- `jumpPlanText()` without `sprint` gives today's text byte for byte, so the base jump plans written after this change look the same as before. (The `jump-plans.json` check hashes the file text against its own record, so old records are valid either way.)
- `contractsLine()` adds text only for a sprint card; `dash jump` without `--sprint` sends the same body as today.
- The `sub=` query of a base `submodule-behind` notification does not change.
- `GET /api/ledger` `contracts` items and the two events get new fields; readers that do not know them ignore them.

## Steps

1. `features/contracts-jump/contracts-jump.mjs`: add `subKey(path, branch)` → `path` when `branch` is null, else `path + '@' + branch` (doc: the `watch.json` `subs` key of a base or sprint record). `jumpPlanText()` takes an optional `sprint` (a name): with it, the header lines are `- **Base**: sprint/<name>` (the given `base`), then `- **Sprint**: <name>`, then `- **Contracts jump**: <path>`, and the Goal says "on the sprint branch sprint/<name>"; without it the text is unchanged. Doc comment updated.
2. `features/sprints/routes.mjs`: add `longSprints(group, cache)` → `sprintsOnce(group, cache)` filtered to `s.sprint.kind === 'long'` and `s.sprint.status !== 'ended'`, mapped to `{ name: s.name, branch: sprintBranchName(s.name), active: s.sprint.status === 'active' && !s.sprint.errors.length }`; give it in the return object as `longSprints`. A file with errors keeps the `kind` that `parseSprint()` could read, so a long file with one bad line stays in the list with `active: false` (D4 keeps its event memory). Add `sprintGone(group, name)`: true when the file was read with `s.sprint.status === 'ended'`, or when `ctx.fileState(sprintFile(group, name))` and `ctx.fileState(sprintFile(group, name) + '.note-old')` are both `none` (the rule of `sprintTick()`); else false. Give both in the return object. `server.mjs`: add `longSprints: (group, cache) => features.sprints.longSprints(group, cache)` and `sprintGone: (group, name) => features.sprints.sprintGone(group, name)` next to `sprintsLoad` in `CTX`.
3. `features/watcher/watcher-conditions.mjs`: add `'longSprints', 'sprintGone'` to `WATCHER_CONDITIONS_NEEDS` and to the destructure line. `checkSubmodule(proj, subPath, cache, projects, sprint)`: with `sprint` (`{ name, branch }`):
   - the D5 `ls-remote` in the frontend root (through `once()`, key `lsremote <root> <branch>`), then the fetch `+refs/heads/<branch>:refs/remotes/origin/<branch>` through `once()` with its own key `sprintfetch <root> <branch>` (not `fetch <root> <branch>`: `checkCondition()` and the start loop use that key for a fetch with no explicit refspec, which may leave a stale ref); the pin is read from `refs/remotes/origin/<branch>` with `ls-tree`, as today from `origin/<base>`;
   - the upstream branch is `<branch>` (no `.gitmodules` read);
   - the D5 `ls-remote` in the submodule (key `lsremote <sub> <branch>`), then today's `subfetch` and tip read.
   Without `sprint`, as today. The jump PRs keep only rows whose `state` is `OPEN` and whose `baseRefName` is the record's base branch (`base` for the base record, `branch` for a sprint record), filtered before the `.map()` that drops the fields (`PR_JQ` has both; the real open-PR read gives only open rows, so the state filter changes nothing in production). The result gets `sprint: sprint ? sprint.name : null`.
4. Same file, `checkWatchedSubs()`: read `const longs = proj.group ? ctx.longSprints(proj.group, cache) : []` once. After the base record of each path, for each item of `longs` with `active`, the sprint record under `subKey(subPath, branch)`, with the same event rules; the `notedTip` of a sprint record comes from and goes to `next.subNoted[key]` (D4). `next.subNoted` starts as `saved.subNoted || {}` (`loadWatch()` has no default for it), minus each entry whose sprint is not in `longs` and for which `ctx.sprintGone(proj.group, name)` is true (D4). Each event gets `sprint`. A project with no group gets no sprint record.
4a. `features/watcher/watcher.mjs`, the `submodule-behind` notification: the `sub=` query is `<project>/<path>` for a base event and `<project>/<path>@sprint/<name>` for a sprint event (D9).
5. `features/contracts-jump/routes.mjs`: add `'longSprints', 'planBase'` to `CONTRACTS_JUMP_NEEDS`. `jumpBlockers(proj, subPath, sub, runBase)`: a plan counts only when `(ctx.planBase(text) || (sub && sub.base)) === runBase` (D6), and a plan whose Base starts with `sprint/` does not count when its PR is `MERGED` (D6); open jump PRs come from the record (already filtered by step 3). `jumpCard(proj, subPath, sprint)` reads `subs[subKey(subPath, sprint ? sprint.branch : null)]`, gives `sprint: sprint ? sprint.name : null` and `runBase: sprint ? sprint.branch : s.base`. `jumpCards()` adds one card per item of `ctx.longSprints(proj.group)` with `active` for each watched path, after the base card (two active long sprints give two sprint cards); the `pushed` and `push` of a blocker use `card.base` (the repo base, 2A).
6. Same file, `jumpConfirm(proj, b)`: an optional `b.sprint`: a missing, `null` or empty value means the base card; any other value must be a string that is the name of an item of `ctx.longSprints(proj.group)` with `active` (else, also for a value that is not a string, return `'bad sprint'`, answered 400 `bad sprint` by the route); the card is `jumpCard(proj, subPath, sprint)`; the plan text is `jumpPlanText({ …, base: sprint ? sprint.branch : card.base, branch: card.branch, sprint: sprint ? sprint.name : undefined })`; the output text adds, for a sprint jump, "The 3d-3a merge brings it to sprint/<name>; then it runs there." The route maps `'bad sprint'` to 400.
7. `features/contracts-jump/jump-card.js`: the card key stays `project\npath` for a base card (the existing tests pin it) and is `project\npath\n<sprint>` for a sprint card; the title line adds ` · sprint <name>` for a sprint card; Confirm splits the key and posts `{ project, path, prs }`, plus `sprint` for a sprint card. The `off` Set keeps its `key#n` form.
8. `features/conductor/conductor.mjs`: `eventLine()`'s `submodule-behind` and `submodule-error` lines add ` (sprint <name>)` after the path when `x.sprint` is set; `contractsLine()` adds ` (sprint <name>)` after the path for a card with `sprint` (D8); the intro line of `jump` becomes `- jump <project> <path> [--pr n]… [--sprint <name>] — writes the Contracts jump plan of a contracts line of the ledger, as Confirm in the checklist does; a line with (sprint <name>) needs --sprint <name>.`. The intro budget assertion of `conductor-pure-conductor.test.mjs` rises by at most 150, with one comment line that names this plan.
8a. `bin/dash.mjs` `jump`: parse `--sprint <name>` (at most once, with a value, else `bad()`; the name itself is checked by the server, 400 `bad sprint`, because `bin/dash.mjs` may import only the conductor feature), and send it as `sprint` in the body; both usage blocks name the option.
9. Tests (see **Tests**).
10. `docs/plans-dashboard.md`, `## Contracts jump`: one paragraph for the sprint record and card (D2, D4, D6), the jump plan header (D3), and that the plan is pushed to the base branch and reaches `sprint/<name>` through the daily or plan merge of 3d-3a.
11. Same file, `## Sprints`: one paragraph for the contracts of a long sprint: the owner step in each backend repo (the contracts sync also runs on `sprint/**`, 1A), the D5 errors, no `.gitmodules` change (D1), that after End `dash sprint-merge` refuses the sprint, so a merge of the base branch into `sprint/<name>` is done by hand (note 1 of the 3d-4 lead), and that a sprint jump plan that has not run at End stays held (3d-2 D4) until the owner archives it or the merge-back moves it; the pin's way back to the contracts base line is part of the merge-back. One line: a base jump and a sprint jump in the same sprint both move the pin, so the next 3d-3a merge of the base branch into `sprint/<name>` can stop on a pin conflict (the owner resolves it with `/merge-parent <base>` in the sprint worktree).
12. `/changelog-entry`: `changelog.d/20261212-sprint-contracts-jump.yaml`.

## Tests

### Unit tests

In `features/contracts-jump/contracts-jump.test.mjs`:

- `subKey('contracts', null)` → `contracts`; `subKey('contracts', 'sprint/demo')` → `contracts@sprint/demo`.
- `jumpPlanText()` without `sprint` equals the text built before this plan for the same input (a fixed expected string kept in the test).
- `jumpPlanText({ …, base: 'sprint/demo', branch: 'sprint/demo', sprint: 'demo' })`: the header lines in order `- **Base**: sprint/demo`, `- **Sprint**: demo`, `- **Contracts jump**: contracts`; the fetch step names `+refs/heads/sprint/demo:refs/remotes/origin/sprint/demo`; no line edits `.gitmodules`.

In `features/sprints/routes-sprints.test.mjs`: `longSprints()` with sprints `demo` (long, active), `quick` (short, active), `old` (long, ended), `wait` (long, paused), `bad` (long, active, with an error) → exactly `[{ name: 'bad', branch: 'sprint/bad', active: false }, { name: 'demo', branch: 'sprint/demo', active: true }, { name: 'wait', branch: 'sprint/wait', active: false }]` (sorted by name, as `loadSprints()`); with a tick `cache`, a second call in the same tick reads no file. `sprintGone()`: `old` (ended) → true; `demo`, `wait` and `bad` → false; a name with no file and no `.note-old` → true; a name with only a `.note-old` file → false; a file over 64 KB (read as an empty parse) → false.

In `test/chat-pr-checklist-modules.test.mjs`: the existing case keeps its base key `example-app\ncontract#7`; a base item and a sprint item of the same path render two cards; the sprint card title has ` · sprint demo`; the two Confirm buttons have different keys; an unticked PR of one card does not untick the same PR number of the other card. In `features/checklist/dashboard-page-checklist.test.mjs`: its jump harness with one base and one sprint item gives two `data-jconfirm` buttons.

In `features/conductor/conductor-pure-conductor.test.mjs`: `eventLine()` of a `submodule-behind` with `sprint: 'demo'` contains `(sprint demo)`; with `sprint: null` the line is today's. `contractsLine()` of a sprint card contains `(sprint demo)`; of a base card it is today's line. The intro holds `--sprint <name>`; the budget assertion passes with its new limit.

In `features/watcher/routes-watcher-conditions.test.mjs`: the NEEDS test passes with `longSprints` read and listed.

### End-to-end tests

In `features/contracts-jump/watcher-contracts-jump.test.mjs` (real test server with `DASH_TEST_TICK=1`, the existing submodule world of the file: a frontend repo with a watched submodule and local bare origins; plus `writeSprint(…, { kind: 'long' })` in the frontend's group and `sprint/demo` made on the frontend origin and on the submodule origin):

- Sprint record behind: a new commit on the submodule origin's `sprint/demo`; one asked tick → `watch.json` has `subs["contracts@sprint/demo"]` with `relation: 'behind'` and `sprint: 'demo'`, and `subs.contracts` is today's base record; one `submodule-behind` event with `sprint: 'demo'`; a second tick gives no second event (same `notedTip`).
- The ledger gives two cards for `contracts`: the base card (`sprint: null`, state as before) and the sprint card (`state: 'now'`, `runBase: 'sprint/demo'`).
- Confirm of the sprint card (`POST /api/contracts/jump` with `sprint: 'demo'`) → a plan file with `- **Base**: sprint/demo`, `- **Sprint**: demo`, `- **Contracts jump**: contracts`; its `jump-plans.json` record matches its sha256; the output names `git push origin main`. The next ledger read: the sprint card is `blocked` by that plan, the base card is not.
- No `sprint/demo` on the submodule origin → the sprint record has the D5 submodule text, one `submodule-error` event with `sprint: 'demo'`; the base record is unchanged.
- `sprint/demo` deleted on the submodule origin after a good tick (the remote-tracking ref stays in the submodule) → the next tick gives the D5 submodule text, not a tip from the stale ref.
- No `sprint/demo` on the frontend origin → the D5 frontend text (`run dash sprint-branch`); the base record is unchanged.
- The submodule origin path renamed for one tick → the base record's `subfetch` fails first, so the base record has `cannot fetch the submodule` and one base `submodule-error` event, and the sprint record has `cannot read the submodule origin` (its `ls-remote` gives code 128) and one sprint `submodule-error` event; after the rename back, both records are good again.
- Stale ref and the cache key: a go plan of the frontend's group whose `Waits for` makes the start loop fetch `origin/sprint/demo` with no refspec in the same tick, after a new commit on the frontend's `origin/sprint/demo` that moves the pin → the sprint record reads the new pin (its own `sprintfetch` key ran the explicit fetch).
- The existing base event assertion (`deepEqual` of the `submodule-behind` event) gets `sprint: null`.
- D9: the notification log line of a sprint `submodule-behind` holds `sub=<project>%2Fcontracts%40sprint%2Fdemo`; the base one keeps `sub=<project>%2Fcontracts`.
- Pause and resume with the same upstream tip: a `submodule-behind` event for the tip; the sprint set to `paused` → no record, no card, `subNoted` keeps the key; set back to `active` with the same tip → the record is back and no second event. The sprint file made unreadable for one tick (`chmod 000`, then back) → the `subNoted` key stays and no second event. The sprint set to `ended` → the `subNoted` key is gone. The sprint file removed → the key is gone.
- A merged sprint jump: the written sprint jump plan's PR (`auto/<slug>`, base `sprint/demo`) is `MERGED` in the fake PR list, the plan file is still in `.plans/` → the sprint card is no longer `blocked`.
- Jump PR filter: an open jump PR with base `sprint/demo` blocks the sprint card and not the base card; an open jump PR with base `main` blocks the base card and not the sprint card.
- A second active long sprint `beta` in the group → three cards for `contracts`, in this order: base, `beta`, `demo` (`longSprints()` is in name order, and the card sort is stable).
- `POST /api/contracts/jump` with `sprint: 'other'` (no such active long sprint) → 400 `bad sprint`, no file.
- The sprint is set to `paused` in its file → the next tick writes no `contracts@sprint/demo` record, and the ledger shows only the base card.

### Harness constraints

- No backend CI: the contracts publish to `sprint/demo` is a commit that the test pushes to the submodule origin.
- The run of the jump plan on `sprint/demo` (3d-1 launcher, 3d-3a merge) is not run here; the tests check the plan text and the card state.
- The 3d-4 merge-back and its pin gate are not part of this plan.

### AI output

None.

## Browser test

- Routes: the checklist of a test group, `/?checklist=<group>`, with a frontend project that watches `contracts` and an active long sprint `demo` whose contracts branch is ahead.
- Siblings: the base Contracts jump card of the same path (it must look as before); the go list and the plan row of the written jump plan.
- Same in every place: None.
- Widths: 1440 px and 390 px with touch.
- Account and data: no sign-in; a test dashboard on a free port with a throwaway HOME, a group `acme` with one made-up frontend repo, a submodule origin and the sprint file written by hand.
- What to compare: a second test dashboard on another free port, started from the main checkout (the old code) with the same throwaway HOME data, against the new code: a second card with ` · sprint demo` and `origin/sprint/demo`; its Confirm writes the plan; the base card has no change. (The real dashboard on 4899 has no test group.)

## How to verify

```bash
node --test apps/dashboard/features/contracts-jump/contracts-jump.test.mjs
node --test apps/dashboard/features/contracts-jump/watcher-contracts-jump.test.mjs
node --test apps/dashboard/test/chat-pr-checklist-modules.test.mjs
node --test apps/dashboard/features/sprints/routes-sprints.test.mjs
node --test apps/dashboard/features/conductor/conductor-pure-conductor.test.mjs
node --test apps/dashboard/features/watcher/routes-watcher-conditions.test.mjs
node --test apps/dashboard/features/checklist/dashboard-page-checklist.test.mjs
node --test apps/dashboard/test/features.test.mjs
node .claude/scripts/changelog-validate.mjs --base origin/main
node .claude/scripts/check-slot.mjs full
```
