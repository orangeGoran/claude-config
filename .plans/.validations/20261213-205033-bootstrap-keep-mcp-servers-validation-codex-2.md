## Plan validation (codex): 20261213-205033-bootstrap-keep-mcp-servers.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Security] The proposed JSON parse error includes the parser’s message, which can contain an excerpt of `.claude/settings.json`. The dashboard copies render stderr into its error state, so malformed settings could expose file contents in the UI or logs — `.plans/20261213-205033-bootstrap-keep-mcp-servers.md:81`, `apps/dashboard/features/settings/routes.mjs:104` — use a fixed parse-error message that does not include file contents, and test that a fake secret in malformed JSON is absent from stderr and the dashboard-facing error.

### Non-blocking concerns

- [Integration] The dashboard cache key tracks `bootstrap.json` and the skill, but not `.claude/settings.json`, which the plan makes an input to `--status`. Changes to the server list or a repaired settings file can therefore leave a cached result visible for up to ten minutes — `apps/dashboard/features/settings/routes.mjs:92`, `apps/dashboard/features/settings/routes.mjs:97` — either include the settings file in cache invalidation or document and test the delay.
- [Error handling] The plan specifies behavior for malformed JSON and for a key of the wrong type, but does not specify valid JSON whose root is `null`, an array, or a scalar — `.plans/20261213-205033-bootstrap-keep-mcp-servers.md:81` — define a clear error for a non-object root and test it.

### Edge cases the plan should address

- An empty existing server list and duplicate names — confirm that the fallback preserves the answer and that the rendered result follows the stated empty-list behavior.
- An unreadable settings file — confirm that the render fails without exposing file contents.
- A settings file changed after a cached dashboard status — confirm when the dashboard refreshes its result.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261213-205033-bootstrap-keep-mcp-servers.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Replace the JSON parser’s raw error message with a fixed parse-error message that cannot expose settings file contents. Add a test with a fake secret in malformed JSON that checks it is absent from stderr and the dashboard-facing error. (evidence: .plans/20261213-205033-bootstrap-keep-mcp-servers.md:81; apps/dashboard/features/settings/routes.mjs:104)

SHOULD FIX:
1. Account for the dashboard status cache now that settings.json is an input: invalidate on settings file changes, or document and test the cache delay. (evidence: apps/dashboard/features/settings/routes.mjs:92; apps/dashboard/features/settings/routes.mjs:97)
2. Define and test the error for valid JSON with a non-object root, including null, arrays and scalars. (evidence: .plans/20261213-205033-bootstrap-keep-mcp-servers.md:81)

ADD THESE EDGE CASES:
- An existing empty list and duplicate names: verify preservation and the rendered empty-list behavior.
- An unreadable settings file: verify failure without exposing file contents.
- A settings file changed after a cached dashboard status: verify when the result refreshes.

Do not change anything the validation did not flag.
```