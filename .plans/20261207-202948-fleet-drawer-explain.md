# Plan: Fleet drawer: explain what Fleet is and what each line and button means

- **Base**: main
- **Parent**: `.plans/20261124-123512-bootstrap-fleet-upgrade-parent.md`
- **Tickets**: #87

## Goal

The 🚢 Fleet drawer explains itself. A person who opens it for the first time can tell what Fleet does, which wave is shown, whether that wave is for the current templates, what happens next and who acts, what each button does, what each role and state means, and how to show the projects that the picker hides.

This serves the fleet parent plan (`.plans/20261124-123512-bootstrap-fleet-upgrade-parent.md`, phase 3: the waves and the Fleet drawer). It changes the page (the drawer text, tooltips and one fold) and moves one constant (`FLEET_ACTIONS`) from `routes/fleet.mjs` to `fleet.mjs` so a test can import it. The wave rules and `GET /api/fleet` do not change.

## Context

- Parent plan sections: `docs/roadmap.md` → "Bootstrap fleet upgrade"; `docs/plans-dashboard.md` → "Fleet waves" (the source of truth for every text below).
- The owner's report (2026-12-07): the drawer showed `Templates d132759f575450fa`, `Wave e19dd4308cebf15c · canary · canary <member>`, Pause and Start wave, a table with claude-config `self`, and `5 projects hidden by the picker`. Nothing said that the wave was for older templates, what it waits for, what Start wave does, what `canary` and `self` mean, or how to show the hidden projects.
- Facts from the code that the texts must match:
  - `fleetTick()` in `apps/dashboard/routes/fleet.mjs`: when the templates are ready and their hash differs from the newest wave, the next tick waits until every project's bootstrap status was checked again (`bootstrapStatusFresh`), then starts a new wave and marks every wave that is not done `superseded`.
  - The same function holds an older wave (`held = !t.ready || t.hash !== wave.hash`): a wave whose hash is not the current templates hash starts nothing new (no canary, no followers, no collector). So "merge the canary PR" is the next step only for a wave of the current templates.
  - `fleetAction('start')`: refuses when the templates are not ready or a wave of this hash exists and is not superseded; else sets `force`, and a later tick starts the wave (after the status checks above). Only the dashboard that runs the watcher acts on it.
  - `fleetTick()` holds also a wave of the current hash while the templates are not ready (`!t.ready`), and `templatesHash` is null when the hash failed.
  - `judge()` in `stepWave()` counts "the other projects" of the canary-PR notice as the members other than the canary in state `waiting`; a rejected canary (`tried`, `failed`/`closed`) is not counted.
  - `fleetAction('retry')`: only when a failed canary blocks the wave; the same project runs again. `fleetAction('next')`: only when the wave is blocked; the next project with the fewest changed files becomes the canary.
  - `fleetRows()` in `apps/dashboard/fleet.mjs`: a member has role `canary` (tried, or the current canary) or `follower`; a non-member has role `null` and state `self`, `no-github`, `no-bootstrap`, `status-error`, `up-to-date` or `not-in-wave`. Member states: `waiting`, `starting`, `running`, `pr`, `merged`, `closed`, `same`, `failed`, `skipped`. Wave stages: `canary`, `followers`, `collect`, `done`, `blocked`, `superseded`.
- Out of scope: why the owner's old wave stayed while the current templates were ready (a status check that does not end, or a watcher in another dashboard). This plan only shows the true next step. The investigation is ticket #88.
- Decisions taken for this plan: see "Decisions taken for the owner".
- Open decisions this plan does not take: None.

## Decisions taken for the owner

- Approach: the texts live in a new pure page module `apps/dashboard/page/js/fleet-text.js` (one function for the wave line, two maps for the help texts), and `renderFleet()` only draws them. Reason: `apps/dashboard/AGENTS.md` asks for a page section as a pure module with its own test, and the wave text has many cases that a unit test checks better than the cut-out `renderFleet()` harness.
- The intro follows the Scout drawer: two plain lines always shown, plus a "How it works" fold (`<details>`) that lists each button, role and state. The fold is open until the first wave exists, then folded; a click is remembered for the page session (like `scoutAboutOpen`). Reason: tooltips (`title`) do not show on touch at 390 px, so the fold is the touch way to read the same texts; the Scout pattern exists already.
- Tooltips use the native `title` attribute on each button, role cell and state pill, as every other drawer does. Reason: no new tooltip component.
- The hidden-projects line names the way to show them in plain words and gets no new button. Reason: the picker already has "All projects" and the ✕ "Back to all projects" button; a second control is scope creep.
- The raw hash stays visible, shortened to 8 characters in the text, with the full hash in the `title`. Reason: the owner compares hashes with notifications and PR titles; 16 characters of hex in the main line are noise.

## Hard rules

- Restart after dashboard changes: the change is in `apps/dashboard/page/`. The pipeline run is in a worktree and does not restart; its report lists `npm run restart` under Open items.
- No npm dependencies: plain browser JS module and Node built-in tests only.
- Public repo: no private data: texts and tests use made-up project names (`api`, `web`, `docs-site`) and made-up hashes. No member project name of the owner's machine goes into a file.
- Global rules affect every project: not touched (no change to the root `CLAUDE.md` or `skills/`).
- Never stop processes by name: the browser test starts a test dashboard on a free port and stops it by its PID.
- Tests for logic changes: the new module gets `apps/dashboard/test/fleet-text.test.mjs`; the drawer test in `apps/dashboard/test/dashboard-fleet.test.mjs` is extended.
- Docs: current state only: `docs/plans-dashboard.md` "Fleet waves" → "The drawer" paragraph is updated in ASD-STE100, one line per paragraph.

## Contracts

None. `GET /api/fleet` keeps its shape; the page reads the fields it reads today (`templatesHash`, `ready`, `why`, `paused`, `baseline`, `wave`, `projects`).

## Reference implementation

- Closest existing pattern: the Scout drawer intro (`renderScout()` in `apps/dashboard/page/app.js`, block "0. what the scout is": `.sc-about` card, `.sc-sub` lines, `<details class="sc-howto" id="scoutAbout">` with `scoutAboutOpen`), and the pure page modules `apps/dashboard/page/js/start-order.js` + `apps/dashboard/test/start-order.test.mjs`.
- Files read end to end: the Fleet drawer block of `apps/dashboard/page/app.js` (`FLEET_TITLE` to the `fleetBtn` listener), the Scout intro block, `apps/dashboard/routes/fleet.mjs` (`fleetTick()`, `fleetAction()`, `fleetView()`), `fleetRows()` in `apps/dashboard/fleet.mjs`, the Fleet drawer test in `apps/dashboard/test/dashboard-fleet.test.mjs`, the fleet CSS block of `apps/dashboard/page/app.css`, `docs/plans-dashboard.md` "Fleet waves".
- Mirror:
  - Scout intro card (`.sc-about`, `.sc-sub`, `.sc-howto`, `scoutAboutOpen`) → Fleet intro card (`.fl-about` with the same rules, `.fl-howto`, `fleetAboutOpen`).
  - `page/js/start-order.js` (`export function moveNext`) imported in `app.js` → `page/js/fleet-text.js` (`export function fleetWaveText`, `export const FLEET_BTN_HELP`, `export const FLEET_HELP`) imported in `app.js`.
  - `test/start-order.test.mjs` → `test/fleet-text.test.mjs`.
- Deviations: the Fleet intro gets its own `.fl-*` CSS rules (copied values of `.sc-about`/`.sc-howto`) and does not reuse the `sc-` classes — the `sc-` names belong to the Scout drawer, and a shared name across drawers would couple a later Scout style change to Fleet.
- Mirrored too: the Fleet drawer does not keep its scroll position across the 5 s reload today; `renderScout()` does (`body.scrollTop` read before and set after its `innerHTML` write). The drawer gets taller with the intro, so Step 4 mirrors that.

## Affected files

- `apps/dashboard/page/js/fleet-text.js` — new: `FLEET_INTRO`, `FLEET_BTN_HELP`, `FLEET_HELP`, `fleetShort(hash)`, `fleetWaveText(f)`.
- `apps/dashboard/fleet.mjs` — modified: `export const FLEET_ACTIONS` (moved from `routes/fleet.mjs`).
- `apps/dashboard/routes/fleet.mjs` — modified: imports `FLEET_ACTIONS` from `../fleet.mjs` in place of its local `const`.
- `apps/dashboard/page/app.js` — modified: import the module; `renderFleet()` draws the intro card with the "How it works" fold, the new wave lines, the button and cell tooltips, and the new hidden-projects line; new `let fleetAboutOpen = null`.
- `apps/dashboard/page/app.css` — modified: `.fl-about`, `.fl-next`, `.fl-howto` rules in the fleet block.
- `apps/dashboard/test/fleet-text.test.mjs` — new: unit tests of the module.
- `apps/dashboard/test/dashboard-fleet.test.mjs` — modified: the Fleet drawer test passes the module's exports into the cut-out `renderFleet()` and checks the new texts.
- `docs/plans-dashboard.md` — modified: "Fleet waves" → "The drawer" paragraph.
- `changelog.d/20261207-fleet-drawer-explain.yaml` — new: changelog entry.

## Wiring & registration

| Thing | Declared in | Exported by | Imported by the consumer | Registration points |
| --- | --- | --- | --- | --- |
| `fleetWaveText`, `fleetShort`, `FLEET_INTRO`, `FLEET_BTN_HELP`, `FLEET_HELP` | `apps/dashboard/page/js/fleet-text.js` | ES `export` | `apps/dashboard/page/app.js` (`import { … } from './js/fleet-text.js'`) and `apps/dashboard/test/fleet-text.test.mjs` | None: the server serves every `page/js/*.js` whose name matches `^[a-z0-9-]+\.js$` at `/js/<file>` (`apps/dashboard/AGENTS.md`); a restart loads it |
| `FLEET_ACTIONS` | `apps/dashboard/fleet.mjs` (moved from the local `const` in `fleetRoutes()` of `routes/fleet.mjs`) | ES `export` | `apps/dashboard/routes/fleet.mjs` (added to its `import { … } from '../fleet.mjs'`) and `apps/dashboard/test/fleet-text.test.mjs` | None |

No new route or endpoint.

## Breaking changes

None. `renderFleet()` has one caller set (`openFleet()`, its own timer, the button handler); the drawer test in `apps/dashboard/test/dashboard-fleet.test.mjs` cuts it out and is updated in this plan (Step 7).

## Steps

1. Create `apps/dashboard/page/js/fleet-text.js` with a file doc comment (ASD-STE100) and these exports:
   - `FLEET_INTRO`: two sentences — "Fleet upgrades the setup of your outdated projects after a change of the bootstrap templates (not this dashboard's own repo, and only projects on GitHub). It upgrades one project first (the canary); after you merge the canary's PR, it upgrades the other projects and then collects their template updates."
   - `FLEET_BTN_HELP`: `{ start, pause, resume, retry, next }`, one or two sentences each, true to `fleetAction()`:
     - start: "Asks for a wave of the current templates. It starts at a later watcher tick, after each project's update status was checked again, and only in the dashboard that runs the watcher. A wave that is not done yet is then superseded: it starts nothing more; its live runs go on."
     - pause: "Stops new starts (canary, other projects, collector). Live runs go on. The switch stays after a restart."
     - resume: "Lets the wave start runs again."
     - retry: "Runs the failed canary project again. Use it after you fixed the cause."
     - next: "Skips this canary and tries the untried project with the fewest changed files. When no project is left, the wave stays blocked."
   - `FLEET_HELP`: one sentence per role and state key: `canary`, `follower`, `self` ("This is the dashboard's own repo. It holds the templates, so a wave never upgrades it."), `no-github`, `no-bootstrap`, `status-error`, `up-to-date`, `not-in-wave` ("Not a member of the shown wave: there is no wave yet, it was not outdated when the wave started, you registered it later, or its status is not checked yet. Its 'bootstrap update' chip still works."), `waiting`, `starting`, `running`, `pr`, `merged`, `closed`, `same`, `failed`, `skipped`, and the stages `blocked`, `done`, `superseded` (key `stage:<name>` for the stages, so `canary` the role and `canary` the stage do not clash: also `stage:canary`, `stage:followers`, `stage:collect`).
   - `fleetShort(hash)`: gives the first 8 characters of a hash, or `'?'` for a null or empty hash (`templatesHash` is null when the hash failed: `templatesState()` in `routes/fleet.mjs`). Every hash text of the drawer goes through it.
   - `fleetWaveText(f)`: gets the `GET /api/fleet` body, gives `null` when `f.wave` is null, else `{ current, label, next, who }`. It never throws on a null `templatesHash`, a null canary or a missing `pr`:
     - `current`: `!!f.templatesHash && f.wave.hash === f.templatesHash`.
     - `label`: `"for the current templates"`, `"for older templates (current: <fleetShort(templatesHash)>)"`, or `"templates hash unknown"` when `templatesHash` is null.
     - `next` and `who` (`'you'`, `'dashboard'` or `null`), first match wins. The rules mirror `fleetTick()` (`held = !t.ready || t.hash !== wave.hash`) and `stepWave()` / `judge()` in `apps/dashboard/fleet.mjs`:
       1. stage `done`: `"Done."`; who `null`. (With no member: `"Done: no project was outdated."`, as `newWave()` ends such a wave at once with no collector.)
       2. stage `superseded`: `"Superseded by a newer wave. It starts nothing more; its live runs go on."`; who `null`.
       3. not `f.ready` (any hash, also a null hash): `"Held: it starts nothing new until the templates are ready: <f.why>."`; who `'you'`.
       4. not current (templates ready): `"Held: it starts nothing new, because the templates changed. A wave for the current templates starts by itself, after each project's update status was checked again, in the dashboard that runs the watcher; it supersedes this wave."`; who `'dashboard'`.
       5. `f.paused`: `"Paused: it starts nothing new. Resume continues."`; who `'you'`. `judge()` and Retry/Next still work while paused, so for stage `blocked` the rule 6 text follows, and for a canary in state `pr` the rule 8 text follows (for example `"Paused: it starts nothing new. Resume continues. Merge PR #12 in api. …"`).
       6. stage `blocked`: who `'you'`. When the canary member state is `failed`: `"Fix the cause, then Retry canary."` plus `" Or Next canary tries another project."` when an untried `waiting` member exists (the `pickCanary()` rule). Else, when an untried `waiting` member exists: `"Next canary tries another project."`. Else: `"No project is left to try as canary. The next template change starts a new wave."`. The block reason (`wave.why`) is not in `next`: it keeps its own line (Step 4).
       7. stage `canary`, `wave.canary` null — the "what comes next" text `canaryNext(members)`, which mirrors `stepWave()`, first match wins: an untried member in `running`, `pr` or `merged` → `"Takes <name> as the canary at the next watcher tick: its run of these templates is already live or has a PR."` (the one with the fewest changed files, ties by name, as the adoption rule); an untried `waiting` member → `"Picks the canary at the next watcher tick."`; every member `same` or `skipped` → `"No project needed a change. The collector starts at the next watcher tick."`; else → `"No project is left to try as canary. The wave is blocked at the next watcher tick."`. who `'dashboard'`.
       8. stage `canary`, canary member state `pr`: k = the members other than the canary in state `waiting` (the count of `judge()`). Head: with `pr.number` `"Merge PR #<n> in <canary>."`, else `"Merge the canary PR in <canary>."`. Tail: k = 0 → `" Then the collector starts."`; k = 1 → `" Then 1 other project starts."`; k > 1 → `" Then <k> other projects start."`. who `'you'`.
       9. stage `canary`, canary state `waiting`, `starting` or `running`: `"Runs the upgrade of <canary> (the canary). Then you merge its PR."`; who `'dashboard'`.
       10. stage `canary`, canary state `merged`: `"The canary PR is merged. The other projects start at the next watcher tick."`; who `'dashboard'`.
       11. stage `canary`, canary state `same` or `skipped`: `"<canary> had nothing to change. "` + `canaryNext()` of rule 7 (the next tick frees the canary place and then follows rule 7); who `'dashboard'`.
       12. stage `canary`, canary state `failed` or `closed` (the next tick blocks the wave): `"The canary <failed|PR was closed>. The wave is blocked at the next watcher tick."`; who `'dashboard'`.
       13. stage `followers`: `"Upgrades the other projects: <d> of <t> ended."` (t = members, ended = state `pr`, `merged`, `closed`, `same`, `failed` or `skipped`); who `'dashboard'`.
       14. stage `collect`: `wave.collect` null → `"Starts the template updates collector at the next watcher tick."`; `wave.collect` set (the start is recorded) → `"The collector start is recorded. The wave ends at the next watcher tick."`; who `'dashboard'`.
   - Doc comments on each export (ASD-STE100). No DOM access: the module is pure. The module returns plain text; `app.js` escapes it.
2. `FLEET_ACTIONS` is today a local `const` inside `fleetRoutes()` in `apps/dashboard/routes/fleet.mjs`, so a test cannot import it. Move it to `apps/dashboard/fleet.mjs` as `export const FLEET_ACTIONS = ['start', 'pause', 'resume', 'retry', 'next'];` (with a doc comment), and import it in `apps/dashboard/routes/fleet.mjs` next to its other imports from `../fleet.mjs`. No behaviour change. Run `node --test apps/dashboard/test/routes-fleet.test.mjs`.
3. Write `apps/dashboard/test/fleet-text.test.mjs` (`node:test`, made-up data): one case per `next` rule above (14 rules, with the k = 0, k = 1, k = 2 and no-PR-number variants of rule 8, the no-member variant of rule 1, the three blocked variants of rule 6, the four `canaryNext()` outcomes of rule 7 (adopt, pick, all unchanged, none left) also through rule 11, the two variants of rule 14, and paused + blocked and paused + canary `pr` for rule 5), these edge cases: a current wave with templates not ready (rule 3, not rule 9); a null `templatesHash` with a paused wave (no throw, the "templates hash unknown" label, rule 3); a rejected canary (`tried`, `failed`) plus a new canary in `pr` with one `waiting` member (k = 1, not 2); a blocked wave with no untried `waiting` member (no "Next canary tries another project"); `current` true and false, the 8-character hash in `label`, `fleetShort(null)` = `'?'`, and a check that `FLEET_BTN_HELP` has exactly the keys of `FLEET_ACTIONS` (imported from `../fleet.mjs`, never retyped) and `FLEET_HELP` has a text for every role and state that `fleetRows()` and the member states can give. Run `node --test apps/dashboard/test/fleet-text.test.mjs`.
4. In `apps/dashboard/page/app.js`, the head of the drawer: add `import { FLEET_INTRO, FLEET_BTN_HELP, FLEET_HELP, fleetShort, fleetWaveText } from './js/fleet-text.js';` next to the other `./js/` imports; add `let fleetAboutOpen = null;   // null: open until the first wave, then folded; after a click, what you chose` next to `fleetTimer`. A small helper in the drawer block, `const fleetTip = (key) => (FLEET_HELP[key] ? ' title="' + escA(FLEET_HELP[key]) + '"' : '')`, so an unknown key gives no `title="undefined"`. In `renderFleet()`:
   - Before the head: an intro card `<div class="fl-about"><div class="fl-sub">` + `esc(FLEET_INTRO)` + `</div><details class="fl-howto" id="fleetAbout"` + (`fleetAboutOpen ?? !w` → `open`) + `><summary>How it works</summary><ul>` with one `<li>` per button (`<b>Start wave</b>: ` + `esc(FLEET_BTN_HELP.start)`, …), one per role (`canary`, `follower`, `self`) and one line that lists the stage `superseded` and the states with their `esc(FLEET_HELP[...])` text, then `<p class="hint">Guide: docs/plans-dashboard.md, "Fleet waves"</p></details></div>`. After `body.innerHTML = h`, bind `byId('fleetAbout').addEventListener('toggle', (e) => { fleetAboutOpen = e.target.open; })`, as `renderScout()` does.
   - The templates line: `Current templates <code title="` + `escA(f.templatesHash || '?')` + `">` + `esc(fleetShort(f.templatesHash))` + `</code>`, then the not-ready text as today.
   - The wave line: `Wave <code title="<escA full hash>">` + `esc(fleetShort(w.hash))` + `</code> ` + `esc(t.label)` + ` · <span` + `fleetTip('stage:' + w.stage)` + `>` + `esc(w.stage)` + `</span>` + (`w.canary` → ` · canary <b>` + `esc(w.canary)` + `</b>`, as today). A second line `<div class="fl-next">` with `<b>Waits for you:</b> ` when `t.who === 'you'`, `<b>Next:</b> ` when `'dashboard'`, nothing when `null`, then `esc(t.next)`. Keep the `w.why` line (`fl-bad`) and the `Collector:` line as they are today, under the next-step line, whenever they have a value. Keep the `paused` line only when there is no wave text or its `next` does not start with "Paused" (`!(t && t.next.startsWith('Paused'))`, rule 5), so the text is not shown twice and a no-wave answer (`t` null) never throws.
   - The no-wave line keeps its text, with `esc(fleetShort(f.baseline))`.
   - Keep the scroll position across the 5 s reload: read `body.scrollTop` before `body.innerHTML = h` and set it back after, as `renderScout()` does.
   - Run `node --test apps/dashboard/test/fleet-text.test.mjs` (the drawer test is updated in Step 7).
5. In `apps/dashboard/page/app.js`, the buttons and the table of `renderFleet()`:
   - `btn(action, label)` gets `' title="' + escA(FLEET_BTN_HELP[action] || '') + '"'`.
   - Role cell: `fleetTip(r.role)` when `r.role`. State pill: `title` = `FLEET_HELP[r.state]`, plus `' — ' + r.error` when there is an error, through `escA` (keep the error line under the pill).
   - The hidden line: `<n> project(s) hidden by the project picker. To show them, pick All projects in the picker at the top.`
   - Keep every existing escape (`esc`, `escA`) and the one-timer rule.
6. In `apps/dashboard/page/app.css`, fleet block: add `.fl-about` (padding `10px 12px 0`), `.fl-sub` (the font size of `.sc-sub` plus the values of `.sc-about .sc-sub`), `.fl-howto` and its `summary`, `ul`, `li` (same values as `.sc-howto`), and `.fl-next` (`line-height:1.45`). The table stays as it is.
7. In `apps/dashboard/test/dashboard-fleet.test.mjs`, test "the Fleet drawer: buttons by state, …": import the five exports (`FLEET_INTRO`, `FLEET_BTN_HELP`, `FLEET_HELP`, `fleetShort`, `fleetWaveText`) from `../page/js/fleet-text.js` and pass them into the `new Function(...)` harness as parameters (the harness rule of `apps/dashboard/AGENTS.md`); add a stub `byId('fleetAbout')` element with `addEventListener() {}`. Add a third project `cc` with role `null` and state `self` to the fixture `projects` (the picker `''` shows every row; add it to the harness `state` list too, so the fixture matches a real registry). Add asserts: the intro text is drawn; each drawn button has its `FLEET_BTN_HELP` `title`; the wave of `blocked` (hash ≠ templates hash, ready) says "for older templates" and "Held:", and still shows the escaped block reason (the old `<b>boom` assert stays); the `running` answer (same hash, paused) says "for the current templates" and "Paused" once; a new answer with stage `canary`, canary `api` with state `pr` and PR 12 and `web` `waiting` says "Waits for you:" and "Merge PR #12 in api. Then 1 other project starts."; the `self` pill of `cc` has the escaped `FLEET_HELP.self` title; an answer with `templatesHash: null` draws with no throw and shows `?`; a no-wave answer draws with no throw both with `paused: true` (the "Paused" line shows) and `paused: false`; the hidden line says "pick All projects". Keep all old asserts except the changed hidden-line text and the row counts that the `cc` row changes. Run `node --test --test-name-pattern "Fleet drawer" apps/dashboard/test/dashboard-fleet.test.mjs`.
8. In `docs/plans-dashboard.md`, "Fleet waves" → "**The drawer.**" paragraph: rewrite in ASD-STE100, one line: the intro and the "How it works" fold, the current templates hash, the wave line (current or older templates, the stage, and the next step with who acts: "Waits for you" or "Next"), the buttons with their tooltips, the table with tooltips on role and state, the picker line and how to show the hidden projects, the 5 s reload.
9. Add `changelog.d/20261207-fleet-drawer-explain.yaml` with `/changelog-entry` (`kind: changed`, `audience: internal`, `scope: dashboard`); the internal note names `page/js/fleet-text.js` and the restart after the merge. Check: `node .claude/scripts/changelog-validate.mjs --base origin/main` prints `PASS`.

## Tests

### Unit tests

- `apps/dashboard/test/fleet-text.test.mjs`:
  - each `next` rule (1 to 14, with the variants of Step 3) gives its text and `who`; the held cases (3, 4) win over `paused` and `blocked`, so the owner's case (older wave, stage `canary`, canary state `pr`) says "Held" and not "Merge PR"; a current wave with templates not ready says "Held … until the templates are ready".
  - the canary-PR count follows `judge()`: a rejected canary is not counted.
  - `current` and `label` for the same and a different hash and a null hash; the label holds the first 8 characters only; no case throws.
  - `FLEET_BTN_HELP` has exactly the keys of `FLEET_ACTIONS` (imported, not retyped).
  - `FLEET_HELP` has a non-empty text for each role (`canary`, `follower`), each non-member state of `fleetRows()` (checked by calling `fleetRows()` with made-up projects that hit each branch), each member state, and each stage key.
- `apps/dashboard/test/dashboard-fleet.test.mjs`, Fleet drawer test: the asserts of Step 7. Without the feature the intro, the titles, "Held:", "Waits for you:" and "pick All projects" are missing, so each assert fails.

### End-to-end tests

None: no endpoint is added or changed. `GET /api/fleet` keeps its tests in `apps/dashboard/test/dashboard-fleet.test.mjs`.

### Harness constraints

The cut-out `renderFleet()` harness has no real DOM: it cannot check that a tooltip shows on hover or that the fold opens. The browser test checks both.

### AI output

None.

## Browser test

- Routes: `/dashboard` → ⋯ → 🚢 Fleet (the side pane drawer), and `/dashboard?fleet=1`.
- Siblings: the Scout drawer (⋯ → Scout): its intro card must look the same as before (no shared CSS changed).
- Same in every place: None.
- Widths: 1440 px and 390 px with touch, for the Fleet drawer and the Scout drawer.
- Account and data: a test dashboard on a free port. The command starts with `DASH_PORT=` so the run's allow rule (`Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` in `.claude/scripts/auto-pipeline.sh`) matches: `DASH_PORT=<free> HOME=<test home> DASH_NO_OPEN=1 DASH_WATCH_MS=0 DASH_WAVE_TEMPLATES=<templates> node apps/dashboard/server.mjs`. `<test home>` is a new folder inside the worktree (never staged or committed; it goes away with the worktree, so no `rm` is needed). `<templates>` is a templates folder that is committed and on `origin/<base>`, so the templates are ready: the main checkout's `skills/bootstrap-project/templates`. Find the main checkout with `git rev-parse --path-format=absolute --git-common-dir` (allowed by `Bash(git rev-parse*)`) and take the parent folder of the printed `.git`; the worktree's own folder is on `auto/<slug>`, so it is not ready. Read the full current hash in the browser from the `title` of the templates `<code>` (Step 4). Write `<test home>/.claude/pipeline-dashboard/bootstrap-fleet.json` with made-up waves in the file shape of `docs/plans-dashboard.md` "Fleet waves" → "Shapes" (`{ v: 1, baseline, paused, seen: null, force: null, waves: [wave] }`, each member with every field of that section), and a registry `<test home>/.claude/pipeline-projects.json` of made-up projects (`api`, `web`, `docs-site`), whose roots are folders made with `mkdir` inside `<test home>`. A member row takes its role and state from the fleet file (`fleetRows()`), so cases (b) to (e) need no git in those folders. A non-member row is `self` here (a folder inside the worktree shares its git folder, `ownRepo()` in `server.mjs`), so case (a) checks the `self` tooltip and needs no other non-member state. No `git init` or commit is needed. Before the first click, check that every project root of `GET /api/state` is inside `<test home>` (the "proves it is its own" rule of `apps/dashboard/AGENTS.md`). For each case, write the fleet file again and wait one 5 s reload of the open drawer (`DASH_WATCH_MS=0`: no tick changes the file). Cases: (a) no wave, baseline only; (b) the owner's case: the newest wave has a made-up older hash, stage `canary`, canary `api` with state `pr` and PR 12, `web` and `docs-site` `waiting`; (c) the same wave with the current hash; (d) stage `blocked` with a failed canary and one untried `waiting` member; (e) the picker on one project. Stop the server by its PID.
- What to compare: the old drawer cannot run with the same test home in the run, so "before" is one shot of the Fleet drawer of the real dashboard (http://127.0.0.1:4899, layout only), and "after" is checked case by case against these texts: (a) the intro and the open "How it works" fold show; (b) the wave line says "for older templates" and "Next: Held…", and the Start wave `title` explains the supersede; (c) "Waits for you: Merge PR #12 in api. Then 2 other projects start."; (d) "Waits for you: Fix the cause, then Retry canary. Or Next canary tries another project.", the block reason line, and both buttons with tooltips; (e) "… hidden by the project picker. To show them, pick All projects …". At 390 px nothing scrolls sideways, and the fold gives every help text without hover. After a 5 s reload the fold keeps the state you chose and the scroll position stays.

## How to verify

```bash
node --test apps/dashboard/test/fleet-text.test.mjs
node --test apps/dashboard/test/fleet.test.mjs
node --test apps/dashboard/test/routes-fleet.test.mjs
node --test apps/dashboard/test/dashboard-fleet.test.mjs
node .claude/scripts/changelog-validate.mjs --base origin/main
grep -n "fleet-text.js" apps/dashboard/page/app.js
```
