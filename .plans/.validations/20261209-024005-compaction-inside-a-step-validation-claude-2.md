**Validation round:** 2

## Plan validation: 20261209-024005-compaction-inside-a-step.md

**Verdict:** APPROVE WITH CHANGES

The round-1 fixes are in place and they agree with each other across Goal, Decisions, Contracts, Affected files, Breaking changes, Steps and Tests. These checks work against the code:
- `checkReport()` accepts the main-checkout report from a worktree cwd: `repoRunDirs()` adds the main checkout through `--git-common-dir` (run-report.mjs:708-721, 729-741).
- jq `@sh` builds a valid command inside the existing `jq -n` program (auto-pipeline.sh:314).
- `AUTO_PIPELINE_RUN_ENDED=1 claude -p …` is valid inside the `( cd "$1" && … )` subshell (auto-pipeline.sh:689).
- `RUNS_DIR` is at line 48, before the CONFIG block that `pipelineBash()` cuts (test:118-123), so the `${RUNS_DIR:-…}` fallback is necessary.
- The `usage()` range of `2,37p` (auto-pipeline.sh:111) becomes `2,39p`. The existing test at test/bootstrap-project.test.mjs:4704-4705 guards that range.

One step gives exact code that fails without any error message: the hook swallows the error, so the code is wrong even though the tests will catch it.

### Blocking issues

1. [Discrepancy / signature] Step 2 calls `addTimeline` with two arguments: `writeAtomic(file, addTimeline(readFileSync(file, 'utf8'), [line]))`. `addTimeline(text, add, now)` needs `now`, because it calls `clock(now)`, which calls `now.getHours()` (skills/bootstrap-project/templates/core/dot-claude/scripts/run-report.mjs:81-84, 122-129). The plan's own Wiring table names the full signature `addTimeline(text, add, now)` (plan line 91). If the code follows step 2 as written, every hook Timeline write throws a TypeError. The step's `try` swallows that error, so neither `compaction inside a step: …` line is ever written. The unit tests would fail, but the plan text tells the implementer to write broken code. The run CLI passes `now` explicitly (run-report.mjs:797). Fix: write `addTimeline(readFileSync(file, 'utf8'), [line], new Date())` in step 2.

### Non-blocking concerns

1. [Wiring / tests] Five existing tests load `write_run_settings` without `compact_window` and call it with no slug: test/bootstrap-project.test.mjs:171-172, 4143-4144, 4191-4192, 4245-4246 and 4303-4304. They pass only if `write_run_settings()` calls `compact_window` after the slug check. If the code runs `w="$(compact_window)"` first, the call exits 127 under `set -e`. Step 5 says "when `$4` is not empty and `compact_window` prints a number", which implies the right order but does not require it. Also, step 5 does not say how the on/off state gets into the single `jq -n` call. Suggestion: in step 5, write "test `$4` first; call `compact_window` only with a slug". Pass the state as one more `--arg` (for example `--arg hooks on|off`, placed before `--args`; auto-pipeline.sh:314 ends with `--args` and the positional rules) and use `+ (if $hooks == "on" then {hooks: …} else {} end)`.
2. [Tests / edge] The new chain test expects `WINDOW 200000` and the `compact_window` "unset → 200000" case expects the default. Both inherit `process.env` through `pipelineBash()` (test:122). A measurement run launched with `AUTO_PIPELINE_COMPACT_WINDOW=0`, or a run with `AUTO_PIPELINE_FRESH_SESSIONS=0`, passes that variable down to its `npm test`. Those tests then fail, and the run stops. The repo pins this kind of variable already, for example `{ AUTO_PIPELINE_FRESH_SESSIONS: '', ...env }` (test:4580) and `delete unset.AUTO_PIPELINE_FRESH_SESSIONS` (test:4587). Suggestion: every new test that depends on the default sets `AUTO_PIPELINE_COMPACT_WINDOW: ''` and `AUTO_PIPELINE_FRESH_SESSIONS: ''`, or deletes them.
3. [Discrepancy] Step 6 says "where the skill reads `--unattended`, it also reads `--report=<path>`". `skill-2-implement` has no place that parses `--unattended`. Step 0 (skill-2-implement/SKILL.md:11-15) reads only the plan path. `--unattended` appears only inline in Step 3 item 3 (line 36) and Step 4 item 4 (line 68). The round-1 decision log accepted C-N6 ("Step 0 parse of `--report`"), but the step text does not say Step 0. Suggestion: "Step 0: also take `--report=<path>` from `$ARGUMENTS`; without it, write no Step line."
4. [Unverified external fact] The plan gives the summary instructions only to `pre`. It assumes that the stdout of the `PreCompact` hook becomes the summary instructions. That is owner research (Context, plan line 30). This review cannot verify it, because it has no web access. Step 14 checks only that both Timeline lines appear, so it proves that `pre` ran, not that its text reached the summary. Suggestion: add a fixed marker sentence to the `pre` output (for example "Keep the Step lines of the run report."). In step 14, check that the compact summary in the transcript (`isCompactSummary`) holds the marker. If the marker is missing, the instructions belong elsewhere, and `post` still restores the context.
5. [Harness] Step 11 says that `test/compact-hooks.test.mjs` gets "its own `bootstrapRepo()` copy". The `write_run_settings` and `compact_window` cases of that file run "through `pipelineBash`", but `pipelineBash()` is not exported (test/bootstrap-project.test.mjs:117-123). Suggestion: step 11 also says "and its own `pipelineBash()` copy", as test/run-report.test.mjs:20-21 does for `bootstrapRepo`.
6. [Tests] No test reads the new usage lines. The `--help` test asserts only the `AUTO_PIPELINE_FRESH_SESSIONS` text and the last line (test:4700-4705). Also, no test asserts the changed "A pipeline run may use a project row" sentence of `AGENTS.md.tmpl` (AGENTS.md.tmpl:120). Suggestion: add one `--help` assertion for `AUTO_PIPELINE_COMPACT_WINDOW: unset = 200000` and one rendered-`AGENTS.md` assertion for "the compact-hooks row".
7. [Edge] `compact_window` does not define two cases:
   - Two off reasons at the same time, for example `AUTO_PIPELINE_FRESH_SESSIONS=0` together with `AUTO_PIPELINE_COMPACT_WINDOW=abc`. Which reason prints?
   - A very large whole number. `[ "$n" -lt 100000 ]` can give "integer expression expected" for a value above 2^63.

   Suggestion: `FRESH_SESSIONS=0` wins. Treat a value of more than 9 digits as "not a whole number", or cap it at 1000000.
8. [Contracts doc] contracts.md:63 says that after the last session "the script adds one compaction line". After this change the report also has `compaction window: …` and `compaction inside a step: …` lines. Suggestion: in step 9, make line 63 name only the end-of-run lines ("After the last session … one end-of-run compaction line"), so it does not contradict the new bullet.

### Edge cases the plan should address

- The run is launched with `AUTO_PIPELINE_COMPACT_WINDOW` or `AUTO_PIPELINE_FRESH_SESSIONS` in the environment, and its own `npm test` inherits it (non-blocking 2). Without pinned values, the default-case tests fail exactly in the measurement runs of #101.
- `write_run_settings` is called without a slug, from five existing tests and from the preflight at auto-pipeline.sh:1089. `compact_window` must not be called then (non-blocking 1).
- Two off reasons at the same time, and an out-of-range number (non-blocking 7).

### Checklist

- [ ] All referenced files, lines, sections and symbols exist as stated: all exist. The `addTimeline` call in step 2 does not match its signature (blocking 1). Step 6 names a parse spot that does not exist (non-blocking 3).
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done): `write_run_settings` callers are auto-pipeline.sh:865, 1007, 1089 and 1138, plus the tests. `--chat-rules` reads `.permissions.allow` only (auto-pipeline.sh:866). The dashboard chat takes only the allow rules (apps/dashboard/server.mjs:5649-5656), so the hooks never reach it. There is no dashboard or insights reader for `Step ` or `compaction` lines; `lastEvent` (server.mjs:543) only displays the last line.
- [x] Wiring & registration matches the code (declared, exported, imported, registered). The `pipelineBash` copy is a gap (non-blocking 5).
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope: not applicable (no HTTP API)
- [x] Restart after dashboard changes respected (no dashboard change)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected (see non-blocking 8)
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run: `Bash(node --test*)`, `Bash(grep *)` and `Bash(node .claude/scripts/changelog-validate.mjs*)` are in .claude/settings.json:25, 37 and 45, and no deny rule matches them.

```
Update the plan at .plans/20261209-024005-compaction-inside-a-step.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In step 2, pass the time to addTimeline: write `writeAtomic(file, addTimeline(readFileSync(file, 'utf8'), [line], new Date()))`. addTimeline(text, add, now) calls now.getHours(), so without it every hook Timeline write throws and the try swallows it (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/run-report.mjs:81-84, 122-129, 797).

SHOULD FIX:
1. In step 5, say that write_run_settings() tests $4 first and calls compact_window only with a slug (five tests load write_run_settings without compact_window and call it with no slug), and say how the on/off state enters the one jq -n call (for example `--arg hooks on|off` before `--args`, and `+ (if $hooks == "on" then {hooks: …} else {} end)`) (evidence: test/bootstrap-project.test.mjs:171, 4143, 4191, 4245, 4303; auto-pipeline.sh:314-326).
2. In Tests, require every new case that expects the default window to pin AUTO_PIPELINE_COMPACT_WINDOW and AUTO_PIPELINE_FRESH_SESSIONS to '' (or delete them), as the fresh_args tests do, so an inherited launch env cannot fail them (evidence: test/bootstrap-project.test.mjs:122, 4580, 4587).
3. In step 6, put the parse of --report=<path> in Step 0 of skill-2-implement (it has no place that parses --unattended today), and say "without --report, write no Step line" (evidence: skill-2-implement/SKILL.md:11-15, 36, 68).
4. Add a fixed marker sentence to the `pre` output and, in step 14, check that the compact summary of the first upgraded run holds it; the two Timeline lines prove only that the hooks ran, not that PreCompact stdout reached the summary (evidence: plan Context line 30, step 14).
5. In step 11, say that test/compact-hooks.test.mjs also gets its own pipelineBash() copy (it is not exported) (evidence: test/bootstrap-project.test.mjs:117-123).
6. Add a --help assertion for the new AUTO_PIPELINE_COMPACT_WINDOW usage line and a rendered AGENTS.md assertion for "the compact-hooks row" (evidence: test/bootstrap-project.test.mjs:4700-4705; templates/core/AGENTS.md.tmpl:120).
7. Define compact_window for two off reasons at once (AUTO_PIPELINE_FRESH_SESSIONS=0 wins) and for a very large number (more than 9 digits → "not a whole number", or cap it), so `[ -lt ]` never errors.
8. In step 9, change contracts.md line 63 so it names only the end-of-run compaction lines, next to the new bullet (evidence: skills/bootstrap-project/references/contracts.md:63).

ADD THESE EDGE CASES:
- A launch env that holds AUTO_PIPELINE_COMPACT_WINDOW or AUTO_PIPELINE_FRESH_SESSIONS, inherited by the run's own npm test.
- write_run_settings with no slug (the preflight, five existing tests): compact_window is not called.
- Two off reasons at the same time; an out-of-range window value.

Do not change anything the validation did not flag.
```
