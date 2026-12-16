**Validation round:** 3

## Plan validation: 20261213-205033-bootstrap-keep-mcp-servers.md

**Verdict:** APPROVE WITH CHANGES

TLDR: The plan still fits current main. Every function, contract and test helper it names exists and works as the plan says. The new `Waits for` plan (suggest-values, #246) touches the same functions in `render.mjs` (`checkParams()`, `main()`) and the same two reference files. It has no shared fallback or gaps mechanism that this plan must reuse. The fallback position of step 5 ("right after the parse, before `lenient`") stays correct after that plan merges. Two text gaps remain, and neither blocks: the plan does not name the new suggest-values modes, and the Contracts consumer list leaves out `verify.mjs` and `register.mjs`.

Example of the flow on current main, end to end: P1 has `"enabledMcpjsonServers": ["playwright"]` in `.claude/settings.json` and no field in `bootstrap.json`. `upgrade-run.mjs:1039` runs `render.mjs <pending> --status`. The fallback (step 5, at `render.mjs` HEAD:1628, after the parse) fills `rules.enabledMcpServers`, so the `hash` includes the key and differs from `saved`. Then `upgradeInWorktree()` does not take the early exit (`upgrade-run.mjs:845`, `ctx.saved === hash`), `paramsWrites` is true (`:899`), the `--apply` call (`:914`) writes the field through `writeAnswers` (`render.mjs` HEAD:1705), and `git add ... .claude/bootstrap.json` (`:945`) stages it. The stage `settings.json` row is `same`, so no Claude merge is needed for that file.

### Blocking issues

None.

### Non-blocking concerns

- [Scope / overlap with the Waits-for plan] The plan lists the modes that run the fallback and the modes that write the answers file (Decisions line 33, step 5). After `20261213-002653-bootstrap-suggest-values` merges, `main()` has four more modes: `--gaps`, `--take`, `--decline`, `--line-free` (that plan's step 10, lines 138 of its file). `--take` and `--decline` write the answers through `takeValues()`, which clones the parsed `answers` object as `setValues()` does (`render.mjs` HEAD:1524 `structuredClone(answers)`). So with the fallback before the dispatch, they also save `rules.enabledMcpServers`. `--gaps` and `--line-free` also stop (exit 1) on a broken `.claude/settings.json`. That behaviour is acceptable, but the plan does not state it. Suggestion: in Decisions line 33 and step 5, add `--take` and `--decline` to the writers and `--gaps`, `--line-free` and `--unused` to the modes that run the fallback. Optional: skip the fallback for `--line-free` (it renders nothing). Then a broken settings.json cannot stop the proof step of the suggest-values chat flow.
- [Contracts / Breaking changes] Contracts (line 53) says "Consumers: `render.mjs` only". `skills/bootstrap-project/scripts/verify.mjs:21` imports `checkParams` and `renderAll` (used at `:226`, `:235`, `:250`), and `skills/bootstrap-project/scripts/register.mjs:19` imports `checkParams` (`:44`). Neither breaks: the new rule fires only when the field is set, and `verify.mjs:250` compares only `.claude/scripts/` files. But the text is wrong. Suggestion: name both in Contracts and in Breaking changes as "no change for answers without the field". The suggest-values plan does this for its own rule (its Breaking changes, line 104).
- [Waits for] The dependency on suggest-values is a merge-order dependency (same functions and files), not a code dependency. No step of this plan uses `findGaps`, `takeValues`, `SUGGEST_FIELDS` or `suggest.mjs`. The header line is a valid go, so this is not a finding against the plan. Note for the owner: the plans can run in parallel and meet in a merge, if that is preferred. Checked: the header format matches `PLAN_RE` (`apps/dashboard/core/watch.mjs:32`, example `apps/dashboard/test/watch.test.mjs:31`).
- [Not verified] The caller says suggest-values is launched. Neither `origin/auto/20261213-002653-bootstrap-suggest-values` nor a local branch or worktree exists (`git branch -a --list "*suggest*"` gave nothing; `../worktrees/claude-config/` has no such folder). I could not read its code. The overlap analysis uses only its plan text. A `git fetch` (not run) or the dashboard's run list would show whether the run has started.
- [Current line references] The plan has no `:line` citations. Here are the current HEAD lines for the implementer. Add +3 in the working tree after line 507, because of an uncommitted `unusedParts()` edit. `checkParams()` HEAD:133, `rules.validatorLimits` check HEAD:158, `isAnswers` HEAD:425, `partsOff()` HEAD:437 (clones, so a fallback set on `answers` before it reaches `params`), `buildVars()` HEAD:621, `SETTINGS_HOOKS` HEAD:1004, `renderText()` IF/END handling HEAD:~1141 (the `@@IF@@` line form matches the JSON template), `renderAll()` JSON check HEAD:~1236, `submodulePaths()` HEAD:1271, `renderHash()` HEAD:~1442, `setValues()` HEAD:1512, `main()` HEAD:1597, the parse HEAD:1628, `lenient` HEAD:1629, `--status` HEAD:1653, `--rehash` HEAD:1660, the `firstPlanTs` write HEAD:1667, the `--apply` answers write HEAD:1705. `upgrade-run.mjs`: `upgradeInWorktree()` :819, early exit :845, `paramsWrites` :899, apply :914, stage :945, `--status` :1039.

### Edge cases the plan should address

- An MCP server name outside `/^[\w.-]{1,64}$/` (for example a name with `:` or `@`) stops `--status` and the upgrade of that project with a hard error. That is the plan's choice (Decisions line 35). Confirm that `.mcp.json` server names in practice fit the pattern. If they do not, the error moves a working project into the dashboard error state.
- The list in `.claude/settings.local.json` (gitignored) is not read. That is correct, because the upgrade worktree does not have that file and the template never writes it. One sentence in "Not in scope" would stop a later reviewer from asking.
- The repo key is in another place in `settings.json` than the template block (for example at the top). The stage keeps the list, but the row is `changed` and goes to the Claude merge. The "Upgrade keeps the repo list" test covers only the rendered place. That is enough for the bug, but the plan could say that the other order gives a `changed` row and drops nothing.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (template `settings.json` lines 7–8: the `"hooks"` line ends with a comma, so the block fits between it and `"attribution"`; contracts.md:265 row; checklist.md:76 section and :105 row; example has `firstPlanTs` at :220 and no MCP key; helpers `bootstrapRepo`, `node`, `render` at test/bootstrap-project-helpers.mjs:25, :14, :59; run-rules test uses `rules.extraAllow` at :315)
- [x] Reference implementation mirrored, deviations justified (`SETTINGS_HOOKS` indent form `'\n  '` is the right one for a top-level key)
- [x] Breaking changes for changed symbols listed (consumer search done); text gap: `verify.mjs`, `register.mjs` are not named (non-blocking)
- [x] Wiring & registration matches the code (export used by `main()` and by the test through `render` import; `npm test` glob `test/*.test.mjs` in package.json:10)
- [x] Scope stays inside the goal; no open decision is taken silently (roadmap "Open decisions": none at repo level)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope: not applicable (CLI, no HTTP API); success, refusal and broken-input cases are covered
- [x] Restart after dashboard changes respected (`fleet/routes.mjs:8` and `watcher-helpers.mjs:19` import `render.mjs`; restart in Open items)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected (key renders only for a non-empty list; renderHash of other projects unchanged)
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (no shared contract source)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` at .claude/settings.json:38; no deny match; all through the test line)

Commands that touched a service or the database: none.

```
Update the plan at .plans/20261213-205033-bootstrap-keep-mcp-servers.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In "Decisions taken for the owner" (the fallback bullet) and step 5, name the modes that the Waits-for plan 20261213-002653-bootstrap-suggest-values adds: --take and --decline also save rules.enabledMcpServers (takeValues() clones the parsed answers, as setValues() does), and --gaps, --line-free and --unused also run the fallback and exit 1 on a broken .claude/settings.json. Optionally skip the fallback for --line-free (it renders nothing). (evidence: render.mjs HEAD:1524 structuredClone(answers) in setValues; suggest-values plan step 10)
2. In Contracts and Breaking changes, name the other consumers of checkParams()/renderAll(): skills/bootstrap-project/scripts/verify.mjs (imports at :21, uses at :226, :235, :250) and skills/bootstrap-project/scripts/register.mjs (:19, :44); no change for answers without the field. (evidence: verify.mjs:21, register.mjs:19)

ADD THESE EDGE CASES:
- A .mcp.json server name outside /^[\w.-]{1,64}$/ stops --status and the upgrade of that project: confirm real names fit, or say so in Decisions.
- The list in .claude/settings.local.json is not read (not in the upgrade worktree; the template never writes that file): one line in "Not in scope".
- The repo key in another place than the template block gives a changed row for .claude/settings.json (the stage still keeps the list).

Do not change anything the validation did not flag.
```
