**Validation round:** 1

## Plan validation: 20261216-113913-ab-harness-core-and-side-b.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Parent plan / edge case] The plan's quota check lets a run start when the dashboard answers but gives no usable Claude reading. — Plan Step 1 (`.plans/20261216-113913-ab-harness-core-and-side-b.md:87`) gives `go: false` only for a failed or non-200 answer. After that, `quotaHold()` (`apps/dashboard/core/launch-gate.mjs:33-44`) returns null when `windows` is empty, when every window has `reset: true`, or when every reading is older than `maxAgeMs` (2 h). `usageClaude()` gives `{ windows: [], apiAt: null }` when the usage file is missing (`apps/dashboard/routes/usage.mjs:38-43`), and the API refresh returns early with no login token (`usage.mjs:108-109`). In all of these cases the plan's code gives `{ go: true }`. — This breaks the parent decision "A dashboard that does not answer starts nothing (no run without a quota reading)" (`.plans/20261216-113912-pipeline-ab-test-parent.md:21`). A run of 60–120M tokens could then start blind. — Fix: in `quotaCheck()`, give `{ go: false, reason: 'no quota reading: no fresh Claude window' }` when `claude.windows` has no `seven_day` or `five_hour` entry whose `at` is a number within `maxAgeMs` of `now` (a `reset: true` window counts as a fresh 0 %). Add the test cases "empty windows → go: false" and "a reading 3 h old → go: false". In the existing tests, set `at` to `now` in every fixture window: otherwise the 85 % case gives `go: true`.

### Non-blocking concerns

- [Discrepancy] PRs #334, #335 and #337 were merged as merge commits, not as squash commits. — `git log` shows `1074ac48 Merge pull request #335 ...`, `1945e65c ... #337`, `79bb1c24 ... #334`. — `<merge>^1` still gives the main tip before the merge, so the code works. Replace "squash commit" with "merge commit (a squash or a merge: `^1` is the main tip before it)" in Goal, Step 7 and the tests, so that the implementer does not add a check for one parent only.
- [Discrepancy] Decision "never stops a process by name" says the SIGTERM, then SIGKILL after 10 s, comes "as `scripts/test-cost.mjs` does". — `scripts/test-cost.mjs:257-260` sends only SIGTERM to `-child.pid`. The 10 s wait exists in `.claude/scripts/check-slot.mjs:181` (`KILL_WAIT_MS`). — Name check-slot.mjs as the source of the SIGKILL step, or call it a deviation.
- [Discrepancy] The deviation "`parseLog()` keeps no tool result error flag" is not correct. — `userInputs()` records `isError` for each `tool_result` (`.claude/scripts/run-usage.mjs:90`), and `parseLog()` stores it in `ev.inputs` (`run-usage.mjs:165`). The real gap is that `parseLog()` skips every subagent line (`run-usage.mjs:153`). — Change the reason to "parseLog() skips the subagent lines (`parent_tool_use_id` set), and the error count and the leak scan must see them". The deviation itself stays valid.
- [Parent plan] B's home is `runs/b-<n>/home` in the plan (Step 5, Step 7). The parent says `<sandbox>/b-home/` (parent line 18). — A home per run is better (no memory carries over from run 1 to run 2). Name this as a deviation from the parent, with the reason, so that plan 2 copies the right layout.
- [Test gap] The fake `gh` "prints fixed JSON" (Step 7), but `prepare()` needs the merge commit id of the temp fake repo, and that id changes on each test run. — Step 7, `ab-helpers.mjs`. — Let `fakeBin()` take the merge id (for example `fakeBin(t, { merge })`, written into the script, or read from an env value), so that `gh pr view` returns `{ "mergeCommit": { "oid": "<id>" }, "state": "MERGED" }`. Also name the `.oid` field in Step 2: the plan does not say which field holds the id.
- [Test gap] The fake `claude` "prints its HOME and AB_RUN into a file". When that file is in the cwd (the tree), `diff.files` is 2, not 1 as the e2e test expects. — Step 7 and the e2e test line. — Write the file outside the tree (for example `$AB_TEST_DIR/fake-claude-env.txt`, or a path passed in an env value).
- [Test gap] `fakeRepo()` and the sandbox commits run `git commit` on a machine (a Linux test worker) that can have no global git identity, or a global `commit.gpgsign=true` or `core.hooksPath`. — Step 2, Step 7. — Run every harness and helper commit with `-c user.name=ab-test -c user.email=ab-test@example.test -c commit.gpgsign=false -c core.hooksPath=/dev/null`. Without this, a real `prepare` on the owner's Mac can stop at a signing prompt or run a global hook in the sandbox.
- [Test gap] The e2e test runs `run-b` through `main()`, so it uses the real sampler with `ps -A -E`. That test has no macOS-only mark, and a Linux test worker runs it. — Step 6, `ab-command.test.mjs`. — It works when a failed `ps` only counts in `missed` (as Step 4 says). Add one e2e line that checks this ("the run ends `done` when `ps` fails"), or let `main()` take an injected sampler. Otherwise a Linux worker exposes the gap only in a run.
- [Commands] Step 9 adds four Commands rows with no allow rule. AGENTS.md says "Add it here (and to `.claude/settings.json` `permissions.allow`) in the same change that adds it". — The rows "Migrate the run history…" and "Set up Telegram messages…" also have no allow rule, so the precedent exists, and a headless run cannot edit `.claude/` anyway. Keep the "No allow rule: hand-run only" note, and put the same text in the row's What cell, so that a later pipeline does not try to use the rows.
- [Edge] The real run in How to verify (`run-b --ticket 311`) has no `--model`. `defaultModel()` returns null when the owner's `~/.claude/settings.json` has no `model` key, and then `run-b` exits 2. — Not verified: this review cannot read the owner's user settings. — Show `--model <id>` in the How to verify example, or say that the default comes from the settings key.
- [Not verified] "#319, #311 and #298 are open issues" and "#243 (closed, PR #255)" need `gh` (network). The local `git diff --name-status` of the three merges shows no path below `.claude/` and no `CLAUDE.md`, so `prepare` does not refuse them. This part is verified. PR #335 changes `skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot*.mjs`, which `refusedPaths()` correctly lets through.

### Edge cases the plan should address

- Leak through relative paths and sibling runs. — B's deny list blocks `Read`/`Glob`/`Grep` of the main checkout and of `hidden/` by absolute path only. A Bash `cat ../../../hidden/...` is allowed, and the leak needles (Step 3) hold only the absolute hidden path, so the scan misses it. With `--runs 2`, B's second run can also read `runs/a-1/tree` (A's result) the same way. Add the needles `hidden/` and `runs/` (any form), and add `Read`/`Glob`/`Grep` deny rules for `<dir>/runs/a-*/**` and the other `b-*` runs.
- The plan leak covers only the moved plan and its validations. — PR #334 also changes the parent plan `.plans/20261213-123700-batched-full-suite-parent.md` (`git diff --name-status 79bb1c24^1 79bb1c24`). That parent holds the child's scope text, and it stays in the sandbox. Read the moved plan's `- **Parent**:` line and leave that parent out too, or list it in `leak.lines`, so the report shows it.
- B's environment is `{ ...process.env, ... }` (Step 5). — When the owner runs the harness from a shell or chat with `CLAUDE_CONFIG_DIR`, `CLAUDE_PROJECT_DIR`, `GH_TOKEN` or `GITHUB_TOKEN` set, B gets the owner's config, or a GitHub token that `node -e "fetch(...)"` can use (the deny list blocks only `gh` and `curl`). Remove `CLAUDE_*`, `GH_*`, `GITHUB_*` and `CHECK_SLOT_DIR` from B's environment, then add `HOME`, `AB_RUN` and `CHECK_SLOT_NO_REMOTE`.
- The `--ticket` value goes into paths (`<root>/<ticket>`) and branch names. — Accept only a positive integer in `main()`, exit 2 otherwise. `--ticket ../x` must never reach `prepare()` or `cleanup()`.
- `cleanup` while a run is live. — It removes the tree under a running `claude`. Refuse when a `runs/*/` folder has no `metrics.json` and its saved pid (write it at spawn) is alive.
- The harness ends during a run (crash, a closed terminal). — The detached group keeps running with no stop and no `metrics.json`. Write `runs/<side>-<n>/run.json` (`pid`, `startedAt`) at spawn. `status` shows `running` or `lost` for a run with no `metrics.json`.
- Two `run-b` calls of one ticket at the same time pick the same "next free number". — `addRun()` refuses the existing folder, so the second call fails. Make that failure a clear exit 2 message, not a git error.
- The merge commit is not in the main checkout (no `git pull` yet). — `git rev-parse <merge>^1` fails. Give "merge commit <id> not found: run git pull" with exit 2, and create no folder.
- Sampler ticket match by `root` prefix. — `root.startsWith(sandbox)` also matches `/…/311` against `/…/3110`. Compare against `sandbox + path.sep` (after `realpathSync` of both).
- Test of the harness signal path. — Add an e2e line: SIGTERM to the harness during a sleeping fake run → the fake's group is gone, `metrics.json` has `status: failed: stopped by owner` (or the status the plan picks; the shape lists no status for this case).

### Checklist
- [ ] All referenced files, lines, sections and symbols exist as stated (all exports exist: `parseLog`, `loadSubagents`, `phaseRows`, `applyCosts`, `sumModelUsage`, `codexNearWindow`, `CODEX_NEAR_PCT`, `quotaHold`, `poolDirOf`; the ticket fields `state`/`cores`/`root` exist (`check-slot.mjs:119-124`, `:657-658`, `:808`); `/api/usage` shape matches `usage.mjs:128-136`. Wrong: "squash commit", the test-cost SIGKILL claim, the parseLog error-flag reason)
- [x] Reference implementation mirrored, deviations justified (with the corrections above)
- [x] Breaking changes for changed symbols listed (consumer search done: no existing symbol changes)
- [x] Wiring & registration matches the code (declared, exported, imported, registered): the `npm test` glob `apps/*/test/*.test.mjs` (`package.json:9`) picks up the new tests; the imported modules have no side effects at import (`launch-gate.mjs:2`, `engines.mjs:2`, the entry guards `check-slot.mjs:1676`, `run-usage.mjs:712`)
- [ ] Scope stays inside the goal; no open decision is taken silently (scope OK; the per-run home deviates from the parent without a note)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no new endpoint; the command has success, bad arguments, quota stop, time stop)
- [x] Restart after dashboard changes respected (no file of `apps/dashboard/` changes)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (no shared contract source; the `metrics.json` shape is new and owned by this plan)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` at `.claude/settings.json:38` and in `RUN_EXTRA_ALLOW`; `Bash(grep *)` at `.claude/settings.json:25`; no deny rule matches; the test runner runs only through check-slot)

```
Update the plan at .plans/20261216-113913-ab-harness-core-and-side-b.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In Step 1 (quotaCheck), return { go: false, reason: 'no quota reading: no fresh Claude window' } when claude.windows has no seven_day or five_hour entry with a numeric `at` within maxAgeMs of now (a reset: true window counts as a fresh 0 %). quotaHold() returns null for empty or stale windows, so today the plan starts a run with no reading, against the parent decision "no run without a quota reading". Add quota tests "empty windows → go: false" and "a 3 h old reading → go: false", and set `at` to now in every fixture window. (evidence: apps/dashboard/core/launch-gate.mjs:33-44, apps/dashboard/routes/usage.mjs:38-43 and :108-109, .plans/20261216-113912-pipeline-ab-test-parent.md:21)

SHOULD FIX:
1. Replace "squash commit" with "merge commit (squash or merge; ^1 is the main tip before it)" in Goal, Step 7 and Tests: PRs #334, #335 and #337 are true merge commits. (evidence: git log: 1074ac48, 1945e65c, 79bb1c24 "Merge pull request #...")
2. Name check-slot.mjs (KILL_WAIT_MS) as the source of the "SIGKILL after 10 s" step; test-cost.mjs only sends SIGTERM. (evidence: scripts/test-cost.mjs:257-260, .claude/scripts/check-slot.mjs:181)
3. Correct the metrics.mjs deviation reason: parseLog() records tool_result isError for main-session lines, but skips every subagent line. (evidence: .claude/scripts/run-usage.mjs:90, :153, :165)
4. Record the per-run home (runs/<side>-<n>/home) as a deviation from the parent's <sandbox>/b-home/, with its reason. (evidence: .plans/20261216-113912-pipeline-ab-test-parent.md:18)
5. Let fakeBin() take the fake repo's merge id so that the fake `gh pr view` returns { mergeCommit: { oid }, state: "MERGED" }, and name the .oid field in Step 2. (evidence: plan Step 7)
6. Make the fake claude write its HOME/AB_RUN file outside the tree, or the e2e diff.files check is 2, not 1. (evidence: plan Step 7 and the e2e test)
7. Run every harness and helper git commit with -c user.name=ab-test -c user.email=ab-test@example.test -c commit.gpgsign=false -c core.hooksPath=/dev/null. (evidence: plan Steps 2 and 7)
8. Add an e2e check that run-b ends `done` when `ps` fails (Linux test worker), or let main() take an injected sampler. (evidence: plan Steps 4 and 6)
9. Show `--model <id>` in the real-run example of How to verify, or say that the default comes from the `model` key of ~/.claude/settings.json. (evidence: plan Step 5 defaultModel, How to verify)
10. In the four new AGENTS.md Commands rows, say "hand-run only, no allow rule" in the What cell. (evidence: AGENTS.md Commands section, "Add it here (and to .claude/settings.json permissions.allow)")

ADD THESE EDGE CASES:
- Leak through relative paths and sibling runs: add leak needles for `hidden/` and `runs/` in any form, and deny Read/Glob/Grep of the other runs' folders (<dir>/runs/a-*/**, other b-*).
- The ticket's parent plan (the moved plan's `- **Parent**:` line, for example PR #334's .plans/20261213-123700-batched-full-suite-parent.md) stays in the sandbox: leave it out, or list it in leak.lines.
- Remove CLAUDE_*, GH_*, GITHUB_* and CHECK_SLOT_DIR from B's environment before adding HOME, AB_RUN and CHECK_SLOT_NO_REMOTE.
- Accept --ticket and --pr only as positive integers (exit 2 otherwise).
- cleanup refuses while a run of the ticket is live (pid in runs/<side>-<n>/run.json is alive and there is no metrics.json).
- The harness writes runs/<side>-<n>/run.json (pid, startedAt) at spawn; status shows running or lost for a run with no metrics.json.
- Two run-b calls of one ticket at the same time: the second one exits 2 with a clear message.
- A merge commit missing from the main checkout gives "merge commit <id> not found: run git pull", exit 2, and creates no folder.
- The sampler matches a ticket root against sandbox + path.sep after realpathSync of both.
- An e2e test of SIGTERM to the harness during a run: the fake's group is gone, and metrics.json gets a status from the shape (add one for an owner stop).

Do not change anything the validation did not flag.
```
