# Plan: bootstrap upgrade keeps the enabled MCP servers

- **Base**: main
- **Tickets**: #288
- **Sprint**: night-1217
- **Waits for**: claude-config plan 20261213-002653-bootstrap-suggest-values merged
- **Lane**: full (R1 size: 5 files, limit 4)

## Goal

`/bootstrap-project --upgrade` must not drop the MCP servers that a project enables from `.mcp.json`. Today a project can have `enabledMcpjsonServers` in its `.claude/settings.json`, but the template `skills/bootstrap-project/templates/core/dot-claude/settings.json` has no placeholder for it, so a render of the template has no such key and an upgrade can replace the file without the list. The project then loses its MCP servers.

This plan adds one answers field (`rules.enabledMcpServers` in `.claude/bootstrap.json`), a settings.json placeholder that renders it, and a fallback in `render.mjs`: when the field is missing, the render reads the current list from the repo's `.claude/settings.json` into the answers, so an upgrade keeps it and the next `--apply` saves it in `bootstrap.json`.

Example: project P1 has `"enabledMcpjsonServers": ["playwright", "github"]` in `.claude/settings.json` and no field in `bootstrap.json`. The upgrade run calls `render.mjs <wt> --upgrade --json`. The fallback fills `rules.enabledMcpServers = ["playwright", "github"]`, the stage `settings.json` has the same key, and the apply writes the field into `bootstrap.json`. The upgrade PR keeps both servers.

The plan serves the bootstrap fleet upgrade work (`docs/roadmap.md`, "Bootstrap fleet upgrade"): every project upgrades by itself, so no upgrade may drop a project setting.

## Context

- Parent plan sections: none (standalone plan). Background: `docs/roadmap.md` "Bootstrap fleet upgrade" and its parent plan `.plans/20261124-123512-bootstrap-fleet-upgrade-parent.md` (context only; this plan is not one of its children).
- Owner request: 2026-12-13, the owner said yes to the question of PR #285 (upgrade wave 7789610944d3712b).
- Decisions taken for this plan: see `## Decisions taken for the owner`.
- Open decisions this plan does not take: None.
- Old data: proof exists that such data is there (the bootstrap-collect-7789610944d3712b run found the list in project P1). The fallback reads the old shape (the list in `settings.json`) and adds it to the answers; it rewrites no other data.
- Not in scope: the other MCP keys of settings.json (`enableAllProjectMcpServers`, `disabledMcpjsonServers`), and a list in `.claude/settings.local.json` (a per-machine file that the render never writes). The request names only `enabledMcpjsonServers` of `.claude/settings.json`.
- Dependency: this plan waits for `.plans/20261213-002653-bootstrap-suggest-values.md` (ticket #246 plan 1) only for the merge order. Both change `checkParams()` and `main()` of `render.mjs` and add rows to `contracts.md` and `checklist.md`, in different places; this plan uses no part of that plan (`findGaps()`, `--take`, `suggest.mjs`).
- A repo whose `enabledMcpjsonServers` key is in another place of `settings.json` than the template block gets a `changed` row for `settings.json` at the upgrade, as any other moved key; the list itself is kept (the stage file has it).

## Decisions taken for the owner

- **Field name and place: `rules.enabledMcpServers` (list of server names).** `rules` already holds the other answers that only render into settings.json (`rules.extraAllow`, `rules.protectedPaths`).
- **The fallback is code in render.mjs, not a skill instruction.** The unattended upgrade run (`upgrade-run.mjs`) renders before any Claude session sees the files; only code makes sure that nothing is dropped. The interview row in `checklist.md` still names the field, for the summary.
- **The key renders only when the list is not empty** (an `@@IF HAS_ENABLED_MCP_SERVERS@@` block). So the settings.json of every other project stays byte for byte the same.
- **The fallback runs in every mode of render.mjs that has a repo** (new/adopt, `--upgrade`, `--status`, `--rehash`, `--set`, `--unused`), before checkParams. Each mode that writes the answers file (`--apply`, `--rehash`, `--set`, the first `firstPlanTs` write) then saves the field. The modes that the plan this one waits for adds (`.plans/20261213-002653-bootstrap-suggest-values.md`: `--gaps`, `--take`, `--decline`, `--line-free`) also come after the parse, so they get the fallback too: `--take` and `--decline` save the field as `setValues()` does, and `--gaps` and `--line-free` exit 1 on a broken `.claude/settings.json`. That is the same rule as for every other mode; the implementing run checks it after the merge of that plan. `--status` gives a hash that includes the list, so the dashboard shows "bootstrap update" for P1 until the upgrade saves the field (expected: the templates hash changes with this plan anyway).
- **A repo settings.json that the render cannot use stops the render, instead of a silent drop:** a file that exists but cannot be read, is not JSON or is not a JSON object gives a fixed `cannot read .claude/settings.json: <reason>` text that never quotes the file (step 4); an `enabledMcpjsonServers` key that is there but is not a list (null, a string, an object) gives `.claude/settings.json: enabledMcpjsonServers must be a list of server names`. Only a missing file (ENOENT) or a file with no `enabledMcpjsonServers` key leaves the field missing. Effect: `--status` also exits 1 on such a repo, so the dashboard shows its error state and `upgrade-run.mjs` stops at its `--status` call until the owner fixes the file.
- **The fallback copies the list as it is** (also an empty list and duplicate names). checkParams refuses a name that is not a server name (`/^[\w.-]{1,64}$/`), so a bad name stops the render with a clear error and is never dropped in silence.
- **The answers example has no `rules.enabledMcpServers` key.** Missing means "not answered" (the fallback reads the repo); an empty list means "answered: none". An adopt answers file built from the example then keeps the repo list.
- **Unattended upgrade paths need no code change.** `renderHash()` (`render.mjs:1445`) hashes the rendered files, not the answers. For P1 the first upgrade after this plan has a hash that differs from the saved `renderHash` (the saved one was made by templates with no `enabledMcpjsonServers` key; the recovered non-empty list renders the key), so the early "nothing to upgrade" exit of `upgradeInWorktree()` (`upgrade-run.mjs:845`, `ctx.saved === hash`) does not happen, and `paramsWrites` (`:899`, `ctx.saved !== hash`) is true, so the checks run and the `--apply` call (`:914`) writes the field into `bootstrap.json`, which the run stages (`:945`). Known limit: when the saved hash already matches the render with the recovered list (the field was saved once and later removed by hand, or the recovered list is empty and renders nothing), the run can end with "nothing to upgrade" and not save the field. Nothing is dropped then: each later render reads the list from the repo again, and the next upgrade with a new hash saves it. Reason: the request is "never drop the list"; a runner change only to save a field that the render already recovers adds code to `upgrade-run.mjs` for no visible effect.
- **The dashboard status cache is not changed.** `bootstrapStatus()` in `apps/dashboard/features/settings/routes.mjs` keys its cache on the mtime of `bootstrap.json` and of the skill, with a 10-minute TTL. A change of only `.claude/settings.json` (for example a repaired file) shows on the dashboard within 10 minutes; the upgrade that saves the field changes `bootstrap.json`, which refreshes the cache at once. No dashboard code changes for it.
- **After the field is saved, `bootstrap.json` decides the list, as for every other answer.** A server that the owner adds only to `.claude/settings.json` later makes the upgrade render show `settings.json` as `changed`. The unattended session then merges the file: the repo file stays the base and project content stays (`skills/bootstrap-project/references/unattended.md:17`), and `decisions.json` lists what was kept and dropped, so the PR shows it. No MCP-only reconciliation code. Reason: `rules.extraAllow` and the other settings answers work the same way; a second source of truth for one key would make the answers file unreliable.
- **No MCP-only check of a merged `settings.json`.** `checkDecisions()` (`upgrade-run.mjs:312`) checks every merged file for its type and leftover placeholders only; a check that a merge kept one key would be one rule for one key of one file. Reason: out of scope of this request (the bug is the render with no key); a general check of merged files is a separate change.
- **`--set` on such a repo reports `outdated: true`** until an upgrade saves the field (the saved hash was made without the list). Expected: the setup is out of date until then.

## Hard rules

- **Restart after dashboard changes:** applies. `apps/dashboard/features/fleet/routes.mjs` and `apps/dashboard/features/watcher/watcher-helpers.mjs` import `render.mjs`, so after the merge lands in the main checkout, run `npm run restart`. The pipeline run works in a worktree and does not restart: its report lists the restart under Open items. (The imported functions `templatesHash` and `baseBranch` do not change.)
- **No npm dependencies:** kept. Only `node:fs` and `node:path`, which `render.mjs` already imports.
- **Public repo: no private data:** kept. The template stays generic (the list comes from the answers); the tests use made-up names (`playwright`, `acme-docs`); no project name of P1 is written.
- **Global rules affect every project:** the skill is symlinked into `~/.claude/skills/`, so every project gets it. The change is generic and has no effect on a project without the list (the key renders only for a non-empty list).
- **Never stop processes by name:** not touched. No process is started or stopped.
- **Tests for logic changes:** a new test file `test/bootstrap-project-mcp-servers.test.mjs` (run by `npm test`).
- **Docs: current state only:** `contracts.md` and `checklist.md` get one row each, current state, one line per row.

## Contracts

The answers file shape (`skills/bootstrap-project/references/contracts.md`, answers table) gets a new optional field `rules.enabledMcpServers[]`. Consumers: `render.mjs` (`checkParams()`, `buildVars()`, `main()`), and through `checkParams()` / `renderAll()` also `skills/bootstrap-project/scripts/verify.mjs:21` (uses at `:226`, `:235`, `:250`) and `skills/bootstrap-project/scripts/register.mjs:19` (use at `:44`). Both pass the answers file as it is: a missing field stays valid, a bad list gets the same checkParams error. Old answers files without the field stay valid.

## Reference implementation

- Closest existing pattern: `rules.extraAllow` → `SETTINGS_ALLOW` in `buildVars()` (an answers list that renders into `.claude/settings.json`), and the `@@IF <SWITCH>@@` blocks of the templates for a part that renders only on a condition.
- Files read end to end: `skills/bootstrap-project/templates/core/dot-claude/settings.json`, `skills/bootstrap-project/scripts/render.mjs` (`checkParams()`, `OWNER_VALUES`, `buildVars()` allow/deny part, `renderText()`, `renderAll()`, `plan()`, `renderHash()`, `setValues()`, `main()`), `skills/bootstrap-project/scripts/upgrade-run.mjs` (`upgradeInWorktree()`), `test/bootstrap-project-helpers.mjs` (`bootstrapRepo()`, `node()`), `test/bootstrap-project-run-rules.test.mjs` (the settings.json test that uses `rules.extraAllow`).
- Mirror: `rules.extraAllow` in checkParams/buildVars → `rules.enabledMcpServers`; `SETTINGS_ALLOW` → `ENABLED_MCP_SERVERS` (same `JSON.stringify(..., null, 2).replace(/\n/g, ...)` form); `HAS_RULE_TESTS`-style switch → `HAS_ENABLED_MCP_SERVERS`.
- Deviations: `mcpServersFromRepo(repo)` reads a repo file to fill an answer. No other answer is read from the repo by code (the interview copies them by hand) — the unattended upgrade renders before any session, so only code can keep the list.

## Affected files

- `skills/bootstrap-project/templates/core/dot-claude/settings.json` — modified: the `@@IF HAS_ENABLED_MCP_SERVERS@@` block with the enabledMcpjsonServers key
- `skills/bootstrap-project/scripts/render.mjs` — modified: checkParams rule, two vars in buildVars, new exported mcpServersFromRepo(repo), the fallback in main()
- `skills/bootstrap-project/references/contracts.md` — modified: one row for rules.enabledMcpServers
- `skills/bootstrap-project/references/checklist.md` — modified: one row in "Find these yourself"
- `test/bootstrap-project-mcp-servers.test.mjs` — new: the tests below
- `changelog.d/20261213-bootstrap-keep-mcp-servers.yaml` — new: the release note

## Wiring & registration

No new wiring — no model, module, route, queue or cross-module provider. `mcpServersFromRepo` is an export of `render.mjs`, used in its own `main()` and by the test through the `render` import of `test/bootstrap-project-helpers.mjs`. The new test file matches the `test/*.test.mjs` glob of the `npm test` script in `package.json`.

## Breaking changes

None. The field is optional; answers files without it render as before (with the fallback reading the repo). The rendered settings.json of a project without the list does not change. `verify.mjs` and `register.mjs` (consumers of `checkParams()`) were checked: they accept a file without the field. A repo that has an empty `"enabledMcpjsonServers": []` loses that empty key at its next upgrade (the template renders no key for an empty list); no server is lost.

## Steps

1. `skills/bootstrap-project/scripts/render.mjs` → `checkParams()`: after the `rules.validatorLimits` check, add: `rules.enabledMcpServers` must be undefined or a list of texts that each match `/^[\w.-]{1,64}$/`; error text `rules.enabledMcpServers must be a list of MCP server names (letters, digits, ".", "_", "-"); when bootstrap.json has no such field, the list comes from enabledMcpjsonServers in .claude/settings.json`.
2. `render.mjs` → `buildVars()`: compute `const mcp = arr(r.enabledMcpServers).map((x) => str(x)).filter(Boolean)`; add to `vars` next to `SETTINGS_HOOKS`: `HAS_ENABLED_MCP_SERVERS: mcp.length > 0` and `ENABLED_MCP_SERVERS: JSON.stringify(mcp, null, 2).replace(/\n/g, '\n  ')`.
3. `skills/bootstrap-project/templates/core/dot-claude/settings.json`: between the `"hooks"` line and `"attribution"`, add three lines: `@@IF HAS_ENABLED_MCP_SERVERS@@`, `  "enabledMcpjsonServers": @@ENABLED_MCP_SERVERS@@,`, `@@END@@`.
4. `render.mjs`: add the exported function `mcpServersFromRepo(repo)` (doc comment in ASD-STE100) near `submodulePaths()`: it reads `<repo>/.claude/settings.json`; a missing file (ENOENT) gives `null`; any other read error throws `cannot read .claude/settings.json: <error code>` (only the code, for example `EACCES`; an error with no code gives `cannot read .claude/settings.json: read error`); a file that is not JSON throws the fixed text `cannot read .claude/settings.json: it is not valid JSON` (never the parser message: it can quote file text, and the dashboard shows the first lines of stderr); valid JSON whose top level is not an object (`isAnswers()` is false: null, a list, a number) throws `cannot read .claude/settings.json: it is not a JSON object`; a file with no `enabledMcpjsonServers` key gives `null`; a key that is an array gives that array; a key with any other value (null, a string, an object) throws `.claude/settings.json: enabledMcpjsonServers must be a list of server names`.
5. `render.mjs` → `main()`: right after the answers file is parsed (before `lenient` and `checkParams`), when `isAnswers(answers)` and `isAnswers(answers.rules)` (a non-object `rules` gets no fallback; checkParams then refuses it with `rules.hard needs at least one rule`, as today) and `answers.rules.enabledMcpServers === undefined`, call `mcpServersFromRepo(repo)` (catch its error and `die()` with the message); when it gives a list, set `answers.rules.enabledMcpServers = list`. The later writes of `answers` (`--apply`, `--rehash`, `--set` through `setValues`, the `firstPlanTs` write) then save it. Do not add the field to `skills/bootstrap-project/references/bootstrap.example.json` (missing = not answered).
6. `skills/bootstrap-project/references/contracts.md`: after the `rules.protectedPaths[], rules.extraAllow[]` row, add a row `rules.enabledMcpServers[]` | list | no | the MCP servers of `.mcp.json` that the project enables; rendered as `enabledMcpjsonServers` in `.claude/settings.json` (only when not empty). Missing = not answered: render.mjs then reads the list from the repo's current `.claude/settings.json`, and the next write of the answers saves it. An empty list = answered, none. After the field is saved, `bootstrap.json` decides the list: to add or remove a server, change the field and run `--upgrade` (a server removed only from `settings.json` comes back at the next upgrade). A server name outside letters, digits, `.`, `_` and `-` stops the render (also the unattended upgrade): rename the server in `.mcp.json` and `settings.json`, or set the field by hand without it.
7. `skills/bootstrap-project/references/checklist.md`, section "Find these yourself": after the "Protected files, extra allow rules" row, add a row: Enabled MCP servers | `rules.enabledMcpServers` | adopt and upgrade: the `enabledMcpjsonServers` list of the current `.claude/settings.json` (render.mjs copies it by itself when the field is missing); else leave the field out (never write an empty list for a repo that has a list).
8. Write `test/bootstrap-project-mcp-servers.test.mjs` (cases in Tests).
9. Add the release note `changelog.d/20261213-bootstrap-keep-mcp-servers.yaml` with `/changelog-entry` (kind fixed, audience internal, scope bootstrap-project).

## Tests

### Unit tests

All in `test/bootstrap-project-mcp-servers.test.mjs`, with `bootstrapRepo()`, `node()` and `render` from `test/bootstrap-project-helpers.mjs`:

- **Answers field renders the key:** `bootstrapRepo((p) => { p.rules.enabledMcpServers = ['playwright', 'acme-docs']; return p; })` → `JSON.parse(.claude/settings.json).enabledMcpjsonServers` deep-equals `['playwright', 'acme-docs']`. Fails without steps 2–3.
- **Empty or missing field renders no key:** the example answers (no field, no list in the repo) and answers with `rules.enabledMcpServers = []` → settings.json has no `enabledMcpjsonServers` key. Proves other projects do not change.
- **Adopt keeps the repo list:** its own setup, not `bootstrapRepo()` (that helper renders with `--apply new` at once): a new git repo with a `package.json` (no render yet) whose `.claude/settings.json` has `"enabledMcpjsonServers": ["playwright"]`, and the example answers (no field) as `bootstrap.json`; run `render.mjs . --stage <dir> --apply new` (new/adopt mode, no `--upgrade`) → the stage settings.json has `["playwright"]`, the repo settings.json still has the list (its row is `changed`, so `--apply new` does not write it), and `bootstrap.json` has the field (the `--apply` write saved it; the example already has `firstPlanTs`, so that write does not run).
- **Rehash saves the field:** field missing, list in settings.json; `render.mjs . --rehash` → `bootstrap.json` has `rules.enabledMcpServers` = the list.
- **A non-list value stops the render:** settings.json `"enabledMcpjsonServers": "playwright"` (and `null`), field missing → `render.mjs . --upgrade` exits 1, stderr has `enabledMcpjsonServers must be a list`.
- **Upgrade keeps the repo list (the bug):** `bootstrapRepo()` with `rules.enabledMcpServers = ['playwright']` (so the repo settings.json has the key in its rendered place), then delete the field from the repo's `bootstrap.json` (the state of P1); run `render.mjs . --upgrade --json --stage <dir>` → the stage `.claude/settings.json` has `enabledMcpjsonServers` = `["playwright"]`, and the JSON row of `.claude/settings.json` has status `same`. Fails without step 5 (the stage file has no key, the row is `changed`).
- **Apply saves the field:** the same repo state (field deleted), `render.mjs . --upgrade --stage <dir> --apply .claude/settings.json` → `bootstrap.json` has `rules.enabledMcpServers` = `['playwright']`, and the repo settings.json still has the list.
- **The answers win over the repo:** field `['acme-docs']` in bootstrap.json and `['playwright']` in settings.json → the stage settings.json has `['acme-docs']` (the fallback runs only when the field is missing).
- **Status hash includes the list:** with the field missing and the list in settings.json, `render.mjs . --status` gives the same `hash` as with the field set to that list in bootstrap.json.
- **Bad name stops the render:** settings.json list `['bad name']`, field missing → `render.mjs . --upgrade` exits 1 and stderr names `rules.enabledMcpServers`.
- **Broken settings.json stops the render and shows no file text:** settings.json is `{ "token": "sk-test-0000", not json`, field missing → exit 1, stderr has `cannot read .claude/settings.json: it is not valid JSON`, and stderr does not contain `sk-test-0000`.
- **A non-object top level stops the render:** settings.json is `null`, and in a second case `[]` → exit 1, stderr has `it is not a JSON object`.
- **mcpServersFromRepo:** no file → `null`; a file with no key → `null`; a list → the list; a string value → throws; a file with mode `000` → throws `cannot read .claude/settings.json: EACCES` (the case is skipped when `process.getuid?.() === 0`, because root reads the file).
- **Duplicates are kept:** `bootstrapRepo()` (no field), then write `"enabledMcpjsonServers": ["playwright", "playwright"]` into the repo's `.claude/settings.json` → `render.mjs . --upgrade --json --stage <dir>` gives a stage settings.json with the same two entries, and `render.mjs . --rehash` saves both in `bootstrap.json`.
- **An empty repo list is "answered: none":** `bootstrapRepo()` (no field), then write `"enabledMcpjsonServers": []` into the repo's `.claude/settings.json` → `render.mjs . --rehash` saves `rules.enabledMcpServers = []`; `render.mjs . --upgrade --json --stage <dir>` gives a stage settings.json with no `enabledMcpjsonServers` key.
- **The suggest-values modes (only when they exist at implementation time):** after the merge of `.plans/20261213-002653-bootstrap-suggest-values.md`, one case: field missing, list in settings.json, `render.mjs . --take <a key of that plan>` (as its tests call it) → `bootstrap.json` has the field too.
- **A matching hash keeps the list without a write (the known limit):** `bootstrapRepo()` with `rules.enabledMcpServers = ['playwright']`, `render.mjs . --rehash`, then delete the field from `bootstrap.json` → `render.mjs . --status` gives `hash` equal to `saved` (the runner would end with "nothing to upgrade"), and `render.mjs . --upgrade --json --stage <dir>` gives the row `same` for `.claude/settings.json` with the list in the stage file (nothing is dropped).

### End-to-end tests

None: the project has no HTTP API change, and the render is a CLI that the unit tests call as a child process (`node()`).

### Harness constraints

The tests do not run `upgrade-run.mjs` end to end (it needs a remote, a worktree and a Claude session). The upgrade case is proven at the `render.mjs --upgrade --json` call that `upgradeInWorktree()` makes, and at the `--apply` call it makes after the merge.

### AI output

None.

## Browser test

None — the change is a CLI script and a template; no screen changes.

## How to verify

```bash
node .claude/scripts/check-slot.mjs one test/bootstrap-project-mcp-servers.test.mjs
node .claude/scripts/check-slot.mjs one test/bootstrap-project-run-rules.test.mjs
node .claude/scripts/check-slot.mjs one test/bootstrap-project.test.mjs
node .claude/scripts/check-slot.mjs full
```

The release note is checked by `/changelog-entry` in step 9 (it runs the changelog validator itself).
