**Validation round:** 2

## Plan validation: 20261207-205558-plan-base-drives-run.md

**Verdict:** NEEDS REWORK

Both blocking issues have small, local fixes (one skill rule and one test setup line). Everything else in the round-1 rework checks out against the code.

### Blocking issues

- [Sibling defect / D5 incomplete] The `decision-sheet` skill still gets a bare `<base>` from two callers that the plan does not change. Its Step 1 runs `git merge-base <base> HEAD`, and `sprint/demo` does not resolve: the main checkout and the worktree have no local `sprint/<name>` branch, and git looks for `refs/remotes/sprint/demo`, not `refs/remotes/origin/sprint/demo`. D5 says exactly this. — Evidence: `skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/decision-sheet/SKILL.md:24` (`--base` default `@@BASE_BRANCH@@`) and `:44` (`git merge-base <base> HEAD`). The callers: `skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/skill-6-finish/SKILL.md:121` (Part 4 item 2: `--base <base>`; this runs on every "to PR" run, because `skill-auto-pipeline/SKILL.md:388` passes it `--base <base>`, the bare branch, and `skill-6-finish/SKILL.md:12` defaults `--base` to the PR's `baseRefName`, also bare). Also `skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:125` (the sheet rebuild after a conflict merge: `--base <base>`, where `<base>` is bare because ship strips `origin/`, `:10`). — Why it breaks: every "to PR" run on a sprint base reaches skill-6-finish Part 4, and there the sheet's first fact command fails. The run then stops as FAILED or BLOCKED in Finish, or the agent guesses a ref. Step 9 fixes only item 5.3 of `/skill-auto-pipeline`. — Fix (pick one and add it to the Steps and Affected files): (a) in `decision-sheet/SKILL.md` Step 0, resolve a bare `--base` that is not a local branch to `origin/<base>` (as skill-5-ship does with `origin/<base>`), or (b) change skill-6-finish Part 4 item 2 and skill-5-ship `:125` to pass `--base origin/<base>`. Add a rendered-text assertion for the changed line(s).

- [Test safety: the owner's real HOME] The end-to-end launch test does not set `HOME` to a throwaway folder. Run with `--trust-worktree`, the launcher edits `$HOME/.claude.json` and writes `$HOME/.claude.json.bak-auto-pipeline`. `start_session` then runs `vscode-session-copy.mjs`, which writes under `$HOME/.claude/projects/…`. — Evidence: `skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:925-927` (backup of the real file), `:991-996` (rewrites `.projects[...]` in `~/.claude.json`), `:698` (`node "$REPO/.claude/scripts/vscode-session-copy.mjs"`), and `skills/bootstrap-project/templates/core/dot-claude/scripts/vscode-session-copy.mjs:30` (`process.env.HOME/.claude/projects`). The rule of the test file is at `test/bootstrap-project.test.mjs:2` ("nothing touches ~/.claude"), and the existing launcher test uses `HOME: c.dir` at `:3080`. — Why it breaks: `npm test` would change the owner's real Claude Code config, adding trust entries for temp worktrees and overwriting the backup file. — Fix: in **End-to-end tests** Setup, say that every `auto-pipeline.sh` call (launch, `--resume`, `--status`, `--chat-rules`) runs with `HOME` = the test's temp folder and `PATH` = `<fake bin>:$PATH`. Also say that the test waits for the background subshell to end (for example the report line from `mark_ended_if_unfinished`, or the end of the `.log`), not only for the fake `claude`'s file, before its `rmSync`.

### Non-blocking concerns

- [Breaking changes: existing tests] Two existing assertions fail after the change, and the plan does not name them. — `test/bootstrap-project.test.mjs:191` asserts `--base=$BASE_BRANCH$related_arg` in both `start_session` lines; step 4/5 changes them to `--base=$run_base`. `test/bootstrap-project.test.mjs:755` asserts `Base: develop\.` in the rendered `skill-4-verify`; step 7 changes it to `Base: <base>.` — Name both under Breaking changes or Tests (the Affected files line "the assertions that read the changed skill lines" covers only the second).
- [Discrepancy] Step 9 says "item 3 (both forms)", but `skill-auto-pipeline/SKILL.md` has one item 3 line (`:165`, outside the `@@IF MOD_DECISION_SHEET@@` blocks). Item 2 has two forms (`:155`, `:159`). — Say "item 3".
- [Sibling defect: changelog] `changelog-entry/SKILL.md` compares with `origin/@@BASE_BRANCH@@`: `:20`, `:22` ("does the branch add an entry"), `:85` and `:92` (the version raise, "do not raise it twice"). On a sprint run whose `sprint/<name>` has other plans' entries or a version raise, `origin/main...HEAD` lists them. The run then skips its own entry, or does not raise the version. `skill-auto-pipeline` item 4 runs this skill in the Document phase. — Add an optional `--base <ref>` to `changelog-entry` (default `origin/@@BASE_BRANCH@@`) and pass `origin/<base>` from item 4. Or write it down as a known gap for 3d-2 or 3d-4, with the reason.
- [Mirror mismatch] Step 1 says `plan_base_line()` reads "each `- **Base**:` line". `plan-lanes.mjs` `field()` (`:165-166`) and `server.mjs` `planBase()` (`:382-385`) also accept leading spaces and a `*` bullet (`^\s*[-*]\s*\*\*Base\*\*:`). A plan with `* **Base**: sprint/demo` would then run on `BASE_BRANCH`, while plan-lanes and the dashboard read `sprint/demo`. — Use the same line prefix in Bash, and add one unit case for it.
- [Not verified] `/skill-4-verify` Step 1 calls `Skill(skill: "code-review", args: "high --fix")` (`skill-4-verify/SKILL.md:57`). That skill is not in this repo (it is a plugin or a built-in), so I could not check which base it diffs against. If it diffs against the repository's default branch, the Claude review on a sprint run also reads the sprint's other commits. To prove it: read the code-review skill's source, or run `/skill-4-verify --base origin/sprint/demo` on a test branch.
- [Doc] `docs/plans-dashboard.md` and `plan-lanes.mjs` have uncommitted edits in the main checkout (git status). The plan names the plan-lanes overlap (step 6) but not the doc. The run starts from `origin/main`, so this is only a merge note for `/skill-5-ship`.

### Edge cases the plan should address

- Two plans in one launch, sprint first, then a plan with no `Base:` line, both launched. `RUN_BASE` is a script-level variable inside the loop. Step 4 must set it on every pass (also to `$BASE_BRANCH`), or the second plan gets the sprint PR rules. The planned mixed test has the sprint plan skipped (`sprint/gone`), so it cannot catch this. Add the order "sprint plan launched, then default plan launched" and check the second run's settings name `develop`.
- A plan whose body quotes a line that starts with `- **Base**:` (for example a plan about this feature, inside a ``` fence). D2 then refuses it as "two different values". Either read only the header (before the first `## `, as `parseWaitsFor` and `waitsForLines()` do) or skip fenced lines. Then mirror that rule in `plan-lanes.mjs` and `server.mjs`, or write down that the whole file counts.
- E2E setup: `bootstrapRepo()` makes a repo on `main` with no commit (`test/bootstrap-project.test.mjs:20-24`). The test must commit the rendered files on a `develop` branch before the push, because `origin/develop` and `origin/sprint/demo` must hold `.claude/skills/skill-auto-pipeline/SKILL.md` (`auto-pipeline.sh:935`, and step 4's sprint check). Say so in the setup.
- `--chat-rules` for a report whose `Base` line is missing (an old run): the rules name `BASE_BRANCH`. One unit case would pin "old reports keep working" (Context, Old data).

### Checklist
- [ ] All referenced files, lines, sections and symbols exist as stated (all functions exist: `report_mode()`, `mode_label()`, `write_run_settings()`, `lanes_problem()`, `start_session`, `--chat-rules`/`--status`/`--cleanup`/`--resume`, `noteHeader()`, `baseOf()`, `mergedInto`, `cherry`, `baseTip`, `localTarget()`, `planBase()`, `pipelineBase()`, `SPRINT_NAME_RE`, `pipelineBash()`, `bootstrapRepo()`, the two named tests, the contracts.md Base row, the docs lines. One miss: "item 3 (both forms)")
- [x] Reference implementation mirrored, deviations justified (the line-prefix mismatch is non-blocking)
- [ ] Breaking changes for changed symbols listed (consumer search done: the decision-sheet callers in skill-6-finish and skill-5-ship, and the two existing test assertions, are missing)
- [x] Wiring & registration matches the code (no new wiring; `pipelineBash()` cuts top-level `name() {`…`}` blocks, `test/bootstrap-project.test.mjs:118-123`)
- [x] Scope stays inside the goal; no open decision is taken silently (3d-2's `dash push` question is left open; D1 keeps the plan on `origin/<BASE_BRANCH>` as the go checks need)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no new endpoint; `/api/local` gets a sprint-base case)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected (templates keep today's behavior without `--base` or a `Base:` line)
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (the commands are real and allowed: `Bash(node --test*)` and `Bash(node .claude/scripts/check-slot.mjs *)` in `.claude/settings.json:35,37`, no deny rule matches. But the e2e test as written touches the owner's HOME)

D1 check (no launcher commit): the later phases still work. The worktree from `origin/<plan base>` has the plan as a tracked file, so the clean-tree preflight, `git mv` in Document, the one commit, verify mode and `/skill-5-ship` (`origin/<base>` everywhere, `:41,70,74-75`) all work. The dashboard does not launch it again, because of the report and worktree check (`server.mjs:6593,6645`) and the new "done on origin/<base>" SKIP. `goBlob()` (`server.mjs:6496`) still reads `origin/<BASE_BRANCH>`, and D1 keeps the plan there. The merge-back of 3d-4 sees a clean rename.

`origin/<base>` as `--base`: it works in `test-review` (and its agent `test-reviewer.md:17` `git merge-base <base> HEAD`), in `validate-implementation` (`git diff <base>...HEAD`) and in `decision-sheet` when it gets `origin/<base>` (item 5.3). `skill-3-test` gets the bare `<base>` and already uses `origin/<base>` for its suite marks (`:162,165`), so step 8 is consistent. The bare-base paths into `decision-sheet` are the blocking finding above.

Tests: they can be built with `pipelineBash()` and `bootstrapRepo()` once the HOME fix and the develop commit are added. The plan-lanes and dashboard cases can fail without steps 6 and 10, as stated.

Commands that touched a service or the database: none.
```
Update the plan at .plans/20261207-205558-plan-base-drives-run.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make every path into /decision-sheet use a ref that resolves for a sprint base. Either add to decision-sheet/SKILL.md Step 0 "a --base that is not a local branch becomes origin/<base>", or change skill-6-finish Part 4 item 2 and skill-5-ship's sheet rebuild to pass --base origin/<base>. Add the file(s) to Affected files and Steps, and add a rendered-text assertion. (evidence: templates/modules/decision-sheet/dot-claude/skills/decision-sheet/SKILL.md:44 `git merge-base <base> HEAD`; skill-6-finish/SKILL.md:12,121; skill-auto-pipeline/SKILL.md:388; skill-5-ship/SKILL.md:10,125)
2. In End-to-end tests Setup, run every auto-pipeline.sh call with HOME set to the test's temp folder (as test/bootstrap-project.test.mjs:3080 does), and wait for the background session subshell to finish (report ENDED line or the end of the log) before rmSync. (evidence: auto-pipeline.sh:925-927, 991-996, 698; vscode-session-copy.mjs:30; test/bootstrap-project.test.mjs:2)

SHOULD FIX:
1. Name the two existing assertions that the change breaks and must update: test/bootstrap-project.test.mjs:191 (`--base=$BASE_BRANCH$related_arg`) and :755 (`Base: develop\.`).
2. Step 9: write "item 3" (there is one form, skill-auto-pipeline/SKILL.md:165), not "item 3 (both forms)".
3. Handle changelog-entry on a sprint base: add an optional --base <ref> (default origin/@@BASE_BRANCH@@) used in its diff and version checks, and pass origin/<base> from skill-auto-pipeline item 4. Or record it as a known gap for a later 3d plan, with the reason. (evidence: changelog-entry/SKILL.md:20,22,85,92)
4. Make plan_base_line() accept the same line prefix as plan-lanes field() and server planBase(): `^\s*[-*]\s*\*\*Base\*\*:`. Add a unit case for `* **Base**: sprint/demo`. (evidence: plan-lanes.mjs:165-166; server.mjs:382-385)
5. Write down that the /code-review skill's base is not checked (it is outside this repo), or check it and pass the base if it takes one. (evidence: skill-4-verify/SKILL.md:57)

ADD THESE EDGE CASES:
- One launch with a sprint plan that launches first and a no-Base plan that launches second: step 4 sets RUN_BASE on every pass; test that the second run's settings name develop.
- A plan body that quotes a line starting with "- **Base**:" (in a fence): read only the header, or skip fenced lines, the same in Bash, plan-lanes and server; or write down that the whole file counts.
- E2E setup commits the rendered files on develop before the push (bootstrapRepo() leaves an uncommitted repo on main).
- --chat-rules on an old report with no Base line prints the develop rules.

Do not change anything the validation did not flag.
```
