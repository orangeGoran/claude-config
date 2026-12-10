**Validation round:** 1

## Plan validation: 20261210-152641-dotdot-folder-publish.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

None.

### Non-blocking concerns

- [Discrepancy / Goal] The plan says the dashboard's QA reports route "is not checked by this plan". I checked it, and it refuses a project folder whose name starts with a dot. — `apps/dashboard/server.mjs:8248` (report route regex `^\/([A-Za-z0-9_-][A-Za-z0-9._-]*)\/...`: the first character cannot be `.`), `server.mjs:8244` (artifact route, same rule), `server.mjs:8008` (`qaReports()` drops `!p.startsWith('.')`), and `server.mjs:71` (`QA_REPORTS` is the same store as `STORE`). — In real use, `publish()` builds `http://localhost:4898/..cache/r.html`. That URL gets a 404, so `publish()` still returns `url: null` after the fix. The fix is correct, and it keeps the safe path. But no user sees a change, and the Goal's "gives no http link" stays true against the real dashboard. — Replace the "not checked" sentence in Context with this fact and the file:line evidence. Make the Goal say that the fix corrects the path check only, and that the dashboard intentionally hides dot folders. Then the changelog entry (Step 4) will not claim that reports in `..x` folders now get a link. Do not change the server: it hides dot folders on purpose, and that is out of scope.
- [Estimates vs measurements] "5 hits: those 4 and publish.mjs" — the grep gives 5 hit lines in 4 files: `server.mjs:2137`, `render.mjs:1492`, `test-cost.mjs:243` and `:245`, and `publish.mjs:17`. The plan's "those 4" counts the two `test-cost.mjs` lines as two hits but names 3 places. — Say "5 hit lines in 4 files" so that the Step 3 check matches.
- [Test robustness] The test ends with `server.close()`, which it does not await. On Node 19+, `close()` also closes idle keep-alive connections, so this is fine. If you want to make it explicit, call `server.closeAllConnections()` before `close()`. This is optional.

### Edge cases the plan should address

- A project folder named `.x` or `..x` is a hidden folder for the dashboard (`server.mjs:8008`, `:8248`). The plan should state that `url: null` stays the result for such folders when the real dashboard runs. Only a server that answers 200 (the test's server) gives the link.
- These edge cases are already covered: the path one folder above the store (first segment `..`, test asserts `url: null`), the store folder itself (`folder` is undefined, so it is refused), and a path more than three segments deep (`rest.length`).

### Verified claims (summary)

- `publish.mjs` matches the plan: 30 lines, import at line 6, `PORT` read at import (line 10), `relative(STORE, abs).split(sep)` at line 15, `project.startsWith("..")` at line 17. `isAbsolute` is not imported yet.
- `profile.mjs:35-36`: `STORE = process.env.QA_HOME ?? …`, read at import. The test file sets `QA_HOME = store` before it imports `profile.mjs` (`test/browser-usability-profile.test.mjs:17-19`). `publish.mjs` imports the same module URL, so it gets the same `STORE`.
- No other import of `publish.mjs` exists in this test file. Each `node --test` file runs in its own process, so a dynamic `import()` after `QA_REPORTS_PORT` is set gives the test port.
- The old code fails the test: `"..cache".startsWith("..")` is true, so it returns `{ url: null, served: false }`, and the deepEqual fails. The new code passes it: `project === ".."` is false and `rel` is relative, so the URL is `http://localhost:<port>/..cache/r.html`. `encodeURIComponent("..cache")` leaves it as it is, and the WHATWG URL parser treats only `.` and `..` as dot segments, not `..cache`. The test server answers 200, so `served: true`, and `url` is the string that `publish()` built.
- Outside case: `path.join(dirname(store), 'reports', 'r.html')` gives `../reports/r.html`. Its first segment is `..`, so the result is `url: null` with both the old and the new code. This is a correct regression guard.
- `server.listen(0, ok)` with no host listens on `::` (dual stack), or on `0.0.0.0` when the machine has no IPv6. `fetch('http://localhost:…')` reaches it over `::1` or `127.0.0.1`.
- Reference: `.claude/scripts/suite-mark.mjs:452` has `rel === '..' || rel.startsWith(\`..${path.sep}\`) || path.isAbsolute(rel)`. The plan mirrors it correctly. The `!rel` term is dropped with a valid reason.
- Consumers of `publish()`: only `compare.mjs:64,676` and the CLI form. The other `publish(` hits (`collect-run.mjs`, `upgrade-run.mjs`, `merge-parent.mjs`) are other local functions. `browser-usability-qa-icon.test.mjs:46` uses `QA_REPORTS_PORT=1`, which this change does not affect.
- How to verify: `node --test …` matches `Bash(node --test*)` (`.claude/settings.json:38`). `node .claude/scripts/changelog-validate.mjs …` matches line 46. `node .claude/scripts/check-slot.mjs full` matches line 36. No deny rule matches them. `.claude/scripts/changelog-validate.mjs` exists. `npm test` includes `test/*.test.mjs` (`package.json:9`).
- `docs/roadmap.md` has no section and no open decision about this change.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (tenant or owner, when the project scopes data) per endpoint (no endpoint)
- [x] Restart after dashboard changes respected (no dashboard file changes)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run

```
Update the plan at .plans/20261210-152641-dotdot-folder-publish.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In Context, replace "The dashboard's QA reports route ... is not checked by this plan" with the checked fact: the dashboard refuses and hides project folders whose name starts with a dot (report route regex at apps/dashboard/server.mjs:8248, artifact route at :8244, list filter at :8008). So with the real dashboard, publish() still gives url: null for `..cache`. The fix corrects the path check only. In the Goal, say this too, and make the changelog entry (Step 4) not claim that such reports now get a link. Do not change server.mjs. (evidence: apps/dashboard/server.mjs:8008, :8248)
2. Change "5 hits: those 4 and publish.mjs" to "5 hit lines in 4 files (test-cost.mjs has two)". (evidence: scripts/test-cost.mjs:243,245)

ADD THESE EDGE CASES:
- A project folder named `.x` or `..x` is hidden by the dashboard, so the real link stays null. Only a server that answers 200 gives the link.

Do not change anything the validation did not flag.
```
