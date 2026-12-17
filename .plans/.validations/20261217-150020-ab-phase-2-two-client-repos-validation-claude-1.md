**Validation round:** 1

## Plan validation: 20261217-150020-ab-phase-2-two-client-repos.md

**Verdict:** NEEDS REWORK

Scope of this review: the plan against `apps/ab-test/` (sandbox.mjs, side-b.mjs, ab.mjs, metrics.mjs, test/ab-helpers.mjs), `.claude/scripts/check-slot.mjs`, `.claude/settings.json`, `.claude/scripts/auto-pipeline.sh`, `docs/ab-test.md`, `docs/roadmap.md`, `AGENTS.md`. The parent plan and the phase 1 plan were context only. The phase 1 names (judge.mjs, report.mjs, side-a.mjs, test-time.mjs, `parseTap()`, `roundRows()`, `stopRule()`, `reportHtml()`, `writeReport()`, `makeJudgeCopy()`, `writeHidden()`, `runHidden()`, `classify()`, `blindDiffs()`, `runCodex()`, `judge()`, `sideAMetrics()`, `planSession()`, `testTime()`, `unitFileCount(repo, merge)`, `readPlan()`, `tickets.json`, `runs/b-<n>/plan.md`) were checked against the phase 1 plan text, and they match it. The two client checkouts were read with read-only git commands to check the plan's facts. This report names them only as "web repo" and "api repo".

### Blocking issues

1. [How to verify / headless allow rules] Two verify commands have no allow rule, and they break the hand-run-only rule of the harness: `node apps/ab-test/ab.mjs targets --check 1` and `node apps/ab-test/ab.mjs status` (plan lines 240-241). — Evidence: `.claude/settings.json:16-54` has no `Bash(node apps/ab-test/*)` rule. `RUN_EXTRA_ALLOW` at `.claude/scripts/auto-pipeline.sh:82` has none either. `docs/ab-test.md:7` says "The harness is hand-run only. A pipeline run never starts it." — Why it breaks: the run stops as BLOCKED at line 240. Both commands also read the real harness root (`harnessRoot()`, `apps/ab-test/sandbox.mjs:16-18`). Before Runbook step 1 there is no targets file, so `targets --check` has nothing to check and cannot fail. After Runbook step 1, a pipeline run would start probes in the client checkouts. — Fix: remove both lines from How to verify. The `ab-command.test.mjs` cases already cover `targets --check` and `status` with `--dir` on a temp root.

2. [Wrong data: submodule bumps] 3 of the 5 web candidates change the `contracts` gitlink in the PR itself: #1226, #1223 and #1112. This was checked with `git diff --name-status <merge>^1 <merge> -- contracts` in the web checkout, which gives `M contracts`. #1220, #1095 and all 5 api candidates give nothing. The plan copies only the base commit's submodule tree into the sandbox (Decisions line 64, step 3 line 150). The Context candidate check (line 35) does not look for gitlink changes. — Why it breaks: on those 3 tickets, B builds against the old contracts tree. A's merge and the hidden tests use the new one, so hidden tests fail for B as `shape` failures through no fault of B. A's blind diff (`git diff <base> <merge>`, phase 1 Decisions) has a `Subproject commit` hunk that only A can have. That makes the review not blind, and the reviewer can mark B as "missed the contracts bump". This is wrong data on 3 of 10 tickets. — Fix: write an owner decision into the plan, or settle it with a reason. Option (a): for each gitlink that the PR changes, the sandbox and the judge copy take the submodule tree at the merge's commit (the contracts change is input from another repo, not work of the ticket). Record `submodules[].bumped`, and leave gitlink hunks out of both blind diffs. Option (b): leave out every PR that changes a gitlink, and check the reserves the same way. In both cases, add the gitlink check to the candidate check and a test with `fakeSubmoduleRepo()` whose merge moves the submodule pointer.

3. [Wrong data and a test that cannot fail: setup time in `wallMin`] Decisions line 65 says that setup time "goes to `metrics.json` `setup` … not to `wallMin`". But `runB()` sets `startedAt = Date.now()` before `addRun()` (`apps/ab-test/side-b.mjs:109` and `:112`), and step 6 (line 153) puts `runSetup()` after `addRun()`. So the setup time falls inside `startedAt`…`endedAt`. The test at line 210 ("fake `pnpm` sleeps 1 s … `wallMin` does not hold the setup time") cannot catch this: `buildMetrics()` rounds `wallMin` to 0.1 min, which is 6 s (`apps/ab-test/metrics.mjs:169`), so 1 s gives `0` either way. — Fix: in step 6, set `startedAt` after `runSetup()` (and after the strip commit), and say so. In the test, compare `Date.parse(m.startedAt)` with a timestamp that the fake `pnpm` writes when it ends: `startedAt` must not be earlier. Do not test through `wallMin`.

4. [Wrong data: harness failures are charged to B] Phase 1 decides that A counts as "all hidden tests passed" (phase 1 plan, Decisions "Side A gets no hidden test run"). Step 9 (line 156) counts "text that is not JSON" as one `load` failure, which the phase 1 rule classes as `shape`, and charges it to B. In phase 2 the judge runs another repo's runner with a new reporter flag. So each fault of the harness or of the target config looks like a failure of B. Concrete paths in these repos:
   - The web Vitest config sets `reporters` and `outputFile` as an object (`{ json, junit }`) in `vitest.config.ts`. It is not verified that the CLI `--outputFile=<file>` (Decisions line 70) overrides the object form. If it does not, the JSON goes to the config path and every web hidden file becomes a `load` failure of B. Vitest's per-reporter form `--outputFile.json=<file>` is the safe choice.
   - A hidden file that the runner does not collect ("No test files found": outside `include`, or in `exclude`) writes no JSON.
   - The api Runbook pattern `\.spec\.ts$|\.e2e-spec\.ts$` (line 169) does not hide `test/helpers/*.ts`. That folder is the api e2e seed and app helper folder (its `bootstrap.json` names `test/helpers/test-app.ts` and `test-seeds.ts`). When a PR changes a helper, the judge writes the new e2e spec on top of the old helper. Phase 1's `TEST_PATH` hides the whole `test/` folder for this reason (`apps/ab-test/sandbox.mjs:29`).

   — Fix:
   - (a) A missing or empty output file, or JSON with zero `testResults`, gives `unjudged` with a note. It is not a failure of B.
   - (b) Use `--outputFile.json={out}` in the web rule example of Decisions and Runbook.
   - (c) Use the api pattern `(^|/)test/|\.spec\.ts$` (this covers `.e2e-spec.ts` and the helpers).
   - (d) Add a control to the Runbook: before the first B run of each target, run the hidden files of that ticket on a copy of A's merge commit through the same rules (a `judge --control` or a documented hand step). A non-pass there means the rule or the pattern is wrong, and the ticket is not judged.

### Non-blocking

5. [Test strength] The `judgeRule()` test claims that "the order of the rules matters: a swap gives the wrong suite" (line 202). With the given rules this is false: `\.spec\.ts$` does not match `test/a.e2e-spec.ts`, because the character before `spec` is `-`, not `.`. So a swap changes nothing, and the assertion cannot fail on a swap. — Use rules that overlap (for example a unit rule `spec\.ts$`), or drop the order claim.

6. [Contract mismatch / isolation] `readTargets()` requires `root` to be an absolute path (step 2, line 149). The docs example is `~/Workspace/shop-web` (lines 81, 161), and JSON does not expand `~`. `node` and `deny` have no absolute-path check. A `~/…` deny entry becomes the rule `Read(/~/…/**)` through `abs()` (`apps/ab-test/side-b.mjs:38`), which matches nothing, and the leak needle (`realSet()`, `apps/ab-test/metrics.mjs:97-101`) misses too. That is an isolation gap that nobody sees. — Require absolute `node` and `deny` paths, or expand a leading `~/` with `os.homedir()` for all three. Make the docs example match the rule.

7. [Wiring] The wiring table (lines 133-138) leaves out some imports:
   - `targetOf()` imported by `side-b.mjs` (step 6).
   - `setupEnv()` imported by `judge.mjs` (step 9).
   - `targetDir()` imported by `ab.mjs`, `side-a.mjs` and `report.mjs`.
   - `envOf()` imported by `targets.mjs` for `checkTargets()` (step 2).

   The last two make a circular import: `targets.mjs` → `side-b.mjs` → `targets.mjs`. — Pass the env builder into `checkTargets()` from `ab.mjs`, or keep `targetOf()` out of `side-b.mjs` (pass the resolved target in from `ab.mjs`). List each import in the table.

8. [Reference] Step 2 says "the B env of step 6". `envOf()` and `setupEnv()` are in step 5.

9. [Discrepancy] Goal step 2 (line 18) runs `targets --check` with no value. `parseArgs()` gives `no value for --check` (`apps/ab-test/ab.mjs:50`). The rest of the plan uses `--check 1`.

10. [Test harness gaps] Step 12 does not list three helper changes that the tests need:
    - The fake `gh` answers `issue view` (`apps/ab-test/test/ab-helpers.mjs:113`). The test at line 193 needs it to fail there.
    - Its `pr view` JSON has no `title` (`ab-helpers.mjs:112`). The same test needs one.
    - `fakeRepo()` puts `extra` files only into the merge commit (`ab-helpers.mjs:62-68`). The judge test at line 204 needs a fake `.claude/scripts/check-slot.mjs` in the base, because the judge copy is a clone of B's tree, which comes from the base.

    Add a `title` and an `issue` switch to `fakeBin()` and a base-files option to `fakeRepo()`. The setup timeout test (line 194) also needs a fraction such as `setupMinutes: 0.01`: say that `readTargets()` accepts a positive number that is not whole.

11. [Stop by group] Hard rules line 83: a `spawnSync` timeout stops only the direct child (`pnpm`). Install scripts, for example the native build of `better-sqlite3`, can keep running. Run setup detached and stop its process group, as `runB()` does (`apps/ab-test/side-b.mjs:134-139`).

12. [Status clash] The new `failed: setup <cmd> exit <code>` uses the same prefix as the existing harness error `failed: setup ${e.message}` (`apps/ab-test/side-b.mjs:122`). The report cannot tell them apart. Use another prefix, for example `failed: install …`.

13. [Edge / report] The phase 1 stop rule counts review wins "on at least 4 of the 6 tickets" (phase 1 plan, Decisions). Phase 2 runs `stopRule()` per key on 5 tickets (step 10) and does not say which threshold applies. State it, for example as a share of the judged tickets.

14. [Breaking change not listed] `targetRows()` reuses `roundRows()`, which phase 1 defines as `roundRows({ root, round })` and which reads `tickets.json` and `<root>/<ticket>/`. `targetRows()` needs a ticket list and a folder function, so the signature changes. Add it to Breaking changes.
    `statusLines()` walks only the keys of `readTargets()` (step 11). So a bad targets file makes `status` throw, and a key removed from the file hides its sandboxes. Walk each non-numeric folder that holds `<n>/ticket.json`, and catch a `readTargets()` error in `status`.

15. [Edge] The key regex `/^[a-z][a-z0-9-]{0,30}$/` allows `report`, and the harness already uses `<root>/report/`. Refuse `report`.

16. [Parent / roadmap] The `## Plans` list of the parent plan (parent lines 27-31) does not name this phase 2 plan. The `docs/roadmap.md:70` line also does not name it, and phase 1 step 18 rewrites that line. The global planning rule asks that the list of split plans be written into the parent plan. Add the parent-plan item (`.plans/` edit), and add a step that adds phase 2 to the roadmap line.

17. [Trust of the judge] The judge runs the judge copy's own `.claude/scripts/check-slot.mjs` and `.claude/bootstrap.json` (Decisions line 70). These come from B's tree and are not stripped (`STRIP`, `apps/ab-test/sandbox.mjs:42`), so B can change them, for example `testScoped`. Phase 1 has the same gap. Take both files from the base commit in the judge copy, or flag a B diff that touches them.

18. [Submodule details]
    - `git -C <repo>/<path>` on a submodule that is not initialized (an empty folder) runs in the superproject. The error then says "has no commit" when the real cause is "not initialized". Check `<repo>/<path>/.git` first.
    - `tar -xf` needs `<tmp>/repo/<path>` to exist. Say `mkdir -p`.
    - The sandbox keeps `.gitmodules` while `contracts/` holds plain files. B's `git submodule update` would reach the network (`git fetch` is not in `DENY`). Consider removing `.gitmodules` from the sandbox commit, or deny `Bash(git submodule*)`.

19. [Step size] Steps 3, 9 and 11 each hold several functions and branches. Each is well over 5 minutes. Split them.

20. [Commands rule] `AGENTS.md` asks for an allow rule in the same change as a new Commands row. The existing A/B rows are hand-run only and have no rule, so the new row follows that precedent. Say so in step 15 so that the rule audit does not flag it.

### Edge cases the plan should address

- A PR that changes a submodule pointer: B gets which tree, and does the blind diff show the gitlink? (Blocking 2.)
- A hidden file that the target runner does not collect, or a runner that writes no JSON: this must give `unjudged`, not a B failure. (Blocking 4.)
- Test helpers changed by the PR but outside `testPattern` (api `test/helpers/`).
- `targets.json` changes between `prepare` and `run-b` or `judge` (key removed, setup changed). `run-b` reads `ticket.target` again through `targetOf()`. Say whether a missing key stops the run with exit 2.
- `--repo` given together with `--target`: say which one wins, or refuse the pair.
- Setup that leaves processes behind after the timeout. (Non-blocking 11.)
- A setup whose install changes tracked files (for example a lockfile rewrite without `--frozen-lockfile`): this would land in B's diff before the strip commit, or in the result commit. Say that setup runs before the strip commit and commit its changes into that commit, or fail on a dirty tree after setup.
- The temp HOME of the `checkTargets()` probes is never removed. Use a temp folder that is removed after the check.
- `report --targets` with an unknown key, a duplicate key, or a key with no tickets: exit 2, or a section with `not run`.
- A deny path or `node` folder that does not exist: `targets --check` should report it.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated (existing apps/ab-test signatures match: `prepare({ repo, ticket, pr, root, run })`, `cleanup({ root, ticket })`, `hiddenPaths(nameStatus)`, `envOf({ env, home, mark })`, `DENY(repo, sandbox, others)`, `claudeArgs({ model, repo, sandbox, others })`, `buildMetrics({...})`, `statusLines(root, ticket)`, `leakNeedles({ ..., others })`. Phase 1 names match the phase 1 plan. Small slips are in items 8 and 9.)
- [ ] Reference implementation mirrored, deviations justified (`startedAt` placement, item 3; the setup stop, item 11)
- [ ] Breaking changes for changed symbols listed (consumer search done: only `apps/ab-test/` uses these symbols. `roundRows()` is missing, item 14)
- [ ] Wiring & registration matches the code (item 7)
- [ ] Scope stays inside the goal; no open decision is taken silently (submodule bumps are not addressed, item 2. Scope is otherwise inside the goal; `Waits for` is set)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no HTTP endpoint; not applicable)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected (the plan names the repos only generically; real values stay in the local targets file)
- [x] Global rules affect every project respected
- [ ] Never stop processes by name respected (no stop by name, but the setup timeout does not stop the group, item 11)
- [ ] Tests for logic changes respected (tests exist, but items 3 and 5 cannot fail)
- [x] Docs: current state only respected
- [x] Contracts respected (no shared contract source)
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (item 1)

```
Update the plan at .plans/20261217-150020-ab-phase-2-two-client-repos.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Remove `node apps/ab-test/ab.mjs targets --check 1` and `node apps/ab-test/ab.mjs status` from How to verify. They have no allow rule (.claude/settings.json:16-54, .claude/scripts/auto-pipeline.sh:82), the harness is hand-run only (docs/ab-test.md:7), and they read the real harness root. The ab-command tests cover both with --dir.
2. Handle PRs that change a submodule pointer: 3 of the 5 web candidates (#1226, #1223, #1112) change the `contracts` gitlink in the PR (git diff --name-status <merge>^1 <merge> -- contracts). Either give the sandbox and the judge copy the merge's submodule tree for a changed gitlink (record it, and leave gitlink hunks out of both blind diffs), or leave such PRs out and check the reserves. Add the gitlink check to the candidate check and a test with a fake repo whose merge moves the submodule pointer. If this is an owner decision, write the question down.
3. In step 6, set `startedAt` after runSetup() and the strip commit (today it is set before addRun(), apps/ab-test/side-b.mjs:109). Replace the wallMin test (line 210): wallMin rounds to 0.1 min (apps/ab-test/metrics.mjs:169), so a 1 s sleep cannot show the bug. Compare metrics.startedAt with a timestamp that the fake pnpm writes when it ends.
4. Stop charging harness faults to B. A missing or empty output file, or JSON with zero testResults, gives `unjudged` with a note, not a `load` failure (step 9). Use `--outputFile.json={out}` in the web rule (the web Vitest config sets outputFile as an object). Change the api Runbook testPattern to `(^|/)test/|\.spec\.ts$` so that the changed test helpers are hidden and written. Add a Runbook control: run the hidden files of the first ticket of each target on a copy of A's merge commit with the same rules, and judge a ticket only when the control passes.

SHOULD FIX:
1. Fix the judgeRule() order test (line 202): `\.spec\.ts$` does not match `test/a.e2e-spec.ts`, so a swap changes nothing. Use overlapping rules or drop the claim.
2. Make `root`, `node` and `deny` path rules match: require absolute paths for all three or expand a leading `~/`. Make the docs example (`~/Workspace/shop-web`) match. A `~` deny path gives a rule that matches nothing (apps/ab-test/side-b.mjs:38).
3. Complete the wiring table: targetOf() in side-b.mjs, setupEnv() in judge.mjs, targetDir() in ab.mjs, side-a.mjs and report.mjs, envOf() in targets.mjs. Remove the circular import targets.mjs <-> side-b.mjs (pass the env builder or the resolved target from ab.mjs).
4. Step 2: "the B env of step 6" must be step 5.
5. Goal step 2: `targets --check` needs a value (`--check 1`, apps/ab-test/ab.mjs:50).
6. Step 12: add a title to the fake gh `pr view`, a switch that makes `issue view` fail (apps/ab-test/test/ab-helpers.mjs:110-116), and a base-files option to fakeRepo() for the fake check-slot.mjs (ab-helpers.mjs:62-68). Allow a fraction for setupMinutes for the timeout test.
7. Run setup detached and stop its process group at the timeout, as runB() does (side-b.mjs:134-139). Do not rely on the spawnSync timeout.
8. Use another status prefix than `failed: setup`, which the harness already uses for its own errors (side-b.mjs:122).
9. Say which review-wins threshold stopRule() uses per target with 5 tickets.
10. List the roundRows() signature change in Breaking changes. Make statusLines() survive a bad targets file and find the sandboxes of a removed key.
11. Refuse the target key `report` (the harness uses <root>/report/).
12. Add this plan to the parent plan's Plans list, and add a step that adds phase 2 to the docs/roadmap.md:70 line.
13. Take check-slot.mjs and bootstrap.json of the judge copy from the base commit, or flag a B diff that changes them.
14. In the submodule step, check that <repo>/<path>/.git exists, mkdir the target folder before tar -xf, and remove .gitmodules from the sandbox commit or deny `Bash(git submodule*)`.
15. Split steps 3, 9 and 11 into steps of 2-5 minutes.
16. In step 15, say that the new hand-run row follows the A/B precedent and gets no allow rule.

ADD THESE EDGE CASES:
- targets.json changes between prepare and run-b or judge (key removed or setup changed): exit 2 with a clear message.
- --repo together with --target: refuse the pair or say which one wins.
- Setup that changes tracked files: commit the changes into the strip commit or fail on a dirty tree.
- Remove the temp HOME of the checkTargets() probes after the check.
- report --targets with an unknown, duplicate or empty key.
- A deny path or node folder that does not exist: targets --check reports it.

Do not change anything the validation did not flag.
```
