# Plan: test workers: one worker per name, and no skipped install after a failed submodule read

- **Base**: sprint/night-1223
- **Sprint**: night-1223
- **Tickets**: #333, #356
- **Lane**: fast

## Goal

Fix two defects of the test workers:

1. **#333.** Two computers that run a test worker with the same name end each other's polls, and a job can go into a poll that the other worker ends. After this plan the dashboard gives work to one worker per name. The second worker gets a clear refusal and says it in its log.
2. **#356.** A failed `git submodule status --recursive` read becomes an empty part of the install key, so a later job can skip an install that it needs and test old installed files. After this plan a failed read refuses the job, and no key is saved.

Example for #333, step by step:

1. Ana starts a worker on the Mac mini with the name `mini`. It polls the dashboard.
2. Ana starts a second worker on a PC, also with `--name mini`.
3. Today: each poll of the PC ends the poll of the Mac mini, and the other way round.
4. After this plan: the poll of the PC gets `409 { "error": "name in use" }`. The PC prints one time `test worker mini: another worker uses the name mini; stop it, or start this one with another --name`, and it asks again after 5 to 30 s. The poll of the Mac mini stays open.
5. Ana stops the worker on the Mac mini. 60 s after its last poll the name is free, and the next poll of the PC is taken (it asks again at most every 30 s, so this can take about 90 s).

Example for #356, step by step:

1. The worker runs a job of `acme-web` in warm folder `1`. The read of the submodule status fails. Today the install runs, and the key with the empty submodule part is saved.
2. The next job moves the submodule `x` to another commit, and its read fails too. Today the key is the same, so the install does not run, and the tests run on old installed files.
3. After this plan: step 1 ends with the refusal `submodules failed`, the folder is dropped, and the part runs on the laptop.

## Context

- Parent plan sections: none. The finished parent `.plans/done/20261213-231135-test-workers-parent.md` built this code.
- Both defects were checked at `origin/sprint/night-1223` = `26987a12` (2026-12-23). None is fixed yet:
  - #333: `seen()` and `wait()` of `apps/dashboard/features/test-workers/book.mjs` call `endPoll(name)` with only the name. `GET /worker/next` in `worker-port.mjs` gets no other identity of the worker.
  - #356: `installIn()` of `apps/test-worker/worker.mjs` reads `(await git(folder, ['submodule', 'status', '--recursive'], gitEnv)).out` and does not look at `ok`.
- Siblings of #356 checked: `installIn()` of `features/test-line/branch-suite.mjs`, `checkRoot()` of `features/test-workers/routes.mjs`, `listSnapshot()` of `features/test-workers/snapshot.mjs` and `markedFiles()` of `check-slot-remote.mjs` all handle a failed read. A snapshot job uses the text of the list (`runSubs`) and makes no git call. Only the worker has the defect.
- A new poll of the same worker must still end its old poll: after a network cut the dashboard can hold a dead poll. So the fix needs an identity of the worker, not only "the name has a poll".
- Old data: none. The job book is in memory only. A worker home with no `worker-id` file gets one at its next start. An `<n>.install-key` that an earlier failed read saved holds an empty submodule part; a good read of a folder with submodules never gives that key, so the next job of such a commit installs again. One case is left and accepted: a commit with no `.gitmodules` file, the same command and the same key files can match such an old key one time and skip its install. No proof exists that such a key was ever saved, and no code can tell it from a good key; deleting `<home>/trees` before the restart of the worker removes it.
- Open decisions this plan does not take: None.

## Decisions taken for the owner

- **Refuse the second worker, do not rename it.** — The name carries the owner's on/off switch and the place in the worker order; an automatic new name would get neither.
- **The identity is a random id in the worker home (`<home>/worker-id`), not one per process.** — A restart keeps its id, so it gets work at once and does not wait for its own old poll.
- **A name is in use while its worker has a live poll or polled in the last 60 s (`SEEN_MS`).** — The book uses the same time for a known worker, and a live worker polls at least every 50 s. A worker that measures its speed for more than 60 s can lose its name to a waiting twin; then still only one of them gets work. After a dashboard restart or a network cut of more than 60 s, the worker that polls first gets the name, and the other one is refused.
- **A worker with no id (an old version) keeps today's rule.** — The dashboard and the workers update at different times. A worker with an id takes the name from a worker with no id; a worker with no id cannot take a live name from a worker with an id. Two old workers still end each other's polls until one is updated.
- **A failed submodule read gives the refusal `submodules failed`, not a new text.** — The dashboard and the wrapper know this text, and the part goes to the local line as for each other setup refusal.
- **No change in the dashboard page.** — The owner starts the second worker by hand and sees the line in its terminal, its log file and its worker page.

## Hard rules

- **Restart after dashboard changes.** `apps/dashboard/features/test-workers/` changes: after the merge and the pull, run `npm run restart` on the laptop. The run report lists it under Open items, with "update and restart each test worker".
- **No npm dependencies.** Only Node built-ins (`node:crypto`, `node:fs`, `node:path`).
- **Public repo: no private data.** The tests use `mini`, `acme-web` and the made-up token of the helpers. The id is random and holds no computer name.
- **Global rules affect every project.** Not touched: no change in the root `CLAUDE.md` or `skills/`.
- **Never stop processes by name.** The tests start no process that they do not stop by its handle.
- **Tests for logic changes.** Each changed behavior has a test (see Tests).
- **Docs: current state only.** `docs/plans-dashboard.md` gets the current rule in four places, with no history.

## Endpoint access

| Endpoint | Method | Access |
| --- | --- | --- |
| `/worker/next` | GET | Changed, access not changed: the worker port, each request needs the bearer token (`tokenOk()` runs first and gives 401) |

The id is not a secret and gives no access: a caller needs the token first. No answer and no log line shows the id.

## Contracts

The project has no shared contract source. `GET /worker/next` changes:

- New optional query `worker=<id>`, a lower-case UUID (`^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$`). Another value gives 400 `{ error: 'bad query' }`. No value: a worker with no id.
- New answer 409 `{ error: 'name in use' }`.
- An old dashboard ignores the new query. An old worker treats a 409 as each other failed poll: it waits and asks again.

## Reference implementation

- Closest existing pattern: the `caps` and `speed` queries of the poll (`worker-port.mjs` → `book.seen()`), the 401 line in `ask()` of the worker, and the failed read in `installIn()` of the branch suite.
- Files read end to end: `apps/dashboard/features/test-workers/book.mjs`, `apps/dashboard/features/test-workers/worker-port.mjs`, `apps/dashboard/core/install-step.mjs`, `apps/test-worker/test/worker-helpers.mjs`. Read in the changed parts: `apps/test-worker/worker.mjs`, `apps/dashboard/features/test-line/branch-suite.mjs`, and the tests named below.
- Mirror: `capsOf()` check with 400 → the check of `worker`; the 401 log line → the 409 log line; `if (!s.ok) return … stopped` of the branch suite → the refusal of the worker.
- Deviations: the 409 line prints one time per row of refusals, not at each try — the state can last for hours, and the worker page keeps only the last 100 lines.

## Affected files

- `apps/dashboard/features/test-workers/book.mjs` — modified: seen() takes the id and refuses a second live worker
- `apps/dashboard/features/test-workers/worker-port.mjs` — modified: the worker query, the 409 answer
- `apps/test-worker/worker-id.mjs` — new: workerId() reads or makes the id of a worker home
- `apps/test-worker/worker.mjs` — modified: sends the id, prints the 409 line, refuses a job after a failed submodule read
- `apps/dashboard/features/test-workers/book.test.mjs` — modified: the name rule
- `apps/dashboard/features/test-workers/worker-port.test.mjs` — modified: the 409 and the bad id
- `apps/test-worker/test/worker-id.test.mjs` — new: the id file
- `apps/test-worker/test/worker-helpers.mjs` — modified: the fake coordinator can answer 409
- `apps/test-worker/test/worker.test.mjs` — modified: the poll with an id, the 409 line, the command sends the id of its home
- `apps/test-worker/test/warm-folders.test.mjs` — modified: the failed submodule read
- `docs/plans-dashboard.md` — modified: the poll example, the worker command, the refusals, the warm folders
- `changelog.d/20261223-test-worker-name-and-install.yaml` — new: the release note

## Wiring & registration

| Thing | Declared in | Exported by | Imported by the consumer | Registration points |
| --- | --- | --- | --- | --- |
| `workerId(home)` | `apps/test-worker/worker-id.mjs` | named export | `apps/test-worker/worker.mjs` (`main()`) | none |

No new route, feature entry or environment value.

## Breaking changes

None. `seen()` gives `true` or `false` where it gave nothing; its one production caller is `startWorkerPort()`, and the test callers ignore the value. `installIn()` of the worker is a closure with one caller, `runJob()`.

## Steps

1. `apps/dashboard/features/test-workers/book.mjs`:
   - `workerOf()`: add `id: null` to the new worker object.
   - `seen(name, { budget, os, caps, speed, id = null })`: before `endPoll(name)`, read `const had = workers.get(name)`. When `had?.id` is set, `had.id !== id`, and (`had.poll?.alive()` is true or `now() - had.seen < SEEN_MS`), return `false` and change nothing (no `endPoll()`, no `seen` time, no caps). Else run the code of today, set `w.id = id`, and return `true`.
   - `wait()` does not change: the port calls it only after `seen()` gave true, in the same tick.
   - Update the `seen(…)` item of the `makeBook()` doc comment: the id, the 60 s rule, the worker with no id, the return value. `workers()` does not give the id.
2. `apps/dashboard/features/test-workers/worker-port.mjs`:
   - Add `const WORKER_ID_RE = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;`.
   - In `GET /worker/next`: `const id = url.searchParams.get('worker');`. A value that is not null and does not match gives the 400 of the other bad queries. Pass `id` to `book.seen()`. When the answer is `false`, return `send(res, 409, { error: 'name in use' })` before `book.wait()`. Compare with `=== false`, so a fake book in a test that gives nothing still works.
   - Update the `GET /worker/next` item of the `startWorkerPort()` doc comment.
3. `apps/test-worker/worker-id.mjs` (new): `export function workerId(home)`. It reads `<home>/worker-id` and gives the trimmed text when it is a lower-case UUID. Else it makes `randomUUID()`, writes it with a new line at the end, and gives it. A write error is no error: the id then lives for this process only. Add a file header and a doc comment with an example.
4. `apps/test-worker/worker.mjs`, the name:
   - `makeWorker()`: a new option `id = null`; document it in the doc comment.
   - `ask()`: add `&worker=<id>` to the `/worker/next` path when `id` is set. The other routes do not change.
   - `ask()`: on `r?.status === 409`, log `test worker ${name}: another worker uses the name ${name}; stop it, or start this one with another --name` when a local flag is not set, then set the flag; only a 200 or 204 clears it (a network error between two 409 answers prints no second line). The wait of a failed poll (5 to 30 s) stays.
   - `main()`: after `takeLock()` and inside the `try`, pass `id: workerId(o.home)` to `makeWorker()`.
5. `apps/test-worker/worker.mjs`, the failed read:
   - `installIn()` gives `'ok'`, `'install'` or `'submodules'` in place of true and false. In the submodule read, keep the whole answer of `git()`; when `ok` is false, delete the key file, append the line `git submodule status --recursive failed` to `logFile` (`appendFileSync`, imported already) and give `'submodules'`. A failed or stopped install gives `'install'`; each success gives `'ok'`.
   - `runJob()`: `const inst = await installIn(…)`. When it is not `'ok'`: return when `j.stopped`, else log `test worker: ${inst} failed for a job of ${key}: see ${logFile}` and `finish({ refused: REFUSED[inst] })`. The two texts are the ones of today. A folder with submodules has run a setup step, so the `finally` block drops the folder with its key.
   - Update the doc comment of `installIn()`.
6. Write the tests of the section Tests: first the 409 answer of the fake coordinator in `apps/test-worker/test/worker-helpers.mjs` (`next(n)` gives `'taken'` → 409 `{ error: 'name in use' }`; add it to the doc comment), then the test files.
7. `docs/plans-dashboard.md`, section "Test workers":
   - The example that starts with "On the Mac mini the owner runs": add `worker=<id>` to the `GET /worker/next` query.
   - **The worker command.**: each worker needs its own `--name`; a second worker with a live name gets no work and prints the line of step 4; the name is free 60 s after the last poll of the other worker, and the refused worker can need about 30 s more to ask again; after a dashboard restart the worker that polls first gets the name; the home holds the file `worker-id`, so do not copy a worker home to another computer.
   - **The refusals.**: `submodules failed` also stands for a submodule status that git cannot read.
   - **The warm folders.**: a failed read of the submodule status never gives an install key.
8. Run `/changelog-entry`: `changelog.d/20261223-test-worker-name-and-install.yaml`, `kind: fixed`, `audience: internal`, `scope: test-workers`. The summary names both fixes and says: restart the dashboard, and update and restart each worker.

## Tests

### Unit tests

`apps/dashboard/features/test-workers/book.test.mjs` (fake clock):

- A live name with another id: `seen('mini', { id: A })` and `wait('mini')`, then `seen('mini', { id: B, budget: 2 })` gives `false`; the poll of A is still pending, `workers()[0].budget` is the one of A, and a confirmed job goes to the poll of A.
- The same id: `seen()` gives `true` and ends the old poll with null (a reconnect).
- The name is free: A has no poll; 59 s after its last poll B gets `false`, at 60 s B gets `true`. After that A gets `false`.
- A dead poll: the poll of A has `alive()` false and its last poll is 60 s old → B gets `true`.
- No id: with a live worker with no id, B (with an id) gets `true`; then a poll with no id gets `false`. Two polls with no id: both `true`, and the second ends the first (today's rule).

`apps/dashboard/features/test-workers/worker-port.test.mjs`:

- Two polls of `mini` with two ids at the same time: the second gets 409 `{ error: 'name in use' }`; the first stays open and gets the confirmed job with 200.
- `worker=x` and an upper-case UUID → 400.
- No token and a good id → 401.

`apps/test-worker/test/worker-id.test.mjs`:

- A new home: the id is a lower-case UUID, the file holds it, and a second call gives the same id.
- A file with bad text: a new id, and the file is replaced.
- A home where the file cannot be written (`<home>/worker-id` is a folder): the call gives a UUID and does not throw.

`apps/test-worker/test/worker.test.mjs`:

- `makeWorker({ id })` sends `worker=<id>` in the poll; with no id the query has no `worker` key.
- The coordinator answers `'taken'` three times, then a redirect (a failed request), then `'taken'`, then 204, then `'taken'`: the log has the name line two times, and the worker polled again after each 409.
- The command test "--budget 6 writes …": the poll has `worker` equal to the text of `<home>/worker-id`.

`apps/test-worker/test/warm-folders.test.mjs` (a fake `git` made with `binWith()` that gives exit 1 for `submodule status` while a flag file exists, else runs the real git):

- With the flag: the job `subA` is refused with `submodules failed`, the install log has no start, no test starts, no `<n>.install-key` exists, the folder is gone, and the setup log that the worker line names has the line of step 5.
- The case of the ticket: `subA` with the flag, then `subB` with the flag → both refused, no test ran. Then the flag goes: `subB` gives code 0, one install start and `sub=two`. Before the fix the second job skips its install and gives code 0.

### End-to-end tests

Not available in this repo. The port tests send real HTTP requests to a real worker port: success, bad query (400), no token (401) and name in use (409).

### Harness constraints

The fake coordinator of the worker tests does not run the job book, so the worker tests prove only the query and the log line. The port tests prove the rule itself. Two real computers are not tested.

### AI output

None.

## Browser test

None — no page file changes, and no answer that the page reads changes.

## How to verify

```bash
node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-workers/book.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/test-workers/worker-port.test.mjs
node .claude/scripts/check-slot.mjs one apps/test-worker/test/worker-id.test.mjs
node .claude/scripts/check-slot.mjs one apps/test-worker/test/worker.test.mjs
node .claude/scripts/check-slot.mjs one apps/test-worker/test/warm-folders.test.mjs
node .claude/scripts/check-slot.mjs one apps/test-worker/test/worker-snapshot.test.mjs
node .claude/scripts/changelog-validate.mjs --base origin/sprint/night-1223
```
