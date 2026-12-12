# Plan: GET /api/launch-gate answers in a few seconds under load

- **Base**: main
- **Tickets**: orangeGoran/claude-config#203
- **Lane**: full (off: pipeline.fastLane is not set)

## Goal

`GET /api/launch-gate` must answer in a few seconds also when the computer is busy, so ⚙ Settings opens and the browser test of a pipeline run can read the gate. The bound covers the wait for the gate check (its awaits). It does not cover synchronous work that blocks the event loop (file reads inside one listing step, the queue read after the race); the measurement below shows that the event loop was free during the 90-s answer, so the awaits are the slow part. The slow part of a gate check must show in the server log, so a later plan can make the check itself cheaper. Ticket #203.

## Context

- Parent plan sections: none. docs/roadmap.md has no open decision about the launch gate. Guide: `docs/plans-dashboard.md`, section "Launch queue".
- Measured on the live service (port 4899) on 2026-12-12, 1-minute load 27.4 (`uptime`):
  - `curl -s -o /dev/null -w "%{time_total}" --max-time 300 http://127.0.0.1:4899/api/launch-gate` → 200 after 89.9 s.
  - The same for `/api/state` → 200 after 7.8 s. `/api/usage` → 0.06 s, so the event loop was free: the gate request waited on its awaits.
  - `memory_pressure -Q` → 0.00 s; `lsof -a -c claude -d cwd -Fn` → 0.18 s. So the machine read and the chat-cwd read are not the slow parts.
- Root cause (code): the handler of `GET /api/launch-gate` in `apps/dashboard/features/launch/routes.mjs` calls `gateNow(ctx.allProjects())` on each request. `gateNow()` → `globalRunning()` runs `ctx.listPlans(p)` for every project one after the other, and `pipelineLive()` for each archived plan with a worktree. `listPlans()` (`apps/dashboard/routes/project-runs.mjs`) is the full plan listing of `/api/state`: it reads every plan file, the validation rounds, the sessions, the go list (`goList()` with git calls) and a `ps` read. `/api/state` shares one build between all requests (`buildStateBody()` in `apps/dashboard/routes/project-state.mjs`); the gate request has no shared check and no time limit. Each request is one full listing of all projects, with no bound on the wait.
- Effect for the owner: `openSettings()` in `apps/dashboard/features/settings/panel.js` waits for `/api/registry`, `/api/launch-gate` and `/api/engines` together (`Promise.all`), so ⚙ Settings shows "loading registry…" for as long as the gate check runs (90 s in the measurement).
- Which project listing takes the 90 s is not known from the measurement. This plan adds a log line that gives the time of each project's listing (its `listPlans()` call and its archived `pipelineLive()` calls, timed apart) and of the machine read; making the check cheaper is a follow-up (see Decisions).
- Old data: none. The plan stores no new data.

## Decisions taken for the owner

- **Bound the answer, do not change the gate count.** The GET waits at most `DASH_GATE_ANSWER_MS` (default 3000 ms) for its check; after that it answers with the last finished check of this server and `checking: true`. A cheaper run count (a light row reader instead of `listPlans()`) changes what the gate counts, which many watcher tests cover; it waits for the slow-check log line to name the slow part. Reason: the bound fixes the symptom with low risk, and the log gives the facts for the root fix.
- **No reuse of a finished check.** A GET never answers from a finished check while its own check can still end in time: the watcher tests read `gate.running` and `gate.open` right after a change (`runningNow()`, `gateInfo()` in `apps/dashboard/features/watcher/watcher-helpers.mjs`). Only GET requests that come while a GET check runs share that check. Reason: keeps the answer fresh, and stops a pile-up of full listings.
- **Slow-check log at 5 s.** `gateNow()` logs one line when a check takes `DASH_GATE_SLOW_MS` (default 5000 ms) or more, with the time of each project's listing and of the machine read. Reason: the next slow check names its slow part with no new tool.
- **The load tool gets an opt-in gate loop.** `state-load.mjs load` measures `/api/launch-gate` only with `--max-gate-ms=<n>`, so the old command keeps its output and its exit rules. Reason: the ticket asks to measure the gate under load; an opt-in flag breaks no caller.
- **One env-number rule.** The two new variables use the rule of `envMs()` in `apps/dashboard/server.mjs` (empty or not a finite number ≥ 0 gives the default; `'0'` stays 0). The plan moves `envMs()` to a new `apps/dashboard/core/env.mjs` so the server and the route module share it, with an optional upper limit (a value over the limit gives the default, so a timer cannot overflow). Reason: the repo rule "make a sibling shared, do not copy it"; the route module cannot import `server.mjs` (it listens when imported).
- **The watcher test servers wait long.** `envFor()` sets `DASH_GATE_ANSWER_MS: '120000'`, so a loaded test machine never gets a `checking: true` answer in a test that reads `gate.running`. Reason: the tests check the gate count, not the bound.
- Settings gate check: option B (⚙ Settings reads only the config; `GET /api/launch-gate` runs no gate check, `?check=1` adds it for the tests and a manual check; the gate hint line, the 3 s bound, the shared check and the follow-up reads are removed), from the owner's answer in the plan chat. Decided by the owner.

## Hard rules

- Restart after dashboard changes: the plan changes `apps/dashboard/server.mjs`, `apps/dashboard/core/env.mjs` (new), `apps/dashboard/features/launch/routes.mjs` and `apps/dashboard/features/settings/panel.js`. The run is in a worktree, so its report lists `npm run restart` under Open items.
- No npm dependencies: only Node built-ins (`setTimeout`, `performance.now()`); no package.json change.
- Public repo: no private data: the log line names projects only in the local server log; tests use made-up names (`demo`). The measured numbers in this plan name no project.
- Global rules affect every project: not touched (no root CLAUDE.md or skills/ change).
- Never stop processes by name: the tests start no server of their own beyond the existing helpers, which stop servers by PID.
- Tests for logic changes: new cases in `apps/dashboard/features/launch/routes-launch.test.mjs` and `apps/dashboard/test/dashboard-state.test.mjs`.
- Docs: current state only: `docs/plans-dashboard.md` "Launch queue" gets the bound and the log line in current-state ASD-STE100 lines, and its Environment table gets the two variables. The AGENTS.md Commands row does not change (it comes from `.claude/bootstrap.json`).

## Endpoint access

| Endpoint | Method | Access |
| --- | --- | --- |
| `/api/launch-gate` | GET | unchanged: local access only (the server's loopback check and `crossSiteReason()`), no rate limit |

## Contracts

`GET /api/launch-gate` answer: two new top-level fields, the rest unchanged.

- `checking` (boolean): true when the answer came before the check of this request ended.
- `gateAt` (number of ms since the epoch, or null): the time of the check that `gate` shows; null when `gate` is null.
- With `checking: true`, `gate` is the last finished gate check of this server (any path: the queue, the watcher or an earlier GET; `lastGate` at the time the timer fires), or null when this server has none yet. Both paths use one projection (`gateView(g)`), so the keys of `gate` stay exactly `cores, load, memFree, open, reason, running`; `maxRuns`, `lastStartAt` and `at` of `lastGate` never show in `gate`.

Consumers: `apps/dashboard/features/settings/panel.js` (`openSettings()`, and `gateHintText()` after step 7), `apps/dashboard/features/watcher/watcher-helpers.mjs` (`gateInfo()`, `runningNow()`), the tests named in Breaking changes.

## Reference implementation

- Closest existing pattern: the shared build of `/api/state`, `buildStateBody()` in `apps/dashboard/routes/project-state.mjs` (one promise for all requests, a failed build is not kept), and the time limit of `machineNow()` (`execFile(..., { timeout: 5000 })`) in `apps/dashboard/features/launch/routes.mjs`.
- Files read end to end: `apps/dashboard/features/launch/routes.mjs` (lines 215–636), `apps/dashboard/routes/project-state.mjs` (`fullState()`, `buildStateBody()`, `groupState()`), `apps/dashboard/routes/project-runs.mjs` (`processLines()`, `pipelineLive()`, `listPlans()`), `apps/dashboard/bin/state-load.mjs`, `apps/dashboard/features/launch/routes-launch.test.mjs` (fake context and the GET case), `apps/dashboard/test/dashboard-state.test.mjs` (the state-load case).
- Mirror: `stateBuild` / `buildStateBody()` → `gateGet` / `gateForGet()` in `routes.mjs` (one shared promise, cleared when its check ends or fails). `envMs()` of `server.mjs` → `envMs()` of `core/env.mjs` (moved, same rule, plus an optional upper limit). `DASH_LOAD_FILE` read in `machineNow()` at call time → `DASH_GATE_ANSWER_MS` and `DASH_GATE_SLOW_MS` read at call time in `routes.mjs` through `envMs()`.
- Deviations: the GET shares only an in-flight check, never a finished one (no time window like `STATE_CACHE_MS`) — see Decisions, the watcher tests read the count right after a change. The env values are read at call time and not through `ctx` — the same as `DASH_LOAD_FILE`, so `LAUNCH_NEEDS` does not change and the unit tests can set them per case.

## Affected files

- `apps/dashboard/core/env.mjs` — new: envMs, moved from server.mjs, with an optional upper limit.
- `apps/dashboard/test/env.test.mjs` — new: unit tests of envMs.
- `apps/dashboard/server.mjs` — modified: imports envMs from core/env.mjs instead of its own copy; the usage text names DASH_GATE_ANSWER_MS and DASH_GATE_SLOW_MS.
- `apps/dashboard/features/launch/routes.mjs` — modified: phase times and the slow-check log in gateNow; gateView; the shared, time-bound check of the GET handler; the checking and gateAt fields.
- `apps/dashboard/features/launch/routes-launch.test.mjs` — modified: the GET case gets the new fields; new cases for the bound, the sharing, the projection and the slow log.
- `apps/dashboard/features/settings/panel.js` — modified: a new exported pure function gateHintText, used by openSettings.
- `apps/dashboard/test/page-modules-b.test.mjs` — modified: a case for gateHintText.
- `apps/dashboard/features/watcher/watcher-helpers.mjs` — modified: `envFor()` sets DASH_GATE_ANSWER_MS to 120000.
- `apps/dashboard/features/watcher/watcher-launch-queue.test.mjs` — modified: the Settings case checks `checking` false and a number `gateAt`.
- `apps/dashboard/bin/state-load.mjs` — modified: the opt-in max-gate-ms flag and its loop.
- `apps/dashboard/test/dashboard-state.test.mjs` — modified: the state-load case runs the flag.
- `docs/plans-dashboard.md` — modified: "Launch queue" describes the bound, the new fields and the slow-check log; the Environment table gets the two new variables.
- `changelog.d/20261212-launch-gate-answer-under-load.yaml` — new: the release note.

## Wiring & registration

| Thing | Declared in | Exported by | Imported by the consumer | Registration points |
| --- | --- | --- | --- | --- |
| `envMs(name, def, max)` | `apps/dashboard/core/env.mjs` | `export function envMs` | `apps/dashboard/server.mjs`, `apps/dashboard/features/launch/routes.mjs` (`../../core/env.mjs`) | none (a plain module; a feature may import `core/`, `core/` imports no feature) |
| `gateHintText(gi, now)` | `apps/dashboard/features/settings/panel.js` | `export function gateHintText` | `openSettings()` in the same file; `apps/dashboard/test/page-modules-b.test.mjs` (already imports `panel.js`) | none |

No new route, `ctx` key or feature entry: the GET row exists and `LAUNCH_NEEDS` does not change.

## Breaking changes

- `GET /api/launch-gate`: two added fields; no field removed or renamed. Exact-object checks that must change: `routes-launch.test.mjs` "POST and GET /api/launch-gate …" (adds `checking: false, gateAt: null`). `watcher-launch-queue.test.mjs` "Settings — the cap is checked …" checks only `Object.keys(g.gate)`, which stays the same.
- `state-load.mjs load`: a new optional flag; the old arguments give the same output and exit codes.
- `envMs()`: moves from `server.mjs` to `core/env.mjs` with the same rule; its callers are the lines of `server.mjs` that read `DASH_QUEUE_MS`, `DASH_LAUNCH_GAP_MS` and `DASH_GATE_FRESH_MS` (`grep -n "envMs(" apps/dashboard/server.mjs` gives these three calls and the definition). The two-argument call keeps its behavior.

## Steps

1. Create `apps/dashboard/core/env.mjs` with `export function envMs(name, def, max = Infinity)`: the body of `envMs()` of `apps/dashboard/server.mjs` (trim; empty → default; `Number()`; a finite number ≥ 0 → the value, else the default), plus: a value over `max` gives the default. Doc comment in ASD-STE100. In `server.mjs`, delete the local `envMs` and import it from `./core/env.mjs`; the three calls stay as they are. Add `apps/dashboard/test/env.test.mjs`: `'0'` → 0, `''` → default, unset → default, `'abc'` → default, `'-1'` → default, `' 250 '` → 250, a value over `max` → default.
2. In `apps/dashboard/features/launch/routes.mjs`, import `envMs` from `../../core/env.mjs`. In `gateNow()`: take `performance.now()` at the start; in `globalRunning()` record, for each project, the time of its `ctx.listPlans(p)` call and, apart, the time of its archived `pipelineLive()` / `genericRunInfo()` calls, in a list `{ name, plansMs, liveMs }` that `gateNow()` passes in; time `machineNow()`. When the whole check takes `envMs('DASH_GATE_SLOW_MS', 5000, 600000)` ms or more (`'0'` means every check, for the test), log one line through `redact()`, with the short parts first so the 500-character cut of `redact()` never removes them: `launch gate: slow check <total> ms (machine <ms> ms; slowest: <name> plans <ms> ms live <ms> ms, …)`, with at most the 3 slowest projects by `plansMs + liveMs`. Update the doc comment of `globalRunning()` ("Cost: …") to name the log.
3. In the same file, add `gateView(g)`: gives `{ open, reason, running, load, cores, memFree }` of a gate check, or null for null. The GET uses it on both paths (step 5).
4. In the same file, inside `launchRoutes()` next to `let lastGate = null;` (never at module level, so each `launchRoutes()` instance of the unit tests has its own), add `let gateGet = null;` and `gateForGet(projects)`: when `gateGet` is null, store `const p = gateNow(projects).catch((e) => { console.log('launch queue: ' + redact(e.message || e)); throw e; }).finally(() => { if (gateGet === p) gateGet = null; })` — the `.finally()` is on the stored and returned chain, so no second branch can reject unhandled, and the failure is logged once here, not once per GET. Return `gateGet`. Doc comment in ASD-STE100.
5. Change the GET `/api/launch-gate` handler: when `on`, race `gateForGet(ctx.allProjects())` against a timer of `envMs('DASH_GATE_ANSWER_MS', 3000, 600000)` ms. Check done in time → `gate: gateView(g)`, `gateAt: g.at`, `checking: false`. Timer first → read `lastGate` at that moment: `gate: gateView(lastGate)`, `gateAt: lastGate?.at ?? null`, `checking: true`; attach `.catch(() => {})` to the shared promise for this request, so a later failure is not an unhandled rejection (the log line comes from step 4). Queue off → `gate: null, gateAt: null, checking: false`. Clear the timer in a `finally` of the race, so it is cleared also when the check fails. A failure of the check inside the bound answers 500 `{ error: 'launch queue error' }` from the race path itself, with no second log line (step 4 logged it). Any other failure of the handler (`readQueue()`, `loadGate()`) still goes to the existing `catch`, which logs `launch queue: …` and answers 500, as today.
6. In `apps/dashboard/features/launch/routes-launch.test.mjs`: update the GET case to the new fields; add the cases of Tests → Unit tests.
7. In `apps/dashboard/features/settings/panel.js`: move the text of `gateHint()` into a new exported pure function `gateHintText(gi, now)` (doc comment in ASD-STE100); `openSettings()` calls `gateHintText(gi, Date.now())`. New text: when `gi.checking`, `The gate check runs now (the computer is busy).` and, when `gi.gate` is set, ` Last check <n> s ago: <reason or room for a run>.` with `n = Math.max(0, Math.round((now - gi.gateAt) / 1000))`. The other cases keep their text. In `apps/dashboard/test/page-modules-b.test.mjs`, add a case for `panel.gateHintText` (Tests → Unit tests).
8. In `apps/dashboard/features/watcher/watcher-helpers.mjs`, `envFor()`: add `DASH_GATE_ANSWER_MS: '120000'` before `...extra`, with a one-line comment. In `apps/dashboard/features/watcher/watcher-launch-queue.test.mjs`, the Settings case: assert `g.checking === false` and `typeof g.gateAt === 'number'`.
9. In `apps/dashboard/bin/state-load.mjs`: add `max-gate-ms` to the allowed flags of `load()`; accept `--max-gate-ms=<n>` (a whole number ≥ 0; a flag with no value is the usage, exit 2). With it, one more loop gets `/api/launch-gate` every 5000 ms, and the summary prints `/api/launch-gate: count …, median …, max …` and fails on the same rules as the other endpoints (max at or over the limit, a failed request, an answer that is not 200, no samples). Without it, nothing changes. Update the usage text and the header comment.
10. In `apps/dashboard/test/dashboard-state.test.mjs`, the state-load case: add `--max-gate-ms=60000` to the existing `ok` run (output also has `/api/launch-gate: count [1-9]`); add a run `load p 1 1 --max-state-ms=60000 --max-usage-ms=60000 --max-gate-ms=0` (exit 1, `FAIL: /api/launch-gate max`), and a run with `--max-gate-ms` with no value (exit 2).
11. In `docs/plans-dashboard.md`, "Launch queue": add lines for the bound (the gate check of `GET /api/launch-gate` waits at most `DASH_GATE_ANSWER_MS`, 3 s; then the answer has `checking: true` and the last finished check with `gateAt`; the file reads of the line and the other ⚙ Settings requests are outside this bound), the ⚙ Settings text, and the slow-check log line (`DASH_GATE_SLOW_MS`, 5 s). In the Environment table, add rows for `DASH_GATE_ANSWER_MS` and `DASH_GATE_SLOW_MS`. In the usage text of `apps/dashboard/server.mjs` (after `DASH_GATE_FRESH_MS`), add the two variables. `AGENTS.md` keeps its row "Measure /api/state under load" as it is: the row comes from `stack.extraCommands` of `.claude/bootstrap.json`, so an edit there would show as drift at the next `/bootstrap-project --upgrade`; the flag is in the usage text of `state-load.mjs`.
12. Add the release note `changelog.d/20261212-launch-gate-answer-under-load.yaml` with `/changelog-entry` (kind fixed, audience internal, scope dashboard).

## Tests

### Unit tests

In `apps/dashboard/features/launch/routes-launch.test.mjs`, with `fakeCtx({ queueOn: () => true, allProjects: () => [projIn(ctx)], listPlans: <controlled> })` and `process.env.DASH_LOAD_FILE` set to a calm load file in the temp folder (restored in `finally`), and `DASH_GATE_ANSWER_MS` / `DASH_GATE_SLOW_MS` set and restored per case:

- GET with the queue off: the answer is `{ on: false, maxRuns, minFreePct: 20, gapMs: 30000, gate: null, gateAt: null, checking: false, items: [] }`. Fails without the new fields.
- A fast check: `listPlans` gives `[]` at once → `checking: false`, `gate.running === 0`, `gateAt` is a number. Fails when the handler does not set the fields.
- The bound: `listPlans` waits on a promise the test holds; `DASH_GATE_ANSWER_MS=50`; the GET answers in less than 1000 ms with `checking: true`, `gate: null`, `gateAt: null`. Fails without the bound (the handler waits for ever).
- The last check and the projection: after one fast check, a second GET with a held `listPlans` answers `checking: true`, `gateAt` equal to the first check's `at`, and `Object.keys(gate).sort()` exactly `['cores', 'load', 'memFree', 'open', 'reason', 'running']` (no `maxRuns`, `lastStartAt` or `at`). Fails when the fallback returns `lastGate` as it is.
- Sharing: two GETs while `listPlans` is held → `listPlans` is called once; the test releases it and awaits the answers of both GETs and one more `setImmediate` tick (so the `.finally()` of step 4 has cleared `gateGet`); then a third GET calls it again (no reuse of a finished check). Fails without `gateForGet()` (two calls) and fails with a time-window cache (no third call).
- No unhandled rejection, one log line: a `process.on('unhandledRejection')` collector (removed in `finally`) and a captured `console.log`; two GETs answer with the bound while `listPlans` is held; then `listPlans` throws. After a short wait the collector is empty, the log has exactly one `launch queue:` line, and the next GET starts a new check and answers 200. Fails with a `.finally()` on a separate branch of the shared promise (a rejection) or with a log per GET (two lines).
- A failure of the check inside the bound: `listPlans` throws at once → 500 `{ error: 'launch queue error' }`, as today, and exactly one `launch queue:` log line.
- A failure outside the check: a bad `launch-queue` folder that makes `readQueue()` throw (for example a file named `launch-queue` in the temp folder, so `readdirSync` fails with ENOTDIR) and a fast check → 500 `{ error: 'launch queue error' }` and one `launch queue:` log line. Fails when step 5 drops the log of the handler's `catch`.
- Env values: `DASH_GATE_ANSWER_MS=''` and `'abc'` → the default 3000 is used (a check that ends after 100 ms answers `checking: false`); `DASH_GATE_ANSWER_MS='0'` with a held `listPlans` → `checking: true` at once. The `'0'` case fails with `+v || 3000`-style parsing (0 becomes 3000); the `''` / `'abc'` cases fail with `?? '3000'`-style parsing (0 or NaN).
- Slow log: `DASH_GATE_SLOW_MS=0` and a check → `console.log` (captured) got one line that starts `launch gate: slow check` and has `machine` before `demo`. With the default (5000) and a fast check → no such line.

In `apps/dashboard/test/env.test.mjs`: the `envMs()` cases of step 1.

In `apps/dashboard/test/page-modules-b.test.mjs`: `panel.gateHintText()` with `null` (the "cannot be read" text), `{ on: false }` (the "off" text), a fresh answer (`checking: false`, the "Now: …" text as today), `checking: true` with `gate: null` (only the "runs now" sentence), and `checking: true` with a gate and `gateAt` 12 s before `now` (`Last check 12 s ago: …`), and a `gateAt` after `now` (`0 s ago`, never negative).

In `apps/dashboard/test/dashboard-state.test.mjs`: the state-load cases of step 10 (the flag in the `ok` run, a limit of 0 fails, a flag with no value gives exit 2). The test server runs with the watcher off, so `/api/launch-gate` answers with `on: false` — the loop measures the route, which is what the flag checks.

### End-to-end tests

- `apps/dashboard/features/watcher/watcher-launch-queue.test.mjs` "Settings — the cap is checked …": a real server with the queue on answers `checking: false` and a number `gateAt`, and `gate` keeps its six keys.
- The existing watcher tests that read `gateInfo()` and `runningNow()` (`watcher-launch-queue`, `watcher-waits`, `watcher-hold`, `watcher-tick`) pass unchanged with `DASH_GATE_ANSWER_MS: '120000'` in `envFor()`. They run in the full suite (the last How to verify line, in a check slot); every How to verify command runs one at a time (apps/dashboard/AGENTS.md: server test files one at a time).

### Harness constraints

- The tests cannot make a real 90-s listing under real load. The bound is proven in the unit test with a held `listPlans`. The real timing under load is not verified by this run: the `dashboard-state` test server runs with the queue off. After the merge and `npm run restart`, the owner runs `node apps/dashboard/state-load.mjs load 4899 1 60 --max-state-ms=60000 --max-usage-ms=60000 --max-gate-ms=5000` against the live service (read-only GETs); the run report lists it under Open items.
- The slow-check log of the live service shows only after the restart of the main checkout; that is an Open item of the run report, not a test.

### AI output

None.

## Browser test

- Routes: `/` → ⚙ Settings (the "Runs at the same time (all projects)" card and its hint).
- Siblings: none — only ⚙ Settings reads `/api/launch-gate`.
- Same in every place: None.
- Widths: 1440 px and 390 px with touch.
- Account and data: a test dashboard of the worktree under a throwaway HOME (a new temp folder with `.claude/pipeline-projects.json` that registers one made-up pipeline project with one plan in the temp folder, never the real HOME, so the watcher cannot start a real plan). Start it with a command that begins with `DASH_PORT=` (the allow rule of the run): `DASH_PORT=<free port> HOME=<temp home> DASH_NO_OPEN=1 DASH_GATE_ANSWER_MS=0 DASH_LOAD_FILE=<temp>/load.json node apps/dashboard/server.mjs`, with a calm load file. Run that command as a background Bash task (`run_in_background: true`) and stop it with TaskStop by its task id, which ends that process only (there is no `kill` allow rule; never pkill by name). Before any click, check that every project root of its `/api/state` is in the temp folder.
- Why the bound of 0 is expected to show `checking: true`: a gate check of a pipeline project awaits `ps` (`processLines()`), a child process, so in practice the 0-ms timer fires first; the check still ends in the background and sets `lastGate`. When an open shows the normal "Now: …" text instead, close and open ⚙ Settings again; the unit tests prove the bound with a held check.
- What to compare: the old app on http://127.0.0.1:4899 against the new code: open ⚙ Settings. Old: the panel can stay on "loading registry…" while the gate check runs. New: the panel opens at once; the first open says `The gate check runs now (the computer is busy).` (with a `Last check` part only when the watcher already checked); close it, wait 2 s, and the second open has `Last check <n> s ago: …`, with `n` of a few seconds.

## How to verify

```bash
node --test apps/dashboard/test/env.test.mjs
node --test apps/dashboard/features/launch/routes-launch.test.mjs
node --test apps/dashboard/test/page-modules-b.test.mjs
node --test apps/dashboard/test/dashboard-state.test.mjs
node --test apps/dashboard/features/watcher/watcher-launch-queue.test.mjs
node --test apps/dashboard/test/features.test.mjs
node .claude/scripts/changelog-validate.mjs --base origin/main
node .claude/scripts/check-slot.mjs full
grep -n "DASH_GATE_ANSWER_MS" apps/dashboard/features/launch/routes.mjs docs/plans-dashboard.md apps/dashboard/features/watcher/watcher-helpers.mjs
```
