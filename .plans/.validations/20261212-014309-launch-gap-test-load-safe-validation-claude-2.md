**Validation round:** 2

## Plan validation: 20261212-014309-launch-gap-test-load-safe.md

**Verdict:** APPROVE WITH CHANGES

TLDR: The round-1 edits are correct against the code. Every `startOf()` prefix matches the real launcher arguments, every assert reads a start that its own wait already proved is there (no TypeError), and NaN fails cleanly. Nothing blocks. Four small points remain: a wrong reason for the 3 s gap in q-gap-timer, a parse detail in `startsOf()`, a name that hides an import, and a load case where q-gap-timer passes without using the gap timer.

### Blocking issues

None.

### Checks of the round-1 edits (verified)

- **Resume args.** `/api/resume` calls `runLauncher(proj, ['--resume', b.slug, resumeFlag(proj, b.slug, b.mode)], [b.slug])` (`features/launch/routes.mjs:623`). The test posts no mode and `MODES` has no `default` (`watcher-helpers.mjs:107-110`), so `modeFlag()` falls back to `modes[0]` (`routes.mjs:90-93`). `"$*"` is `--resume r --stop-at-verify`, and `startOf(root, '--resume r')` matches it with `startsWith`. The current test already uses this prefix (`watcher-launch-queue.test.mjs:94`).
- **Queue start args.** `launchPipeline()` passes `[flag, fast?, 'g1.md']` (`routes.mjs:112`). `fastLaunchOf()` reads the script for a `--fast)` case (`fast-lane/fast-lane.mjs:53-62`), and `PIPE_SCRIPT` has none, so the line is `--to-pr g1.md`. The current deep-equal asserts confirm this (`watcher-launch-queue.test.mjs:85,118`). `startQueue()` starts one plan per check (`routes.mjs:440-481`), so g1 and g2 each get their own launcher call and their own line.
- **launch-last.json path and HOME.** `LAST_FILE = path.join(ctx.CENTRAL, 'launch-last.json')` (`routes.mjs:40`). `CENTRAL = path.join(HOME, '.claude', 'pipeline-dashboard')` with `HOME = os.homedir()` (`server.mjs:61-63`). `envFor()` sets `HOME: h` (`watcher-helpers.mjs:119`). `ENV` spreads `process.env` (`server.mjs:214-215`), and `runLauncher()` spawns with `ctx.ENV` (`routes.mjs:67`). So the shell `$HOME/.claude/pipeline-dashboard/launch-last.json` is the server's file.
- **Order of write and spawn.** Queue path: `noteStart()` and then `launchPipeline()` (`routes.mjs:471-472`). Resume: `noteStart()` and then `runLauncher()` (`routes.mjs:622-623`). `writeJsonFile()` writes a temp file and renames it (`server.mjs:371-376`), so `tr` never reads half a file. The file is pretty-printed (`JSON.stringify(o, null, 2)`), and `tr -d ' \n'` gives `{"at":<n>}`.
- **Shell text in the JS template.** The proposed line has no `${`, so the template does not interpolate it. Writing `\\n` gives the shell `\n`, and both `tr` and `printf` read that as a newline. This mirrors `RUNNING_SCRIPT` (`watcher-helpers.mjs:535-536`). `PIPE_SCRIPT` exits on `--describe` before the new line (`watcher-helpers.mjs:111`).
- **No TypeError on undefined.** Each `startOf()` in an assert has its own wait before it: g1 (first wait), g2 (`gapWait` done), r (resume wait), n (`gapWait` done), a1 and a2 (`until`). `until`/`settle` return only on a truthy value (`watcher-helpers.mjs:154-183`). If the first word cannot be parsed, `at` is NaN. Then `NaN !== x` is true and `NaN - x >= 3000` is false, so the gap assert fails with its own message.
- **The `at !==` assert is right where it can trip.** For g1, g2 can start before g1's launcher runs `tr`, because both are queued together. For r, n starts at least 3 s later. g2 is safe because the test sleeps 3200 ms after g2's line before the resume. a1 is safe because a2 is queued only after a1's line exists. When `at !==` passes, `args.log` order is also correct: g1's `echo` runs before its `tr`, and its `tr` ran before g2's `noteStart()`. So the kept positional deep-equal of `argsOf(root)` cannot flake by itself.
- **Null reason.** `queuedLaunch()` gives `lastGate && !lastGate.open ? lastGate.reason : null` (`routes.mjs:509-516`). Right after the ▶ Launch check started g1, `lastGate.open` is true, so g2 shows `reason: null`. Accepting null is needed. The gap text is `next start in ${Math.ceil(...)} s` (`core/launch-gate.mjs:29`), and `/^next start in \d+ s$/` matches it.
- **q-gap-timer still proves its name on a calm machine.** With `DASH_TEST_TICK=1` there is no queue timer (`watcher-helpers.mjs:122-123`), and the test asks for no ticks. Only the ▶ Launch check of a2 and the gap timer `setTimeout(queueTick, rest + 100)` (`routes.mjs:428-430`, no TEST_TICK guard) can start a2. If the gap timer breaks, a2 never starts and the 30 s `until` fails. With a 3 s gap, a calm run waits about 3.1 s.
- **Revert check.** The line `if (now - last < gapMs) return …` exists at `core/launch-gate.mjs:29`. Without it, both tests fail on the server-time asserts (in q-gap, possibly on `at !==` first). Either way they fail.
- **How to verify.** `node --test*` is allowed (`.claude/settings.json:41`). `node scripts/test-cost.mjs*` is allowed (`.claude/settings.json:53`, and `RUN_EXTRA_ALLOW` in `.claude/scripts/auto-pipeline.sh:80`). `--busy 24` is in range 1–64 (`scripts/test-cost.mjs:219`). I could not read `settings.local.json` or the owner's user settings. No command depends on them.

### Non-blocking concerns

- [Discrepancy] Decision 2 and step 4 say the q-gap-timer gap goes to 3000 ms "so a launcher has 3 s to read its own start time". That cannot be the reason. a2 is queued only after a1's `starts.log` line exists, and nothing starts after a2, so neither launcher can read a later start. The real benefit of 3000 ms is different. Under load, the a1 wait plus the a2 POST can take more than 1.5 s. Then the ▶ Launch check of a2 finds the gate open and starts a2 at once, and the gap timer is never used. — `watcher-launch-queue.test.mjs:112-116`, `routes.mjs:425-431` — Rewrite the reason: "a 3 s gap gives the test 3 s to queue a2 while the gap holds, so the gap timer (not the ▶ Launch check) starts a2".
- [Edge case / flake] q-gap-timer can pass under heavy load without using the gap timer. This happens when a2 is queued after the gap ended (see the point above). The test does not give a false result for a broken timer on a calm machine, but under load it proves less. — `routes.mjs:428-431` — Name this in Harness constraints. No assert can detect it without a race.
- [Robustness] The `startsOf()` parse is not specified exactly. If `tr` gives an empty word (missing file), the line starts with a space. Code like `argsOf()`, which uses `.trim().split('\n')` (`watcher-helpers.mjs:226`), strips that space. The first word then becomes `--to-pr` and the args become `g1.md`, so `startOf()` never matches and the wait times out after 60 s. The plan promises a NaN fail instead. — Plan step 1 — Say: split each line at its first space with `indexOf(' ')`, and do not trim the start of a line (filter only empty lines). Put `JSON.parse` in a try/catch, and treat a parsed value that is not an object as NaN.
- [Naming] Step 2 names a local `const seen`. The test file imports `seen` from `watcher-helpers.mjs` (`watcher-launch-queue.test.mjs:2`). Shadowing is legal JS, but it confuses the reader. — Use `seenG2` (step 3 already uses `seenN`).
- [Precision] Step 2 says "Change the first-start wait … to `startOf(root, '--to-pr g1.md')`" but does not say to keep `settle(…, 'the first start', WAIT_MS, p2)` on port p2. A wait without p2 would ask for ticks from the main server. — Say "keep the `settle(…, WAIT_MS, p2)` call, change only its check".

### Edge cases the plan should address

- The q-gap-timer ▶ Launch of a2 comes after the gap ended (load). The test passes through the ▶ Launch check, not the gap timer. Document it.
- A missing or empty `launch-last.json` word must give NaN and a clear assert. It must not give a 60 s time-out from a trimmed line.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done; only local helpers are added)
- [x] Wiring & registration matches the code (no new wiring)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (n/a: no endpoint change)
- [x] Restart after dashboard changes respected (test file only)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run

```
Update the plan at .plans/20261212-014309-launch-gap-test-load-safe.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In Decision 2 and step 4, replace the reason for the 3000 ms q-gap-timer gap. a2 is queued only after a1's start line exists, so no launcher there can read a later start. The real reason: a 3 s gap gives the test time to queue a2 while the gap still holds, so the gap timer (routes.mjs:428-430), not the ▶ Launch check, starts a2. (evidence: apps/dashboard/features/watcher/watcher-launch-queue.test.mjs:112-116, apps/dashboard/features/launch/routes.mjs:425-431)
2. In step 1, specify the startsOf() parse: split each line at its first space (indexOf(' ')); do not trim the start of a line (filter empty lines only); JSON.parse in a try/catch; a value that is not an object, or no numeric `at`, gives NaN. Else a missing launch-last.json gives a 60 s time-out instead of the NaN assert. (evidence: apps/dashboard/features/watcher/watcher-helpers.mjs:226 trims the whole file)
3. In step 2, rename the local `seen` to `seenG2`: the test file imports `seen` from watcher-helpers.mjs. (evidence: apps/dashboard/features/watcher/watcher-launch-queue.test.mjs:2)
4. In step 2, say to keep `settle(…, 'the first start', WAIT_MS, p2)` and change only its check. (evidence: apps/dashboard/features/watcher/watcher-launch-queue.test.mjs:80)

ADD THESE EDGE CASES:
- Harness constraints: under heavy load the ▶ Launch of a2 can come after the gap ended; q-gap-timer then passes through the ▶ Launch check, not the gap timer. It proves the timer only when a2 is queued inside the gap (always on a calm machine).

Do not change anything the validation did not flag.
```
