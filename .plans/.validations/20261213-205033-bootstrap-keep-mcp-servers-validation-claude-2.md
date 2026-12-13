**Validation round:** 2

## Plan validation: 20261213-205033-bootstrap-keep-mcp-servers.md

**Verdict:** APPROVE WITH CHANGES

All round-1 edits check out against the code. No blocking issue. Three small non-blocking points remain.

### Blocking issues

None.

### Round-1 edits checked

- **Step 4, mcpServersFromRepo error cases:** consistent with the decision bullet (plan line 32) and the tests (lines 98, 104, 105). ENOENT gives null, any other read or parse error throws `cannot read .claude/settings.json: ...`, a present non-array key throws. The "key present" test must use `Object.hasOwn`/`in`, not `=== undefined`, so that `null` throws. The plan's `(null, a string, an object)` wording says this. One gap remains: a top-level value that is not an object (see Non-blocking 1).
- **Step 5, isAnswers guard:** `isAnswers` is a module-level `const` at `skills/bootstrap-project/scripts/render.mjs:419`, and `main()` (line 1591) only runs at line 1721, after the module is evaluated, so there is no TDZ problem. The insert point is right: answers are parsed at line 1622, and `lenient`/`partsOff` (lines 1623–1624) and `checkParams` (line 1625) come after it. `partsOff` uses `structuredClone` (line 433), so the field must be set on `answers` before line 1624. The plan says so. `--vars` (lines 1610–1614) returns before a repo exists, so the fallback never runs there. `--unused` (line 1633) runs after the fallback, which does no harm. `setValues` gets the mutated `answers` (line 1631). `prev`/`next` are clones of it (line 1518), and `next` is written at line 1571. So `--set` saves the field, and the `outdated: true` effect (lines 1565–1566, 1584) matches the plan's decision bullet at line 36.
- **bootstrap.example.json gets no field:** this is correct. `bootstrapRepo()` (`test/bootstrap-project-helpers.mjs:25-35`) writes the example into a repo that has `.claude/` but no `settings.json`, so the fallback gives null (ENOENT). Every existing test therefore renders byte for byte as before. `--vars` reads the example (render.mjs:1611), and with no field `HAS_ENABLED_MCP_SERVERS` is false and `ENABLED_MCP_SERVERS` is `[]`, so the `--vars` tests (`test/bootstrap-project.test.mjs:703`, `test/bootstrap-project-pipeline-skill.test.mjs:102`) stay green.
- **Adopt test:** this works as described. Without `--upgrade`, the run is not lenient, so strict `checkParams` runs on the example. The example has `firstPlanTs` (`references/bootstrap.example.json:219`), so the write at render.mjs:1661–1666 is skipped. The repo `settings.json` exists with other content, so `plan()` gives `changed` (render.mjs:1426), and `--apply new` picks only `new`/`merge` (line 1679), so the repo file stays as it is. `writeAnswers(answers)` at line 1699 saves the field. The rendered JSON passes the validity check at line 1229. The test needs its own setup (git init + `.claude/settings.json` + example `bootstrap.json`), because `bootstrapRepo()` applies before a settings file could be placed. The plan implies this but does not say it.
- **Rehash test:** `--rehash` (render.mjs:1654–1659) calls `writeAnswers(answers)` after the fallback has mutated `answers`, so the field is saved. The test can fail: without step 5, no field.
- **Restart hard-rule line:** this is correct. `apps/dashboard/features/fleet/routes.mjs:8` imports `templatesHash, baseBranch` and `apps/dashboard/features/watcher/watcher-helpers.mjs:19` imports `templatesHash` from render.mjs. The AGENTS.md rule ("or anything they import") applies. The `--status` calls (`apps/dashboard/features/settings/routes.mjs:104`, `watcher-helpers.mjs:587`) are child processes, so they pick up the new code without a restart.
- **upgrade-run.mjs early exit / paramsWrites analysis:** this is correct. The `--status` call runs in a detached worktree of `baseSha` (upgrade-run.mjs:1035–1039), whose `settings.json` has the list. So `hash` includes the key, while `status.saved` was made without it. The early exit at line 845 needs `ctx.saved === hash`, so it does not fire. `paramsWrites = ctx.saved !== hash` (line 899) is true, so checks run (line 906). The `--apply` at line 914 runs through `main()` with the fallback, writes the field, and `.claude/bootstrap.json` is staged at line 945.

### Non-blocking concerns

1. [Edge case] Step 4 does not define a `settings.json` whose top level is valid JSON but not an object (`null`, `5`, `"x"`, `[]`). Evidence: plan line 81. For `null`, a property read throws a raw TypeError (`Cannot read properties of null`). Step 5's catch turns it into a `die()`, so nothing is dropped, but the message is unclear. For `[]`, it gives null and the render goes on. Suggestion: one sentence in step 4. Use `isAnswers(parsed)`, and throw `cannot read .claude/settings.json: not a JSON object` when it is false. Add a matching case to the mcpServersFromRepo unit test.
2. [Docs / edge case] After the first write saves `rules.enabledMcpServers`, `bootstrap.json` is the source of truth. A server that the owner later adds to or removes from `.claude/settings.json` by hand then makes the next upgrade show `settings.json` as `changed`. The answers list wins in the stage file, and an unattended merge can bring back a server the owner removed. Evidence: plan lines 83–84 (contracts and checklist rows) say how the field is filled but not how to change it later. Suggestion: add one clause to the contracts row: "to change the list later, edit `rules.enabledMcpServers` (then `--rehash` when `settings.json` already has the change)".
3. [Clarity] The "Bad name stops the render" error (plan line 103) names `rules.enabledMcpServers`, a field that the owner never wrote: the fallback copied it from `settings.json`. Suggestion (optional): a hint in the step 5 or step 1 text, for example "(copied from .claude/settings.json)" when the fallback filled it, or accept the current text. This is no blocker: the render stops and drops nothing.

### Edge cases the plan should address

- The top-level JSON of `settings.json` is not an object (`null`, a number, an array). Why: an unclear TypeError message, or a silent null for an array (Non-blocking 1).
- A later hand change to `enabledMcpjsonServers` after the field is saved. Why: the answers then override the repo, and the owner needs to know where to change the list (Non-blocking 2).

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (render.mjs `checkParams` 133 / `validatorLimits` 158, `isAnswers` 419, `partsOff` 431, `SETTINGS_HOOKS` 998, `submodulePaths` 1265, `main` 1591; template settings.json lines 7–8; checklist.md:103; contracts.md:254; upgrade-run.mjs 845/899/914/945/1039)
- [x] Reference implementation mirrored, deviations justified (`rules.extraAllow` → `SETTINGS_ALLOW`; the repo read is justified)
- [x] Breaking changes for changed symbols listed (consumer search done: verify.mjs imports `renderAll`/`partsOff` but compares only `.claude/scripts/` CONFIG blocks, verify.mjs:250, so settings.json is not affected; register.mjs uses `checkParams` (optional field); the dashboard imports only `templatesHash`/`baseBranch`)
- [x] Wiring & registration matches the code (export in render.mjs; the test reaches it through `render` of `test/bootstrap-project-helpers.mjs:59`; `test/*.test.mjs` is in the `npm test` glob, package.json:9)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope: n/a (no endpoint); CLI success and error cases are covered
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected (made-up names; P1 not named)
- [x] Global rules affect every project respected (the key renders only for a non-empty list)
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (no shared contract source; the answers contract row is added)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)`, .claude/settings.json:38; no deny rule matches)

```
Update the plan at .plans/20261213-205033-bootstrap-keep-mcp-servers.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In step 4, define a settings.json whose top-level JSON is not an object (null, a number, a string, an array): throw `cannot read .claude/settings.json: not a JSON object` (use isAnswers on the parsed value), and add that case to the mcpServersFromRepo unit test. (evidence: plan line 81; render.mjs:419)
2. In the contracts.md row of step 6, add one clause: to change the list later, edit rules.enabledMcpServers in bootstrap.json (then run --rehash when settings.json already has the change). (evidence: plan line 83)
3. Optional: say in step 5 or step 1 how the owner sees that a refused name came from .claude/settings.json (for example, a hint in the error text when the fallback filled the field), or keep the current text on purpose. (evidence: plan line 103)

ADD THESE EDGE CASES:
- settings.json top level is valid JSON but not an object.
- The owner changes enabledMcpjsonServers by hand after the field is saved in bootstrap.json.

Do not change anything the validation did not flag.
```
