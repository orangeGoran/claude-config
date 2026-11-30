# Plan: Browser test: a reusable flow library, Sonnet for the pipeline browser test, and a console and network log on every run

- **Base**: main

## Goal

The browser test of a pipeline run costs the most time and tokens of the test phase. A replay of the PR #919 browser test (same prompt, same code, 4 runs, 2026-11-30) measured:

| Variant | Minutes | Requests | Raw tokens | Found the known defect |
| --- | ---: | ---: | ---: | --- |
| Opus medium (today) | 11.4 | 75 | 14.6M | yes |
| Sonnet | 10.3 | 73 | 12.2M | yes |
| Opus low | 15.8 | 98 | 16.8M | yes, skipped one sibling check |
| Opus low + reused scripts | 6.1 | 34 | 4.5M | yes |

(Measured from the subagent transcripts with a once-per-message-id token sum; the replay evidence is outside the repo.)

This plan delivers three changes:

1. **A flow library per project.** Each browser-test profile gets a `flows/` folder in `~/.claude/browser-usability-test/projects/<project>/`. It holds reusable click and setup scripts (sign in, make test data, close a case through the API, old/new compare, phone check). A run lists the library, runs or copies the scripts it needs, and writes only the part of its plan. It saves new reusable parts back. Reuse cut the raw tokens by about 70%.
2. **Sonnet for the pipeline browser test.** `/skill-3-test` Step 2.5 runs each browser-test round in a new subagent with `model: "sonnet"` at the session effort. Sonnet found the same defects with fewer tokens. Opus at low effort was worse, so the effort does not change.
3. **A console and network log on every run.** `launch()` already records console errors and warnings, page errors, failed requests and HTTP answers of 400 or more (`collectLog()` in `lib.mjs`), but nothing saves or prints them unless a script calls `summarizeLog()`. After this plan, `close()` waits for the open response reads, saves a redacted summary to the run folder and prints one count line to stderr. Each entry names the step it came from. The chat report has a "Console and network" part, and each log entry that is a defect goes into `items.json` as a finding.

## Context

- Parent plan sections: none (stand-alone plan; `docs/roadmap.md` has no browser-test section).
- Decisions taken for this plan (owner, 2026-11-30, in the chat):
  - **1 — flow library in the project profile: yes.**
  - **2 — Sonnet for the browser-test subagent: yes; keep medium effort.** Plus: the shared scripts check the network and console logs on every run.
- Engineering decisions taken by the planner (the request answers them):
  - **D1 — the library lives in the profile folder**, not in the skill. The scripts hold project facts (endpoints, selectors, tenant recipes), and the repo is public. `run.mjs` already allows scripts under `~/.claude/browser-usability-test`, so a library script in the default store runs in place. `run.mjs` checks the real path, so a symlink that points outside the store, or a store moved with `QA_HOME`, cannot run in place: copy that script to the scratchpad first. `run.mjs` does not change.
  - **D2 — runs keep the library current**, as they keep `notes.md` current today: save a reusable script, update the index line, never save plan-specific checks.
  - **D3 — the log logic goes into a new small module** (`scripts/log-summary.mjs`: the collector, the summary, the pending reads, redaction, the count line and the file save). The collector takes its profile values as arguments, so a test can drive it with a fake page. `lib.mjs` loads the profile at import time and keeps thin wrappers with the same names.
  - **D4 — the model is fixed in the template** (`sonnet`), not a bootstrap answer. One value for every project keeps the template simple; a project that needs Opus can change its rendered skill.
  - **D5 — one new subagent per round.** The pipeline forbids a `SendMessage` to a helper that has finished (`skill-auto-pipeline/SKILL.md`, the helper rules). So each round of Step 2.5 starts a new Sonnet subagent in the foreground, with the report, `items.json` and `QA_DIR` of the round before.
  - **D6 — a fallback when the subagent cannot run commands.** The 53 pipeline browser tests of November ran in general-purpose subagents and ran `run.mjs` (1550 calls, inventory of 2026-11-30), but `skill-4-verify` warns that subagents may not get the run's Bash permissions, and two later helper subagents had `node` refused. When the subagent reports a refused command, the session runs that round itself, as before this plan, and the report says so.
  - **D7 — the HTML report page does not change.** Log entries that are defects go into `items.json` `findings`, which the page already shows. The count lines go into the chat report only. `compare.mjs` does not change.
- Open decisions this plan does not take: None.

## Hard rules

- **Restart after dashboard changes:** not touched. No file in `apps/dashboard/` changes.
- **No npm dependencies:** kept. The new module uses only Node built-ins. The skill's own `package.json` (Playwright, axe, ajv) does not change.
- **Public repo: no private data:** kept. The skill text and the template stay generic (`<project>` placeholders, made-up names); the docs test `the skill docs name no real project profile` in `test/browser-usability-profile.test.mjs` keeps checking it. The project scripts live only in the home folder, never in the repo. Test fixtures use made-up data (`ana@example.test`, `sk-test-0000000000000000`). The new `log-*.json` file is redacted (step 1); the summaries that `smoke.mjs` and the `patterns.md` example save today stay as they are, in the scratchpad.
- **Global rules affect every project:** the change is in `skills/browser-usability-test/` (symlinked into every project) and in a bootstrap template. Both stay short and generic: the library is optional (an empty or missing `flows/` folder works as today), and the Sonnet rule is one short block in Step 2.5.
- **Never stop processes by name:** not touched. No step stops a process.
- **Tests for logic changes:** kept. `log-summary.mjs` gets `test/browser-usability-log.test.mjs` (collector with a fake page, step tags, pending reads, summary, redaction, count line, file save). `listFlows()` and the `resolve` output get cases in `test/browser-usability-profile.test.mjs`.
- **Docs: current state only:** kept. `SKILL.md`, `references/profile.md`, `references/report.md` and `README.md` describe the current state in ASD-STE100, with no history.

## Contracts

None. The project has no shared contract source. The `profile.mjs resolve` JSON output gets one new key, `flows` (consumers: the skill text and the agents that read it; no code parses it).

## Reference implementation

- Closest existing pattern: the `notes.md` file of a profile (a per-project file in the profile folder that `resolve` names and runs keep current) and `collectLog()` / `summarizeLog()` in `lib.mjs`.
- Files read end to end: `skills/browser-usability-test/scripts/run.mjs`, `skills/browser-usability-test/scripts/lib.mjs` (logging, `launch()`, `runFile()`, `saveJson()`), `skills/browser-usability-test/scripts/profile.mjs` (imports, `STORE`, `projectDir`, `notesFile`, `cli` → `resolve`), `skills/browser-usability-test/SKILL.md`, `skills/browser-usability-test/README.md` (scripts and helpers tables), `test/browser-usability-profile.test.mjs` (header, `writeProfile`, `needsAjv`, the `resolve` test, the docs test), `skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md` (Step 2.5).
- Mirror:
  - `notesFile(name)` + `notes:` key of `resolve` → `flowsDir(name)` + `listFlows(name)` + `flows:` key of `resolve`.
  - `collectLog(page, log)` in `lib.mjs` → `makeCollector({ isNoise, apiUrl, throttleRe })` in `log-summary.mjs`, wrapped by `collectLog(page, log)` in `lib.mjs` (same name and arguments).
  - `summarizeLog(log)` in `lib.mjs` → `summarizeLog(log, opts)` in `log-summary.mjs`, re-exported by `lib.mjs` (same output with no `opts`).
  - `close()` of `launch()` saves `session-state.json` with a `.catch(() => {})` → it also settles the pending reads and calls `saveRunLog()` in a `try`/`catch`.
  - `step()` writes its progress to stderr (`console.error`) → the count line goes to stderr too.
- Deviations: the log logic moves to its own module — `lib.mjs` reads the project profile when imported, so a unit test cannot import it.

## Affected files

- `skills/browser-usability-test/scripts/log-summary.mjs` — new: `newLog()`, `makeCollector()`, `markStep()`, `settleLog()`, `summarizeLog()`, `redactLogText()`, `redactDeep()`, `logLine()`, `saveRunLog()` (`newLog`, `markStep` and the body of `collectLog` and `summarizeLog` move from `lib.mjs`).
- `skills/browser-usability-test/scripts/lib.mjs` — modified: imports from `log-summary.mjs`; keeps `collectLog`, `newLog`, `markStep`, `summarizeLog` exported with the same names; `close()` of `launch()` settles, saves and prints, and runs once.
- `skills/browser-usability-test/scripts/profile.mjs` — modified: imports `statSync`; adds `flowsDir(name)`, `listFlows(name)`, and the `flows` key in the `resolve` output.
- `skills/browser-usability-test/SKILL.md` — modified: section 0.2 (the `flows/` folder), section 3 (use the library first; the log rule), section 7 (log findings in `items.json`).
- `skills/browser-usability-test/references/profile.md` — modified: the `flows/` folder and its index.
- `skills/browser-usability-test/references/report.md` — modified: a "Console and network" part in the chat report template.
- `skills/browser-usability-test/README.md` — modified: the scripts table gets a `scripts/log-summary.mjs` row; the `scripts/profile.mjs` row names the `flows` key; the `collectLog` / `summarizeLog(log)` helper row names the step tag and the saved log of `close()`.
- `skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md` — modified: Step 2.5 runs each round in a new Sonnet subagent, with a fallback; item 1 reads the flow library.
- `test/browser-usability-log.test.mjs` — new: tests of `log-summary.mjs`.
- `test/browser-usability-profile.test.mjs` — modified: imports `listFlows`; tests of `listFlows()` and the `flows` key of `resolve`.
- `changelog.d/<date>-browser-test-flow-library-sonnet-logs.yaml` — new: the release note.

## Wiring & registration

| Thing | Declared in | Exported by | Imported by the consumer | Registration points |
| --- | --- | --- | --- | --- |
| `newLog`, `makeCollector`, `markStep`, `settleLog`, `summarizeLog`, `logLine`, `saveRunLog` | `scripts/log-summary.mjs` | named exports | `scripts/lib.mjs` (re-exports `newLog`, `markStep`, `summarizeLog`, `logLine`; wraps `makeCollector` as `collectLog`; `settleLog`, `saveRunLog` in `close()`), `test/browser-usability-log.test.mjs` | none |
| `redactLogText`, `redactDeep` | `scripts/log-summary.mjs` | named exports | `saveRunLog()` in the same file, `test/browser-usability-log.test.mjs` | none |
| `flowsDir`, `listFlows` | `scripts/profile.mjs` | named exports | `cli` → `resolve` in the same file, `test/browser-usability-profile.test.mjs` | none |

No new model, route, queue or server wiring.

## Breaking changes

- `collectLog`, `newLog`, `markStep` and `summarizeLog` move out of `lib.mjs`. Consumers: `scripts/smoke.mjs`, `references/patterns.md` and `lib.mjs` itself (`step()` calls `markStep`) (`grep -rn "summarizeLog\|collectLog\|markStep\|newLog" skills/browser-usability-test`). `lib.mjs` keeps all four exported with the same names and arguments, and `summarizeLog()` with no second argument gives the same output, so they do not change. Click scripts in scratchpads and profile folders import them from `lib.mjs`; they keep working.
- Each entry of `log.console`, `log.pageErrors`, `log.failed` and `log.http` gets one more field, `step`. An HTTP entry is now added when the response comes, and its `body` is filled when the read ends. Readers that pick fields by name do not change.
- `close()` of `launch()` now waits up to 2 s for open body reads, writes one more file in `QA_DIR`, prints one line to **stderr**, and does nothing when it is called a second time. stdout stays as it is, so `smoke.mjs` ("summary JSON on stdout") and `api.mjs` (prints `HTTP <status>`) keep a clean stdout. `api.mjs` calls `close()` only when it has no saved token, and then writes one log file.
- None else.

## Steps

1. Create `skills/browser-usability-test/scripts/log-summary.mjs` with doc comments in ASD-STE100:
   - `newLog()` and `markStep(log, name)`: moved from `lib.mjs` without a change; `newLog()` also has `pending: new Set()`.
   - `makeCollector({ isNoise, apiUrl, throttleRe })`: returns `(page, log = newLog()) => log` with the handlers of today's `collectLog()` (same filters: only `error`/`warning` console types, no `ERR_ABORTED` failures, API requests counted per segment). Each `console`, `pageerror`, `requestfailed` and `response` entry gets `step: log.segment`. The `request` handler counts only requests whose URL starts with `apiUrl`, per segment, as today. The `response` handler does everything that does not need the body at once, before any `await`: it builds the entry (status, method, URL, `body: ""`, step), puts a 429 whose URL matches `throttleRe` into `log.throttled`, and puts the entry into `log.noise` or `log.http` by `isNoise("http", entry)`. So `launch()` sees a throttle even when the body never comes. Then it reads the body in a promise that it adds to `log.pending` and removes when it ends; the read fills `entry.body` (300 characters) and never throws.
   - `settleLog(log, ms = 2000)`: waits for every promise in `log.pending`, at most `ms`, and clears its timer when the reads end first; returns the count still open.
   - `summarizeLog(log, { warn = true, unreadBodies } = {})`: moved from `lib.mjs` without a change of output (same keys). It prints the 429 warning to stderr only when `warn` is true.
   - `redactLogText(text)`: replaces with `<redacted>`: `Bearer <token>`; JWT-like strings (`eyJ` + base64url `.` base64url); keys at a word boundary with a minimum length, as `upgrade-run.mjs` → `checkTail()` matches them (`\bsk-[A-Za-z0-9_-]{16,}`, `\bghp_[A-Za-z0-9]{20,}`, `\bgithub_pat_\w{20,}`), so a path such as `/v1/task-list` stays; the value of a query parameter, JSON field or `key=value` pair whose name (any case) ends in `token`, `secret`, `password` or `passwd` (so also `accessToken`, `refresh_token`, `clientSecret`), or is `api_key`, `apikey`, `authorization`, `cookie`, `session`, `session_id` or `sessionid`; and `code`: always as a query parameter; as a JSON field, a number of 4 digits or more, or a string that is not an error code. An error code is only a string that matches `^[A-Z]+(_[A-Z0-9]+)*$` (upper-case letters first, digits only after a `_`: `ORDER_NOT_FOUND`, `LIMIT_2`), or `^[a-z_]+(\.[a-z_]+)+$` (lower-case dot-separated parts with no digit: `errors.order.missing`). So an OAuth code such as `"code":"4/0AeaYSHBxyz"`, `"code":"ab.CD12ef.gh"` or `"code":"AB12CD34"` goes, and names such as `messageKey` stay. A secret value ends at its closing quote, `&`, `,`, `}`, a space or the end of the text, so a value that the 300- or 500-character cut left without its closing quote is still redacted.
   - `redactDeep(value)`: a deep copy in which every string goes through `redactLogText()` (keys of objects stay). It never changes its input.
   - `logLine(summary)`: one line, for example `log: 2 console errors, 1 warning, 0 page errors, 1 failed request, 3 HTTP ≥ 400 (2 × 404, 1 × 500; 0 auth 429), 4 noise ignored`. The status groups are sorted by status, low to high; with no HTTP errors the part is `0 HTTP ≥ 400`. The auth 429 count is `throttled.length`, shown inside the HTTP part because those answers are also in `httpErrors`. When the summary has `unreadBodies` above 0, the line ends with `, <n> bodies not read`.
   - `summarizeLog()` copies the count that `settleLog()` returned into `unreadBodies` when `close()` passes it (`summarizeLog(log, { warn: false, unreadBodies })`); with no option the key is left out, so the output of today's callers does not change.
   - `saveRunLog(dir, summary, { script, now = new Date() } = {})`: writes `redactDeep(summary)` to `<dir>/log-<script>-<YYYYMMDD-HHMMSS>-<pid>-<k>.json` (local time; `<script>` is the `script` option in lower case with every character other than `a-z`, `0-9` and `-` made `-`, or `run` when it is empty; `<k>` starts at 1). It creates the file with the exclusive flag (`wx`) and takes the next `<k>` on `EEXIST`, at most 100 times. It returns the path, or `null` when the write fails or no free name is found (it never throws).
2. In `skills/browser-usability-test/scripts/lib.mjs`: remove the bodies of `collectLog`, `newLog`, `markStep` and `summarizeLog`. Import from `./log-summary.mjs`. Keep the exports: `export { newLog, markStep, summarizeLog, logLine };` and `export const collectLog = makeCollector({ isNoise, apiUrl: API_URL, throttleRe });` (the `isNoise` and `throttleRe` of `lib.mjs` today). Keep the comment block above `collectLog`.
3. In `lib.mjs` → `launch()` → `close()`: keep the promise of the first call; a second call returns that same promise, so it ends when the browser is closed. After the `storageState` call and before `browser.close()`: `const unreadBodies = await settleLog(log)`, then `const s = summarizeLog(log, { warn: false, unreadBodies }); const file = saveRunLog(OUT_DIR, s, { script: basename(process.argv[1] ?? "", ".mjs") });` and print to stderr `logLine(s)` plus ` → <file>`, or ` (not saved)` when `file` is `null`. Wrap it in `try`/`catch` so a failure never stops `browser.close()`. Add `basename` to the `node:path` import.
4. In `skills/browser-usability-test/scripts/profile.mjs`: add `statSync` to the `node:fs` import. Add `export const flowsDir = (name) => join(projectDir(name), "flows");` next to `notesFile`, and `export function listFlows(name)`: returns `{ dir, index, scripts }` — `index` is the path of `flows/INDEX.md` when it exists, else null; `scripts` is each entry of `flows/` whose name ends in `.mjs` and that `statSync()` (it follows a symlink) says is a file, sorted by name, as `{ file, path, about }` with `about` = its first line without the leading `//` and spaces when that line starts with `//`, else `""`. A missing folder gives `{ dir, index: null, scripts: [] }`. A folder that cannot be read gives `{ dir, index: null, scripts: [], error: "<code>" }` (for example `EACCES`), so `resolve` still prints the rest of the profile. An entry that cannot be read (a broken symlink, no access) is left out.
5. In `profile.mjs` → `cli` → `resolve`: add `flows: listFlows(project.name)` after `notes`.
6. Write `test/browser-usability-log.test.mjs`: the cases under **Tests** for `log-summary.mjs`.
7. In `test/browser-usability-profile.test.mjs`: add `listFlows` to the import from `profile.mjs`, and add the `listFlows()` and `resolve` cases with the project name `shop-flows` (the file already writes `shop`). The `resolve` case gets the `needsAjv` option, as the existing `resolve` test has.
8. `skills/browser-usability-test/SKILL.md`, section 0.2: add `flows/` to the list of profile files (reusable scripts and `flows/INDEX.md`, one line per script: what it does, its arguments). Section 3, a new rule "Use the flow library first": read `flows` from the `resolve` output and `INDEX.md`; run a library script in place through `run.mjs` with arguments, or copy it to the scratchpad to change it; always copy it when the store is moved with `QA_HOME` or the script is a symlink to a file outside the store (`run.mjs` checks the real path). Write only the plan-specific checks. A library script imports `lib.mjs` by its absolute path. At the end of a run, save a script that another run can use (no plan-specific checks, no secrets, credentials only through `QA_ACCOUNT` / `QA_EMAIL`), and keep its `INDEX.md` line current. Section 3, a new rule "Console and network on every run": `close()` saves `log-<script>-<time>-<pid>-<k>.json` in `QA_DIR` (redacted) and prints the count line on stderr; after each script, read the log file that `close()` printed (not older `log-*.json` files of the same `QA_DIR`, which a recheck in section 8 reuses). A console error, a page error, a failed request or an HTTP answer of 500 or more on a tested screen is a finding unless the profile lists it as noise; a 4xx is a finding when the screen does not expect it. A script that ends before `close()`, or a `launch()` that stops on a 429, has no log: say "no log" for it. Section 7: each log entry that is a finding goes into `items.json` `findings` with its step and URL. The docs keep the `projects/<project>/` placeholder for every store path.
9. `skills/browser-usability-test/references/report.md`: add a "Console and network" part after "Findings": one line per script (the count line, or "no log"), and each entry that is not noise with its step and URL. "None" when every count is 0.
10. `skills/browser-usability-test/references/profile.md`: describe the `flows/` folder and `INDEX.md` with a made-up example (`flows/seed-order.mjs — makes one paid order for the signed-in account; args: <tenant id>`) and the symlink limit. In `skills/browser-usability-test/README.md`: add a `scripts/log-summary.mjs` row to the scripts table ("The log of a run: collector, summary, redaction, the count line and the saved file"); add "`resolve` also lists the flow library (`flows`)" to the `scripts/profile.mjs` row; in the `collectLog` / `summarizeLog(log)` helper row add "each entry has its step; `close()` saves the redacted summary as `log-*.json` and prints the count line".
11. `skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md`, Step 2.5:
    - Item 1 also names the flow library (`~/.claude/browser-usability-test/projects/@@BROWSER_TEST_PROJECT@@/flows/` and its `INDEX.md`).
    - Add after the "Rules for every run" block: "**Run the test in a Sonnet subagent.** You do items 1, 2, 4 and 6. Item 3 runs in a new subagent (Agent tool, `model: "sonnet"`, in the foreground), one per round. Its brief has: the path of the skill to follow (`/Users/ana/.claude/skills/browser-usability-test/SKILL.md`, with the home folder written out as in the command rules above), the `notes.md` and `flows/` paths of item 1, the URL of the old code (@@APP_URL@@) and of the new code from item 2, the plan's Browser test section, the command rules above (full home path, `run.mjs`, files only in `QA_DIR`), the answer table, the Rules for every run, and from round 2 on the report, `items.json` and `QA_DIR` of the round before. It tests and reports; it changes no file of this tree. For the answer-table row "Should I fix a finding", it fixes nothing and reports each finding with its item-4 class (inside the plan, sibling place, another repo, outside the plan). You fix the findings (item 4), then start the next round (item 5) with a new subagent. You count the rounds. When the subagent reports a refused command, run that round yourself and say so in the summary."
    - In item 4, "retest that screen" becomes "the next round's subagent retests that screen" (both bullets that say it), so the session does not run the browser itself.
    - Keep every other rule of Step 2.5.
12. Run `node --test test/browser-usability-log.test.mjs test/browser-usability-profile.test.mjs test/bootstrap-project.test.mjs`.
13. Add the release note with `/changelog-entry` (`changelog.d/`).

The rendered copy `.claude/skills/skill-3-test/SKILL.md` of this repo is not changed here: a headless run cannot write `.claude/`, and the next bootstrap upgrade renders it from the template. The run report lists that under Open items.

## Tests

### Unit tests

`test/browser-usability-log.test.mjs` (imports `skills/browser-usability-test/scripts/log-summary.mjs`; made-up URLs and keys; a temp folder from `mkdtempSync`; a fake page: an `EventEmitter` with `url()`, and fake messages, requests and responses with the methods the handlers call):
- **Step tag.** `makeCollector({ isNoise: () => false, apiUrl: "http://api.test" })` on a fake page: emit a console error, `markStep(log, "save")`, emit a page error. The first entry has `step: "load"`, the second `step: "save"`. Fails without the step tag.
- **Async body keeps its step.** Emit a 500 response whose `text()` resolves only after `markStep(log, "later")`; after `settleLog(log)` the HTTP entry has `step` of the moment it came and the body text. Fails when the step is read after the `await`.
- **Pending reads.** A response whose `text()` never resolves: the HTTP entry exists at once with status and URL and `body: ""`; `settleLog(log, 50)` returns 1, after at least 40 ms and in less than 2000 ms. With no open read, `settleLog(log)` returns 0 at once (less than 500 ms). Fails when the entry is added only after the read.
- **Filters kept.** A `log` console message, an `ERR_ABORTED` failure and a 200 response add nothing; a noise entry goes to `log.noise`.
- **Throttle at once.** With `throttleRe: /\/auth\/refresh/`, a 429 response from `http://api.test/auth/refresh` whose `text()` never resolves is in `log.throttled` and in `log.http` right after the event, before any read ends. A 429 from another URL is in `log.http` only. Fails when the throttle is set after the body read.
- **Request count per step.** With `apiUrl: "http://api.test"`, two `GET http://api.test/v1/x` requests in step `load`, one in step `save`, and one request to `http://cdn.test/a.js` give `log.requests` = `{ load: { "GET /v1/x": 2 }, save: { "GET /v1/x": 1 } }`. Fails when `apiUrl` is not used.
- **Summary.** A log with 2 console errors, 1 warning, 1 page error, 1 failed request, 3 HTTP entries and 4 noise entries gives those counts, and duplicates per segment (`{ load: { "GET /v1/x": 2, "GET /v1/y": 1 } }` → one duplicate). A regression check of the moved function.
- **429 warning.** With a throttled entry, `summarizeLog()` writes the warning to stderr with no option, and nothing with `{ warn: false }` (a stub of `console.error`).
- **Redaction.** `redactLogText()` replaces `Bearer abc.def.ghi`, `eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sig`, `?token=abc&page=2` (keeps `page=2`), `?code=abc123`, `"password":"x"`, `"code":"123456"`, `"code":123456`, `"code":"4/0AeaYSHBxyz"`, `"code":"ab.CD12ef.gh"`, `"code":"AB12CD34"`, `"accessToken":"abc"`, `"clientSecret":"abc"`, a cut body that ends in `"password":"abcdef` (no closing quote) and `api_key=sk-test-0000000000000000`; it keeps `GET /v1/orders?status=paid`, `GET /v1/task-list`, `"code":"ORDER_NOT_FOUND"`, `"code":"errors.order.missing"`, `"code":123` (3 digits) and `"messageKey":"errors.order.missing"`. Fails when a secret stays or an error code or a normal path goes.
- **Deep redaction.** `redactDeep()` of a summary with `duplicates: [{ key: "GET /v1/x?token=abc" }]` and an HTTP `body` with `"password":"x"` has no `token=abc` and no `"x"` password, and the input object is unchanged (deep-equal to a copy taken before).
- **Count line.** `logLine()` of an empty summary gives all counts 0 and `0 HTTP ≥ 400`. With `unreadBodies: 2` the line ends with `, 2 bodies not read`. `logLine()` of a summary with `httpErrors` of status 404, 404, 500 and 429 and one `throttled` entry gives `4 HTTP ≥ 400 (2 × 404, 1 × 429, 1 × 500; 1 auth 429)` and names each other count. Fails when a count is missing.
- **Save.** `saveRunLog(dir, s, { script: "Seed Order", now: new Date(2026, 10, 30, 9, 5, 7) })` writes `log-seed-order-20261130-090507-<pid>-1.json`; its JSON has no `token=abc`. A second call with the same arguments writes `…-2.json`, and both files exist. A `dir` under a file (cannot be made) returns `null` and throws nothing.

`test/browser-usability-profile.test.mjs` (temp `QA_HOME`, made-up project `shop-flows`):
- `listFlows("shop-flows")` with no `flows/` folder gives `{ index: null, scripts: [] }`.
- A `flows/` folder with mode `000` gives `scripts: []` and an `error` code, and throws nothing (the test sets the mode back in `finally`; skipped when the process runs as root).
- With `flows/INDEX.md`, `flows/seed-order.mjs` (first line `// makes one paid order`), `flows/plain.mjs` (first line `import x from "y";`), `flows/notes.txt`, a folder `flows/old.mjs/`, a symlink `flows/linked.mjs` → `seed-order.mjs` and a broken symlink `flows/gone.mjs`: `index` is the INDEX.md path, and `scripts` has `linked.mjs` (`about: "makes one paid order"`), `plain.mjs` (`about: ""`) and `seed-order.mjs`, in that order. Fails when a non-`.mjs` file, a folder or the broken link shows, when the symlink is left out (an `lstatSync` check), or when the comment is not read.
- `profile.mjs resolve` (with `QA_PROJECT=shop-flows`, `needsAjv`, after `writeProfile("shop-flows")`) prints a `flows` key with the same content.

### End-to-end tests

None. The change has no HTTP API. The browser part needs a running app; the handlers are tested with a fake page above.

### Harness constraints

The unit tests cannot start Chromium. They cannot prove that `close()` in `lib.mjs` calls `settleLog()` and `saveRunLog()`, or that a headless pipeline lets the Sonnet subagent run `run.mjs` and that it runs at the session effort. The first pipeline browser test after the merge shows it: its `QA_DIR` has `log-*.json` files, its report has the "Console and network" part, and `node .claude/scripts/run-usage.mjs <run .log>` shows the subagent model. A refused command there uses the D6 fallback.

### AI output

None.

## Browser test

None — the change has no screen of its own: it changes the browser-test skill and a pipeline template. The first pipeline run with a Browser test section after the merge uses it; its report must show the "Console and network" part and the count lines.

## How to verify

```bash
node --test test/browser-usability-log.test.mjs
node --test test/browser-usability-profile.test.mjs
node --test test/bootstrap-project.test.mjs
grep -n "saveRunLog" skills/browser-usability-test/scripts/lib.mjs
grep -n "settleLog" skills/browser-usability-test/scripts/lib.mjs
grep -n "model: \"sonnet\"" skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md
grep -n "listFlows" skills/browser-usability-test/scripts/profile.mjs
node .claude/scripts/changelog-validate.mjs --base origin/main
npm test
```
