# Plan: Bootstrap and resume settings defects

- **Base**: sprint/night-1223
- **Tickets**: #371, #427
- **Sprint**: night-1223
- **Lane**: full (R1 size: 5 files, limit 4)

## Goal

A setting that the owner made must survive an upgrade and a resume. One PR fixes two open defects of the bootstrap-project skill:

1. #371: an upgrade of the scaffolding drops the keys `enableAllProjectMcpServers` and `disabledMcpjsonServers` from `.claude/settings.json`.
2. #427: a resume restores the saved engines, but the step that it resumes starts on Claude, also when its engine is Codex.

Example of 1: the repo `acme-api` has `"enableAllProjectMcpServers": true`. Ana upgrades the scaffolding. Today the key is gone, and Claude Code asks again for each MCP server of the project. After this plan the key stays, and `.claude/bootstrap.json` holds it as `rules.enableAllMcpServers`.

Example of 2: the run `order-notes` has the test engine Codex. Codex is out of quota, so the Test step moves to Claude, and then the Claude session stops at its own limit. Later Ana resumes the run. Today Test starts on Claude. After this plan Test starts on Codex, and the Timeline says `codex test: started`.

## Context

- State of the tickets on `sprint/night-1223` (commit `26987a12` on origin; the local merge `44c252fc` has the same code): neither is fixed. #371: the settings template renders only `enabledMcpjsonServers`, and `mcpServersFromRepo()` of `render.mjs` reads only that key. #427: the `--resume` branch of the launcher template calls `start_session` with no seventh argument (the first Codex step), so the first session is always a Claude session.
- Root cause of #427: only the launch branch calls `codex_phase_for`. The resume branch never decides which step it resumes; it leaves that to the Claude session.
- Parent plan sections: `docs/roadmap.md`, "Bootstrap fleet upgrade" (every project gets the templates by its upgrade). No open decision of it is touched.
- Decisions taken for this plan: see `## Decisions taken for the owner`.
- Open decisions this plan does not take: None.
- Old data: no fix-up. A `bootstrap.json` with no new field is "not answered", and the render reads the value from the repo's `settings.json`, as it does for `rules.enabledMcpServers` today. A key that an earlier upgrade already dropped cannot come back by itself: git history has it. A report of an old run is read as it is.
- The plans dashboard needs one change. `lastSession()` in `apps/dashboard/core/watch.mjs` takes the last Claude session of the run log, and a Codex step adds no Claude session. Today each resume starts with a Claude session, so an old limit stop goes away. After this plan a resume can run only Codex and end as `FAILED: test` (the hook checks). The old limit stop would then count again, and the watcher would resume the run by itself, against "check the change by hand, then Resume". So a Codex step that started after the last Claude session ends the old stop. The log has the line `<time> codex <step>: started` for it already.
- Out of scope: a check of the local services before a Codex step. A launch that starts with Codex has no such check today, and a run that stopped with `BLOCKED: start <name>` resumes on Claude (Step 8), which checks them.

## Decisions taken for the owner

- D1: the two MCP keys become answers fields (`rules.disabledMcpServers`, `rules.enableAllMcpServers`) that follow the rules of `rules.enabledMcpServers` — the same pattern as PR #369, and the hash and the upgrade run already know it.
- D2: `enableAllProjectMcpServers: false` is kept too, not only `true` — a render must not remove a choice of the owner. The render never adds the key by itself, so it gives no new access.
- D3: the launcher, not the Claude session, decides the step of a resume, and only for Implement and Test — these are the only steps that run as one Codex session. The review engines of Verify already work on a resume.
- D4: the launcher picks Codex only when the report is clear. Any doubt (a stop state, a finished section with no cut line, a run that left the fast lane, open lint errors, a failed hook check, an empty submodule) keeps Claude, with a reason line — a Claude session can read the state, and Codex cannot. `FAILED: install` and `FAILED: submodules` stay on Claude on purpose: a resume does not run the install again, and Claude can find the cause.
- D5: after an earlier fallback of the same step, a resume tries Codex again only for `quota or rate limit`, `codex not available` and `mark failed` — in these cases Codex gave no complete result, so there is nothing for the partial test step to use. Codex can have changed files before a quota error; the new Codex session reads them first (Step 10). After any other reason (for example `tests failed: …` or `timeout`) Claude goes on, because it works on the open files of the Codex result.
- D6: the rule holds for each `--resume`: by hand, by the Resume button and by the auto-resume after a limit — they use one branch of the launcher.
- D7: a failed hook check of an earlier step also keeps a later Test resume on Claude — the report line does not name its step, and Claude is the safe side.

## Hard rules

- **Restart after dashboard changes**: `apps/dashboard/core/watch.mjs` changes. The run does not restart; its report lists `npm run restart` in the main checkout under Open items (after the merge and the pull).
- **No npm dependencies**: only Bash and Node built-ins.
- **Public repo: no private data**: made-up names only (`acme-api`, `order-notes`, Ana Example, `playwright`, `acme-docs`). The templates stay generic.
- **Global rules affect every project**: `skills/bootstrap-project/` changes, so each bootstrapped project gets the new launcher and settings template at its next upgrade. A project with none of the two MCP keys and no Codex engine gets the same behaviour as today. The root `CLAUDE.md` is not touched.
- **Never stop processes by name**: no new stop. The tests wait for the end of their own session chain.
- **Tests for logic changes**: each change has a test in the root `test/` folder, or in `apps/dashboard/test/` for `watch.mjs` (see Tests).
- **Docs: current state only**: `docs/plans-dashboard.md`, `contracts.md` and `checklist.md` get the new rules, with no history.

## Contracts

The project has no shared contract source. The answers file shape (`skills/bootstrap-project/references/contracts.md`, "bootstrap.json") gets two optional fields:

- `rules.disabledMcpServers[]`: a list of server names (the same name rule as `enabledMcpServers`), rendered as `disabledMcpjsonServers`, only when not empty.
- `rules.enableAllMcpServers`: a boolean, rendered as `enableAllProjectMcpServers`, only when set (`true` or `false`).

Consumers: `render.mjs` (`checkParams()`, `buildVars()`, `main()`) and `upgrade-run.mjs`.

## Reference implementation

- Closest existing pattern: `rules.enabledMcpServers` for #371, and the first Codex step of the launch branch (`codex_first`) for #427.
- Files read end to end: `test/bootstrap-project-mcp-servers.test.mjs`, `test/bootstrap-project-codex-steps.test.mjs`, `skills/bootstrap-project/templates/core/dot-claude/settings.json`, the two Codex skills `pipeline-implement` and `pipeline-test`, `phase-implement-test.md`. Read in the parts this plan touches: `render.mjs` (`checkParams()`, `buildVars()`, `mcpServersFromRepo()`, `takeValues()`, `main()`), `upgrade-run.mjs` (`paramsWrites`), `auto-pipeline.sh` (`engine_args()` to `start_session()`, the resume and launch branches), `apps/dashboard/core/watch.mjs` (`runLimit()`, `lastSession()`, `runLimitStop()`), `codex-step.mjs` (`staysReason()`, `finishCommand()`, `openWork()`), `test/bootstrap-project-helpers.mjs`.
- Mirror: `mcpServersFromRepo()` → `mcpSettingsFromRepo()`; `HAS_ENABLED_MCP_SERVERS` → `HAS_DISABLED_MCP_SERVERS`, `HAS_ENABLE_ALL_MCP`; `codex_first` of the launch → `codex_first` of the resume; `codex_phase_for()` → `resume_codex_phase()`.
- Deviations: `mcpServersFromRepo()` is replaced, not copied — one function reads the three keys in one file read. The resume needs a new function before `codex_phase_for()` — a launch always starts at Implement, a resume does not.

## Affected files

- `skills/bootstrap-project/scripts/render.mjs` — modified: the three MCP fields in checkParams, buildVars, the repo read and main
- `skills/bootstrap-project/scripts/upgrade-run.mjs` — modified: paramsWrites counts each missing MCP field
- `skills/bootstrap-project/templates/core/dot-claude/settings.json` — modified: the two new keys
- `skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh` — modified: resume_codex_phase, the resume branch, start_session, codex_step
- `apps/dashboard/core/watch.mjs` — modified: lastSession gives no session when a Codex step started after it
- `apps/dashboard/test/watch.test.mjs` — modified: the limit stop before a Codex step
- `skills/bootstrap-project/references/contracts.md` — modified: two field rows, the engine row and the engine paragraph
- `skills/bootstrap-project/references/checklist.md` — modified: the MCP row
- `test/bootstrap-project-mcp-servers.test.mjs` — modified: the two new keys, the renamed function
- `test/bootstrap-project-codex-steps.test.mjs` — modified: resume_codex_phase, the resumed chain, the rendered launcher
- `test/bootstrap-project-run-base.test.mjs` — modified: a full resume with a fake codex
- `test/bootstrap-project-helpers.mjs` — modified: launchRepo takes a fake codex, chainSetup takes a first log and handoff text
- `test/bootstrap-upgrade-run.test.mjs` — modified: an old hash with no MCP key still runs the checks
- `docs/plans-dashboard.md` — modified: "Engine per pipeline step"
- `changelog.d/20261223-bootstrap-and-resume-settings-defects.yaml` — new: the release note

This repo's own rendered launcher `.claude/scripts/auto-pipeline.sh` is not changed by the run: a headless run cannot write there. The owner runs `/bootstrap-project --upgrade` after the merge (Step 14).

## Wiring & registration

| Thing | Declared in | Exported by | Imported by the consumer | Registration points |
| --- | --- | --- | --- | --- |
| `mcpSettingsFromRepo()` | `render.mjs` | named export (replaces `mcpServersFromRepo`) | `upgrade-run.mjs`, `test/bootstrap-project-mcp-servers.test.mjs` | none |
| `HAS_DISABLED_MCP_SERVERS`, `DISABLED_MCP_SERVERS`, `HAS_ENABLE_ALL_MCP`, `ENABLE_ALL_MCP` | `buildVars()` | the vars object | the settings template | none (`--vars` lists them by itself) |
| `resume_codex_phase()` | `auto-pipeline.sh`, in the `@@IF MOD_CODEX@@` block | — | the resume branch of the same file | a stub in the `@@IFNOT MOD_CODEX@@` block |

## Breaking changes

- `mcpServersFromRepo()` goes. Its consumers are `render.mjs` `main()`, `upgrade-run.mjs` and its test file (`grep -rn mcpServersFromRepo skills test`); all change in this plan.
- `lastSession()` gives `{ objs: [], sessionId: null }` when a Codex step started after the last Claude session. Its consumers are `runLimit()`, `runLimitStop()` and `apps/dashboard/core/blocked.mjs`; each one reads "no session" today for a log with no session.
- `codex_step()` gets an optional seventh argument. Its one caller is `start_session()`.
- A repo with a settings file that is not valid JSON, and with `rules.enabledMcpServers` saved, rendered before; now the render stops with the message that exists today, because the two other keys cannot be read. A silent render would drop them.

## Steps

1. In `render.mjs`, next to `isMcpName`, add a constant `MCP_FIELDS` with one entry per field: the answers field, the settings key, the kind (`list` or `boolean`). In `checkParams()`, check the fields by it: a list → the text of today with the field name; `rules.enableAllMcpServers` not a boolean → `rules.enableAllMcpServers must be true or false`. An undefined field is fine.
2. Replace `mcpServersFromRepo(repo)` with `mcpSettingsFromRepo(repo, rules = {})`. It returns an object with the answers field and the value of each key that `settings.json` has and `rules` does not have (`undefined`). When `rules` has all three fields it returns `{}` and does not read the file. A missing file gives `{}`. The read errors keep their fixed texts and never quote the file. A list key that is not a list → `.claude/settings.json: <key> must be a list of server names`; `enableAllProjectMcpServers` that is not a boolean → `.claude/settings.json: enableAllProjectMcpServers must be true or false`. Only the keys whose field is missing are checked. Update its doc comment with one example.
3. In `main()`, use it: set each returned field on `answers.rules`, and set `mcpTaken` when there is at least one. The check of a bad server name covers both lists, and its message names the key and the field. Update the comments that name only `rules.enabledMcpServers`: the header text of `--apply`, `renderHash()`, `takeValues()`.
4. In `buildVars()`, add `HAS_DISABLED_MCP_SERVERS` and `DISABLED_MCP_SERVERS` (as the enabled pair), `HAS_ENABLE_ALL_MCP` (`typeof r.enableAllMcpServers === 'boolean'`) and `ENABLE_ALL_MCP` (the text `true` or `false`). In the settings template, add after the enabled block one `@@IF@@` block per key: `"disabledMcpjsonServers": @@DISABLED_MCP_SERVERS@@,` and `"enableAllProjectMcpServers": @@ENABLE_ALL_MCP@@,`.
5. In `upgrade-run.mjs`, change the import and the `paramsWrites` check: keep the guard `if (!paramsWrites && ctx.params.rules)`, so an earlier true (a new hash, another layout, a retired key) stays true. Inside it, `paramsWrites = Object.keys(mcpSettingsFromRepo(wt, ctx.params.rules)).length > 0`; an error still gives true. Update its comment.
6. Update `test/bootstrap-project-mcp-servers.test.mjs` (see Tests) and run it.
7. In the launcher template, add `resume_codex_phase()` after `codex_phase_for()` in the `@@IF MOD_CODEX@@` block, with a doc comment and one example, and the stub `resume_codex_phase() { return 0; }` in the `@@IFNOT MOD_CODEX@@` block. Arguments: report, handoff file, worktree, plan base. It prints `implement` or `test` when the resume starts with a Codex step, else nothing. It always returns 0, and each command is guarded for `set -euo pipefail`. First it finds the step:
   - The report has a line that starts with `PR: `, or a cut line (`cut_lines`) with `Verify starts`, `Document starts` or `Finish starts` → print nothing, write no line.
   - A cut line with `Test starts` → the step is `test` (section `## Tests`, `AUTO_PIPELINE_ENGINE_TEST`). Else the step is `implement` (section `## Implementation`, `AUTO_PIPELINE_ENGINE_IMPLEMENT`).
   - The engine value of the step is not exactly `codex` → print nothing, write no line.
8. In the same function, add the reasons that keep Claude. The first one that matches writes the Timeline line `<step> engine: claude (<reason>)`:
   - the status starts with `NEEDS DECISION`, `FAILED` or `BLOCKED`, except a `BLOCKED: preflight` status in a report with no `pipeline session started` line (no session ran, so there is no work to read; a failed preflight of a later resume writes the same status over an earlier stop state, and then Claude goes on) → `resume after <the first word or two: NEEDS DECISION, FAILED or BLOCKED>`
   - the report has a `lane: fast → full` line → `run left the fast lane`
   - the report has the section of the step, as a whole heading line (`## Tests` or `## Implementation`) → `<step> section is in the report`
   - the report has a line with `codex hook checks: failed` or `codex hook checks: not run` → `codex hook checks failed before`
   - the report has more lines with `codex hook checks: lint errors` than lines with `codex lint fixed` → `lint errors of codex are open` (a new Codex step would delete the lint file that the line names)
   - the last line `<step> engine: codex → claude (<why>)` has a `<why>` that is not `quota or rate limit`, `codex not available` or `mark failed` → `codex fell back before: <why>`
   - the step is `test` and there is no handoff file → `no handoff file`
   - a `path` of the worktree's `.gitmodules` is a missing or empty folder → `submodule <path> is not checked out`

   With no reason, call `codex_phase_for <step>` with the report, the worktree, the plan base and the handoff file: it writes its own reason line (fresh sessions 3, no skill, browser test in the plan). When it prints `codex`, print the step.
9. In the resume branch, after `chain` is set: `codex_first=""`, and only when `chain` is not empty `codex_first="$(resume_codex_phase "$report" "$RUNS_DIR/$slug-handoff.md" "$wt" "$plan_base")"`. A fast run and a run with fresh sessions off have an empty `chain`: they stay on Claude and get no reason line. Pass `"$codex_first"` as the seventh argument of `start_session`. The call stays after `engines_restore`, `engines_save` and `engine_line`. In the header comment, change the one line about the engines file in place (a resume starts the step that it resumes on its engine): `usage()` prints the lines 2 to 51, so the header keeps its number of lines.
10. In `start_session()`: set `resumed=yes` when `$2` contains ` --resume — RESUME MODE`, else empty. Pass it to `codex_step` as its seventh argument in the first pass only. In `codex_step()`, a set seventh argument adds this to the Codex prompt, before "Your final message": `An earlier session of this step stopped: the worktree can hold its uncommitted work. Read git status and git diff first, keep the work that matches the plan, and do the rest.` Then it adds `Read the run report <report> and the handoff file <handoff> for the state and the decisions of the run; never write them.` with the absolute paths; with no handoff file, it names only the report. Update the comments of both functions ("$7 = the first Codex phase (implement or test …)").
11. In `start_session()`, two more changes for a resumed chain:
    - The implement fallback with changed files uses `$2` as it is when `resumed` is set, so the prompt never has `--resume` two times.
    - Before the loop, set `log_offset` to the size of the log and make `start_mark` with `mktemp`. So a chain that runs only Codex writes `compaction skipped: no session id …` and never compacts an old session of the log.
12. In `apps/dashboard/core/watch.mjs`, change `lastSession()`. Before it removes the lines of the `/compact` session, look in all lines for the last one that matches `^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d codex (implement|test): started`. When it comes after the last init line and after the last `-> compacting session` line, return `{ objs: [], sessionId: null }`. The order matters: the cut removes all lines after the marker when no other session follows, so also the Codex line. Update its doc comment. Add the tests to `apps/dashboard/test/watch.test.mjs`.
13. Update the tests and the docs:
    - `test/bootstrap-project-helpers.mjs`: `launchRepo(plans, { gh, codex })`: `codex: true` writes `fakeCodex(<dir>/codex-rec)` to `bin/codex` and returns `codexRec`. Then `test/bootstrap-project-codex-steps.test.mjs` and `test/bootstrap-project-run-base.test.mjs` (see Tests). Run them.
    - `docs/plans-dashboard.md`, "Engine per pipeline step": replace `A ⟳ Resume starts on Claude.` with one new list item: a resume starts the Implement or Test step that it resumes on the engine of that step; when it stays on Claude and why (the reasons of Step 8); a Codex step after a Claude limit stop ends that stop; one example with real Timeline lines.
    - `contracts.md`: one row each for `rules.disabledMcpServers[]` and `rules.enableAllMcpServers`, that point to the rules of the `rules.enabledMcpServers[]` row; `resume_codex_phase()` in the row of `AUTO_PIPELINE_ENGINE_IMPLEMENT`; one sentence on it in the engine paragraph.
    - `checklist.md`: the row "Enabled MCP servers" becomes "MCP servers" and names the three fields.
    - Add the release note `changelog.d/20261223-bootstrap-and-resume-settings-defects.yaml` (`/changelog-entry`): `kind: fixed`, `audience: internal`, `scope: bootstrap-project`. Its summary ends with: after the merge, run `npm run restart` and `/bootstrap-project --upgrade`.
14. (owner, by hand) After the merge and the pull, run `npm run restart`, then `/bootstrap-project --upgrade` in this repo, so `.claude/scripts/auto-pipeline.sh` gets the change. The run lists both under Open items.

## Tests

### Unit tests

`test/bootstrap-project-mcp-servers.test.mjs`:

- An upgrade of a repo with `disabledMcpjsonServers: ["acme-docs"]` and `enableAllProjectMcpServers: true`, and with no such fields in the answers, keeps both keys in the stage, and the row of `settings.json` is `same` after the first apply. This is the bug of #371; it fails today.
- The same with `enableAllProjectMcpServers: false`: the key stays `false`.
- The three keys together: an answers file that has only `rules.enabledMcpServers` still takes the other two from the repo (the state of a repo after PR #369).
- `--upgrade --apply .claude/settings.json` and `--rehash` save the two fields in `bootstrap.json`.
- The answers win: `rules.enableAllMcpServers: false` and a repo value `true` render `false`.
- A repo with none of the keys renders the same text as before: no key, no empty line, no `@@`.
- An empty `disabledMcpjsonServers` list is saved as `[]` and renders no key.
- A bad value stops the render with exit 1 and names the key: `enableAllProjectMcpServers: "yes"`, `disabledMcpjsonServers: "playwright"`, `disabledMcpjsonServers: ["bad name"]`.
- `checkParams()`: `enableAllMcpServers` accepts undefined, true and false, and refuses `"true"`, `1` and `null`; `disabledMcpServers` follows the cases of `enabledMcpServers`.
- `mcpSettingsFromRepo()`: the cases of the old function, one call per key; with all three fields in `rules` it gives `{}` also for a broken file.

`test/bootstrap-project-codex-steps.test.mjs`:

- `resume_codex_phase` on a made-up report, one case per row of Steps 7 and 8: no cut line → `implement`; a `Test starts` cut line and a handoff file → `test`; `Verify starts` or a `PR: ` line → nothing and no line; engine `claude` → nothing and no line; each reason gives its exact line; `BLOCKED: preflight — see Diagnosis` with no `pipeline session started` line and `ENDED — …` give the step; `BLOCKED: preflight — see Diagnosis` with that line (a failed resume preflight after `FAILED: implement`) keeps Claude; a `### Tests` heading is no section; one lint line with one later `codex lint fixed` line gives the step; an empty submodule folder keeps Claude; an earlier fallback with `quota or rate limit`, `codex not available` or `mark failed` → `test`; with `tests failed: test/a.test.mjs` → Claude; two fallback lines → the last one counts; a plan with a browser test → the reason line of `codex_phase_for`.
- The resumed chain (`chainSetup`, a prompt that ends with ` --resume — RESUME MODE: made-up`), `codexFirst: 'test'`: one Codex call with `pipeline-test`, the sentence about the earlier session and the paths of the report and the handoff file (the test writes the handoff file before the chain starts), then a Claude session with `--start-at=verify`. The Test step never ran on Claude.
- The resumed chain with `codexFirst: 'implement'` and `test` on Codex: the sentence is in the first Codex prompt and not in the second.
- The resumed chain with a failed Codex test → the Claude prompt is the chain prompt with `--start-at=test --handoff=<file>`. With a failed Codex implement and a changed file → the Claude prompt is the resume prompt as given, with `--resume` one time.
- The resumed chain with a Codex implement that changes no file (the work was complete already) → the reason `no change`, and one Claude session with the resume prompt as given.
- The resumed chain with a Codex test that changes a file and exits 1 with `usage limit reached` → `quota or rate limit`, the file stays, and `resume_codex_phase` on that report gives `test`.
- The resumed chain that runs only Codex and ends `FAILED: test` (`FAKE_CODEX_COMMIT`), with an old init line and a large transcript of that session in the log → no `/compact` call, and a `compaction skipped: no session id` line. For these cases, `chainSetup().run()` takes the first text of the log and the first text of the handoff file as options (it removes both files today).
- A launch chain (no resume prompt) has no sentence about an earlier session.
- The rendered launcher: the resume call passes `"$codex_first"` as the last argument (this replaces the assertion that it passes no seventh argument), and `resume_codex_phase` comes after `engines_restore`. With the codex module off, the stub is there and `bash -n` passes.

`apps/dashboard/test/watch.test.mjs`:

- A session that a limit stopped, then the line `2026-12-23 10:00:00 codex test: started (output: x)`, outcome `failed` → `runLimitStop()` and `runLimit()` give null. They give the stop today.
- The same with a new Claude session after the Codex line that a limit stopped → the stop of the new session.
- The limit-stopped session, then `-> compacting session s-1 (210000 tokens)`, then the Codex line → null for both functions; one case with an init line of the compaction and one with only an error text.
- An old Codex line, then a Claude session that a limit stopped, then its `-> compacting session` line → the stop still counts.
- The text `codex test: started` inside a JSON line does not count.

`test/bootstrap-upgrade-run.test.mjs`:

- A keep of every file (`FAKE_MODE: 'keep-all'`, `setup({ change: false })` and a project line in the skill file, as the test with another layout does) with an old `renderHash` in `bootstrap.json` and no MCP key in `settings.json` → the checks run before and after the apply, as today. With no other write, only the hash makes `paramsWrites` true, so the test fails when Step 5 replaces the earlier value.

### End-to-end tests

No HTTP endpoint changes. The full launcher test is in `test/bootstrap-project-run-base.test.mjs`:

- The example of #427: `launchRepo(…, { codex: true })`, a launch with `AUTO_PIPELINE_FRESH_SESSIONS: '1'` and the test engine `codex` in the environment; the fake Claude session ends. The test adds the line `handoff: written; Test starts in a new session` and the line `test engine: codex → claude (quota or rate limit)` to the report, and writes the handoff file. Then `--resume <slug> --to-pr` with no engine environment and with `AUTO_PIPELINE_FRESH_SESSIONS: '1'` (the helper sets `0` for each call) → the fake codex gets one `exec` call with `pipeline-test`, and the Timeline has `restored from the last start` and then `codex test: started`. The fake codex writes no result block, so the step falls back, and `waitSessions(2)` sees one more Claude session with `--start-at=test`. Today the fake codex gets no call.
- The same run with `tests failed: test/a.test.mjs` as the reason → no Codex call, one more Claude session, and the reason line in the Timeline.

### Harness constraints

- The fake codex does no real work, so the tests prove the start of the step and its prompt, not the quality of the work of Codex on a tree that is part done. The run report names this limit under Open items.
- `pipelineBash` loads the functions by name with a pattern on `^name() {`: `resume_codex_phase` must start at column 1 and end with `}` at column 1. The test names `now`, `cut_lines`, `report_status`, `fresh_flag` and `codex_phase_for` with it.
- The tests need `jq` (`NO_JQ` skips them without it), as the other launcher tests do.

### AI output

None.

## Browser test

None — no screen changes. The plan view no longer shows an old limit note after a Codex step, and `watch.test.mjs` proves that. The Timeline lines of the report use the form that the dashboard shows today.

## How to verify

```bash
node .claude/scripts/check-slot.mjs one test/bootstrap-project-mcp-servers.test.mjs
node .claude/scripts/check-slot.mjs one test/bootstrap-project-codex-steps.test.mjs
node .claude/scripts/check-slot.mjs one test/bootstrap-project-run-base.test.mjs
node .claude/scripts/check-slot.mjs one test/bootstrap-project-chain.test.mjs
node .claude/scripts/check-slot.mjs one test/bootstrap-project-fresh-sessions.test.mjs
node .claude/scripts/check-slot.mjs one test/bootstrap-project-stacked-base.test.mjs
node .claude/scripts/check-slot.mjs one test/bootstrap-project-pipeline-skill.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/test/watch.test.mjs
node .claude/scripts/check-slot.mjs one test/bootstrap-upgrade-run.test.mjs
node .claude/scripts/check-slot.mjs one test/bootstrap-project.test.mjs
node .claude/scripts/changelog-validate.mjs --base origin/main
node .claude/scripts/check-slot.mjs full
```
