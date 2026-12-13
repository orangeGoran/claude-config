**Validation round:** 1

## Plan validation: 20261213-205033-bootstrap-keep-mcp-servers.md

**Verdict:** APPROVE WITH CHANGES

The design is sound. Every named function, line anchor, template line and reference row exists. The `@@IF@@` block in the JSON template works with `renderText()`. The `main()` fallback reaches every mode that writes the answers file, and both render calls of `upgrade-run.mjs`. One hard-rule statement is wrong: the plan says no restart is needed, but dashboard feature modules import `render.mjs`. The rest are small robustness gaps and missing tests.

### Blocking issues

- [Restart after dashboard changes] The plan says no restart is needed because "no file of apps/dashboard/ changes". But `apps/dashboard/features/fleet/routes.mjs:8` imports `templatesHash, baseBranch` from `skills/bootstrap-project/scripts/render.mjs`, and `apps/dashboard/features/watcher/watcher-helpers.mjs:19` imports `templatesHash` from it. The AGENTS.md rule covers "anything they import" (AGENTS.md, Hard rules, first bullet). Evidence: plan line 37 against `apps/dashboard/features/fleet/routes.mjs:8` and `apps/dashboard/features/watcher/watcher-helpers.mjs:19`. Why it breaks: the plan contradicts a hard rule, and the run report will leave out the restart under Open items. In practice the risk is low, because the in-process exports do not change and `templatesHash()` reads the template files on each call. Fix: in Hard rules, say that `render.mjs` is imported by the dashboard features, so after the merge to main `npm run restart` runs. Also say that the worktree run lists the restart under Open items.

### Non-blocking concerns

- [Edge case / robustness] Step 5 sets `answers.rules = answers.rules || {}` and then assigns a property. When `rules` is a non-object (a string, a number or `true`), the assignment throws a TypeError in ESM strict mode before `checkParams()` can report it. When `rules` is an array, the field is set on the array. Evidence: `render.mjs:1622-1626` (the parse and the checkParams order), and `isAnswers` at `render.mjs:419`. Suggestion: run the fallback only when `isAnswers(answers)` and (`answers.rules === undefined` or `isAnswers(answers.rules)`). Otherwise skip it and let checkParams report the bad shape.
- [Edge case] With the fallback, a broken repo `.claude/settings.json` now makes `--status` exit 1. The dashboard calls `--status` (`apps/dashboard/features/settings/routes.mjs:104`) and shows `render.mjs --status failed: ...` (`routes.mjs:140`). `upgrade-run.mjs:1039` also stops. This is a new failure path for a file that render.mjs did not read before. The decision is stated (plan line 32), so this item is only for the record. Consider saying in the plan that the dashboard then shows the error state for that project, and add an assertion for `--status` too.
- [Behaviour, --set] `setValues()` checks `saved === renderHash(pOff)` (`render.mjs:1566`). For P1, `pOff` now contains the list from the fallback, but the saved hash was made without it. So `--set` reports `outdated: true` and does not store the hash until an upgrade saves the field. This matches the plan's `--status` note (line 31), but the plan does not name it for `--set`. Add one sentence.
- [Tests] The plan claims that `--set` and `--rehash` save the field (step 5, line 31), but no test proves it. Add one case: field missing, list in settings.json, `render.mjs . --rehash`, then `bootstrap.json` has `rules.enabledMcpServers`. `--rehash` is simpler than `--set`, because `--set` needs an asked owner value.
- [Edge case] An empty list `"enabledMcpjsonServers": []` in the repo settings.json gives `rules.enabledMcpServers = []`. The render then has no key, so the upgrade removes the empty key from settings.json and the apply writes `[]` into bootstrap.json. This is harmless (the effect is the same), but the plan should say so, or treat an empty repo list as `null` in `mcpServersFromRepo`.
- [Edge case] Duplicate names are copied as they are. Consider removing duplicates in `buildVars` (for example `[...new Set(mcp)]`), or let checkParams refuse them.
- [Decision: name check] The regex `/^[\w.-]{1,64}$/` makes the whole upgrade stop for one name that is valid but unusual. The value goes through `JSON.stringify`, so no injection risk needs the strict rule. The decision is stated (plan line 33). Not verified: which characters Claude Code allows in `.mcp.json` server names. If it allows more (for example `@` or `:`), a real project's upgrade fails. Consider a wider check (a non-empty text of max 128 characters with no control characters).
- [Scope note] `enableAllProjectMcpServers` and `disabledMcpjsonServers` can be lost in the same way. The plan puts them out of scope on purpose (line 24). Record that as a possible follow-up for the owner. Do not plan it.
- [Context] The plan says it is standalone, but `docs/roadmap.md:33` links the parent plan `.plans/20261124-123512-bootstrap-fleet-upgrade-parent.md`, and this fix belongs to that work. A `- **Parent**:` line is optional for a bug fix, but the Context could name that parent plan.

### Edge cases the plan should address

- `rules` in bootstrap.json is not an object: the fallback must not crash before checkParams reports it.
- An empty `enabledMcpjsonServers` list in the repo: the upgrade drops the empty key and saves `[]`.
- Duplicate server names in the repo list.
- `--status` on a repo with a broken settings.json: the dashboard error state and the upgrade-run stop.
- `--set` on a P1-shaped repo reports `outdated: true` until the field is saved.

### What I verified

- `checkParams()` exists at `render.mjs:133`. The `rules.validatorLimits` check is at `render.mjs:158`, and `r = p.rules || {}` is at line 149, so step 1 has a clear place to go.
- `buildVars()` is at `render.mjs:615`. `SETTINGS_ALLOW` is at line 996 (indent `'\n    '`) and `SETTINGS_HOOKS` at line 998 (indent `'\n  '`). The plan's `'\n  '` indent is correct for a top-level key. The `str` and `arr` helpers exist at lines 114-115.
- Template `settings.json` lines 7-8: the `"hooks": @@SETTINGS_HOOKS@@,` line and then `"attribution"`. A block between them that ends in `,` keeps the JSON valid. `renderAll()` checks the result with `JSON.parse` at `render.mjs:1229-1230`.
- `renderText()` directive regex (`render.mjs:1138`): `^\s*(?:#|\/\/|<!--)?\s*@@(IF|IFNOT|END)(?:\s+([A-Z0-9_]+))?@@\s*(?:-->)?\s*$`. It matches a bare `@@IF HAS_ENABLED_MCP_SERVERS@@` line. The switch must be a boolean (line 1147). The value var is always defined, so no "unknown placeholder" error and no leftover check failure occurs (lines 1153, 1160).
- `main()` (`render.mjs:1591`): the answers are parsed at line 1622, `lenient` and `partsOff` follow at 1623-1624, and checkParams at 1625. `partsOff` clones (line 433), so a fallback on `answers` before line 1623 reaches `params` as well. The answers are written by `setValues` (`next = structuredClone(answers)`, line 1518, written at line 1571), by `--rehash` (line 1657), by the `firstPlanTs` write (line 1665) and by `--apply` (lines 1694-1699, also in upgrade mode). `--unused` also gets the fallback, which does no harm.
- `upgrade-run.mjs` makes three render calls: `--status` on the pending worktree (line 1039), `--upgrade --json --stage` (line 832) and `--upgrade --stage --apply` (line 914). The apply runs before the merged files are copied (lines 915-919), so the fallback still reads the original settings.json. Line 945 stages `.claude/bootstrap.json`, so the field goes into the PR. `paramsWrites` (line 899) is true because the saved hash differs.
- Other consumers: `verify.mjs:21` and `register.mjs:19` import `checkParams` (the new field is optional, so no break). `collect-run.mjs:43` imports no render function. No breaking change was missed.
- Test feasibility: `bootstrapRepo(edit)`, `node()` and `render` exist in `test/bootstrap-project-helpers.mjs` (lines 25, 14, 59). `test/bootstrap-project.test.mjs:25-27` proves that an upgrade right after `bootstrapRepo()` gives `same` for every file, so the "row is `same`" assertion is sound. `--apply .claude/settings.json` picks a `same` row (`render.mjs:1682-1687`) and still writes the answers. The `--json` rows carry `path` and `status` (line 1704).
- `--vars` uses `bootstrap.example.json` (line 1611). With the planned `[]`, the switch is false, and the `--vars` tests (`test/bootstrap-project.test.mjs:704`, `test/bootstrap-project-pipeline-skill.test.mjs:103`) still pass.
- Reference rows exist: `bootstrap.example.json:107` (`"extraAllow": []`), `contracts.md:254`, `checklist.md:76` and `checklist.md:103`.
- How to verify: `check-slot.mjs` (allow rule `.claude/settings.json:38`) and `changelog-validate.mjs` (allow rule line 49, and the file exists) are covered. No raw test runner is used. Not checked: `.claude/settings.local.json` and the user settings (I cannot read them).

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (N/A: no HTTP endpoint)
- [ ] Restart after dashboard changes respected (render.mjs is imported by dashboard features)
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
1. In "Hard rules", replace the "Restart after dashboard changes: not touched" line. render.mjs is imported by apps/dashboard/features/fleet/routes.mjs (line 8) and apps/dashboard/features/watcher/watcher-helpers.mjs (line 19), so after the change lands in the main checkout run npm run restart; the pipeline run in a worktree lists the restart under Open items. (evidence: apps/dashboard/features/fleet/routes.mjs:8, apps/dashboard/features/watcher/watcher-helpers.mjs:19, AGENTS.md Hard rules first bullet)

SHOULD FIX:
1. In step 5, run the fallback only when isAnswers(answers) and (answers.rules === undefined or isAnswers(answers.rules)); otherwise skip it and let checkParams report the bad shape (today a string "rules" makes the property set throw a TypeError before checkParams). (evidence: render.mjs:419, render.mjs:1622-1626)
2. Add a test: field missing, list in settings.json, `render.mjs . --rehash` → bootstrap.json has rules.enabledMcpServers. This proves the claim that the other write modes save the field. (evidence: render.mjs:1654-1659)
3. In "Decisions taken for the owner", add that --set on a repo with the field missing reports "outdated": true until an upgrade saves the field, because the saved hash was made without the list. (evidence: render.mjs:1566)
4. Say what happens to an empty "enabledMcpjsonServers": [] in the repo: either mcpServersFromRepo gives null for an empty list, or the plan states that the upgrade drops the empty key and saves []. (evidence: plan step 2 HAS_ENABLED_MCP_SERVERS: mcp.length > 0)
5. Add a "--status exits 1 on a broken settings.json" assertion, and name the effect: the dashboard shows the error state (apps/dashboard/features/settings/routes.mjs:140) and upgrade-run.mjs stops at its --status call (upgrade-run.mjs:1039).

ADD THESE EDGE CASES:
- rules in bootstrap.json is not an object (string, array): no crash before checkParams.
- Duplicate names in the repo list: remove duplicates or refuse them.
- Empty list in the repo settings.json.
- --status and --set on a P1-shaped repo (field missing, list in settings.json).

Do not change anything the validation did not flag.
```
