**Validation round:** 3

## Plan validation: 20261130-190821-browser-test-flow-library-sonnet-logs.md

**Verdict:** APPROVE WITH CHANGES

The round-2 fixes all reached the plan and match the code. One test gap stays: the moved collector code that guards against login loops (the 429 throttle path) and the per-step API count has no test. A few other points are unclear (the `.mjs` in the log file name, the `QA_DIR` rule against section 8, a redaction pattern that is too wide).

Round-2 fixes checked against the code:
- `makeCollector({ isNoise, apiUrl, throttleRe })`: the handlers it moves exist as stated (`lib.mjs:112-155`). `isNoise` (`lib.mjs:78`) and `throttleRe` (`lib.mjs:81`) are defined before `collectLog` (`lib.mjs:112`), so `export const collectLog = makeCollector({ isNoise, apiUrl: API_URL, throttleRe })` at the same place has no TDZ problem. `launch()` calls `collectLog(page)` at call time (`lib.mjs:285`), so the change from a function declaration to a const is safe.
- Fake-page tests are possible: the handlers call only `msg.type()/text()` (`lib.mjs:114-116`), `err.message` (`:121`), `req.failure()/method()/url()` (`:126-133`), `res.status()/request().method()/url()/text()` (`:138-146`) and `page.url()`/`page.on`. An `EventEmitter` with `url()` covers all of them.
- The "Pending reads" test fails against today's shape: the async handler pushes only after `await res.text()` (`lib.mjs:146-152`), so the entry is not there just after the emit. The "Async body keeps its step" test fails when `step` is read after the await. The "Step tag" test fails without the field. Good.
- `step()` calls `markStep` (`lib.mjs:660`); an imported binding works the same.
- `close()` (`lib.mjs:308-316`): the storageState → token → `browser.close()` order is as the plan says. The 429 path in `launch()` (`lib.mjs:289-294`) closes the browser and throws before `close()` exists, so the "no log" rule is correct.
- `smoke.mjs:66` and `patterns.md:52` call `summarizeLog(log)` before `close()`. `close()` uses `{ warn: false }`, so the 429 warning prints once. Good.
- `run.mjs:28` replaces `argv[1]` with the real script path, so `basename(process.argv[1])` names the flow file (the symlink target for a link). For `api.mjs`/`smoke.mjs` it is their own name.
- `profile.mjs`: `statSync` is not imported today (`profile.mjs:16-24`); step 4 adds it. `projectDir` (`:88`) is module-private but in scope for `flowsDir`. `STORE` comes from `QA_HOME` at import (`:34-36`); the test file sets `QA_HOME` before the import (`test/browser-usability-profile.test.mjs:16-18`). `writeProfile` and `needsAjv` exist (`:55`, `:58`). `resolve` with only `repos` is schema-valid (the `set-evidence` test at `:79-88` writes the same shape). `shop-flows` does not clash with other names.
- `run.mjs:22-26`: the allowed root is `~/.claude/browser-usability-test` (plus tmp folders), and it checks `realpathSync`. The D1 and step-8 rules for symlinks and `QA_HOME` are correct.
- The `listFlows` expected order (`linked.mjs`, `plain.mjs`, `seed-order.mjs`) is correct after the folder and the broken link are filtered out.
- D5 quote: `.claude/skills/skill-auto-pipeline/SKILL.md:32` and the template `:37`. The D6 quote: `.claude/skills/skill-4-verify/SKILL.md:76`, `.claude/skills/test-review/SKILL.md:14`.
- Consumers of the moved names: only `smoke.mjs`, `patterns.md`, `lib.mjs`, and the docs `SKILL.md`, `README.md`, `references/profile.md` (repo-wide grep). These are covered.
- `npm test` globs `test/*.test.mjs` (`package.json:8`), so the new test file runs.

### Blocking issues
- [Tests for logic changes] The collector moves into `makeCollector()` with two arguments that no test uses: `throttleRe` and `apiUrl`. Code that is wired wrong (the 429 never goes to `log.throttled`, or `log.requests` is not counted per segment) passes every listed test. The "Filters kept" case covers only console type, `ERR_ABORTED`, a 200 response and noise. The "Summary" case builds `log.requests` by hand. — `lib.mjs:131-136` (request count per segment), `lib.mjs:150-151` (throttle), `lib.mjs:289-294` and `:345` (`launch()`/`waitForSession()` stop on `log.throttled`; this is the guard against a login loop that locks the account, see `SKILL.md:80`) — why: a regression in moved code that guards the account lock is not caught, and the plan says "same filters ... API requests counted per segment" without proof. — fix: (a) add a fake-page case with `throttleRe: /\/auth\//`: a 429 on `http://api.test/auth/refresh` whose `text()` never resolves goes into `log.throttled` and `log.http` just after the emit (before any settle), and a 429 on another URL goes only into `log.http`. (b) add a case with `apiUrl: "http://api.test"`: `request` events for `http://api.test/v1/x` twice in segment `load`, `markStep(log, "save")`, once in `save`, and one request to `http://cdn.test/a.js` give `log.requests` = `{ load: { "GET /v1/x": 2 }, save: { "GET /v1/x": 1 } }`. In step 1, also say that the throttle and noise sort happens when the response comes, not after the body read.

### Non-blocking concerns
- [Discrepancy] Step 3 passes `basename(process.argv[1] ?? "")`, which is `seed-order.mjs`, but step 1 says `<script>` is the name "without `.mjs`" and does not say which function strips it. The Save test passes `"seed-order"`, so no test catches `log-seed-order.mjs-….json`. — plan step 1 / step 3; `run.mjs:28` — suggestion: in step 3 use `basename(process.argv[1] ?? "", ".mjs")`. In `saveRunLog()`, replace characters outside `[a-z0-9-_]` with `-`, the same as `screenshot()` does (`lib.mjs:403`). Add a test that `script: "x y.mjs"` or `undefined` gives a safe name (`run` for an empty name).
- [Edge case / redaction] The `sk-…` pattern is not anchored. Without a word boundary and a minimum length, it also redacts ordinary URL parts such as `/v1/task-list` or `/desk-items` ("sk-list"), which removes evidence. — plan step 1 redaction list — suggestion: specify `\bsk-[A-Za-z0-9_-]{8,}` (the same for `ghp_` and `github_pat_`), and add `GET /v1/task-list` to the "keeps" list of the Redaction test.
- [Contradiction] Step 8 says "use a new `QA_DIR` per run, so old logs do not mix in". Section 8 of the skill needs the same `QA_DIR` for a recheck (`SKILL.md:147`, `:150`), and step 11 gives round 2 "the `QA_DIR` of the round before". The default `QA_DIR` is also shared across runs (`lib.mjs:43-45`). — suggestion: write "read the log file whose path `close()` printed for that script; a recheck in the same `QA_DIR` (section 8, round 2 on) reads only its new `log-*.json` files". Drop the "new QA_DIR per run" sentence, or limit it to a new test run.
- [Template / step 11] Item 4 of Step 2.5 still says "retest that screen" (template `SKILL.md:139`, `:142`). With the new block the session fixes and the next subagent round retests. Without a change to item 4, the session may click in the browser itself, which removes the Sonnet saving. — suggestion: in step 11, also change item 4's "retest that screen" to "the next round (item 5) retests that screen".
- [Tests] The Count line test uses "the summary above", but the Summary case does not give the HTTP statuses that the expected `2 × 404, 1 × 500` needs, or a throttled entry for a non-zero auth 429 count. — plan Tests, "Summary" and "Count line" — suggestion: fix the Summary fixture to `http` statuses 404, 404, 500 and one throttled 429 entry (also in `http`), and expect `1 auth 429`.
- [Tests / flakiness] "`settleLog(log, 50)` returns 1 in about 50 ms": the suite runs under load (recent commits 168b54d, 3c1f748). — suggestion: assert `=== 1` and `elapsed >= 40 && elapsed < 1000`. In step 1, say that `settleLog` clears its timer, so a settle that ends early does not hold the process for 2 s.
- [Edge case] `close()` "does nothing when it is called a second time". A second call while the first one is still waiting returns at once, before the browser is closed. — suggestion: keep the first call's promise and return it (`closing ??= (async () => …)()`).
- [Consistency] The template example path is `/Users/ana/.claude/...` (template `SKILL.md:111`), and the brief in step 11 writes `/Users/<you>/...`. — suggestion: use one form in the same file.
- [Redaction scope] Only the new `log-*.json` is redacted. `smoke.mjs:66-67` and `patterns.md:52-53` still save the raw `summarizeLog()` (bodies, URLs with query tokens) into `QA_DIR` JSON files. This is not a regression, but the Hard rules line "The saved log is redacted" can be read as all of them. — suggestion: write "the `log-*.json` file is redacted", or apply `redactDeep` in those two places as well (that would be a scope increase; owner's call).

### Edge cases the plan should address
- A 429 on the throttle pattern whose body read stalls: `launch()` must still stop at once (see the blocking item).
- A flow file name with spaces or dots, or no `argv[1]`: the log file name must stay safe and predictable.
- Round 2 in the same `QA_DIR`: the round-1 `log-*.json` files are still there; the subagent must read only the files of its own scripts.
- `close()` called twice at the same time (a `finally` plus an error handler).
- A URL path with `sk-` inside a word (`/task-list`): it must not be redacted.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no HTTP endpoint; N/A)
- [x] Restart after dashboard changes respected (no `apps/dashboard/` file)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (throttle and request-count paths of the moved collector are not tested)
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail

Not verified (outside this review's limits): that the Agent tool's `model: "sonnet"` subagent runs at the session effort and gets the run's Bash permissions in a headless pipeline. The plan's Harness constraints name the first pipeline run as the proof, and D6 gives the fallback.

```
Update the plan at .plans/20261130-190821-browser-test-flow-library-sonnet-logs.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Add two fake-page cases to test/browser-usability-log.test.mjs for the moved collector arguments: (a) throttleRe /\/auth\// — a 429 on http://api.test/auth/refresh whose text() never resolves is in log.throttled and log.http right after the emit, and a 429 on another URL is only in log.http; (b) apiUrl "http://api.test" — request events for /v1/x twice in "load", markStep "save", once in "save", plus one request to http://cdn.test/a.js give log.requests = { load: { "GET /v1/x": 2 }, save: { "GET /v1/x": 1 } }. In step 1, state that the throttle and noise sort happens when the response comes, not after the body read. (evidence: skills/browser-usability-test/scripts/lib.mjs:131-136, :150-151, :289-294, :345)

SHOULD FIX:
1. In step 3 pass basename(process.argv[1] ?? "", ".mjs"); in saveRunLog() replace characters outside [a-z0-9-_] with "-" and use "run" for an empty name; add a test for that. (evidence: run.mjs:28, lib.mjs:403)
2. Anchor the key patterns in redactLogText(): \bsk-[A-Za-z0-9_-]{8,} (the same for ghp_ and github_pat_); add "GET /v1/task-list" to the kept list of the Redaction test. (evidence: plan step 1)
3. Replace "use a new QA_DIR per run" in step 8 with "read the log file whose path close() printed; a recheck in the same QA_DIR (section 8, round 2 on) reads only its new log-*.json files". (evidence: SKILL.md:147, :150; lib.mjs:43-45; plan step 11)
4. In step 11, also change item 4's "retest that screen" so that the next round's subagent retests (item 5). (evidence: template skill-3-test/SKILL.md:139, :142)
5. Give the Summary fixture HTTP statuses 404, 404, 500 and one throttled 429 entry, and make the Count line test expect "2 × 404, 1 × 500" and "1 auth 429". (evidence: plan Tests)
6. In the Pending reads test assert settleLog(...) === 1 and 40 <= elapsed < 1000 ms; in step 1 say that settleLog clears its timer. (evidence: package.json:8 test timeout; recent commits about load)
7. Make a second close() call return the first call's promise, not resolve at once. (evidence: lib.mjs:308-316)
8. Use the same home-path example form in the step-11 brief as the template already uses (/Users/ana/...). (evidence: template skill-3-test/SKILL.md:111)
9. In Hard rules write "the log-*.json file is redacted" (smoke.mjs and patterns.md still save the raw summary). (evidence: smoke.mjs:66-67, patterns.md:52-53)

ADD THESE EDGE CASES:
- A 429 on the throttle pattern with a stalled body read still stops launch() at once.
- A flow file name with spaces or dots, or no argv[1]: a safe log file name.
- Round 2 in the same QA_DIR reads only its own new log files.
- close() called twice at the same time.
- A URL path with "sk-" inside a word is not redacted.

Do not change anything the validation did not flag.
```
