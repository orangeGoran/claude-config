**Validation round:** 1

## Plan validation: 20261216-231331-stale-tests-and-client-name-cleanup.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Edge cases / Goal not met] The "sealed git setup" of Step 4 does not seal the default global ignore file. Git reads `$XDG_CONFIG_HOME/git/ignore` (or `~/.config/git/ignore` when XDG_CONFIG_HOME is not set) as the default `core.excludesFile`, also when `GIT_CONFIG_GLOBAL=/dev/null` and `GIT_CONFIG_NOSYSTEM=1`. Those two variables only stop git from reading the config files; they do not change the default of `core.excludesFile`. — Plan lines 40, 94 (the block sets only GIT_CONFIG_GLOBAL and GIT_CONFIG_NOSYSTEM); `skills/bootstrap-project/templates/core/dot-claude/scripts/ship.selftest.mjs:203-207` and `:265-268` (the two subtests that depend on `.env.local` and `.claude/settings.local.json` being visible to `git status` and `git add`). — A test worker or a machine with `~/.config/git/ignore` that lists `.env*` still fails the same 2 subtests after this plan, so #348 stays open for that case. The Step 5 test does not find it, because it injects the ignore file only through `GIT_CONFIG_COUNT`, which Step 4 deletes. — Fix: in Step 4, after the delete loop, also pin the excludes file: `process.env.GIT_CONFIG_COUNT = '1'; process.env.GIT_CONFIG_KEY_0 = 'core.excludesFile'; process.env.GIT_CONFIG_VALUE_0 = '/dev/null';` (or set `XDG_CONFIG_HOME` to an empty temp folder). In Step 5, add a second case that writes `<dir>/xdg/git/ignore` with `.env*` and `.claude/settings.local.json` and runs the self-test with `XDG_CONFIG_HOME: <dir>/xdg` (no GIT_CONFIG_*), and assert `# fail 0`. Update the Decisions bullet (line 40) and Tests (line 108) to match.

### Non-blocking concerns

- [Estimates vs measurements] The counts "54 tests, 51 pass, 3 fail" (line 12) and "73 tests, 71 pass, 2 fail" (line 19) were not re-run in this review (review by reading only). The source text confirms the 3 stale asserts: `apps/dashboard/test/chat-pr-checklist-modules.test.mjs:766` expects `aria-pressed`, while `apps/dashboard/features/checklist/view.js:32` writes `aria-current="true"`; `apps/dashboard/test/dashboard-scope-page.test.mjs:36` expects `if (look) (`, while `apps/dashboard/features/plans/plan-detail.js:66-67` has the comment line and `if (look && p.kind !== 'ck')`; `dashboard-scope-page.test.mjs:97` expects `tabsShown(tabs,`, while `apps/dashboard/features/tabs/session-tabs.js:163` has `tabsShown(tabsPinFirst(tabs, isCkKey),`. Not verified: the counts themselves.
- [Tests] Step 5's `--test-name-pattern "left out|staged env"` also matches the pure test "left out paths exclude secrets and other plans" (`ship.selftest.mjs:24`), so 3 tests run, not 2. The assert `# pass` >= 2 still holds; consider `>= 3` so the assert fails when one of the two git subtests is skipped or renamed.
- [Tests] The guard test (Step 9, Tests line 109) checks only `client` and the 3 path keys. A real name in `name`, `short` or `group` passes. Consider also asserting that every `name` and `group` starts with a made-up prefix (`acme-` or `docs-`), or that no value outside the path keys contains `~/` or a capitalized name other than `Acme`. Also note: hard-coding `Acme` makes a later made-up client (for example `Nimbus Example Co`) fail; say in the test comment that this is on purpose.
- [Scope] The repo copy `.claude/scripts/ship.selftest.mjs` stays different from the template until the owner does Step 6. No test compares the two today (search for `ship.selftest` in `test/` finds only `test/ship-script.test.mjs` and `test/bootstrap-project-ship-rules.test.mjs`, neither compares bytes), so the run stays green. The run report must list Step 6 under Open items, next to the restart.
- [Docs] Step 4's comment text is fine; keep it ASD-STE100 and one line.

### Edge cases the plan should address

- A machine with `~/.config/git/ignore` (the git default excludes file, read with no config) that hides `.env*` — the blocking item above.
- A machine with `commit.gpgsign=true` or a global hook path — the seal removes them too (good); the plan could name it as a reason, since the selftest commits.
- A test worker that sets its own `GIT_CONFIG_COUNT` (for example `protocol.file.allow`, as `apps/test-worker/test/warm-folders.test.mjs:12` shows) — Step 4 deletes it. The selftest passes `-c protocol.file.allow=always` itself at `ship.selftest.mjs:159`, `:248`, `:380`, so this is safe; say so in the plan.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (plan-detail.js:65-67, session-tabs.js:163-164, view.js:24-37, ship.selftest.mjs repoTest at :86, test/ship-script.test.mjs first test, merge-parent-script.test.mjs:14, warm-folders.test.mjs:625, the example JSON, the plan-rows.js comment at :106; the template and the repo copy are byte-identical today)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: `git grep pipeline-projects.example` finds only comments, docs and old `.plans/` files)
- [x] Wiring & registration matches the code (`package.json` test script names `test/*.test.mjs`)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoint)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected (the plan text names no client; after the change, `git grep` outside `.plans/` finds the name only in the 2 files this plan edits)
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)`, `Bash(node .claude/scripts/changelog-validate.mjs*)`, `Bash(grep *)` in `.claude/settings.json`; no deny rule matches; the test commands go through check-slot)
- [ ] The ship self-test is sealed from every machine git setting (see the blocking item)

```
Update the plan at .plans/20261216-231331-stale-tests-and-client-name-cleanup.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Seal the default global ignore file too. GIT_CONFIG_GLOBAL=/dev/null does not stop git from reading $XDG_CONFIG_HOME/git/ignore (or ~/.config/git/ignore), the default core.excludesFile. In Step 4, after the delete loop, add process.env.GIT_CONFIG_COUNT = '1'; process.env.GIT_CONFIG_KEY_0 = 'core.excludesFile'; process.env.GIT_CONFIG_VALUE_0 = '/dev/null'; (or set XDG_CONFIG_HOME to an empty temp folder). In Step 5, add a second case that writes <dir>/xdg/git/ignore with .env* and .claude/settings.local.json and runs the self-test with XDG_CONFIG_HOME=<dir>/xdg and no GIT_CONFIG_* keys; assert exit 0 and # fail 0. Update the Decisions bullet and the Tests bullet of the ship self-test to match. (evidence: plan lines 40, 94, 95, 108; skills/bootstrap-project/templates/core/dot-claude/scripts/ship.selftest.mjs:203-207, :265-268)

SHOULD FIX:
1. In Step 5, assert # pass >= 3: the name pattern also matches "left out paths exclude secrets and other plans". (evidence: ship.selftest.mjs:24, :203, :265)
2. In the guard test, also check that no real name can hide in name, short or group (for example every name and group starts with acme- or docs-), and say in a comment that only made-up values are allowed. (evidence: scripts/pipeline-projects.example.json:4-18)
3. Say in How to verify or Hard rules that the run report lists Step 6 (owner copies the template to .claude/scripts/ship.selftest.mjs) under Open items, next to the restart. (evidence: plan line 96)

ADD THESE EDGE CASES:
- A machine with ~/.config/git/ignore that hides .env* (the default excludes file, read with no config file).
- A worker that sets its own GIT_CONFIG_COUNT: Step 4 deletes it; the selftest passes -c protocol.file.allow=always itself (ship.selftest.mjs:159, :248, :380), so it stays safe.

Do not change anything the validation did not flag.
```
