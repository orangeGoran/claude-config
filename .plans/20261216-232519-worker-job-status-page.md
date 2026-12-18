# Plan: A local web page on each test worker

- **Base**: main
- **Parent**: `.plans/20261216-102608-worker-job-status-parent.md`
- **Tickets**: #344
- **Sprint**: night-1217
- **Waits for**: claude-config plan 20261217-234828-plan-lanes-app-roots merged
- **Lane**: full (R1 size: 9 files, limit 4)

## Goal

Plan 3 of the parent plan. Each test worker serves a small read-only web page at `http://127.0.0.1:4896/` that shows its running jobs live (phase, time, CPU and memory, test counts, the test files that run now, the no-output warning) and its last log lines (job lines, step lines, summaries). The owner opens it on the worker computer, for example on the Mac mini, with no terminal open. With an option, the page can listen on the worker's Tailscale address so the laptop can read it; from there it stays read-only.

Example: `npm run worker` starts the worker on `mini`; the terminal prints `test worker mini: page on http://127.0.0.1:4896/`. The owner opens that link in Safari on the mini. While the job `4242-7-1` runs, the page shows a row `4242-7-1 · claude-config full 1/3 · status test 125 s · cpu 412% · mem 1.8 GB · 14 procs · tests 233 passed, 1 failed · now apps/dashboard/test/x.test.mjs · last output 4 s ago` and, under it, the last 100 lines of the worker log. The page reads `GET /status.json` every 2 s. After 120 s with no output, the row shows `WARNING: no output for 135 s` in red.

## Context

- Parent plan sections: Plans item 3, Owner decisions ("A GUI in both places"; the page listens only on loopback or Tailscale), Decisions taken for the owner ("Plan 3: the page is off the network by default"; owner decision 1B for plan 4).
- This plan waits for plan 2 (`.plans/20261216-232518-worker-job-status-shipyard.md`): it reads the per-job status() and statusOf() that plan 2 adds to `apps/test-worker/worker.mjs` and `apps/test-worker/job-status.mjs` (statusOf() gives only file names for files outside the job folder). Both plans change runJob() of `worker.mjs`. Before Step 5, check the merged status(), statusOf() and the `st` fields (`tree`, `seq`) in `worker.mjs`; when their names differ from plan 2, follow the merged code and note it in the run report.
- Decisions taken for this plan: see ## Decisions taken for the owner.
- Open decisions this plan does not take: None. The parent's open decisions for plan 3 (the port and option names, the refresh rate) are taken below.
- Owner decision 1B (a budget change only from the worker computer itself; from Tailscale the page is read-only) belongs to plan 4. This page has no control at all, so it holds for every address.
- Old data: none. The page keeps nothing on disk; it shows the memory of the running worker.

## Decisions taken for the owner

- **Port and options: `--page <on|off>` (default `on`), `--page-bind <address>` (default `127.0.0.1`), `--page-port <n>` (default 4896).** Reason: `--page` mirrors `--bench <on|off>`; 4896 is free (`git grep -n 4896` finds nothing outside `.plans/`) and is next to the other local ports (4897 worker port, 4898 artifact pages, 4899 dashboard); a second worker on the same computer (another `--home`) needs another port.
- **A bind is allowed only for `127.0.0.1`, `::1`, or a Tailscale address that a network interface of this computer has; anything else stops the start with exit 2, before the home lock.** Reason: the rule of bindOk() of the dashboard's worker port (`apps/dashboard/features/test-workers/routes.mjs`). The parent named allowedAddress() of `worker.mjs`, but that rule takes any 127.x address and any Tailscale-range address, also one this computer does not have; the stricter rule makes sure the page listens only on an address of this computer. The check comes before takeLock(), as the URL check does, so a bad option never starts the home cleanup.
- **A port that is in use does not stop the worker: one line `test worker <name>: page not started (<code>)`, and the worker goes on.** Reason: the page is a help; the job work is the main task. Only main() writes this line; startWorkerPage() logs nothing on a listen error (it rejects `ready`).
- **Refresh: the page reads `/status.json` every 2 s; one process sample at most every 5 s for the tick and the page together.** Reason: the parent's rule. A read starts a sample when the last one is older than 5 s and answers at once with the values it has (the answer never waits for `ps`, which can take up to 5 s); the 30 s tick uses a sample of the last 5 s when there is one, else it takes a new one; one sample runs at a time; a failed sample never stops the worker.
- **The page is one HTML text in `apps/test-worker/page.mjs`, with inline CSS and JS, no CDN, no file reads; the worker gives each job its status text ready-made.** Reason: the parent says "Node http, no dependency, no CDN"; with the text from statusText() of job-status.mjs (the same text as the terminal), the page script has no copy of the formatting rules.
- **The page answers only GET `/` and GET `/status.json`, with a Host check, a cross-site check and strict headers.** Reason: a website open in a browser on the worker computer could reach 127.0.0.1 by DNS rebinding or a cross-site request. The Host must be `<bind>:<port>` with the real listening port (`[<bind>]:<port>` for IPv6), or, for a loopback bind, `localhost:<port>`, `127.0.0.1:<port>` or `[::1]:<port>`; else 421. A request with `Sec-Fetch-Site` other than `same-origin` or `none`, or an `Origin` whose host is not the Host, gets 403 (as crossSiteReason() of `apps/dashboard/server.mjs`). The answers have `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY` and a Content-Security-Policy with `default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'`. Other methods get 405, other paths 404. A MagicDNS name (for example `mini:4896`) gets 421; the docs say to open the page by its address.
- **No path of the worker home leaves the page.** Reason: some worker lines name a setup log file under the home (`see <home>/logs/<key>-<n>-setup.log`); over Tailscale other devices could read it. The terminal status lines can also hold an absolute test path outside the job folder. The page state passes each line through pageLine(): the home path (as given and as its real path) becomes `<home>`, and any other absolute path becomes its last part. The job texts come from statusOf() objects, whose files are already only relative paths or file names (plan 2).
- **The last 100 worker lines are kept in memory for the page.** Reason: the page shows the recent job lines and summaries without reading `worker.log` (5 MB); 100 lines of about 250 bytes are about 25 KB.
- **`npm run worker` (start.mjs) does not ask for and does not pass the page options.** Reason: the default (on, loopback) is what the owner needs on the worker computer. A Tailscale bind is a direct worker start for now: `node apps/test-worker/worker.mjs <the options of the saved settings> --page-bind <Tailscale address>`, and `docs/plans-dashboard.md` says so. A start.mjs question can come with plan 4.
- **The page code goes into a new module `apps/test-worker/page.mjs`, not into `worker.mjs`.** Reason: `worker.mjs` is 1106 lines (`wc -l`), and the dashboard rule "a file stays under about 800 lines" is the repo's habit; the new HTTP server is a part of its own with its own tests.
- **The Browser test is a step for the owner (by hand), after the merge.** Reason: a pipeline run has no allow rule for `node apps/test-worker/worker.mjs` (not in `.claude/settings.json`, not in RUN_EXTRA_ALLOW of `.claude/scripts/auto-pipeline.sh`), and a new allow rule that starts a worker is a permission change for the owner. The HTTP behaviour is covered by real requests in the tests; the run report lists the Browser test under Open items.
- **Conductor (sprint night-1217):** A — fix the plan-lanes roots first (#376, plan `.plans/20261217-234828-plan-lanes-app-roots.md`), then launch this plan unchanged — the worker page is a sprint ticket and the conductor never launches by hand; the Waits for line now names that plan.

## Hard rules

- Restart after dashboard changes: no dashboard code changes (only the rule text of `apps/dashboard/AGENTS.md`). Each test worker must restart to get the page (the pipeline run lists it under Open items).
- No npm dependencies: Node `http`, `os` and `path` only; the page has no CDN script or style.
- Public repo: no private data: tests use made-up names (`mini`, `example-app`, the fake token of worker-helpers.mjs); the page never shows the token or the home path; the docs name only example addresses (`100.64.0.10`).
- Global rules affect every project: not touched; no skill or root rule changes.
- Never stop processes by name: tests close the page server with close() and stop spawned workers by their PID (as the existing command tests do).
- Tests for logic changes: new `apps/test-worker/test/page.test.mjs`; changes in `apps/test-worker/test/worker.test.mjs` (the options, the sample rule and the command).
- Docs: current state only: `docs/plans-dashboard.md` ("The worker command" and a new paragraph "The worker page") and `apps/dashboard/AGENTS.md` (the worker spawn rule) in ASD-STE100, one line per paragraph.

## Endpoint access

| Endpoint | Method | Access |
| --- | --- | --- |
| `http://<page bind>:<page port>/` | GET | no login; reachable only on the bind address (loopback by default, or the worker's own Tailscale address with `--page-bind`); the Host header must name that address; cross-site requests get 403; read-only; no rate limit (one small answer, no work) |
| `http://<page bind>:<page port>/status.json` | GET | the same as `/`; a read starts at most one process sample per 5 s |

Any other method → 405; any other path → 404; a wrong Host → 421; a cross-site request → 403.

## Contracts

`GET /status.json` → `{ name, at, jobs: [{ id, repo, sha, suite, part, parts, startedAt, text, warn }], lines: [<text>] }`. `text` is statusText() of the job's status (null before the first status), `warn` its warn flag; `lines` is the last 100 lines, oldest first, with the home path as `<home>`. Consumer: the inline script of the page only.

## Reference implementation

- Closest existing pattern: the dashboard's worker port — startWorkerPort() in `apps/dashboard/features/test-workers/worker-port.mjs` (Node `http.createServer`, a `{ ready, close() }` answer, a listen error that rejects `ready`) and bindOk() in `apps/dashboard/features/test-workers/routes.mjs` (loopback or a Tailscale address of a local interface). The Host and cross-site check of `apps/dashboard/server.mjs` (crossSiteReason(): "blocks DNS rebinding").
- Files read end to end: `apps/dashboard/features/test-workers/worker-port.mjs`; bindOk() and tailscaleAddress() of `apps/dashboard/features/test-workers/routes.mjs`; crossSiteReason() of `apps/dashboard/server.mjs`; parseOptions(), allowedAddress(), makeWorker() (its return value), runJob() (the `st` object, tick(), mark()) and main() of `apps/test-worker/worker.mjs`; `apps/test-worker/job-status.mjs`; `apps/test-worker/start.mjs` (workerArgs: the options it passes); the command tests of `apps/test-worker/test/worker.test.mjs` ("the command: …"); plan 2 (`.plans/20261216-232518-worker-job-status-shipyard.md`, Steps 1 to 3).
- Mirror: startWorkerPort() → startWorkerPage(); bindOk() → pageBindOk(); crossSiteReason() → requestOk() of page.mjs; parseOptions() `--bench` → `--page`, `--page-bind`, `--page-port`.
- Deviations: pageBindOk() is a copy of the 5-line rule of bindOk(), not an import — `apps/test-worker/` imports only `apps/dashboard/core/` (install-step.mjs), never a feature folder (`apps/dashboard/AGENTS.md`: "Code outside a feature folder does not import the feature"). The page has no token check — it is read-only and listens on loopback or the worker's own Tailscale address only. requestOk() has no "local host names from /etc/hosts" rule — the page has no POST, and a plain address or `localhost` is enough. requestOk() has no linkOpen() exception (the server's rule that lets a link on another site open `/`): a link from another site (also the dashboard on port 4899, another origin) gets 403; the owner types or bookmarks the page address.

## Affected files

- `apps/test-worker/page.mjs` — new: PAGE_PORT, pageBindOk(), requestOk(), pageLine(), pageHtml(), startWorkerPage()
- `apps/test-worker/worker.mjs` — modified: the page options in parseOptions(); job info and one shared sample() per job; pageState() in makeWorker(); the bind check, the line ring, the home redaction and the page start and close in main(); the head comment
- `apps/test-worker/job-status.mjs` — modified: statusTextOf() (the text of a status object)
- `apps/test-worker/test/job-status.test.mjs` — modified: statusTextOf() against statusText()
- `apps/test-worker/test/page.test.mjs` — new: the page server, the bind rule, the Host and cross-site rules, the headers, the HTML
- `apps/test-worker/test/worker.test.mjs` — modified: the page options; the sample rule; pageState(); the command with a page; `--page off` in the other command tests
- `apps/test-worker/test/warm-folders.test.mjs` — modified: `--page off` in its spawned worker
- `apps/dashboard/AGENTS.md` — modified: a test that spawns the worker also passes `--page off`
- `docs/plans-dashboard.md` — modified: the worker command options and the worker page
- `changelog.d/20261217-worker-job-status-page.yaml` — new: the release note

## Wiring & registration

| Thing | Declared in | Exported by | Imported by the consumer | Registration points |
| --- | --- | --- | --- | --- |
| startWorkerPage(), pageBindOk(), pageLine(), PAGE_PORT | `apps/test-worker/page.mjs` | named exports | `apps/test-worker/worker.mjs` (parseOptions() and main()) | none: main() starts it after makeWorker() and closes it in its finally block |
| statusTextOf() | `apps/test-worker/job-status.mjs` | named export | `apps/test-worker/worker.mjs` (pageState(); added to the existing import list from './job-status.mjs') | none |
| pageState() | makeWorker() in `apps/test-worker/worker.mjs` | the return object `{ loop, stop, runJob, jobs, request, pageState }` | main() calls it in the `state` function it passes to startWorkerPage() | none |

`page.mjs` imports nothing from `worker.mjs` (no import cycle); `worker.mjs` imports `page.mjs`.

## Breaking changes

- makeWorker() returns one more key (pageState) and takes one more option (sampleMs). Callers: main() and the tests (they read other keys).
- tick() no longer calls ps itself; it uses the shared sample() (a sample of the current phase younger than 5 s is used again). Tests that read the status lines of a ps hook: "a ps hook gives …", "a home behind a symlink …", "the real ps …" of `apps/test-worker/test/worker.test.mjs`, and plan 2's `apps/test-worker/test/job-beat.test.mjs`. They stay green because mark() resets the sample time, so each phase gets its first sample at once; How to verify runs them.
- New default: a started worker listens on 127.0.0.1:4896. A worker computer with another program on 4896 gets the "page not started" line and works as before. The existing tests that spawn the worker get `--page off` (Step 9).
- The job entries of `jobs` get `info` and `sample`. Readers: stop() and the tests read `child`, `stopped`, `lost` (unchanged).

## Steps

1. `apps/test-worker/page.mjs`: add the module head comment and `export const PAGE_PORT = 4896;` and `export function pageBindOk(bind, nets = os.networkInterfaces)`: true for `127.0.0.1` and `::1`, or for an address in 100.64.0.0/10 or fd7a:115c:a1e0::/48 that an entry of `nets()` has (the rule of bindOk() and tailscaleAddress() of the dashboard's `features/test-workers/routes.mjs`, copied; a comment names the source).
2. Same file: `export function requestOk(headers, bind, port)` → null when fine, else `[421, 'unknown host']` or `[403, 'cross-site request']`: the Host rule and the cross-site rule of ## Decisions taken for the owner, with `port` the real listening port.
2b. Same file: `export function pageLine(line, homes)`: replaces each of `homes` in `line` with `<home>`, then replaces each other absolute path (a word that starts with `/` and has a second `/`, up to a space, `,` or `·`) with its last part. Example: `… now /Users/ana/private/x.test.mjs · last output 4 s ago` → `… now x.test.mjs · last output 4 s ago`; `see /Users/ana/.cache/claude-test-worker/logs/abc-1-setup.log` with that home → `see <home>/logs/abc-1-setup.log`. The terminal status lines can hold an absolute test path outside the job folder (statusText() prints treeOf() files as they are), so the page needs this for every line.
3. Same file: `export function pageHtml(name)`: one HTML text (`<!doctype html>`, `lang="en"`, a title `Test worker <name>` with `name` escaped, inline `<style>` and `<script>`). The script reads `/status.json` every 2 s (one `setTimeout` chain, 2000 ms) and draws with `textContent` and `createElement` only (no `innerHTML`): one row per job (`<id> · <repo> <suite> <part>/<parts> · <text>`, or `· starting` when `text` is null; red when `warn`), "No job runs." with no job, and a `<pre>` with `lines`. A failed read shows "The worker does not answer." and tries again in 2 s.
4. Same file: `export function startWorkerPage({ bind, port = PAGE_PORT, state })`: an `http` server; for each request: requestOk() with `server.address().port` (else its code); a method other than GET → 405; `/` → 200 pageHtml(state().name) as `text/html; charset=utf-8`; `/status.json` → 200 `JSON.stringify(state())` as `application/json`; any other path → 404; a throw of state() → 500 with no text. Every answer has the headers of ## Decisions taken for the owner. Gives `{ ready, close(), port() }`: `ready` resolves on `listening` and rejects on a listen error (no log line); `port()` gives the real port (a test passes 0); `close()` gives a promise. Mirror startWorkerPort().
5. `apps/test-worker/job-status.mjs`: add `export function statusTextOf(s)`: the text of a statusOf() object, with the parts and the words of statusText() (`(+N)` from `fileCount`, the warning from `warn`). The statusOf() object keeps only 5 files, so statusText() cannot take it as it is.
5b. `apps/test-worker/worker.mjs`, runJob() (on top of plan 2): add `sampledAt: 0` and `sampling: null` to the `st` object. In mark(), set `st.sampledAt = 0` (a new phase or child needs its own sample at once). Add `sample(maxAgeMs)`: it returns `st.sampling` when a sample runs; it returns at once when `st.sampledAt > 0 && Date.now() - st.sampledAt < maxAgeMs`; else it sets `st.sampling` to a promise that reads ps (the code that tick() has today: the real path of the folder, treeOf()), and only after the guard `!st.ended && st.phase === phase && j.child === child` stores the tree and the peak and sets `st.sampledAt` (a discarded sample sets nothing, so the next call samples the new child); it catches every error, and clears `st.sampling` in a finally. sample() never rejects. Change tick() to: drain(), `await sample(sampleMs)`, then the same guard and the status line from `st.tree` (no own ps call). Put `j.sample = sample` and `j.info = { repo, sha: String(job.sha || '').slice(0, 7), suite: job.suite, part: job.part, parts: job.parts, startedAt: started }` on the job entry.
6. Same file, makeWorker(): add the option `sampleMs = 5000` (doc comment: the age of a process sample that the tick and the page take again) and `pageState(name)` → `{ name, at: Date.now(), jobs: [...] , lines: [] }` with, for each job entry with `info`: `const s = j.status?.()`, the item `{ id: j.id, ...j.info, text: s ? statusTextOf(s) : null, warn: !!s?.warn }`, and `j.sample?.(sampleMs)` called without await (sample() never rejects). Each read calls plan 2's status(), which adds 1 to `st.seq` and reads new output (drain()): harmless, the book only compares seq numbers. Add statusTextOf to the import list from './job-status.mjs'. Add pageState to the return object and to the doc comment of makeWorker().
7. Same file, parseOptions(): add `page: 'on', pageBind: '127.0.0.1', pagePort: PAGE_PORT` to the defaults and the options `--page <on|off>` (else `--page must be on or off`), `--page-bind <address>` (else, when pageBindOk() is false: `--page-bind must be 127.0.0.1, ::1 or a Tailscale address of this computer`; this check in parseOptions() runs before takeLock(), so main() returns 2 with no lock and no cleanup), `--page-port <n>` (a whole number 1 to 65535, else `--page-port must be a whole number from 1 to 65535`). Add them to the usage lines of the head comment.
8. Same file, main(): after the lock, keep a ring of the last 100 lines: wrap `out` so each line is also pushed (the first dropped at 100). After makeWorker(), when `o.page === 'on'`: start `startWorkerPage({ bind: o.pageBind, port: o.pagePort, state: () => ({ ...worker.pageState(o.name), lines: ring.map((l) => pageLine(l, homes)) }) })`, where `homes` is `[o.home]` plus its real path (realpathSync, when it differs) and pageLine() is the export of `apps/test-worker/page.mjs` (Step 2b); on `ready` print `test worker <name>: page on http://<bind>:<port>/` (`[<bind>]` for IPv6); on a reject print `test worker <name>: page not started (<code>)` and go on. Close the page in the finally block (`await page?.close().catch(() => {})`, before dropLock()).
9. `apps/test-worker/test/worker.test.mjs` and `apps/test-worker/test/warm-folders.test.mjs`: add `'--page', 'off'` to each worker spawn that is there today (worker.test.mjs: the 4 command tests that spawn WORKER; warm-folders.test.mjs: the one spawn), so they never take port 4896 of the machine.
10. Add the tests (see Tests): `apps/test-worker/test/page.test.mjs` and the new cases in `apps/test-worker/test/worker.test.mjs`.
11. `apps/dashboard/AGENTS.md`, the bullet "**A test with a worker port turns off the speed measure.**": change "a test that spawns `apps/test-worker/worker.mjs` passes `--bench off`" to "a test that spawns `apps/test-worker/worker.mjs` passes `--bench off` and `--page off` (else the worker takes port 4896 for its page)".
12. `docs/plans-dashboard.md`: in "**The worker command.**" add the options `--page <on|off>` (default `on`), `--page-bind <address>` (default `127.0.0.1`; `::1` or a Tailscale address of this computer, for example `100.64.0.10`) and `--page-port <n>` (default 4896). Add a paragraph "**The worker page.**" after "**The worker log.**": what it shows, the 2 s refresh, the 5 s sample rule, read-only, open it by its address (`http://127.0.0.1:4896/`, or `http://100.64.0.10:4896/` with a Tailscale bind; a host name gets 421), the home path shows as `<home>` and other absolute paths by their last part, the "page not started" line (a second worker on the same computer needs its own `--page-port`; a `--page-bind ::1` on a computer with no IPv6 loopback gives this line too), and that `npm run worker` uses the defaults (a Tailscale bind needs a direct `node apps/test-worker/worker.mjs … --page-bind <address>` start).
13. Add `changelog.d/20261217-worker-job-status-page.yaml` with `/changelog-entry` (kind: added, audience: internal, scope: test-workers; no `customer` key). Run `node .claude/scripts/changelog-validate.mjs --base origin/main`.

## Tests

### Unit tests

- `apps/test-worker/test/page.test.mjs`:
  - pageLine(): the two examples of Step 2b; a line with no path stays as it is; a relative path (`apps/a/test/x.test.mjs`) stays; two homes (the path and its real path) both become `<home>`.
  - pageBindOk(): `127.0.0.1` and `::1` → true; `0.0.0.0`, `::`, `192.168.1.10`, `127.0.0.2` → false; `100.64.0.10` with a fake `nets` that has it → true, without it → false; `fd7a:115c:a1e0::5` with it → true.
  - requestOk(): Host `127.0.0.1:4896` and `localhost:4896` for bind 127.0.0.1 → null; `evil.example:4896` → 421; `127.0.0.1:4897` → 421; `[::1]:4896` for bind ::1 → null; `localhost:4896` for bind 100.64.0.10 → 421; `Sec-Fetch-Site: cross-site` → 403; `Origin: http://evil.example` → 403; `Origin: http://127.0.0.1:4896` → null.
  - startWorkerPage() on 127.0.0.1 port 0 with a fake state: with `Host: 127.0.0.1:<real port>`, GET `/` → 200, `text/html`, the body has `Test worker mini`, no `http://` or `https://` in a `src` or `href` (no CDN), no `innerHTML`, `/status.json` and `2000` in the script, and the 4 headers; GET `/status.json` → 200 and the body parses to the fake state; GET `/x` → 404; POST `/` → 405; `Host: evil.example` → 421; a name `<b>` is escaped in the HTML; a state() that throws → 500.
  - A second startWorkerPage() on the same port → `ready` rejects with EADDRINUSE.
- `apps/test-worker/test/job-status.test.mjs`: statusTextOf(statusOf(x)) equals statusText(x) for an input with 2 files, with no tree, with no counts and with the warning; with 7 files it ends the files part with `(+5)`, as statusText() does.
- `apps/test-worker/test/worker.test.mjs`:
  - parseOptions(): no page options → `page: 'on'`, `pageBind: '127.0.0.1'`, `pagePort: 4896`; `--page maybe` → the error; `--page-port 0` and `--page-port 70000` → the error; `--page off` → off; `--page-bind 192.168.1.10` → the bind error.
  - The sample rule (a ps hook that counts its calls, `statusMs: 100`, `sampleMs: 300`, the fake suite with FAKE_SLEEP): the test reads the call count at a mark, makes two pageState() reads within 300 ms, and checks that the count went up by at most 1 between the mark and the second read; a tick within 300 ms of a page sample starts no ps call and still prints its status line; a phase change right after a sample starts a new sample at the next read (no 300 ms wait); a ps answer that comes after the phase changed is not kept, and the next read samples again; a ps hook that throws on every call keeps the worker answering (pageState() returns; the job ends normally, with `cpu -` in the status line, and no unhandled rejection).
  - The existing tests "a ps hook gives …", "a home behind a symlink …" and "the real ps …" stay green with the default `sampleMs` 5000 (the reset in mark() gives the test phase its own sample).
  - pageState() during a running job: one job with `id`, `repo`, `suite`, `part`, `parts`, `startedAt`, a `text` that starts with `status test` and `warn`; after the job, `jobs` is empty.
  - The command: a worker spawned with `--page-port <a free port>` prints `page on http://127.0.0.1:<port>/`; `GET /status.json` with `Host: 127.0.0.1:<port>` answers with `name: 'mini'` and `lines` that hold the `asks … for work` line; after SIGTERM the port is closed (a connect fails) and the lock is gone. A worker spawned with `--page-bind 192.168.1.10` exits with 2, prints the bind error, and leaves no lock and no `logs` folder in its home.
  - The command with the page port held by another server: the worker prints `page not started (EADDRINUSE)` exactly once and still polls the coordinator.

### End-to-end tests

The project has no end-to-end suite. The page endpoints are covered by real HTTP requests in page.test.mjs and the command test.

### Harness constraints

- The tests do not run a browser, so the inline script (the 2 s refresh and the drawing) is not run by them; page.test.mjs checks its text (the URL, the 2000 ms, no `innerHTML`), and the owner's Browser test checks it live.
- A Tailscale bind cannot be tested on a machine with no Tailscale interface: pageBindOk() gets a fake `nets`; the real listen is tested on 127.0.0.1 only.
- A pipeline run cannot start a real worker (no allow rule), so the Browser test is the owner's step after the merge.

### AI output

None.

## Browser test

None for the pipeline run — the run has no allow rule to start a worker (`node apps/test-worker/worker.mjs` and `npm run worker` are in neither `.claude/settings.json` nor RUN_EXTRA_ALLOW of `.claude/scripts/auto-pipeline.sh`), so the test step skips the browser test. The run report lists the owner's check below under Open items; the owner runs it by hand after the merge, in a normal terminal.

- Routes: the worker page `http://127.0.0.1:4896/` of the owner's test worker (not a dashboard route).
- Siblings: the 🧪 drawer "Test workers" section of the dashboard (plan 2): the same job shows the same phase, counts and warning on both pages.
- Same in every place: None.
- Widths: 1440 px and 390 px with touch: the rows wrap, the `<pre>` scrolls sideways, nothing is cut off.
- Account and data: the owner restarts the worker on the Mac mini with `npm run worker -- --yes` and starts a branch suite that sends a part to it.
- What to compare: before the change the port has no page (connection refused); after it, the page shows "No job runs." and the `asks … for work` line, then the job row within 2 s of the job start with seconds that go up, the test counts when the tests run, and the warning in red after 120 s with no output; after the job, the row is gone and the summary line is in the log part. The drawer of Shipyard shows the same values (plan 2).

## How to verify

```bash
node .claude/scripts/check-slot.mjs one apps/test-worker/test/page.test.mjs
node .claude/scripts/check-slot.mjs one apps/test-worker/test/worker.test.mjs
node .claude/scripts/check-slot.mjs one apps/test-worker/test/warm-folders.test.mjs
node .claude/scripts/check-slot.mjs one apps/test-worker/test/job-status.test.mjs
node .claude/scripts/check-slot.mjs one apps/test-worker/test/job-beat.test.mjs
node .claude/scripts/changelog-validate.mjs --base origin/main
```
