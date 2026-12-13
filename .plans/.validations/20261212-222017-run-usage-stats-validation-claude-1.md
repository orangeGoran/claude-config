**Validation round:** 1

## Plan validation: 20261212-222017-run-usage-stats.md

**Verdict:** APPROVE WITH CHANGES

TLDR: the plan is mostly right. Its files, functions, ctx keys, the route pattern and the run-usage exports all exist as it says. One claim is wrong: the plan says an archived plan (in `done/`) has `p.run`, but the server always sets `run: null` for archived rows. So the 📊 Usage button never shows on a merged run, and that is the most common "finished run". The fix is small. The other findings are edge cases and test gaps.

### Blocking issues

- [Discrepancy / Edge case] Archived plans never have `p.run`, so the archived-branch button `if (p.hasPipeline && p.run) btn('📊 Usage', usage);` never shows. — `apps/dashboard/routes/project-runs.mjs:274` (`run: null, live: false, … archived: true`), against plan Context line 40 ("`pipelineRunInfo()` … gives `p.run` whenever the report exists, also for a plan in `done/`") and Step 4. `pipelineRunInfo()` is called only for `planFiles(proj)` (`routes/project-runs.mjs:192-199`), not for `doneFiles`. — After a "to PR" run is merged, the plan file is in `.plans/done/`, so the plan is archived. This is the main "after a plan run is completed" case of the Goal. The Browser test sibling "an archived plan in `done/` with a report (the button shows)" (plan line 162) would fail, and the unit/page tests do not catch it. — Fix: pick one and write it in the plan. (a) In the archived branch show the button for every pipeline plan (`if (p.hasPipeline) btn('📊 Usage', usage, null, moreWrap)`), and the route answers `(no run log)` when there is no log; or (b) add a cheap `hasReport: !!proj.hasPipeline && existsSync(path.join(proj.autoRunsDir, slug + '.md'))` field to the archived row in `routes/project-runs.mjs` (add the file to Affected files, Breaking changes and a test) and gate the button on it. Correct Context line 40. Add a page test that asserts the button in the `review`, `stuck` and archived branches.

### Non-blocking concerns

- [Edge case] No Launched line → `codexRunUsage()` gets `from = null`; the plan does not say what happens. — plan Step 2 (`from` = launched) and Step 1 (`runMin` null when the line is missing). — Say: when `launched` is null, use the first log timestamp, or skip the Codex scan and print `Codex: no launch time in the report`. Add a unit test.
- [Edge case, not verified] The first line of a Codex session file (`session_meta`) can be large (it can hold the base instructions). The plan reads only the first 64 KB and parses "the first line"; a longer first line fails `JSON.parse`, and the session is skipped silently (Codex total 0). — plan Step 2. I did not read `~/.codex/sessions` (outside the repo, holds prompt text). — Read up to the first newline (grow the buffer, or read more chunks up to a cap such as 1 MB), or fall back to a regex on `"originator":"codex_exec"`, `"cwd":"…"` and `"timestamp":"…"` in the first chunk. Add a unit test with a first line over 64 KB.
- [Edge case] The step marker is "the first line that holds `Use the <name> skill from this repository`". The `session_meta` line can also hold the repo's `AGENTS.md` text (user instructions). If a project's AGENTS.md quotes such a prompt, every session maps to that step. — plan Step 2. — Search only the user-message lines after the first line (or skip line 1).
- [Edge case] Worktree path match is a plain string compare. `auto-pipeline.sh` builds the path from `pwd` (`.claude/scripts/auto-pipeline.sh:55-57`, `:1613`), and Codex may write a resolved path into `session_meta.cwd` (for example `/private/var/...` for `/var/...`). — Compare `realpathSync` when the path still exists, or also accept the resolved form. A note in the docs is enough if you keep the plain compare.
- [Reference implementation] The Launched parse is written again by hand. `reportFields()` of `features/insights/ledger.mjs:58-71` already parses it (with a strict `/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/` check and `replace(' ', 'T')`) but is not exported. — Either export a small `launchedOf(reportText)` from `ledger.mjs` and reuse it, or name the copy as a deviation in Reference implementation.
- [Wiring] `features/insights/routes.mjs` has no `path` import today (`routes.mjs:1-20`). Step 3 uses `path.join(proj.autoRunsDir, …)`. — Say "import `path` from `node:path`" (as `features/launch/routes.mjs` does) or let `runStatsText({ autoRunsDir, slug })` build the paths.
- [Edge case] The pane polls. `page/js/shell/state-poll.js:118` calls `loadLog()` on each state tick while the pane is open, so `/api/run-usage` is called again and again. The cache makes this cheap, but the first parse of a big log (tens of MB) is synchronous and blocks the server event loop for that time. — Say so in the plan (accepted, as in `runRecord()`), and keep the cache check (two `statSync`) before any file read.
- [Edge case] The cache key does not include the Codex session files or the subagent transcripts. A Codex session that is written after the first view (for example a plan chat that runs Codex in the worktree) does not show until the log or report changes. — Acceptable for a finished run; name it in Notes or in the docs.
- [Edge case] A generic-flavor project: the route does not check `proj.hasPipeline`. `/api/report` does not either (`features/launch/routes.mjs:597-602`), so this mirrors it; the answer is `(no run log)`. — Fine; say so, or answer 400 `not a pipeline project` as `/api/launch` does (`features/launch/routes.mjs:604`).
- [Tests] The 500 branch (a thrown error in `runStatsText`) has no test. — Add one unit test where `runStatsText` gets a log path that is a folder (read throws) and the route test or a unit test checks the redacted 500 text.
- [Tests] The route test writes a Codex file into the shared test HOME. `/api/usage` reads the newest 5 files of the same folder (`routes/usage.mjs:36-49`). — Remove the `.codex` folder in a `finally`, as `features/chat/dashboard-chat.test.mjs:420` does.
- [Browser test] "a made-up Codex session file in its HOME" needs a throwaway HOME, but the given command has no `HOME=`. With the real HOME the test dashboard reads the owner's registry and real `~/.codex`. — Write the command as `DASH_PORT=<free port> HOME=<tmp home> DASH_NO_OPEN=1 DASH_WATCH_MS=0 node apps/dashboard/server.mjs` (DASH_PORT first, so the allow rule `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` of `RUN_EXTRA_ALLOW`, `.claude/scripts/auto-pipeline.sh:81`, matches), and check the project roots of its `/api/state` (rule "A test dashboard proves it is its own before it writes").
- [Hard rule: public repo] `shortPath()` (`.claude/scripts/run-usage.mjs:501`) cuts only the worktree prefix and turns the home folder into `~`. A Read of a file outside the worktree shows as `~/…` or an absolute path. The pane is local only, so no leak; but the plan's claim "repo-relative file paths" (plan line 58) is not fully true. Reword.
- [Estimates] "about twice the page code" for approach B (plan line 44) has no measurement. Non-material; mark it as an estimate.
- [Existing defect, sibling] `loadLog()` uses `/^(no report yet)$/` (`features/chat/log.js:107`): the parentheses are a group, so the real text `(no report yet)` does not match and is rendered as Markdown. The plan's new `/^\(no /` check is right; fix the `report` check in the same change (consistency sweep) or report it.

### Edge cases the plan should address

- Archived (merged) run: the button must show — see blocking item.
- Report with no Launched line: Codex window and `runMin`.
- Codex `session_meta` first line longer than 64 KB.
- Codex session with no `token_count` event (killed early): count 0 or skip; say which and test it.
- A resumed run whose log has two runs of Codex sessions: window from the first Launched covers both (fine), but say so.
- Worktree path in `session_meta.cwd` in a resolved form (`/private/...`).
- A log that is being written (state `stuck` with a still-running child): the cache follows the stamp; fine, but the parse is synchronous on each change.

### Checklist

- [ ] All referenced files, lines, sections and symbols exist as stated (all exist; the `p.run` for archived plans claim is wrong, `routes/project-runs.mjs:274`)
- [x] Reference implementation mirrored, deviations justified (Launched parse copy not named)
- [x] Breaking changes for changed symbols listed (consumer search done: `INSIGHTS_NEEDS` only in `features/index.mjs:11,32`; no test asserts the `📋 Report` button order)
- [x] Wiring & registration matches the code (`text`, `safeName`, `redact`, `json` are CTX keys, `server.mjs:504-513`; `getProj`/`slug` are handler args, `server.mjs:681-690`; the `insights` entry exists)
- [x] Scope stays inside the goal; no open decision is taken silently (`docs/roadmap.md:56-58` lists none at repo level)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (local dashboard, no auth; 400 cases covered; 500 not covered)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected (wording of "repo-relative" path claim)
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected (`## Insights run log` exists at `docs/plans-dashboard.md:1002`)
- [x] Contracts respected (no contract source yet)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` at `.claude/settings.json:38` and in `RUN_EXTRA_ALLOW`; `Bash(grep *)` at `.claude/settings.json:25`; `Bash(node .claude/scripts/run-usage.mjs *)` at `.claude/settings.json:33`; no deny rule matches; the test files are in the `npm test` globs, `package.json:9`)

```
Update the plan at .plans/20261212-222017-run-usage-stats.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Archived plans always have run: null, so the archived-branch button `if (p.hasPipeline && p.run)` never shows. Correct Context line 40, and either show the button for every archived pipeline plan (the route answers "(no run log)" when there is none) or add a hasReport field to the archived row in apps/dashboard/routes/project-runs.mjs (then add that file to Affected files, Breaking changes and a test). Add a page test that asserts the 📊 Usage button in the review, stuck and archived branches. (evidence: apps/dashboard/routes/project-runs.mjs:274, :192-199)

SHOULD FIX:
1. Say what codexRunUsage does when the report has no Launched line (use the first log timestamp, or skip Codex with a clear line) and add a unit test. (evidence: plan Step 2)
2. Do not rely on a 64 KB read for the session_meta line: read to the first newline with a cap, or fall back to a regex on originator/cwd/timestamp; add a test with a first line over 64 KB. (evidence: plan Step 2)
3. Search the step prompt only in lines after line 1, so an AGENTS.md text inside session_meta cannot set the step. (evidence: plan Step 2)
4. Reuse the Launched parse of ledger.mjs (export a small helper) or name the copy as a deviation. (evidence: apps/dashboard/features/insights/ledger.mjs:58-71)
5. Name the `path` import for features/insights/routes.mjs, or build the file paths inside runStatsText. (evidence: apps/dashboard/features/insights/routes.mjs:1-20)
6. Add a test for the 500 answer (redacted log line, fixed text). (evidence: plan Step 3)
7. In the route test remove the test HOME's .codex folder in a finally. (evidence: apps/dashboard/features/chat/dashboard-chat.test.mjs:420, apps/dashboard/routes/usage.mjs:36-49)
8. In the Browser test, give the full command with a throwaway HOME and DASH_PORT first: DASH_PORT=<free port> HOME=<tmp home> DASH_NO_OPEN=1 DASH_WATCH_MS=0 node apps/dashboard/server.mjs, and check its /api/state project roots before use. (evidence: .claude/scripts/auto-pipeline.sh:81)
9. Reword "repo-relative file paths": shortPath only cuts the worktree prefix and the home folder. (evidence: .claude/scripts/run-usage.mjs:501)
10. Fix the sibling regex /^(no report yet)$/ in loadLog() in the same change, or list it as a found defect. (evidence: apps/dashboard/features/chat/log.js:107)
11. Say that the first parse of a big log is synchronous and is accepted (as runRecord), and that the cache does not follow new Codex files. (evidence: apps/dashboard/page/js/shell/state-poll.js:118)

ADD THESE EDGE CASES:
- Merged (archived) run shows the button.
- Report without a Launched line.
- Codex session_meta line longer than 64 KB.
- Codex session with no token_count event.
- session_meta.cwd in a resolved form (/private/...).

Do not change anything the validation did not flag.
```
