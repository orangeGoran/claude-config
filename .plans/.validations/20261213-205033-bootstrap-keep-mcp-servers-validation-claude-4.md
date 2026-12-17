**Validation round:** 4

## Plan validation: 20261213-205033-bootstrap-keep-mcp-servers.md

**Verdict:** APPROVE WITH CHANGES

Round-3 edits checked hardest: every claim about `renderHash()`, `upgradeInWorktree()`, the consumers and the new tests holds against current main. No blocking issue. Two small should-fix items.

### Blocking issues
None.

### Non-blocking concerns
- [Edge case] Step 4 gives `cannot read .claude/settings.json: <error code>`, but a read error can have no `code`. The output would then be `...: undefined`. — evidence: plan line 86; `render.mjs:1631` handles a bad bootstrap.json with `e.message`, so there is no code-only pattern to copy. — suggestion: write `e.code || 'read error'` (a fixed text, so no file text leaks).
- [Edge case] The server-name rule `/^[\w.-]{1,64}$/` (step 1) stops the render, and so the unattended upgrade and `--status`, for a repo whose `.mcp.json` server name has another character (for example `@`, `:` or a space). The plan accepts this on purpose ("never dropped in silence", line 37). The set of names that Claude Code allows was not checked here (not verified). — suggestion: the error already names the field. Add one sentence to the contracts.md row that the owner must rename such a server, or set `rules.enabledMcpServers` by hand. This is not a code change.
- [Test clarity] "An empty repo list" and "Duplicates" (lines 112–113) do not say how the repo is built. The stage part needs a `--upgrade --json --stage <dir>` (or `--apply`) call next to `--rehash`. — suggestion: name the base (`bootstrapRepo()`, then overwrite `enabledMcpjsonServers` in the repo settings.json) and the stage call, as the "Upgrade keeps the repo list" case does.
- [Test clarity] In "A matching hash" (line 114), the `--rehash` after `bootstrapRepo()` is redundant: `--apply new` already stores `renderHash` with the list (`render.mjs:1703`). This is harmless. The test still fails without the change, because the stage file has no list.

### Claims verified (round-3 edits)
- `renderHash()` is at `render.mjs:1445`. It hashes `renderAll(params, …)` output (path, kind, content), not the answers. So a recovered non-empty list changes the hash (the settings.json content gets the key), and an empty list or a missing field changes nothing: `renderText()` drops the `@@IF/@@END` lines whole (`render.mjs:1147-1158`). A project with no list keeps settings.json and its hash byte for byte.
- `upgradeInWorktree()` is at `upgrade-run.mjs:819`. The early exit at `:845` needs `!todo.length && … && ctx.saved === hash`. `ctx.hash` and `ctx.saved` come from `render.mjs --status` on a detached worktree of `origin/<base>` (`:1039-1045`), so the fallback reads the committed settings.json. `paramsWrites = ctx.saved !== hash` is at `:899`. The `--apply` call is at `:914`, and `render.mjs:1703-1708` always writes bootstrap.json there. `git add … '.claude/bootstrap.json'` is at `:945`. The known limit (the hash matches, so the run ends with "nothing to upgrade" and does not save the field) is described correctly, and nothing is dropped.
- `main()` (`render.mjs:1630-1635`): answers are parsed at `:1631`, then `lenient`/`partsOff` at `:1632-1633`. `partsOff()` uses `structuredClone` (`:439`), so a fallback set before `:1632` reaches `params` in every mode. The writes at `:1666` (`--rehash`), `:1674` (`firstPlanTs`) and `:1708` (`--apply`) save `answers` with the field. `setValues()` clones `answers` (`:1527`) and writes `next` (`:1580`). `current` (`:1575`) compares the saved hash with a render that holds the list, so the `outdated: true` claim (line 41) is right.
- `--vars` returns before a repo exists (`:1619-1623`), so it gets no fallback. The plan does not claim one.
- Consumers: `verify.mjs:21` (import), `:224` partsOff, `:226`/`:235` checkParams, `:250` renderAll (only `.claude/scripts/` drift, so a settings.json key never shows there); `register.mjs:19`, `:44`. Both run without the fallback, and a missing field stays valid. The other importers (`apps/dashboard/features/fleet/routes.mjs:8`, `features/watcher/watcher-helpers.mjs:19`, `collect-run.mjs:43`) import only `templatesHash`/`baseBranch`/`MODULES`, which do not change. `features/settings/routes.mjs:104` runs `render.mjs --status` as a child process. Its cache key is the bootstrap.json mtime plus the skill mtime, with a 10-minute TTL (`:92-99`), as the plan says on line 40.
- Template: `templates/core/dot-claude/settings.json:7` `"hooks": @@SETTINGS_HOOKS@@,` is followed by `"attribution"` at `:8`. A key with a trailing comma placed between them gives valid JSON. `renderAll` checks the JSON (`render.mjs:1238-1239`).
- Helpers: `bootstrapRepo()`, `node()` and `render` exist in `test/bootstrap-project-helpers.mjs:25,14,59`. `bootstrap.example.json` has `firstPlanTs` (`:220`) and no `enabledMcpServers`. `checkParams()` has the `rules.validatorLimits` check at `render.mjs:158`. `arr`/`str`/`isAnswers` (`:425`) exist. `submodulePaths()` is at `:1274`.
- Docs anchors: contracts.md row `rules.protectedPaths[], rules.extraAllow[]` at `:265`; checklist.md "Find these yourself" at `:76`, row "Protected files, extra allow rules" at `:105`.
- No test or code uses `enabledMcpjsonServers` today (grep is empty). No rendered-repo test writes a non-JSON `.claude/settings.json` before a render (only `test/launcher-deny.test.mjs:21`, which does not run render.mjs).
- Lane line "5 files": `lane-check.mjs:77` does not count `changelog.d/`, so the count of 5 is correct.
- Each new test fails without the change: the stage/key cases fail without steps 2–3, and the fallback, rehash, apply, status, duplicate and empty-list cases fail without step 5. The EACCES and non-object cases fail because `mcpServersFromRepo` does not exist yet. The matching-hash case fails on the stage part.
- How to verify: the four `node .claude/scripts/check-slot.mjs …` lines match the allow rule `Bash(node .claude/scripts/check-slot.mjs *)` (`.claude/settings.json:38`). The listed test files exist.

### Edge cases the plan should address
- A read error with no `code`: the fixed text must not show `undefined`.
- A server name outside `[\w.-]`: the owner needs a sentence that tells how to get the upgrade going again.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (no HTTP API; CLI cases cover success, validation errors and read errors)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run

```
Update the plan at .plans/20261213-205033-bootstrap-keep-mcp-servers.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In step 4, make the read-error text `cannot read .claude/settings.json: <error code>` use a fixed fallback when the error has no code (for example `e.code || 'read error'`), so the text never says "undefined" and never quotes the file (evidence: plan line 86; render.mjs:1631).
2. In the tests "Duplicates are kept" and "An empty repo list is answered: none", name how the repo is built (bootstrapRepo(), then overwrite enabledMcpjsonServers in the repo settings.json) and the call that makes the stage file (`render.mjs . --upgrade --json --stage <dir>`) (evidence: plan lines 112-113).
3. In step 6 (contracts.md row), add one sentence: a server name outside letters, digits, ".", "_", "-" stops the render; rename the server in .mcp.json or set rules.enabledMcpServers by hand (evidence: plan lines 37 and 83).

ADD THESE EDGE CASES:
- A settings.json read error with no error code: the fixed message must not show "undefined".

Do not change anything the validation did not flag.
```
