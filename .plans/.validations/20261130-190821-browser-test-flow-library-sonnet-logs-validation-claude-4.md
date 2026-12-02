**Validation round:** 4

## Plan validation: 20261130-190821-browser-test-flow-library-sonnet-logs.md

**Verdict:** APPROVE WITH CHANGES

The round-3 fixes are in the plan. They match the code and do not contradict each other. Each new test fails without its feature. There is no blocking issue. The three points below are small gaps in the details: the steps leave them open, or a test needs them.

### Blocking issues

None.

### Round-3 fixes checked

- **The throttle is sorted before any await (T1):** done in plan step 1 (line 101). Today the code sets `log.throttled` after `await res.text()` (`skills/browser-usability-test/scripts/lib.mjs:145-152`), and `launch()` reads `log.throttled` at `lib.mjs:289` and `waitForSession` (`lib.mjs:345`). `isNoise("http", …)` uses only status, method and URL (`lib.mjs:74-76`), so the sort can safely happen before the body comes. The "Throttle at once" test (plan line 136) fails when the throttle is set after the read. The "Request count per step" test (line 137) fails when `apiUrl` is not used: the CDN request would get a key.
- **Redaction of `code` and the key patterns (R1, R2):** the patterns are a subset of `checkTail()` (`skills/bootstrap-project/scripts/upgrade-run.mjs:657`: `sk-[A-Za-z0-9_-]{16,}`, `github_pat_\w{20,}`; for GitHub, upgrade-run uses `gh[pousr]_`, and the plan keeps only `ghp_`). `\bsk-` does not match inside `/v1/task-list`, because "a" and "s" are both word characters. The test fixtures (line 140) cover the kept cases and the removed cases.
- **The script name in `saveRunLog` (S1):** `run.mjs:28` sets `process.argv[1]` to the real path of the script. So `basename(argv[1], ".mjs")` is the name of the flow (a symlink gives its target's name). The "Seed Order" → `seed-order` test is at line 143.
- **`close()` returns the first call's promise (S6):** step 3 (line 109). It is consistent with Breaking changes (line 94).
- **`listFlows` with an unreadable folder (E1):** steps 4 and 5 (line 110), and the mode-000 test (line 147). `existsSync(INDEX.md)` inside a mode-000 folder gives false, so `index: null` holds.
- **The QA_DIR rule (S2):** step 8 (line 114) says to read the file that `close()` printed. This matches the reuse of `QA_DIR` in `SKILL.md` section 8 (`SKILL.md:147-150`).
- **Template item 4 (S3):** both bullets exist (`skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:139` and `:142`), and step 11 changes both of them.
- **The changelog validator (V1):** `.claude/scripts/changelog-validate.mjs` exists.
- **Other checks:** `writeProfile("shop-flows")` without `app.url` passes `resolve`, because `assertLocal(undefined)` returns early (`profile.mjs:46`). `notesFile` is at `profile.mjs:91` and the `notes:` key is at `profile.mjs:339`. `statSync` is not imported today (`profile.mjs:16-24`). The `SendMessage` rule exists (`.claude/skills/skill-auto-pipeline/SKILL.md:32`).

### Non-blocking concerns

- [Steps vs Tests] The count-line test needs an order that step 1 does not give. The test (plan line 142) feeds `httpErrors` with the statuses 404, 404, 500, 429 and expects `(2 × 404, 1 × 429, 1 × 500; …)`. Step 1 (line 106) gives only one example and no sort order. If the code keeps the order in which the statuses first come, the line is `2 × 404, 1 × 500, 1 × 429`, and the test fails. The code itself would be correct. — Suggestion: in step 1, add "sorted by status, ascending". Also say what the HTTP part shows when there are no HTTP errors (for example `0 HTTP ≥ 400 (0 auth 429)`).
- [Redaction] Long texts are cut before the redaction runs. The collector cuts `entry.body` at 300 characters and console text at 500 (step 1). The redaction runs later, in `saveRunLog`. So a cut body can end in `"password":"abcdef`, with no closing quote. A field pattern that needs the closing quote misses that value. `checkTail()` handles the same risk (`upgrade-run.mjs:646-652`). — Suggestion: in step 1, the value of a secret field ends at its closing quote, `&`, `,`, `}` or the end of the text. Add a test with a body that is cut inside a password value.
- [Redaction] Field names in camelCase are not caught. The name list (line 104) catches `apiKey` and `sessionId`, because the match ignores case. It does not catch `accessToken`, `refreshToken`, `idToken` or `clientSecret`, which are the usual names in JS APIs. The JWT pattern catches only JWT tokens; a plain random token in those fields stays. — Suggestion: add these 4 names, or match every name that ends in `token`, `secret` or `password` (any case). Then `messageKey` still stays.
- [Template] The answer table in the brief has the row "Should I fix a finding → Item 4 below decides" (template `SKILL.md:122`). The subagent does not get item 4, and it "changes no file of this tree" (step 11). — Suggestion: in the brief, say that the subagent reports each finding with its class from item 4 and fixes nothing.

### Edge cases the plan should address

- A response body cut inside a secret value, before the redaction. Why it matters: a password or token can stay in `log-*.json`.
- `logLine()` with HTTP errors in a mixed order. Why it matters: the test expects one fixed order, which step 1 does not give.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: `smoke.mjs:17,66,71`, `references/patterns.md:21,52,54`, `api.mjs:27`, `lib.mjs:660`)
- [x] Wiring & registration matches the code
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover the plan's logic (no HTTP endpoint, so N/A per endpoint)
- [x] Restart after dashboard changes respected (no file in apps/dashboard changes)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected (made-up fixtures; the docs test at `test/browser-usability-profile.test.mjs:128-135`)
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail

```
Update the plan at .plans/20261130-190821-browser-test-flow-library-sonnet-logs.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In step 1, logLine(): sort the status counts by status, ascending, and say what the HTTP part shows when there are no HTTP errors. Without the sort, the count-line test (Tests, "Count line") can fail on correct code. (evidence: plan lines 106 and 142)
2. In step 1, redactLogText(): the value of a secret field or parameter ends at its closing quote, &, a comma, } or the end of the text, so a body that the collector cut at 300 characters still loses its secret. Add a Redaction test case with a cut value, for example `{"password":"abcdef` with no closing quote. (evidence: plan line 101, the 300-character cut, and line 104; upgrade-run.mjs:646-652)
3. In step 1, add accessToken, refreshToken, idToken and clientSecret to the secret field names, or match every name that ends in token, secret or password (any case). Keep messageKey unchanged. Add one camelCase case to the Redaction test. (evidence: plan line 104)
4. In step 11, the brief tells the subagent to report each finding with its item-4 class and to fix nothing, because the answer row "Should I fix a finding → Item 4 below decides" points to an item that the subagent does not get. (evidence: skill-3-test template SKILL.md:122)

ADD THESE EDGE CASES:
- A response body cut inside a secret value, before the redaction.
- logLine() with HTTP errors in a mixed order.

Do not change anything the validation did not flag.
```
