**Validation round:** 1

## Plan validation: 20261213-002653-bootstrap-suggest-values.md

**Verdict:** NEEDS REWORK

TLDR: The design is sound, and most references are correct: render.mjs symbols, check-slot.mjs and suite-mark.mjs functions, contracts rows, test helpers. But four blocking items need fixes before a run. (1) One "How to verify" command has no allow rule. (2) The Hard rules section wrongly says the dashboard restart rule is not touched: the dashboard imports render.mjs. (3) The workers suggestion ignores a worker limit in the runner's config file, which is unsafe for shared-state e2e suites. (4) The unit-paths rule can leave out a folder that the unit suite needs. The fixes are local edits to the plan text, not a redesign.

### Blocking issues

- [Commands / headless allow rule] `node skills/bootstrap-project/scripts/render.mjs . --gaps` (plan line 161) matches no allow rule. `.claude/settings.json:4-54` has no `Bash(node skills/*` rule. `RUN_EXTRA_ALLOW` (`.claude/scripts/auto-pipeline.sh:81`) and the fixed rules of `write_run_settings()` (`auto-pipeline.sh:450-461`) have none either. The run stops as BLOCKED at this line. The command also cannot fail in a useful way: it only prints JSON. — Fix: remove the line. The CLI case "`render.mjs <repo> --gaps` on the Jest repo" in the new test file already covers it.

- [Restart after dashboard changes] Hard rules (plan line 37) says "not touched. No file under `apps/dashboard/` changes". But the dashboard imports render.mjs: `apps/dashboard/features/fleet/routes.mjs:8` (`import { templatesHash, baseBranch } from '../../../../skills/bootstrap-project/scripts/render.mjs'`) and `apps/dashboard/features/watcher/watcher-helpers.mjs:19`. After step 7, render.mjs also statically imports the new suggest.mjs. AGENTS.md says to restart when "apps/dashboard/features/ or anything they import" changes. — Fix: name the two importers in Hard rules, and say that the run report lists `npm run restart` under Open items (the worktree run does not restart).

- [Edge case / checklist contradiction: worker limit in the config file] Steps 1, 3 and 6 look for a worker limit only in flags on the command line (`--maxWorkers`, `--workers`, `--runInBand`, `--no-file-parallelism`, …). `references/checklist.md:81` says "leave it out when the project limits its workers itself". A Playwright suite with shared state often sets `workers: 1` in `playwright.config.*`. Jest can set `maxWorkers` in `jest.config.*` or under the `jest` key of package.json. Vitest can set `fileParallelism: false` or `poolOptions` in `vitest.config.*` or `vite.config.*`. A CLI flag `--workers=<workers>` overrides the config value. So the suggestion turns on parallel runs in a suite that the owner kept serial, and the suite becomes flaky. The proof run (step 13c) can pass by chance. The Context section names exactly such a repo ("an end-to-end repo whose script runs a preflight and a tenant setup … shared state"). — Fix: in step 2 (`repoFacts`), also read the runner config files that `git ls-files` lists (`playwright.config.*`, `jest.config.*`, `vitest.config.*`, `vite.config.*`, the package.json `jest` key). In step 3, return `{ reason: "the project limits its workers itself" }` when one of them sets `workers`, `maxWorkers`, `fileParallelism`, `poolOptions`, `maxThreads` or `singleThread`. Add one unit case for each runner (a config file with `workers: 1` gives no suggestion).

- [Edge case / wrong data: unit paths] Step 5 (plan line 95) leaves out a folder when "every tracked file in it matches `pipeline.e2ePaths`". The two lists overlap on purpose: the example answers have `^test/` in `e2ePaths` (`references/bootstrap.example.json:175`). A repo whose unit tests live in `test/unit/` and whose e2ePaths has `^test/` loses `^test/` from `unitPaths`. A change to a unit test then skips the Final run. This is against `checklist.md:84`: "when in doubt, list the path (a missing path skips a needed run)". The unit test of plan line 127 locks in this unsafe behaviour. — Fix: leave out a folder only when it holds no unit test file (the test-file regex of step 6). Do not use e2ePaths for this. Change the unit case of line 127 to match.

### Should fix

- [SKILL.md order and hand merges after --take] Step 13(b) does not say when `--take` runs relative to the Step 2 apply (`SKILL.md:49`). It also does not say what to do with the JSON result. Case 1: `--take` runs before `--apply` on an outdated setup. Then `AGENTS.md` matches neither render and goes to `mergeByHand` (`render.mjs:1554-1556`). Case 2: the result has `config` or `rehash: true`. Then the session has no rule for it. `references/unattended.md:55` already has the rule for `--set`. — Fix: say in step 13 that `--take` and `--decline` run after the apply. Handle `mergeByHand`, `config`, `rehash` and `outdated` as `unattended.md:55` handles them for `--set` (one line that points to that rule).

- [CLI: --gaps must be lenient and must write nothing] Step 10 makes only `--take` and `--decline` lenient (like `--set`). `--gaps` is not added to `lenient` (`render.mjs:1623`). An upgrade repo with a missing owner value then dies in `checkParams` before `--gaps` prints anything (`render.mjs:1625-1626`). That is the normal upgrade path where `pending` is not empty. Also, `--gaps` must return before the `firstPlanTs` write (`render.mjs:1661-1666`). The E2E "same bytes" test cannot catch that write, because `bootstrapRepo()` already sets `firstPlanTs` (`test/bootstrap-project-helpers.mjs:32`, a non-upgrade `--apply new`). — Fix: add `--gaps` to `lenient`, return early (next to `--unused`), and add a CLI case: `--gaps` on answers with a missing owner value gives exit 0.

- [Fresh setup: --gaps on an incomplete answers file] Step 13(a) runs `render.mjs <repo> --gaps` "before the summary" in Step 1. But `main()` dies on an answers file that `checkParams()` refuses (`render.mjs:1625-1626`). In a fresh setup, Step 1 saves the answers one by one, and the first full check is the render after the summary (`SKILL.md:37`). — Fix: run `--gaps` after the first `render.mjs <repo>` check passes, or say what the skill does when `--gaps` exits 1 in a fresh setup. Also say how a fresh setup saves an accepted value (a direct write of bootstrap.json, no `--take`) and that the proof run is skipped there (no `check-slot.mjs` yet).

- [Proof covers testScoped too] Step 13(c) proves only the test commands and shard values with a suite run. A taken `stack.commands.testScoped` (for example a Vitest version with no `--maxWorkers`) breaks every "Test (one file)" call and stays unproved. — Fix: when `testScoped` is taken, run "Test (one file)" on one unit test file before and after.

- [Shards gap that can never be taken] Step 6: the `pipeline.shards.full` gap applies when "`test` is set, the value is missing, the runner has a shard flag". The `stack.commands.test` gap applies only when the command has no `<workers>` mark. A command such as `pnpm exec jest --maxWorkers=<workers>` (the form checklist.md:81 tells a fresh setup to write) gets a shard suggestion of 4 and no command gap. `--take pipeline.shards.full` is then always refused (`render.mjs:211`). — Fix: the `test` gap also applies when the shards gap has a suggestion and the command has no `<shard>`. Add a unit case.

- [Package script hooks are skipped] Step 3 replaces `<pm> test` with a direct runner call. npm and pnpm run `pretest` and `posttest` around `<pm> test`, but `pnpm exec jest` does not run them. A `pretest` that builds or generates files is then lost, and "Test (full)" no longer runs the same thing (parent decision: "so 'Test (full)' runs the same tests"). — Fix: in step 3, a `pre<name>` or `post<name>` script gives the reason "the script has a pre or post script". Add one unit case.

- [A suggestion that checkParams refuses] The suggestion keeps the rest of the script (`<rest>`). A script with a quote, `$` or `\` (for example `jest --testPathIgnorePatterns='e2e'`) gives a suggestion that `--take` always refuses (`render.mjs:188`). — Fix: in step 4, give no suggestion when the result fails the command rule of `checkParams()`. The reason is "the script has quotes or shell characters". Add one unit case.

- [repoFacts failures give silent wrong data] Step 2: "empty list when `git ls-files` fails". `execFileSync` has a 1 MB default `maxBuffer`, so a large monorepo fails. An empty list gives no shard suggestion and an empty `unitPaths` suggestion, with no reason shown. An invalid `package.json` must also not throw: `--json` now calls `findGaps()`, and `upgrade-run.mjs:832` depends on `--json`. — Fix: set a large `maxBuffer`. When `git ls-files` fails, give no suggestion for `unitPaths` or `shards.full`, with the reason "cannot list the tracked files". An empty unit-paths list is never a suggestion. A `package.json` that does not parse counts as having no scripts. Add a unit case for the invalid package.json.

- [Reference signature mismatch] The Mirror line (plan line 57) gives `writeValues(repo, paramsFile, answers, next, label)`. Step 8 (plan line 104) gives `writeValues(repo, paramsFile, answers, prev, next, label)`. Step 9 also calls `checkParams(partsOff(next))` before `writeValues()`, but step 8 does not say whether the `checkParams` call at `render.mjs:1526-1528` moves into `writeValues` or stays in `setValues`. — Fix: use one signature, and say where `partsOff` and `checkParams` run. Also say the name of the first JSON key for `--take`/`--decline`: `setValues` prints `set: [...]` (`render.mjs:1583`), and contracts.md:286 lists that shape.

- [Fixture details that decide the result] (a) `repoFacts` uses `git ls-files`, which lists only tracked files, so the fixtures must `git add` the test files. Step 14 says only `git init`. (b) The example answers already have `pipeline.unitPaths` and `pipeline.shards: { full: 1, e2e: 1 }` (`bootstrap.example.json:191-198`), so the Jest case must delete both, or it finds no gap. (c) The Vitest case uses `package-lock.json`, but the example `stack.commands.test` is `pnpm test` (`bootstrap.example.json:23`), and the plan does not say whether the exec prefix comes from the lockfile or from the pm of the command. — Fix: state the three points in Tests and in step 2 or 3.

### Nits

- [Wording] Deviation reason (plan line 60): `big-file-guard.mjs` is a Read hook. It refuses reads of over 200 lines in a file over 800 lines (`.claude/scripts/big-file-guard.mjs:8-12`). It is not a size limit for a file. The reason still holds, but write "over the 800-line big-file read rule".
- [Docs] Step 12(b) changes the reply line at `checklist.md:157`, but the example block repeats the old reply line at `checklist.md:198`. Update both. Also give the example block one "💡 Values found in the repo" table.
- [Contract] Step 7: `pipeline.suggestDeclined` refuses a key that is not in `SUGGEST_FIELDS`. When a later change removes a field, every answers file that declined it fails `checkParams()`, and every render stops. Ignore unknown keys, or say that a field key is never removed.
- [CLI] Say what happens with `--take` together with `--set`, or with `--take` and `--decline` in one call (refuse it).
- [Retry] A second `--take` of the same key exits 1 ("not a gap"). `--set` can retry and lists the files as `done`. State this, so a session after a failed hand merge knows what to do.

### Edge cases the plan should address

- Worker limit in a runner config file (Playwright `workers`, Jest `maxWorkers`, Vitest `fileParallelism`): no workers suggestion. Without this rule, a serial e2e suite runs in parallel.
- A unit test folder that e2ePaths also covers: the folder stays in `unitPaths`.
- `pretest`/`posttest` scripts: the direct call skips them.
- A script with quotes or `$`: no suggestion that `--take` would refuse.
- A command with `<workers>` but no `<shard>`, together with a shards suggestion: the command must get `<shard>` too.
- `git ls-files` over 1 MB, or an invalid package.json: no silent empty suggestion, and no crash of `--json`, which upgrade-run.mjs uses.
- `--gaps` with a missing owner value (`pending` is not empty): it must still print the gaps.
- The owner takes `stack.commands.test` (with `--shard`) and declines `pipeline.shards.full`: the command runs as `--shard=1/1`. Jest, Vitest, node and Playwright accept this. State it.
- The owner declines `stack.commands.test` and takes `pipeline.shards.full`: `checkParams` refuses it. The report must not offer that combination as valid.
- `--take` before the Step 2 apply on an outdated setup: every changed file goes to `mergeByHand`.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (`OWNER_VALUES`, `ownerValues`, `partsOff`, `checkParams`, `setValues`, `setPath`, `unusedParts`, `main` in render.mjs; `needOf`, `shardCount`, `NO_WORKERS` in check-slot.mjs:132,166,234; `unitPathsOf` and exit 2 in suite-mark.mjs:327,604; contracts.md rows 232, 270, 272, 273 and the `--set` paragraph at 286; checklist rows at 81 and 84; `bootstrapRepo()` and `node()` in the helpers; the four test files of How to verify exist). Mismatch: the `writeValues` signature (Mirror vs step 8).
- [ ] Reference implementation mirrored, deviations justified (signature mismatch; the big-file reason is worded wrongly)
- [ ] Breaking changes for changed symbols listed (consumer search done): the `--json` and `--status` consumers are correct (`upgrade-run.mjs:832`, `routes.mjs:104`, `watcher-helpers.mjs:639`). Missing: the dashboard imports render.mjs (fleet/routes.mjs:8, watcher-helpers.mjs:19), which matters for the restart rule.
- [x] Wiring & registration matches the code (the static import, no cycle, the header comment, contracts.md)
- [x] Scope stays inside the goal; no open decision is taken silently (it follows the parent plan's "Decisions taken for the owner"; roadmap has no open decisions)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope: not applicable (no HTTP API). The CLI cases cover success, refusal and no write.
- [ ] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected (short generic lines; the runner table is in code)
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (no shared contract source; the new field is documented in contracts.md)
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`render.mjs . --gaps` has no rule)

```
Update the plan at .plans/20261213-002653-bootstrap-suggest-values.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Remove "node skills/bootstrap-project/scripts/render.mjs . --gaps" from How to verify: no allow rule matches it (.claude/settings.json:4-54, auto-pipeline.sh:81 and :450-461), so the headless run stops as BLOCKED. The CLI test case already covers --gaps.
2. Rewrite the "Restart after dashboard changes" line in Hard rules: the dashboard imports render.mjs (apps/dashboard/features/fleet/routes.mjs:8, apps/dashboard/features/watcher/watcher-helpers.mjs:19), and render.mjs will import suggest.mjs. Say that the run report lists `npm run restart` under Open items.
3. In steps 2, 3 and 6, also find a worker limit in the runner config files (playwright.config.*, jest.config.*, vitest.config.*, vite.config.*, the package.json "jest" key: workers, maxWorkers, fileParallelism, poolOptions, maxThreads, singleThread). A limit gives the reason "the project limits its workers itself" and no suggestion. Add one unit case for each runner. (evidence: references/checklist.md:81)
4. In step 5, leave out a folder only when it holds no unit test file. Do not use pipeline.e2ePaths for this. Change the unit case at plan line 127 to match. (evidence: references/checklist.md:84; bootstrap.example.json:175 has ^test/ in e2ePaths)

SHOULD FIX:
1. In step 13, say that --take and --decline run after the Step 2 apply, and handle mergeByHand, config, rehash and outdated as references/unattended.md:55 does for --set. (evidence: render.mjs:1554-1556, SKILL.md:49)
2. In step 10, add --gaps to the lenient modes (render.mjs:1623), and return before the firstPlanTs write (render.mjs:1661). Add a CLI case: --gaps with a missing owner value gives exit 0.
3. In step 13(a), run --gaps in a fresh setup only after the first render check passes, or say what happens when it exits 1. Say how a fresh setup saves an accepted value and that it skips the proof run. (evidence: render.mjs:1625-1626, SKILL.md:37)
4. In step 13(c), also prove a taken testScoped with "Test (one file)" on one unit test file, once before and once after.
5. In step 6, the stack.commands.test gap also applies when the shards.full gap has a suggestion and the command has no <shard>. Add a unit case. (evidence: render.mjs:211)
6. In step 3, a pre<name> or post<name> package script gives a reason and no suggestion. Add a unit case.
7. In step 4, give no suggestion when the result fails the command rule of checkParams (render.mjs:188), with the reason "the script has quotes or shell characters". Add a unit case.
8. In step 2, give git ls-files a large maxBuffer. When it fails, give no unitPaths or shards suggestion and show a reason. An empty list is never a suggestion. An invalid package.json counts as having no scripts (--json is used by upgrade-run.mjs:832). Add a unit case.
9. Use one writeValues signature in Mirror (line 57) and step 8 (line 104). Say where partsOff and checkParams run. Name the first JSON key of the --take and --decline output (setValues prints "set", render.mjs:1583).
10. In Tests, say that the fixtures git add their files, delete pipeline.unitPaths and pipeline.shards from the example answers (bootstrap.example.json:191-198), and set stack.commands.test to match the lockfile. Say whether the exec prefix comes from the lockfile or from the command.

ADD THESE EDGE CASES:
- The owner takes stack.commands.test (with --shard) and declines pipeline.shards.full: it runs as --shard=1/1.
- The owner declines stack.commands.test and takes pipeline.shards.full: checkParams refuses it. Do not offer this pair as valid.
- A second --take of the same key exits 1, unlike a --set retry.
- A removed SUGGEST_FIELDS key in pipeline.suggestDeclined: ignore it, or never remove a key.
- --take together with --set, or with --decline, in one call: refuse it.
- Update the reply line example at references/checklist.md:198 too.

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.
