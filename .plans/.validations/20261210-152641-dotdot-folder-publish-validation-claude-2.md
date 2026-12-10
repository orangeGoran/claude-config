**Validation round:** 2

## Plan validation: 20261210-152641-dotdot-folder-publish.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

None.

### Non-blocking concerns

- [Steps] Step 2 says "start `http.createServer(...)` with `server.listen(0, ok)`" but does not spell out that the listen is awaited and where the `try` starts. `server.address().port` is null until the listen callback runs. — plan Step 2 (line 68); the sibling test awaits it: `test/browser-usability-profile.test.mjs:222` (`await new Promise((ok) => server.listen(0, '127.0.0.1', ok))`, then `try` at :224). — Write it as `await new Promise((ok) => server.listen(0, ok));`, then `try { … } finally { … }` around the env change, the import and the asserts.
- [Edge case wording] The Goal Scope paragraph says the real route "gets a 404". Verified only for the matching part: `qaPageFile()` returns null for `/..cache/r.html` because the first character must be in `[A-Za-z0-9_-]` (`apps/dashboard/server.mjs:8248`), and the reports list drops dot names (`apps/dashboard/server.mjs:8008`). The exact status code of the fallthrough was not read; the claim "no link" stays true for any non-2xx answer. No change needed unless the author wants to say "no 2xx answer".

### Edge cases the plan should address

- None new. The plan covers the inside case (`..cache`) and the outside case (first segment `..`), the empty relative path (stopped by `folder !== "reports"`), and the env restore. The outside assert can fail: if the `..` check were removed, the URL `http://localhost:<port>/../r.html` normalizes to `/r.html`, the stand-in server answers 200, and `url` would not be null.

### Round-1 edits checked

- Goal Scope paragraph: consistent with `qaPageFile()` (`apps/dashboard/server.mjs:8243-8250`) and the reports-list filter (`:8008`); consistent with Breaking changes, Harness constraints, the Decision "narrow the goal" and Step 4.
- Step 2 env restore: `oldPort` kept and restored with `delete` when it was undefined. Correct; `PORT` in `publish.mjs:10` is read once at import, and no other test in the file imports `publish.mjs` (grep: only `compare.mjs:64` imports it; `test/browser-usability-qa-icon.test.mjs:46` runs it in a child with `QA_REPORTS_PORT=1`).
- Step 2 awaited close: `server.closeAllConnections()` then `await new Promise((ok) => server.close(ok))` — correct (Node 18.2+).
- Harness constraints: present and accurate (stand-in server answers 200 for every path; proves the classification only).
- Changelog wording: `audience: internal`, no `customer` key — matches `changelog.d/AGENTS.md:7`; the validator exists (`.claude/scripts/changelog-validate.mjs`).
- Context count: the grep gives exactly 5 lines in 4 files (`server.mjs:2137`, `test-cost.mjs:243,245`, `render.mjs:1492`, `publish.mjs:17`) — matches.

### Other facts verified

- `publish.mjs` is 30 lines; line 6 import, line 15 split, line 17 `project.startsWith("..")` — as stated.
- `STORE` is `process.env.QA_HOME ?? …` with no realpath (`profile.mjs:35-36`), so `resolve(file)` of a path under the temp store equals the expected `file` and the relative path has no `..` prefix on macOS `/var/folders` temp dirs.
- `encodeURIComponent('..cache')` is `..cache`, so the expected URL `http://localhost:${port}/..cache/r.html` is right; `..cache` is not a dot segment, so fetch does not normalize it.
- Reference: `suite-mark.mjs:452` `rel === '..' || rel.startsWith(\`..${path.sep}\`) || path.isAbsolute(rel)` — the plan mirrors it; the `!rel` deviation is justified.
- The dashboard does not import `publish.mjs` (no hit in `apps/`), so no restart.
- Test-name pattern "publish" matches no other test name in the file.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoint: N/A)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node --test*)`, `Bash(node .claude/scripts/changelog-validate.mjs*)`, `Bash(node .claude/scripts/check-slot.mjs *)` in `.claude/settings.json` allow; no deny rule matches)

```
Update the plan at .plans/20261210-152641-dotdot-folder-publish.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
(none)

SHOULD FIX:
1. In Step 2, write the server start as `await new Promise((ok) => server.listen(0, ok));` and say that a `try { … } finally { … }` wraps the env change, the dynamic import and the asserts (evidence: test/browser-usability-profile.test.mjs:222-224).

ADD THESE EDGE CASES:
- (none)

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.
