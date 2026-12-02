**Validation round:** 2

## Plan validation: 20261130-190821-browser-test-flow-library-sonnet-logs.md

**Verdict:** APPROVE WITH CHANGES

Every round-1 fix is in the plan and is correct (C1/C2 Step 12, C3 `saveRunLog` with its own name, C4 `needsAjv`, X3 step tag, X5/X6 `wx` with tests, N1 `warn` option and stderr). Every file, section and symbol the plan names exists as stated. One gap in the new redaction design leaves a secret in the saved file. The other findings are small.

### Blocking issues

- [Public repo / secrets: redaction gap] `saveRunLog()` redacts only `text`, `url` and `body` (plan step 1, line 100), but the summary also holds request URLs in `duplicates[].key`. — `lib.mjs:133` builds the key as `` `${req.method()} ${req.url().replace(API_URL, "")}` `` (the path **with its query string**), and `summarizeLog()` copies it into `duplicates` (`lib.mjs:184-190`). — A request made twice with `?token=…`, `?code=…` (an OAuth or 2FA callback) or `?api_key=…` goes into `log-*.json` unredacted, and the report copies from that file. That is the leak X1 was meant to close. — Fix: in `saveRunLog()`, pass every string value of the summary through `redactLogText()` (a deep copy). Or at least add `duplicates[].key`. Add a test: a summary whose `duplicates` has `GET /v1/x?token=sk-test-0000` gives a file without `sk-test-0000`.

### Non-blocking concerns

- [Redaction over-matches] Field names that *contain* `code` or `key` (step 1, line 98) also match `"code":"ORDER_NOT_FOUND"`, `errorCode`, `statusCode`, `country_code`, `"messageKey":"errors.x"`, and `idempotencyKey`. — `lib.mjs:146` keeps 300 chars of each 4xx/5xx body, and the error code in that body is often the evidence of a finding. — Suggestion: match `code` only as an exact name (`code`, `otp`, `twoFactor`), or only when its value is 4–8 digits, or only in a query string. Add a test that `{"code":"VALIDATION_ERROR"}` stays. Also add a test with a number value (`"password":123456`, `"code":123456`): the plan's only JSON case is a string.
- [Redaction must not change the caller's objects] Step 1 does not say whether `saveRunLog()` redacts a copy or changes the summary in place. The summary entries are the same objects as the `log` entries (`lib.mjs:197-202` filters `log.console` and returns `log.pageErrors`, `log.failed` and `log.http` by reference). A redaction in place would change the `log` that a script still holds after `close()`. — Suggestion: say "a deep copy". Add a test that the input summary is unchanged after the call.
- [Test that would fail without the feature: the step tag] The `summarizeLog()` test "each entry with its `step`" (line 125) passes with or without step 3, because `summarizeLog()` only passes entries through. The step tag and the "read `log.segment` before the first `await`" rule (step 3; `lib.mjs:137-153`) have no test. Harness constraints (line 143) say that Chromium is the reason. But `collectLog()` needs only `page.on` and `res.text()`. — Suggestion: move `collectLog()` into `log-summary.mjs` with its profile values as arguments (`apiUrl`, `isNoise`, `throttleRe`), and test it with a fake page (an `EventEmitter`) and a fake response whose `text()` resolves only after a `markStep` call. That test fails when the step is read after the `await`. If the plan keeps the current design, change line 125 so that it does not claim to test the step.
- [Missing import] Step 5 uses `statSync`, but `profile.mjs:16-24` does not import it. — Add "add `statSync` to the `node:fs` import" to step 5.
- [Symlink rule vs `run.mjs`] Step 5 lists a symlink to a file. But `run.mjs:21-26` resolves the real path and refuses a target outside the temp folders and `~/.claude/browser-usability-test`. A symlink in `flows/` that points into a repo is listed, but it cannot run in place. — Suggestion: say so in step 9 or step 11 ("a symlink must point inside the store"), and add a symlink-to-file case (and a broken symlink, which is left out) to the `listFlows()` test. Without the symlink case, the test still passes when an implementation uses `lstatSync`.
- [Test project name collision] The new cases use the project `shop`, but `test/browser-usability-profile.test.mjs:80` already writes `shop/project.json` (the set-evidence test). The "no `flows/` folder" case then depends on the test order. — Suggestion: use a new name (for example `shop-flows`), and let the `resolve` case write its own profile with `writeProfile()`. Also add `listFlows` to the import at line 18.
- [logLine: two kinds of 429] `summary.throttled` holds only the 429 answers on `auth.throttlePattern` (`lib.mjs:150-151`), and those entries are also in `httpErrors` (`lib.mjs:152`). The example line shows `(2 × 404, 1 × 500), 0 × 429`, so an auth 429 shows as `1 × 429` in the group and as `1 × 429` again at the end. Another 429 shows only in the group. — Suggestion: write the last part as `<n> auth 429`, and test a log with one auth 429.
- [saveRunLog details] The plan does not say whether the time in the name is local time or UTC, the first `<k>`, or a limit to the `EEXIST` loop. — Suggestion: local time like the plan file names, `k` from 1, stop after 1000 tries and return `null`.
- [Early 429 exit has no log] `launch()` closes the browser itself and throws on an auth 429 (`lib.mjs:289-293`), without `close()`. So the case the log helps most with gets "no log". — Suggestion: call `saveRunLog()` there too, or name this case in the step 9 "no log" rule.
- [Subagent brief, Step 12] The brief (line 113) does not name three things the subagent needs: (a) the URLs of the old code (`@@APP_URL@@`) and of the new code that the session started in item 2; (b) the `notes.md` path of item 1 (the answer table says "The profile notes"; template `skill-3-test/SKILL.md:119-120`); (c) how to start the skill (the `browser-usability-test` skill, or its `SKILL.md` by full path). Also, it does not say that the Agent call runs in the foreground. A background helper falls under the wait rules of `skill-auto-pipeline/SKILL.md:34-38`. — Suggestion: add these four points to the brief text.
- [Not verified] The claim "Sonnet … at the session effort" (Goal 2, line 21). The Agent tool takes a `model` value. This review cannot prove that a subagent takes the effort of the session. That would be proven by the run log of the first pipeline run (`node .claude/scripts/run-usage.mjs <run .log>`). Also not verified: that a subagent in a headless run can start the `browser-usability-test` skill.
- [README row] `README.md:51` still documents `collectLog` / `summarizeLog(log)`. Step 11 adds a new row but does not update this one (the `opts` argument, the `step` field, `close()` saving the log). — Suggestion: update line 51 in step 11.

### Edge cases the plan should address

- A request URL with a secret that is made twice (the `duplicates` key): the blocking item above.
- A 4xx body whose `code` field is an error code, not a secret: it should stay readable.
- A JSON secret with a number value (`"code":123456`).
- A broken symlink, and a symlink to a file outside the store, in `flows/`.
- `close()` called twice by one script: two log files (correct with `wx`, but the report must not count the entries twice).
- An auth 429 during `launch()`: no `close()`, so no log.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (`statSync` import is missing, non-blocking)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: `smoke.mjs:17,66`, `patterns.md:21,52`, `api.mjs:27`; `shot-diff.mjs` does not use `launch()` of `lib.mjs` for logs)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently (`docs/roadmap.md` has no browser-test or model item)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoint)
- [x] Restart after dashboard changes respected (no `apps/dashboard/` file)
- [x] No npm dependencies respected
- [ ] Public repo: no private data respected (the saved log leaks `duplicates[].key`)
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (the step tag has no test that can fail)
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail

```
Update the plan at .plans/20261130-190821-browser-test-flow-library-sonnet-logs.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In step 1, make saveRunLog() redact every string value of a deep copy of the summary, including duplicates[].key (the request path with its query string). Add a unit test: a summary with duplicates [{ segment: "load", key: "GET /v1/x?token=sk-test-0000", n: 2 }] gives a file without sk-test-0000. (evidence: skills/browser-usability-test/scripts/lib.mjs:133 and :184-190)

SHOULD FIX:
1. Narrow the redactLogText() field names: match "code" only as an exact name (or only for a 4–8 digit value or in a query string) so error codes such as {"code":"VALIDATION_ERROR"} stay. Add a test that this stays, and a test for a number value ("code":123456). (evidence: lib.mjs:146 keeps the 4xx/5xx body)
2. Say that saveRunLog() does not change its input, and test that the input summary is unchanged. (evidence: lib.mjs:197-202 returns log arrays by reference)
3. Make the step tag testable: move collectLog() into log-summary.mjs with apiUrl/isNoise/throttleRe as arguments, and test it with a fake page and a response whose text() resolves after markStep(). Or remove "each entry with its step" from the summarizeLog() test claim and keep the gap in Harness constraints. (evidence: lib.mjs:137-153)
4. Step 5: add statSync to the node:fs import of profile.mjs. (evidence: profile.mjs:16-24)
5. Add symlink-to-file and broken-symlink cases to the listFlows() test, and note in step 9 or 11 that a symlink must point inside the store, because run.mjs refuses other real paths. (evidence: run.mjs:21-26)
6. Use a new project name (for example shop-flows) for the listFlows/resolve cases, write its profile with writeProfile(), and add listFlows to the import. (evidence: test/browser-usability-profile.test.mjs:18, :80)
7. logLine(): label the throttled count "auth 429", so it does not repeat the 429 of the HTTP group, and test one auth 429. (evidence: lib.mjs:150-152)
8. saveRunLog(): say local time, k starts at 1, at most 1000 tries, then null.
9. Step 12 brief: add the URLs of the old and new code, the notes.md path, how to start the browser-usability-test skill, and that the Agent call runs in the foreground. (evidence: template skill-3-test/SKILL.md:113-122; skill-auto-pipeline/SKILL.md:34-38)
10. Step 11: also update README.md line 51 (collectLog / summarizeLog row). (evidence: skills/browser-usability-test/README.md:51)

ADD THESE EDGE CASES:
- An auth 429 inside launch() closes the browser without close(): save the log there, or name it in the "no log" rule (lib.mjs:289-293).
- close() called twice gives two log files; the report counts each entry once.

Do not change anything the validation did not flag.
```
