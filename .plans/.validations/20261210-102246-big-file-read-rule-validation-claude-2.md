**Validation round:** 2

## Plan validation: 20261210-102246-big-file-read-rule.md

**Verdict:** APPROVE WITH CHANGES

The round-1 fixes are in the plan and match the code. The regex of `test/compact-hooks.test.mjs:104` still matches with the new row name in front. The checklist assert at `test/compact-hooks.test.mjs:385` still matches. The `write_run_settings` fns lists (`test/compact-hooks.test.mjs:314`, `test/bootstrap-project.test.mjs:3620`) need no new function. `checkReport()` accepts the main checkout report from a worktree `cwd` (`run-report.mjs:708-720`). Every How to verify command has an allow rule. One contradiction between sections goes into the published contract. That is the only blocking item.

### Blocking issues
- [Contracts / internal contradiction] The **Contracts** `reason` field says `no-range` (no `limit`) and `range-over-200` (`limit` over 200). The decision and Step 1 say something different. `no-range` means that both `offset` and `limit` are missing, and an offset-only call can be `range-over-200` (Step 2: "only `offset: 100` → `range-over-200`"; "only `offset: 750` → exit 0"). — plan:66 against plan:42 and plan:133-134 — Step 9 copies the **Contracts** text into `references/contracts.md`, so the published contract that item 14 reads gives the wrong meaning. Under that text, an offset-only deny with reason `range-over-200` and no `limit` is a contract violation. — Rewrite the `reason` bullet: `no-range` = no `offset` and no `limit` (after `num()`); `range-over-200` = the lines that `Read` returns, `min(limit ?? 2000, lines - (offset ?? 1) + 1)`, are over 200; `range` = an allowed read.

### Non-blocking concerns
- [Edge case / reference implementation] `relFile(file, top)` compares the stdin `file_path` with `topLevel()`. `git rev-parse --show-toplevel` returns the real path. On macOS, `os.tmpdir()` is `/var/folders/…`, a symlink to `/private/var/…`. So the test assert `file === 'src/orders.service.ts'` (plan:155) can fail, and a real run under a symlinked home gives an absolute `~` key and no map line. — evidence: `compact-hooks.mjs:180-185`; the existing pattern `run-report.mjs:802-809` calls `realpathSync(cwd)` before `path.relative` — Use `realpathSync` on the file (and on `top`) before `path.relative`, and say so in Step 1.
- [Hard rule mirror] Step 1 uses `Buffer.byteLength` in `logLine()`, but the import list has no `node:buffer`. The explicit `process` and `console` imports exist so that "a repo whose ESLint config has no Node globals still lints this file" (`compact-hooks.mjs:29`). `vscode-session-copy.mjs:22` imports `{ Buffer } from 'node:buffer'`. — Add `import { Buffer } from 'node:buffer'` to Step 1 and to the explicit-imports test. Also make the Hard rules built-in list (plan:48) match Step 1 (it does not name `node:child_process` and `node:url`).
- [How to verify can pass empty] `node --test --test-name-pattern "big-file rule" test/bootstrap-project.test.mjs` (plan:188) passes with 0 tests when the new test title does not hold "big-file rule". Step 10 gives no title. — Give the exact title, for example `big-file rule: one Timeline line per launch, on by default; AUTO_PIPELINE_BIG_FILE_RULE=0 turns it off`.
- [Contracts] `slug`, `project` and `session` can be `null` (`run()` gives `null` for a missing argument, plan:133), but the contract shows `null` only for `session`. For `offset` and `limit`, "the values of the call" is not clear for a string `"150"` or a float `150.5`: log the raw value or the `num()` value? Item 14 reads these fields. — Say "or `null`" for `slug` and `project`. Choose raw or `num()` for `offset` and `limit`, and state the JSON type.
- [Estimates vs measurements] The Context list of big files (plan:28) leaves out the largest files: `test/bootstrap-project.test.mjs` 5109 lines and `apps/dashboard/test/watcher.test.mjs` 6073 lines (the parent's example file). The template `auto-pipeline.sh` is 1278 lines (the repo copy is 1269). The files that the plan itself changes (template `run-report.mjs` 850 → about 900 after Step 3, `render.mjs` 1654, `auto-pipeline.sh` 1278) trigger the hook in its own later runs. — evidence: `wc -l` — Complete the list. This is information only.
- [Parent consistency] The plan says that parent item 14 "ranks the log". The parent only says "**Big files to split** … Waits for item 13 merged" (parent:144), and item 13 still says "not written yet". — Keep the claim as the plan's assumption, or ask the lead to update parent items 13 and 14 (this plan does not edit the parent; that is correct).
- [Tests wording] "Two hooks that append at the same time (two `spawn`s, 20 calls each)" (plan:157): one hook process handles one call. — Write "two parallel loops of 20 hook processes each, `BIG_FILE_LOG` in the temp folder".
- [Report layout] The launcher appends Timeline lines with `>>` at the end of the file (`auto-pipeline.sh:824,827`). When `## File map` is the last section, those lines land in it, and `setMapLines()` appends after them through `appendToSection()`. `mapLine()` skips them, because they do not match the map format, so nothing breaks. — Add one selftest case: a `## File map` with a launcher `- HH:MM:SS — …` line under it still gives the right map line, and `map` still replaces by path.

### Edge cases the plan should address
- The model writes the map path as `./src/x.ts` or as an absolute path. The hook key is `src/x.ts`, so no map line is found. Normalize a leading `./` in `setMapLines()`, or say in the skill text "no `./`, no absolute path".
- A `Read` of a big file in another checkout (the main checkout while the session stands in the worktree): the key is absolute with `~`, and no map line is found. This is acceptable; state it in the contract.
- A string `limit` with an `offset`, for example `{offset: 100, limit: "150"}`: with `num()` this counts as offset-only, 801 lines, so `range-over-200`. Confirm that this is the wanted result and that the log shows `limit: "150"` or `null`.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated (`topLevel` compact-hooks.mjs:180, `run()` :330, entry check :371, `checkReport` run-report.mjs:729, `OPTIONS` :55, `setFinishLines` :145, `usage()` sed `2,39p` auto-pipeline.sh:113, `write_run_settings` :293-342, `start_session` :814-828, render.mjs usageRows :624-636 and allow :654-677, AGENTS.md.tmpl:120, checklist.md:23-24 and :78, contracts.md `## Run report` :46 and `## Run report lines` :87, compaction window test bootstrap-project.test.mjs:4552, `chainSetup` :4421)
- [x] Reference implementation mirrored, deviations justified (missing: realpath and the `node:buffer` import, see above)
- [x] Breaking changes for changed symbols listed (consumer search done: `write_run_settings` callers in test/compact-hooks.test.mjs and test/bootstrap-project.test.mjs; only compact-hooks.test.mjs:339 asserts "no hooks"; `ROWS` in run-report.test.mjs:16)
- [x] Wiring & registration matches the code
- [x] Scope stays inside the goal; no open decision is taken silently (the numbers 800/200/150 "the owner gave": not verified, the owner request [17] is not in the repo)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope: N/A, no HTTP endpoint
- [x] Restart after dashboard changes respected (no apps/dashboard change)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected (made-up acme-api, order-notes, Ana Example)
- [x] Global rules affect every project respected (templates only, off switch)
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [ ] Contracts respected (the reason definition contradicts the decision; null fields)
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run: all have allow rules (`Bash(node --test*)`, `Bash(grep *)`, `Bash(node .claude/scripts/check-slot.mjs *)` in .claude/settings.json:25,36,38; no deny rule matches); the `--test-name-pattern` line can pass empty

```
Update the plan at .plans/20261210-102246-big-file-read-rule.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Rewrite the Contracts `reason` bullet so it matches the decision and Step 1: `no-range` = no offset and no limit (after num()); `range-over-200` = min(limit ?? 2000, lines - (offset ?? 1) + 1) is over 200, also for an offset-only call; `range` = allowed. Step 9 copies this text into references/contracts.md. (evidence: plan:66 against plan:42, plan:133-134)

SHOULD FIX:
1. In Step 1, realpath the file path (and top) before path.relative in relFile(): git rev-parse --show-toplevel gives the real path, and the macOS tmpdir is a symlink, so the test `file === 'src/orders.service.ts'` can fail. (evidence: compact-hooks.mjs:180-185; pattern run-report.mjs:802-809)
2. Add `import { Buffer } from 'node:buffer'` to Step 1 (logLine uses Buffer.byteLength) and to the explicit-imports test; make the Hard rules built-in list match Step 1 (node:child_process, node:url, node:buffer). (evidence: compact-hooks.mjs:29, vscode-session-copy.mjs:22, plan:48)
3. Give the exact title of the new test in test/bootstrap-project.test.mjs, with "big-file rule" in it, so the How to verify --test-name-pattern line cannot pass with 0 tests. (evidence: plan:142, plan:188)
4. In Contracts, say "or null" for slug and project, and state whether offset and limit are logged raw or as num() values, with their JSON type. (evidence: plan:60-67, plan:133)
5. Complete the Context list of big files with the wc -l values of test/bootstrap-project.test.mjs (5109), apps/dashboard/test/watcher.test.mjs (6073) and the template auto-pipeline.sh (1278). (evidence: plan:28)
6. Reword the parallel-writers test: two parallel loops of 20 hook processes each, BIG_FILE_LOG in the temp folder. (evidence: plan:157)
7. Add a selftest case: launcher `- HH:MM:SS — …` lines under a last `## File map` section do not break mapLine() or the replace by path. (evidence: auto-pipeline.sh:824,827)

ADD THESE EDGE CASES:
- A map line written with `./src/x.ts` or an absolute path: normalize it in setMapLines(), or forbid it in the skill text.
- A Read of a big file outside the session's checkout: absolute `~` key, no map line (state it in the contract).
- {offset: 100, limit: "150"}: confirm range-over-200 and what the log holds for limit.

Do not change anything the validation did not flag.
```
